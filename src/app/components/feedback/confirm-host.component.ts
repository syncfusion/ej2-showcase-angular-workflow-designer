import { Component, OnDestroy, OnInit } from '@angular/core';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import { AppDialogComponent } from '../dialog/app-dialog.component';
import { ConfirmRequest, registerConfirm } from '../../services/feedback';

/** The confirmation dialog behind `confirmDialog(...)`. */
@Component({
  selector: 'app-confirm-host',
  standalone: true,
  imports: [AppDialogComponent, ButtonModule],
  template: `
    @if (request) {
      <app-dialog [title]="request.title" width="440px" (closed)="answer(false)">
        <p class="sc-note">{{ request.message }}</p>
        <div footer>
          <button ejs-button content="Cancel" (click)="answer(false)"></button>
          <button ejs-button [content]="request.confirmLabel" [isPrimary]="true" (click)="answer(true)"></button>
        </div>
      </app-dialog>
    }`
})
export class ConfirmHostComponent implements OnInit, OnDestroy {
  request: ConfirmRequest | null = null;

  ngOnInit(): void { registerConfirm((next: ConfirmRequest) => { this.request = next; }); }
  ngOnDestroy(): void { registerConfirm(null); }

  answer(value: boolean): void {
    const current = this.request;
    this.request = null;
    if (current) { current.resolve(value); }
  }
}
