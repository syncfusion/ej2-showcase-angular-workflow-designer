import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { WorkflowDefinition } from '@syncfusion/ej2-workflow-designer';
import { AccordionModule } from '@syncfusion/ej2-angular-navigations';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import { findTemplate } from '../../templates';
import { askAi } from '../../services/recorder';
import { diagnose, Diagnosis } from '../../services/diagnose';
import { loadRuns, loadWorkflow, saveWorkflow, clearDraft, isGeneratedId, RunRecord, RunStep } from '../../services/store';
import { notify } from '../../services/feedback';

const TYPE_LABELS: { [type: string]: string } = {
  ApiRequest: 'API request', AI: 'AI', Notify: 'Notify', Custom: 'Custom', Condition: 'Condition', Switch: 'Switch', Loop: 'Loop', Delay: 'Delay',
  SetVariable: 'Set variable', Filter: 'Filter', Sort: 'Sort', Formatter: 'Formatter', Approve: 'Approval', End: 'End',
  WebhookTrigger: 'Webhook trigger', ManualTrigger: 'Manual trigger', ScheduledTrigger: 'Scheduled trigger', FormInputTrigger: 'Form trigger'
};

/** The fix suggested for a failed run of a real template, and the workflow it applies to. */
interface Suggestion { templateId: string; diagnosis: Diagnosis; definition: WorkflowDefinition; }

/** Monitor: every recorded run, one open at a time. */
@Component({
  selector: 'app-monitor',
  standalone: true,
  imports: [AccordionModule, ButtonModule],
  template: `
    <div class="section">
      <h1 class="page-title">Monitor</h1>
      @if (!runs.length) {
        <div class="empty-state">
          <h2>No runs yet</h2>
          <p>Open a workflow from the gallery and run it to see its executions here.</p>
          <button ejs-button content="Template gallery" [isPrimary]="true" (click)="go('/')"></button>
        </div>
      } @else {
        <div class="stats">
          <div class="stat"><span>Runs</span><b>{{ runs.length }}</b></div>
          <div class="stat"><span>Completed</span><b class="tone-ok">{{ completedCount() }}</b></div>
          <div class="stat"><span>Failed or stopped</span><b class="tone-err">{{ runs.length - completedCount() }}</b></div>
        </div>
        <div class="runs">
          <div class="run-head" aria-hidden="true"><span>Run</span><span>Workflow</span><span>Started</span><span>Duration</span><span>Status</span></div>
          <div class="runs-accordion">
            <ejs-accordion expandMode="Single">
              <e-accordionitems>
                @for (run of runs; track run.id) {
                  <e-accordionitem [expanded]="run.id === runId">
                    <ng-template #header>
                      <div class="run-row">
                        <span class="run-id">{{ run.id }}</span>
                        <span class="run-wf" [title]="run.workflowName">{{ run.workflowName }}</span>
                        <span class="run-when">{{ time(run.startedAt) }}</span>
                        <span class="run-duration">{{ duration(run.durationMs) }}</span>
                        <span class="run-status"><span [class]="'status-chip status-' + tone(run.status)"><span class="status-dot" aria-hidden="true"></span>{{ run.status }}</span></span>
                      </div>
                    </ng-template>
                    <ng-template #content>
                      <div class="run-detail">
                        <section class="detail-section"><h4>Execution summary</h4>
                          <dl class="facts">
                            <div style="display: contents"><dt>Run</dt><dd>{{ run.id }}</dd></div>
                            <div style="display: contents"><dt>Workflow</dt><dd>{{ run.workflowName }}</dd></div>
                            <div style="display: contents"><dt>Status</dt><dd><span [class]="'status-chip status-' + tone(run.status)"><span class="status-dot" aria-hidden="true"></span>{{ run.status }}</span></dd></div>
                            <div style="display: contents"><dt>Started</dt><dd>{{ time(run.startedAt) }}</dd></div>
                            <div style="display: contents"><dt>Completed</dt><dd>{{ time(run.finishedAt) }}</dd></div>
                            <div style="display: contents"><dt>Duration</dt><dd>{{ duration(run.durationMs) }}</dd></div>
                            <div style="display: contents"><dt>Steps run</dt><dd>{{ (run.steps || []).length }}</dd></div>
                          </dl>
                        </section>
                        <section class="detail-section"><h4>Trigger</h4>
                          @if (run.trigger) {
                            <dl class="facts">
                              <div style="display: contents"><dt>Step</dt><dd>{{ run.trigger.name }}</dd></div>
                              <div style="display: contents"><dt>Type</dt><dd>{{ typeLabel(run.trigger.stepType) }}</dd></div>
                            </dl>
                            <pre class="json">{{ run.trigger.input || 'No output' }}</pre>
                          } @else { <p class="muted">No trigger information was recorded.</p> }
                        </section>
                        <section class="detail-section"><h4>Step results</h4>
                          <div class="table-wrap">
                            <table class="step-table">
                              <thead><tr><th scope="col">Step</th><th scope="col">Type</th><th scope="col">Result</th><th scope="col">Time</th><th scope="col">Output</th></tr></thead>
                              <tbody>
                                @for (s of run.steps || []; track $index) {
                                  <tr>
                                    <td><strong>{{ s.name }}</strong></td>
                                    <td>{{ typeLabel(s.stepType) }}</td>
                                    <td><span [class]="'status-chip status-' + (s.status === 'completed' ? 'ok' : 'err')"><span class="status-dot" aria-hidden="true"></span>{{ s.status === 'completed' ? 'Completed' : 'Failed' }}</span></td>
                                    <td>{{ duration(s.ms) }}</td>
                                    <td><pre class="json">{{ s.error || s.output || 'No output' }}</pre></td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          </div>
                        </section>
                        @if (run.error) {
                          <section class="detail-section is-error"><h4>Error details</h4>
                            <dl class="facts">
                              <div style="display: contents"><dt>Code</dt><dd>{{ run.error.code || '—' }}</dd></div>
                              <div style="display: contents"><dt>Step</dt><dd>{{ failedStepName(run) }}</dd></div>
                              <div style="display: contents"><dt>Message</dt><dd>{{ run.error.message }}</dd></div>
                            </dl>
                            @if (suggestion(run); as s) {
                              @if (s.diagnosis.fix; as fix) {
                                <div class="suggest">
                                  <strong>Suggested fix</strong>
                                  <ul>@for (line of fix.description; track line) { <li>{{ line }}</li> }</ul>
                                  <div class="row-actions">
                                    <button ejs-button content="Apply fix" [isPrimary]="true" [disabled]="applied[run.id]" (click)="apply(run, s)"></button>
                                    <button ejs-button content="Open the workflow" (click)="go('/build/' + s.templateId)"></button>
                                  </div>
                                </div>
                              }
                            }
                            @if (aiNote && firstFailed && firstFailed.id === run.id) { <p class="ai-note">{{ aiNote }}</p> }
                          </section>
                        }
                      </div>
                    </ng-template>
                  </e-accordionitem>
                }
              </e-accordionitems>
            </ejs-accordion>
          </div>
        </div>
      }
    </div>`
})
export class MonitorComponent implements OnInit, OnDestroy {
  runs: RunRecord[] = loadRuns();
  runId: string | null = null;
  aiNote: string | null = null;
  applied: { [runId: string]: boolean } = {};
  firstFailed: RunRecord | undefined = this.runs.filter((r: RunRecord) => !!r.error)[0];
  private active = true;
  private readonly suggestions: { [runId: string]: Suggestion | null } = {};

  constructor(private readonly router: Router, route: ActivatedRoute) {
    this.runId = route.snapshot.paramMap.get('runId');
  }

  ngOnInit(): void {
    if (!this.firstFailed) { return; }
    askAi('You explain automation failures to non-technical people in 2 short sentences.', 'Explain this failure: ' + JSON.stringify(this.firstFailed.error))
      .then((text: string | null) => { if (this.active) { this.aiNote = text; } });
  }

  ngOnDestroy(): void { this.active = false; }

  go(url: string): void { void this.router.navigateByUrl(url); }
  completedCount(): number { return this.runs.filter((r: RunRecord) => r.status === 'Completed').length; }
  time(iso?: string): string { return iso ? new Date(iso).toLocaleString() : '—'; }
  duration(ms?: number): string { return ms === undefined || ms === null ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s'; }
  tone(status: string): string { return status === 'Completed' ? 'ok' : status === 'Failed' ? 'err' : status === 'Running' ? 'info' : 'muted'; }
  typeLabel(type: string): string { return TYPE_LABELS[type] || type; }

  failedStepName(run: RunRecord): string {
    const error = run.error as { stepId?: string };
    const step = (run.steps || []).filter((s: RunStep) => s.id === error.stepId)[0];
    return step ? step.name : (error.stepId || '—');
  }

  /** Computed once per run: the template's saved (or original) workflow, and what is wrong with it. */
  suggestion(run: RunRecord): Suggestion | null {
    if (run.id in this.suggestions) { return this.suggestions[run.id]; }
    const template = findTemplate(run.workflowId);
    const real = template && !isGeneratedId(template.id) && template.id.indexOf('scratch-') !== 0 ? template : null;
    let result: Suggestion | null = null;
    if (real) {
      const saved = loadWorkflow(real.id);
      const definition: WorkflowDefinition = saved ? JSON.parse(saved) as WorkflowDefinition : real.workflow();
      result = { templateId: real.id, diagnosis: diagnose(run, definition), definition };
    }
    this.suggestions[run.id] = result;
    return result;
  }

  apply(run: RunRecord, s: Suggestion): void {
    const fix = s.diagnosis.fix;
    if (!fix) { return; }
    saveWorkflow(s.templateId, JSON.stringify(fix.apply(s.definition)));
    clearDraft(s.templateId);
    this.applied[run.id] = true;
    notify('success', 'Fix saved', 'The fix is saved to this workflow. Open it and run again.');
  }
}
