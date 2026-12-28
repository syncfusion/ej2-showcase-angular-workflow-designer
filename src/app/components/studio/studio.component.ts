import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { WorkflowDesignerComponent, WorkflowDesignerModule } from '@syncfusion/ej2-angular-workflow-designer';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import {
  WorkflowDefinition, WorkflowStep, WorkflowExecutionError, WorkflowSelectionChangedEventArgs,
  WorkflowBeforeStepExecuteEventArgs, WorkflowExecutionCompletedEventArgs
} from '@syncfusion/ej2-workflow-designer';
import { SAMPLE_CONFIG, AI_SERVER_URL } from '../../services/sample-config';
import { findTemplate, TEMPLATES } from '../../templates';
import { LiveTemplate, TemplateAction } from '../../templates/types';
import { RunRecorder } from '../../services/recorder';
import {
  loadWorkflow, saveWorkflow, clearSavedWorkflow, loadDraft, saveDraft, clearDraft, getGeneratedOriginal, setGeneratedOriginal, isGeneratedId, newGeneratedId,
  isScratchId, projectNameTaken, saveProject
} from '../../services/store';
import { stripSensitiveFields } from '../../services/secrets';
import { looksUnreachable, unreachableMessage } from '../../services/backend';
import { notify, confirmDialog } from '../../services/feedback';
import { TemplateWebhookConnection, WebhookStatus } from '../../services/template-webhook';
import { AiAssistOverlay } from '../../services/ai-overlay';
import { NgComponentOutlet } from '@angular/common';

export const PROMPT_SUGGESTIONS: string[] = [
  'When a support ticket arrives, pick the best available engineer with AI and email the customer',
  'Check an order against live stock, then confirm it or tell the customer what is missing',
  'Triage a GitHub issue with AI, file an incident and notify engineering'
];

interface Session {
  template: LiveTemplate;
  /** The exported workflow when it was opened or last saved; the workflow is "modified" when it differs. */
  baseline: string;
}

/** Workflows saved before the AI server was configured have AI steps without a server URL; fill it in when they open. */
export function withAiServer(json: string): string {
  try {
    const definition = JSON.parse(json);
    (definition.workflowSteps || []).forEach((step: { stepType?: string; props?: { serverUrl?: string } }) => {
      if (step.stepType === 'AI') {
        step.props = step.props || {};
        if (!String(step.props.serverUrl || '').trim()) { step.props.serverUrl = AI_SERVER_URL; }
      }
    });
    return JSON.stringify(definition);
  } catch (e) {
    return json;
  }
}

const originalOf = (template: LiveTemplate): string =>
  isGeneratedId(template.id) ? getGeneratedOriginal(template.id) : JSON.stringify(template.workflow());

/**
 * One Workflow Designer exists at a time. The hosting page creates this component per view, so leaving a view destroys
 * the designer (with its AI Assist panel, overlay and listeners).
 * - Home (no template id): a designer with a hidden surface, only so its AI Assist button and panel can be used.
 * - A template: its own designer, with AI Assist disabled.
 * - Create from scratch, or a workflow AI Assist generated: a designer with AI Assist enabled.
 */
@Component({
  selector: 'app-studio',
  standalone: true,
  imports: [WorkflowDesignerModule, ButtonModule, NgComponentOutlet],
  template: `
    <section id="studio" class="studio" aria-label="Workflow designer">
      @if (template) {
        <div id="actionbar" class="actionbar" role="toolbar" aria-label="Workflow actions">
          <button ejs-button content="Template gallery" iconCss="e-icons e-chevron-left" cssClass="e-flat" title="Back to the template gallery" (click)="go('/')"></button>
          <span class="spacer"></span>
          @if (ready && template.actions && template.actions.length) {
            <div class="action-group" role="group" aria-label="Sample data">
              @for (a of template.actions; track a.label) {
                <button ejs-button [content]="a.label" [isPrimary]="!!a.primary" [disabled]="waiting(a)" [attr.title]="waiting(a) ? 'Waiting for the server connection' : null" (click)="runAction(a)"></button>
              }
            </div>
            <span class="action-divider" aria-hidden="true"></span>
          }
          <div class="action-group" role="group" aria-label="Workflow">
            <button ejs-button content="Save Changes" (click)="saveChanges()"></button>
            @if (!isScratch) { <button ejs-button content="Reset Workflow" cssClass="e-flat" (click)="resetWorkflow()"></button> }
          </div>
        </div>
      }
      <div id="designer">
        <div class="designer-surface">
          <ejs-workflowdesigner #designer width="100%" height="100%"
            [executionSettings]="executionSettings" [propertyPanelSettings]="propertyPanelSettings" [stepPaletteSettings]="stepPaletteSettings"
            [getStepDefaults]="getStepDefaults" [stepTemplate]="stepTemplate" [aiAssistSettings]="aiAssistSettings"
            (created)="onCreated()" (selectionChanged)="onSelectionChanged($event)" (beforeStepExecute)="onBeforeStepExecute($event)"
            (executionCompleted)="onExecutionCompleted($event)" (aiAssistCompleted)="onAiGenerated($event)"
            (beforeRequestSend)="handlers.beforeRequestSend && handlers.beforeRequestSend($event)"
            (customStepRequested)="handlers.customStepRequested && handlers.customStepRequested($event)"
            (notificationRequested)="handlers.notificationRequested && handlers.notificationRequested($event)"></ejs-workflowdesigner>
        </div>
      </div>
      @if (openAction && openAction.Dialog) {
        <ng-container *ngComponentOutlet="openAction.Dialog; inputs: { onClose: closeAction }"></ng-container>
      }
    </section>`
})
export class StudioComponent implements OnInit, OnDestroy {
  /** A template id, or null for the home page. */
  @Input() templateId: string | null = null;
  @ViewChild('designer') designer!: WorkflowDesignerComponent;

  template: LiveTemplate | null = null;
  ready = false;
  connection: WebhookStatus = 'none';
  openAction: TemplateAction | null = null;
  isScratch = false;
  handlers: NonNullable<LiveTemplate['handlers']> = {};

  executionSettings: object = {};
  propertyPanelSettings: object = { openOnStepSelection: false };
  stepPaletteSettings: object | undefined;
  getStepDefaults: ((step: WorkflowStep) => WorkflowStep) | undefined;
  stepTemplate: ((args: never) => HTMLElement) | undefined;
  aiAssistSettings: object = {};

  readonly closeAction = (): void => { this.openAction = null; this.cdr.detectChanges(); };

  private session: Session | null = null;
  private selectedStepId = '';
  private webhookConnection: TemplateWebhookConnection | null = null;
  private overlay: AiAssistOverlay | null = null;
  private readonly warn = (e: BeforeUnloadEvent): void => {
    if (this.session && this.designer && this.designer.saveWorkflow() !== this.session.baseline) { e.preventDefault(); }
  };

  constructor(private readonly router: Router, private readonly cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    const template = this.templateId ? findTemplate(this.templateId) || null : null;
    this.template = template;
    this.isScratch = !!template && (template.id === 'scratch' || isScratchId(template.id));
    this.handlers = (template && template.handlers) || {};
    const ai = template ? !!template.aiAssist : true;
    this.executionSettings = { stepDelay: template ? template.stepDelay : 350, aiConnectionMode: 'Server' };
    // Only templates customise the step collection. Home, Create from scratch and generated workflows keep the designer's
    // defaults, so AI Assist sees the full step catalogue exactly as in the stock sample.
    this.stepPaletteSettings = template && TEMPLATES.includes(template)
      ? { customSteps: template.customSteps, visible: true, outputSteps: ['End'] }
      : (template && template.customSteps.length ? { customSteps: template.customSteps } : undefined);
    // With no template set the designer draws its default step card.
    this.getStepDefaults = template && template.getStepDefaults ? template.getStepDefaults : undefined;
    this.stepTemplate = template && template.stepTemplate ? template.stepTemplate((id: string) => id === this.selectedStepId) as (args: never) => HTMLElement : undefined;
    this.aiAssistSettings = { enabled: ai, server: { url: SAMPLE_CONFIG.aiAssistUrl }, promptSuggestions: PROMPT_SUGGESTIONS };
    if (template && template.webhook) {
      this.connection = 'connecting';
      this.webhookConnection = new TemplateWebhookConnection(template.webhook, () => this.designer || null, (status: WebhookStatus) => { this.connection = status; this.cdr.detectChanges(); });
    }
    window.addEventListener('beforeunload', this.warn);
  }

  ngOnDestroy(): void {
    window.removeEventListener('beforeunload', this.warn);
    this.remember();
    // Emptying the canvas first keeps the designer's own teardown from removing nodes out of an already detached diagram.
    if (this.designer) { this.designer.clearWorkflow(); }
    if (this.webhookConnection) { this.webhookConnection.dispose(); this.webhookConnection = null; }
    if (this.overlay) { this.overlay.dispose(); this.overlay = null; }
  }

  go(url: string): void { void this.router.navigateByUrl(url); }

  waiting(a: TemplateAction): boolean { return !!a.needsConnection && this.connection !== 'none' && this.connection !== 'connected'; }

  runAction(a: TemplateAction): void {
    if (a.Dialog) { this.openAction = a; } else if (a.run) { a.run(); }
  }

  /* ---------------------------------------------------------------- designer events */

  onSelectionChanged(args: WorkflowSelectionChangedEventArgs): void {
    const previous = this.selectedStepId;
    const item = args.selectedItem as { stepType?: string; id?: string } | null | undefined;
    this.selectedStepId = item && item.stepType ? String(item.id) : '';
    const template = this.template;
    if (!template || !template.stepTemplate) { return; }
    [previous, this.selectedStepId].filter((id: string, i: number, all: string[]) => id && all.indexOf(id) === i).forEach((id: string) => this.designer.refreshStepTemplate(id));
  }

  onBeforeStepExecute(args: WorkflowBeforeStepExecuteEventArgs): void {
    if (this.template && this.template.guardStep) { this.template.guardStep(args); }
  }

  onExecutionCompleted(args: WorkflowExecutionCompletedEventArgs): void {
    const error = args.result.error;
    if (this.designer && error && error.type === 'Validation') {
      const messages = this.designer.validateWorkflow().messages.filter((m: { severity: string }) => m.severity === 'Error').slice(0, 3).map((m: { message: string }) => m.message);
      notify('warning', 'Fix these before running', messages.join(' ') || error.message);
    }
  }

  /** AI Assist built a workflow on the home page: open it in its own designer, with the gallery hidden. */
  onAiGenerated(args: { workflow: WorkflowDefinition }): void {
    if (this.template) { return; } // AI Assist changed the workflow that is already open
    let exported = this.designer ? this.designer.saveWorkflow() : '';
    if (!exported || !JSON.parse(exported).workflowSteps.length) { exported = JSON.stringify(args.workflow); }
    // Every generation is a new workflow with its own id, so it gets its own card instead of replacing an earlier one.
    const id = newGeneratedId();
    setGeneratedOriginal(id, exported);
    saveDraft(id, { json: exported, baseline: exported });
    this.go('/build/' + id);
  }

  /* ---------------------------------------------------------------- open the workflow once the designer exists */

  async onCreated(): Promise<void> {
    const d = this.designer;
    const template = this.template;
    if (!d) { return; }
    new RunRecorder(d, {
      workflowId: (): string => (template ? template.id : 'generated'),
      workflowName: (): string => {
        try { return String(JSON.parse(d.saveWorkflow()).name || 'Workflow'); } catch (e) { return 'Workflow'; }
      },
      describeError: (step: WorkflowStep, error: WorkflowExecutionError): string => {
        const message = String(error.message || '');
        return template && template.usesBackend && looksUnreachable(message) ? unreachableMessage() : message;
      },
      onStepFailed: (step: WorkflowStep, message: string): void => notify('error', 'Step failed: ' + (step.label || step.id), message),
      onSaved: (): void => undefined
    });
    if (!template) { this.markReady(); return; }
    const draft = loadDraft(template.id);
    const saved = loadWorkflow(template.id);
    if (isGeneratedId(template.id) && !getGeneratedOriginal(template.id)) {
      setGeneratedOriginal(template.id, (draft && draft.baseline) || saved || '');
    }
    let baseline: string | undefined = draft ? draft.baseline : undefined;
    try {
      await d.loadWorkflow(withAiServer(draft ? draft.json : (saved || originalOf(template))));
    } catch (error) {
      clearSavedWorkflow(template.id);
      clearDraft(template.id);
      baseline = undefined;
      notify('warning', 'Opened the original', 'Your saved copy could not be loaded, so the original workflow was opened.');
      await d.loadWorkflow(originalOf(template));
    }
    this.session = { template, baseline: baseline !== undefined ? baseline : d.saveWorkflow() };
    this.markReady();
  }

  private markReady(): void {
    this.ready = true;
    const studio = document.querySelector('.studio') as HTMLElement | null;
    if (this.aiAssistSettings && (this.aiAssistSettings as { enabled: boolean }).enabled && studio && this.designer) {
      const background = [document.querySelector('.app-header'), document.querySelector('.app-main'), document.querySelector('.actionbar')].filter((n: Element | null): n is HTMLElement => !!n);
      this.overlay = new AiAssistOverlay(this.designer.element, studio, background);
    }
    this.cdr.detectChanges();
  }

  /** Remembers unsaved edits in memory when the view is left. The designer is destroyed right after. */
  private remember(): void {
    const left = this.session;
    this.session = null;
    if (!left || !this.designer) { return; }
    try {
      this.designer.stopWorkflow(); // a run never keeps going in the background
      const json = this.designer.saveWorkflow();
      if (isGeneratedId(left.template.id) || json !== left.baseline) { saveDraft(left.template.id, { json, baseline: left.baseline }); } else { clearDraft(left.template.id); }
    } catch (e) { /* the designer is already gone */ }
  }

  /* ---------------------------------------------------------------- action bar */

  saveChanges(): void {
    const s = this.session;
    const d = this.designer;
    if (!s || !d) { return; }
    const json = d.saveWorkflow();
    // The built-in name editor's value is part of the export, so a rename is saved with everything else.
    if (isScratchId(s.template.id)) {
      const name = String(JSON.parse(json).name || '').trim() || 'My workflow';
      if (projectNameTaken(name, s.template.id)) {
        notify('error', 'Project name already exists', 'A project named “' + name + '” already exists. Rename this workflow to a unique name and save again.');
        return;
      }
      saveProject(s.template.id, name);
    }
    const clean = stripSensitiveFields(JSON.parse(json), s.template.sensitiveFields);
    saveWorkflow(s.template.id, JSON.stringify(clean));
    clearDraft(s.template.id);
    s.baseline = json;
    const hasSecrets = Object.keys(s.template.sensitiveFields).length > 0;
    notify('success', 'Changes saved', 'Your changes are saved in this browser.' + (hasSecrets ? ' Tokens and API keys are not saved.' : ' API keys are not saved.'));
  }

  async resetWorkflow(): Promise<void> {
    const s = this.session;
    const d = this.designer;
    if (!s || !d) { return; }
    const modified = d.saveWorkflow() !== s.baseline || !!loadWorkflow(s.template.id);
    if (modified) {
      const confirmed = await confirmDialog('Reset workflow', 'Reset this workflow to its original version? Your unsaved and saved changes will be discarded.', 'Reset workflow');
      if (!confirmed) { return; }
    }
    d.stopWorkflow();
    clearSavedWorkflow(s.template.id);
    clearDraft(s.template.id);
    this.selectedStepId = '';
    await d.loadWorkflow(originalOf(s.template));
    s.baseline = d.saveWorkflow();
    notify('info', 'Workflow reset', 'The workflow is back to its original version.');
  }
}
