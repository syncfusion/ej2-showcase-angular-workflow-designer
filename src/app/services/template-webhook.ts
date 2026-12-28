import * as signalR from '@microsoft/signalr';
import { WorkflowDesigner, WorkflowWebhookTriggerMessage } from '@syncfusion/ej2-workflow-designer';
import { backendUrl } from './backend';
import { notify } from './feedback';
import { LiveTemplate, TemplateWebhook } from '../templates/types';

/** 'none': the template has no webhook. */
export type WebhookStatus = 'none' | 'connecting' | 'connected' | 'unavailable';

/** A connection that takes longer than this gets a "looking for the server" message; a quick one shows nothing. */
export const SLOW_AFTER_MS = 1500;
/** Failed attempts before the server is reported as unavailable (attempts keep going in the background). */
export const REPORT_AFTER_ATTEMPTS = 3;
/** How long to wait for the server's webhook before the page starts the run itself. */
export const FALLBACK_AFTER_MS = 2500;

interface ActiveWebhook { webhook: TemplateWebhook; getDesigner: () => WorkflowDesigner | null; seen: { [id: string]: boolean }; }
let active: ActiveWebhook | null = null;

/** The REST responses use PascalCase names (`TicketId`); the webhook message uses camelCase (`ticketId`). */
export function camelCaseKeys(value: { [key: string]: unknown }): { [key: string]: unknown } {
  const result: { [key: string]: unknown } = {};
  Object.keys(value).forEach((key: string) => { result[key.charAt(0).toLowerCase() + key.slice(1)] = value[key]; });
  return result;
}

/**
 * Call after the server accepted a ticket or an order. The server raises the webhook to the SignalR clients connected to
 * the same server instance; behind a load balancer the one that took the request may not be the one this page is connected
 * to, and the webhook never arrives. If it has not arrived shortly, the run is started here with the same message.
 */
export function expectWebhook(received: { [key: string]: unknown }): void {
  const current = active;
  if (!current) { return; }
  const payload = camelCaseKeys(received);
  const id = String(payload[current.webhook.idKey]);
  window.setTimeout(() => {
    if (active !== current || current.seen[id]) { return; }
    current.seen[id] = true;
    const message: WorkflowWebhookTriggerMessage = {
      workflowId: current.webhook.workflowId, triggerId: current.webhook.triggerId, authenticated: true, payload: payload
    };
    startRun(current, message, payload);
  }, FALLBACK_AFTER_MS);
}

function startRun(current: ActiveWebhook, message: WorkflowWebhookTriggerMessage, payload: { [key: string]: unknown }): void {
  const designer = current.getDesigner();
  notify('info', current.webhook.receivedTitle, 'Workflow started for ' + payload[current.webhook.idKey] + '.');
  if (designer) {
    designer.triggerWebhook(message).catch((error: Error & { code?: string }) => {
      notify('error', 'Workflow not started', error && error.code === 'RUN_IN_PROGRESS' ? 'The workflow is still running. Try again in a moment.' : String((error && error.message) || error));
    });
  }
}

/**
 * Joins the template's SignalR workflow room while the designer is open, so a webhook raised by the server starts the run
 * with `triggerWebhook`. `onStatus` reports the connection status, so the page can keep its actions disabled until it is connected.
 *
 * - Credentials are off: the API answers CORS with `*`, which browsers reject for credentialed requests.
 * - The first attempt skips negotiation and opens a WebSocket straight away. If that fails, the next attempt negotiates
 *   normally and may fall back to another transport; the two alternate until one connects.
 * - A dropped connection reconnects on its own and rejoins the room; if that gives up, connecting starts over.
 * Call `dispose()` when the designer is closed.
 */
export class TemplateWebhookConnection {
  private readonly me: ActiveWebhook;
  private disposed = false;
  private attempt = 0;
  private retryTimer = 0;
  private slowTimer = 0;
  private slowShown = false;
  private unavailableShown = false;
  private current: signalR.HubConnection | null = null;

  constructor(private readonly webhook: TemplateWebhook, getDesigner: () => WorkflowDesigner | null, private readonly onStatus: (status: WebhookStatus) => void) {
    this.me = { webhook, getDesigner, seen: {} };
    active = this.me;
    this.onStatus('connecting');
    this.slowTimer = window.setTimeout(() => {
      this.slowShown = true;
      notify('info', 'Looking for the server', 'Connecting. The actions turn on as soon as the server responds.');
    }, SLOW_AFTER_MS);
    this.connect();
  }

  /** Starts a connection for a template that has a webhook; null otherwise. */
  static forTemplate(template: LiveTemplate | null, getDesigner: () => WorkflowDesigner | null, onStatus: (status: WebhookStatus) => void): TemplateWebhookConnection | null {
    return template && template.webhook ? new TemplateWebhookConnection(template.webhook, getDesigner, onStatus) : null;
  }

  private build(direct: boolean): signalR.HubConnection {
    const options: signalR.IHttpConnectionOptions = direct
      ? { withCredentials: false, skipNegotiation: true, transport: signalR.HttpTransportType.WebSockets }
      : { withCredentials: false };
    return new signalR.HubConnectionBuilder().withUrl(backendUrl('/hubs/workflow'), options).withAutomaticReconnect([0, 1000, 2000, 4000, 8000]).build();
  }

  private markConnected(): void {
    window.clearTimeout(this.slowTimer);
    this.attempt = 0;
    this.unavailableShown = false;
    this.onStatus('connected');
    if (this.slowShown) {
      this.slowShown = false;
      notify('success', 'Server connected', 'You can now run the workflow.');
    }
  }

  private connect(): void {
    if (this.disposed) { return; }
    const connection = this.build(this.attempt % 2 === 0);
    this.current = connection;

    connection.on('webhook', (message: WorkflowWebhookTriggerMessage) => {
      const me = active;
      if (!me) { return; }
      const payload = (message.payload || {}) as { [key: string]: unknown };
      const id = String(payload[this.webhook.idKey]);
      if (me.seen[id]) { return; }
      me.seen[id] = true;
      startRun(me, message, payload);
    });
    connection.onreconnecting(() => { if (!this.disposed && this.current === connection) { this.onStatus('connecting'); } });
    connection.onreconnected(() => {
      connection.invoke('JoinWorkflow', this.webhook.workflowId).then(() => { if (!this.disposed && this.current === connection) { this.markConnected(); } }).catch(() => connection.stop());
    });
    connection.onclose(() => {
      // Automatic reconnecting gave up (or the join failed): start over.
      if (!this.disposed && this.current === connection) {
        this.onStatus('connecting');
        this.retryTimer = window.setTimeout(() => this.connect(), 1000);
      }
    });

    connection.start().then(() => connection.invoke('JoinWorkflow', this.webhook.workflowId)).then(() => {
      if (this.disposed || this.current !== connection) { connection.stop(); return; }
      this.markConnected();
    }).catch(() => {
      connection.stop().catch(() => undefined);
      if (this.disposed || this.current !== connection) { return; }
      this.attempt++;
      if (this.attempt >= REPORT_AFTER_ATTEMPTS && !this.unavailableShown) {
        this.unavailableShown = true;
        this.onStatus('unavailable');
        notify('error', 'Server unavailable', 'Could not reach the server. Still trying; the actions turn on once it is connected.');
      }
      this.retryTimer = window.setTimeout(() => this.connect(), Math.min(500 * this.attempt, 3000));
    });
  }

  dispose(): void {
    this.disposed = true;
    if (active === this.me) { active = null; }
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.slowTimer);
    const last = this.current;
    this.current = null;
    if (last) { last.stop().catch(() => undefined); }
  }
}
