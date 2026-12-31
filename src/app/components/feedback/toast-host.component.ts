import { Component, OnDestroy, OnInit, ViewChild, ViewEncapsulation } from '@angular/core';
import { ToastComponent, ToastModule } from '@syncfusion/ej2-angular-notifications';
import { escapeHtml, registerToast, ToastKind } from '../../services/feedback';

const TOAST_CLASS: { [kind: string]: string } = { success: 'e-toast-success', error: 'e-toast-danger', info: 'e-toast-info', warning: 'e-toast-warning' };

/** The single Syncfusion Toast of the app (bottom right). Everything else shows messages through `notify`. */
@Component({
  selector: 'app-toast-host',
  standalone: true,
  imports: [ToastModule],
  encapsulation: ViewEncapsulation.None,
  template: `<div class="toast-host"><ejs-toast #toast [position]="position" [timeOut]="5000" [extendedTimeout]="2000"
    [showCloseButton]="true" [newestOnTop]="true" [width]="380" [target]="target"></ejs-toast></div>`
})
export class ToastHostComponent implements OnInit, OnDestroy {
  @ViewChild('toast') toast?: ToastComponent;
  readonly position = { X: 'Right', Y: 'Bottom' };
  readonly target: HTMLElement = document.body;

  ngOnInit(): void {
    registerToast((kind: ToastKind, title: string, content: string) => {
      this.toast?.show({ title: escapeHtml(title), content: escapeHtml(content), cssClass: TOAST_CLASS[kind] });
    });
  }

  ngOnDestroy(): void { registerToast(null); }
}
