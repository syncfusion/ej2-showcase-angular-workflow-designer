import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './components/header/header.component';
import { ToastHostComponent } from './components/feedback/toast-host.component';
import { ConfirmHostComponent } from './components/feedback/confirm-host.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, ToastHostComponent, ConfirmHostComponent],
  template: `<app-header /><router-outlet /><app-toast-host /><app-confirm-host />`
})
export class AppComponent {}
