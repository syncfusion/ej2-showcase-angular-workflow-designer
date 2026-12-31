import * as signalR from '@microsoft/signalr';
import { RunRecorder, RecorderContext, askAi } from './recorder';
import { AiAssistOverlay } from './ai-overlay';
import {
  TemplateWebhookConnection, expectWebhook, WebhookStatus, SLOW_AFTER_MS, REPORT_AFTER_ATTEMPTS, FALLBACK_AFTER_MS
} from './template-webhook';
import { clearAll, loadRuns } from './store';
import { registerToast } from './feedback';

type Handler = (args: never) => void;

class FakeDesigner {
  handlers: { [name: string]: Handler[] } = {};
  triggered: unknown[] = [];
  triggerError: unknown = null;
  addEventListener(name: string, handler: Handler): void { (this.handlers[name] = this.handlers[name] || []).push(handler); }
  fire(name: string, args?: unknown): void { (this.handlers[name] || []).forEach((h: Handler) => h(args as never)); }
  triggerWebhook(message: unknown): Promise<void> {
    this.triggered.push(message);
    return this.triggerError ? Promise.reject(this.triggerError) : Promise.resolve();
  }
}

describe('RunRecorder', () => {
  let designer: FakeDesigner;
  let failures: string[];
  let saved: number;
  beforeEach(() => {
    clearAll();
    designer = new FakeDesigner();
    failures = [];
    saved = 0;
    const context: RecorderContext = {
      workflowId: () => 'inventory', workflowName: () => 'Inventory',
      describeError: (_step, error) => 'mapped: ' + error.message,
      onStepFailed: (step, message) => failures.push((step.label || step.id) + '|' + message),
      onSaved: () => { saved++; }
    };
    new RunRecorder(designer as never, context);
  });
  afterEach(() => clearAll());

  it('records a completed run with its trigger and redacted output', () => {
    designer.fire('executionStarted');
    designer.fire('executionStepStarted', { step: { id: 't' } });
    designer.fire('executionStepCompleted', { step: { id: 't', label: 'Trigger', stepType: 'WebhookTrigger' }, response: { token: 'abc', ok: 1 } });
    designer.fire('executionCompleted', { result: { status: 'Completed' } });
    const run = loadRuns()[0];
    expect(run.workflowId).toBe('inventory');
    expect(run.status).toBe('Completed');
    expect(run.trigger!.stepId).toBe('t');
    expect(run.steps[0].output).toContain('[REDACTED]');
    expect(run.steps[0].output).not.toContain('abc');
    expect(saved).toBe(1);
  });
  it('records a failed step with the mapped message and reports it', () => {
    designer.fire('executionStarted');
    designer.fire('executionStepFailed', { step: { id: 's', label: 'Call', stepType: 'Http' }, error: { code: 'E1', message: 'boom' } });
    designer.fire('executionCompleted', { result: { status: 'Failed', error: { code: 'E1', message: 'boom', stepId: 's' } } });
    const run = loadRuns()[0];
    expect(run.steps[0].status).toBe('failed');
    expect(run.steps[0].error).toBe('E1: mapped: boom');
    expect(run.error!.message).toBe('mapped: boom');
    expect(failures).toEqual(['Call|mapped: boom']);
  });
  it('ignores events with no run in progress', () => {
    designer.fire('executionStepCompleted', { step: { id: 'x', stepType: 'Http' }, response: {} });
    designer.fire('executionCompleted', { result: { status: 'Completed' } });
    expect(loadRuns().length).toBe(0);
  });
});

describe('askAi', () => {
  afterEach(() => { (window as unknown as { fetch: unknown }).fetch = originalFetch; });
  const originalFetch = window.fetch;
  it('returns the answer text, and null on failure', async () => {
    spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify({ text: 'hi' })));
    expect(await askAi('s', 'p')).toBe('hi');
    (window.fetch as jasmine.Spy).and.rejectWith(new Error('x'));
    expect(await askAi('s', 'p')).toBeNull();
  });
});

describe('AiAssistOverlay', () => {
  let root: HTMLElement;
  let container: HTMLElement;
  let background: HTMLElement;
  let overlay: AiAssistOverlay;
  beforeEach(() => {
    root = document.createElement('div');
    container = document.createElement('div');
    background = document.createElement('div');
    root.innerHTML = '<div class="e-wf-ai-assist-toggle" tabindex="0"></div><div class="e-workflow-ai-assist-host" style="display:none"></div>';
    document.body.append(root, container, background);
    overlay = new AiAssistOverlay(root, container, [background]);
  });
  afterEach(() => { overlay.dispose(); root.remove(); container.remove(); background.remove(); });

  const panel = (): HTMLElement => root.querySelector('.e-workflow-ai-assist-host') as HTMLElement;
  const openPanel = (): void => {
    panel().style.display = '';
    panel().innerHTML = '<div class="e-aiassistview"><textarea></textarea><button class="e-wf-ai-assist-close"></button></div>';
    overlay.sync();
  };

  it('dims and isolates the page when the panel opens, and restores it on close', () => {
    expect(container.querySelector('.ai-overlay')).not.toBeNull();
    openPanel();
    expect(document.body.classList.contains('ai-open')).toBeTrue();
    expect(background.hasAttribute('inert')).toBeTrue();
    expect(panel().getAttribute('role')).toBe('dialog');
    panel().querySelector<HTMLElement>('.e-wf-ai-assist-close')!.addEventListener('click', () => { panel().style.display = 'none'; });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.body.classList.contains('ai-open')).toBeFalse();
    expect(background.hasAttribute('inert')).toBeFalse();
  });
  it('closes on a click on the overlay', () => {
    openPanel();
    panel().querySelector<HTMLElement>('.e-wf-ai-assist-close')!.addEventListener('click', () => { panel().style.display = 'none'; });
    container.querySelector<HTMLElement>('.ai-overlay')!.click();
    expect(overlay.isOpen()).toBeFalse();
  });
  it('removes everything on dispose', () => {
    openPanel();
    overlay.dispose();
    expect(container.querySelector('.ai-overlay')).toBeNull();
    expect(background.hasAttribute('inert')).toBeFalse();
    expect(document.body.classList.contains('ai-open')).toBeFalse();
  });
});

describe('TemplateWebhookConnection', () => {
  interface FakeHub {
    start: jasmine.Spy; stop: jasmine.Spy; invoke: jasmine.Spy; on: jasmine.Spy; onreconnecting: jasmine.Spy; onreconnected: jasmine.Spy; onclose: jasmine.Spy;
  }
  const webhook = { workflowId: 'wf', triggerId: 'trg', path: '/p', receivedTitle: 'Order received', idKey: 'orderId' };
  let hubs: FakeHub[];
  let statuses: WebhookStatus[];
  let toasts: string[];
  let designer: FakeDesigner;
  let startResult: () => Promise<void>;

  beforeEach(() => {
    jasmine.clock().install();
    hubs = [];
    statuses = [];
    toasts = [];
    designer = new FakeDesigner();
    startResult = () => Promise.resolve();
    registerToast((kind, title) => toasts.push(kind + ':' + title));
    spyOn(signalR.HubConnectionBuilder.prototype, 'build').and.callFake(() => {
      const hub: FakeHub = {
        start: jasmine.createSpy('start').and.callFake(() => startResult()), stop: jasmine.createSpy('stop').and.resolveTo(),
        invoke: jasmine.createSpy('invoke').and.resolveTo(), on: jasmine.createSpy('on'),
        onreconnecting: jasmine.createSpy('onreconnecting'), onreconnected: jasmine.createSpy('onreconnected'), onclose: jasmine.createSpy('onclose')
      };
      hubs.push(hub);
      return hub as unknown as signalR.HubConnection;
    });
  });
  afterEach(() => { jasmine.clock().uninstall(); registerToast(null); });

  const create = (): TemplateWebhookConnection =>
    new TemplateWebhookConnection(webhook, () => designer as never, (s: WebhookStatus) => statuses.push(s));
  const flush = async (): Promise<void> => { for (let i = 0; i < 6; i++) { await Promise.resolve(); } };

  it('connects, joins the room and reports connected without a slow-start toast', async () => {
    const connection = create();
    await flush();
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(hubs[0].invoke).toHaveBeenCalledWith('JoinWorkflow', 'wf');
    jasmine.clock().tick(SLOW_AFTER_MS + 10);
    expect(toasts).toEqual([]);
    connection.dispose();
    expect(hubs[0].stop).toHaveBeenCalled();
  });
  it('starts a run for a webhook once, and reports a rejected run', async () => {
    const connection = create();
    await flush();
    const onWebhook = hubs[0].on.calls.mostRecent().args[1] as (m: unknown) => void;
    const message = { workflowId: 'wf', triggerId: 'trg', payload: { orderId: 'O1' } };
    onWebhook(message);
    onWebhook(message);
    expect(designer.triggered.length).toBe(1);
    expect(toasts).toEqual(['info:Order received']);
    designer.triggerError = { code: 'RUN_IN_PROGRESS' };
    onWebhook({ payload: { orderId: 'O2' } });
    await flush();
    expect(toasts).toContain('error:Workflow not started');
    connection.dispose();
  });
  it('alternates direct and negotiated attempts, reports unavailable after three failures, and keeps retrying', async () => {
    startResult = () => Promise.reject(new Error('down'));
    const withUrl = spyOn(signalR.HubConnectionBuilder.prototype, 'withUrl').and.callThrough();
    const connection = create();
    for (let i = 0; i < REPORT_AFTER_ATTEMPTS; i++) { await flush(); jasmine.clock().tick(3000); }
    await flush();
    expect(statuses).toContain('unavailable');
    expect(toasts.filter((t: string) => t === 'error:Server unavailable').length).toBe(1);
    expect(withUrl.calls.argsFor(0)[1]).toEqual(jasmine.objectContaining({ skipNegotiation: true }));
    expect(withUrl.calls.argsFor(1)[1]).toEqual({ withCredentials: false });
    expect(hubs.length).toBeGreaterThan(REPORT_AFTER_ATTEMPTS);
    connection.dispose();
    const count = hubs.length;
    jasmine.clock().tick(10000);
    expect(hubs.length).toBe(count);
  });
  it('shows a slow-start toast and a connected toast when the server answers late', async () => {
    let release: () => void = () => undefined;
    startResult = () => new Promise<void>((resolve) => { release = resolve; });
    const connection = create();
    jasmine.clock().tick(SLOW_AFTER_MS + 10);
    expect(toasts).toEqual(['info:Looking for the server']);
    release();
    await flush();
    expect(toasts).toContain('success:Server connected');
    connection.dispose();
  });
  it('falls back to starting the run itself when the webhook does not arrive', async () => {
    const connection = create();
    await flush();
    expectWebhook({ OrderId: 'O9' });
    jasmine.clock().tick(FALLBACK_AFTER_MS + 10);
    expect(designer.triggered.length).toBe(1);
    expect((designer.triggered[0] as { payload: { orderId: string } }).payload.orderId).toBe('O9');
    connection.dispose();
    expectWebhook({ OrderId: 'O10' });
    jasmine.clock().tick(FALLBACK_AFTER_MS + 10);
    expect(designer.triggered.length).toBe(1);
  });
  it('returns null from forTemplate when the template has no webhook', () => {
    expect(TemplateWebhookConnection.forTemplate(null, () => null, () => undefined)).toBeNull();
  });
});
