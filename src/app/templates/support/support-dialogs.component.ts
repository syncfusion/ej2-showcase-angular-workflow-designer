import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import { DropDownListModule } from '@syncfusion/ej2-angular-dropdowns';
import { TabModule } from '@syncfusion/ej2-angular-navigations';
import { AppDialogComponent } from '../../components/dialog/app-dialog.component';
import { TextFieldComponent } from '../../components/dialog/text-field.component';
import { backendJson } from '../../services/backend';
import { notify } from '../../services/feedback';
import { expectWebhook, camelCaseKeys } from '../../services/template-webhook';

interface Engineer { id: string; productTeam: string; engineerName: string; email: string; skillLevel?: string; expertise?: string; isAvailable: boolean; }

export const TEAMS: string[] = ['UX', 'Diagram', 'Workflow Designer', 'Core'];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Create Ticket: name, email, product team and query only. The workflow picks the engineer. */
@Component({
  selector: 'app-create-ticket-dialog',
  standalone: true,
  imports: [AppDialogComponent, TextFieldComponent, ButtonModule, DropDownListModule],
  template: `
    <app-dialog title="Create a support ticket" (closed)="onClose()">
      <div class="sc-form">
        <app-text-field label="Name" [value]="name" (valueChange)="name = $event" />
        <app-text-field label="Email" type="email" [value]="email" (valueChange)="email = $event" />
        <div class="sc-field">
          <ejs-dropdownlist [dataSource]="teams" [value]="team" placeholder="Product team" floatLabelType="Always" popupHeight="220px" (change)="team = '' + $event.value"></ejs-dropdownlist>
        </div>
        <app-text-field label="Query" [multiline]="true" [value]="query" (valueChange)="query = $event" />
        @if (error) { <p class="sc-error" role="alert">{{ error }}</p> }
      </div>
      <div footer>
        <button ejs-button content="Cancel" (click)="onClose()"></button>
        <button ejs-button content="Create ticket" [isPrimary]="true" [disabled]="busy" (click)="submit()"></button>
      </div>
    </app-dialog>`
})
export class CreateTicketDialogComponent {
  @Input() onClose: () => void = () => undefined;
  readonly teams = TEAMS;
  name = 'John Doe';
  email = 'john.doe@northwind.test';
  team = 'Diagram';
  query = 'Diagram nodes are not updated correctly after changing the data source dynamically.';
  error = '';
  busy = false;

  submit(): void {
    const request = { customerName: this.name.trim(), email: this.email.trim(), query: this.query.trim(), productTeam: this.team };
    if (!request.customerName || !EMAIL.test(request.email) || !request.query) { this.error = 'Enter a name, a valid email address and the query.'; return; }
    this.busy = true;
    backendJson<{ ticket: { [key: string]: unknown } }>('/api/tickets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
      .then((result) => { const ticket = camelCaseKeys(result.ticket); expectWebhook(ticket); notify('info', 'Ticket submitted', String(ticket['ticketId']) + ' was sent to the workflow for assignment.'); this.onClose(); })
      .catch((e: Error) => { this.error = e.message; notify('error', 'Ticket not submitted', e.message); this.busy = false; });
  }
}

/** View Engineers: read-only, one Syncfusion Tab per product team. */
@Component({
  selector: 'app-view-engineers-dialog',
  standalone: true,
  imports: [AppDialogComponent, ButtonModule, TabModule],
  template: `
    @if (lists) {
      <app-dialog title="Engineers by team" width="640px" (closed)="onClose()">
        <div class="sc-form">
          <p class="sc-note">Availability as the workflow sees it. Assigned engineers are not offered new tickets.</p>
          <div class="team-tabs">
            <ejs-tab [selectedItem]="1">
              <e-tabitems>
                @for (t of teams; track t; let i = $index) {
                  <e-tabitem [header]="{ text: t + ' (' + free(i) + '/' + lists[i].length + ')' }">
                    <ng-template #content>
                      <div class="eng-list">
                        @if (!lists[i].length) { <p class="sc-note">No engineers in this team.</p> }
                        @for (e of lists[i]; track e.id) {
                          <div class="eng-row" [class.is-busy]="!e.isAvailable">
                            <span class="sc-avatar" aria-hidden="true">{{ initials(e.engineerName) }}</span>
                            <span class="eng-text"><b>{{ e.engineerName }}</b><small>{{ detail(e) }}</small></span>
                            <span class="chip" [class.chip-ok]="e.isAvailable" [class.chip-err]="!e.isAvailable">{{ e.isAvailable ? 'Available' : 'Assigned' }}</span>
                          </div>
                        }
                      </div>
                    </ng-template>
                  </e-tabitem>
                }
              </e-tabitems>
            </ejs-tab>
          </div>
        </div>
        <div footer><button ejs-button content="Close" [isPrimary]="true" (click)="onClose()"></button></div>
      </app-dialog>
    }`
})
export class ViewEngineersDialogComponent implements OnInit, OnDestroy {
  @Input() onClose: () => void = () => undefined;
  readonly teams = TEAMS;
  lists: Engineer[][] | null = null;
  private active = true;

  ngOnInit(): void {
    Promise.all(TEAMS.map((t: string) => backendJson<Engineer[]>('/api/engineers?team=' + encodeURIComponent(t))))
      .then((result: Engineer[][]) => { if (this.active) { this.lists = result.map((l: Engineer[] | null) => Array.isArray(l) ? l : []); } })
      .catch((e: Error) => { notify('error', 'Backend unavailable', e.message); if (this.active) { this.onClose(); } });
  }

  ngOnDestroy(): void { this.active = false; }

  free(i: number): number { return (this.lists as Engineer[][])[i].filter((e: Engineer) => e.isAvailable).length; }
  initials(name: string): string { return (name || '').split(' ').filter((part: string) => !!part).map((part: string) => part.charAt(0)).join('').slice(0, 2); }
  detail(e: Engineer): string { return [e.skillLevel, e.expertise].filter((v: string | undefined) => !!v).join(' · '); }
}
