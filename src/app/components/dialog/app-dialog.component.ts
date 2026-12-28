import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnDestroy, Output, ViewChild, ViewEncapsulation } from '@angular/core';
import { DialogComponent, DialogModule } from '@syncfusion/ej2-angular-popups';

/**
 * A modal Syncfusion Dialog with a body and a footer. The parent creates it to open it and removes it when `closed` is emitted.
 * Put the body in the element and the footer buttons in an element with the `footer` attribute.
 */
@Component({
  selector: 'app-dialog',
  standalone: true,
  imports: [DialogModule],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <div class="dialog-host">
      <ejs-dialog [header]="title" [isModal]="true" [showCloseIcon]="true" [closeOnEscape]="true" [width]="width"
        [target]="target" cssClass="showcase-dialog" [animationSettings]="animation" (close)="closed.emit()">
        <ng-template #content><ng-content></ng-content></ng-template>
        <ng-template #footerTemplate><ng-content select="[footer]"></ng-content></ng-template>
      </ejs-dialog>
    </div>`
})
export class AppDialogComponent implements OnDestroy {
  @ViewChild(DialogComponent) private dialog?: DialogComponent;
  @Input() title = '';
  @Input() width = '560px';
  @Output() closed = new EventEmitter<void>();
  readonly target: HTMLElement = document.body;
  readonly animation = { effect: 'None' };

  /** A modal dialog moves its container to the target; it must not stay in the page once the dialog is gone. */
  ngOnDestroy(): void {
    const container = this.dialog && this.dialog.element ? this.dialog.element.closest('.e-dlg-container') : null;
    if (container) { container.remove(); }
  }
}
