import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { ConfirmHostComponent } from './feedback/confirm-host.component';
import { ToastHostComponent } from './feedback/toast-host.component';
import { AppDialogComponent } from './dialog/app-dialog.component';
import { HeaderComponent } from './header/header.component';
import { confirmDialog, notify } from '../services/feedback';

@Component({
  standalone: true,
  imports: [AppDialogComponent],
  template: `@if (open) { <app-dialog title="Demo" (closed)="open = false"><p>body</p><div footer><b>foot</b></div></app-dialog> }`
})
class HostComponent { open = true; }

const settle = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 50));

describe('ConfirmHostComponent', () => {
  let fixture: ComponentFixture<ConfirmHostComponent>;
  beforeEach(async () => { fixture = TestBed.createComponent(ConfirmHostComponent); fixture.detectChanges(); await settle(); });
  afterEach(() => { fixture.destroy(); document.querySelectorAll('.e-dialog, .e-dlg-container').forEach((n: Element) => n.remove()); });

  it('resolves true on confirm and removes the dialog', async () => {
    const answer = confirmDialog('Delete', 'Sure?', 'Delete');
    fixture.detectChanges();
    await settle();
    expect(document.body.textContent).toContain('Sure?');
    fixture.componentInstance.answer(true);
    fixture.detectChanges();
    expect(await answer).toBeTrue();
    await settle();
    expect(document.querySelector('.showcase-dialog')).toBeNull();
  });
  it('resolves false on cancel and ignores a second answer', async () => {
    const answer = confirmDialog('Delete', 'Sure?', 'Delete');
    fixture.componentInstance.answer(false);
    fixture.componentInstance.answer(true);
    expect(await answer).toBeFalse();
  });
  it('unregisters on destroy so confirmDialog resolves false', async () => {
    fixture.destroy();
    expect(await confirmDialog('t', 'm', 'ok')).toBeFalse();
  });
});

describe('ToastHostComponent', () => {
  it('shows a toast from notify and stops after destroy', async () => {
    const fixture = TestBed.createComponent(ToastHostComponent);
    fixture.detectChanges();
    await settle();
    notify('success', 'Saved <b>', 'done');
    fixture.detectChanges();
    const text = document.body.textContent || '';
    expect(text).toContain('Saved');
    expect(document.querySelector('.e-toast-container b')).toBeNull();
    fixture.destroy();
    expect(() => notify('info', 'x', 'y')).not.toThrow();
    document.querySelectorAll('.e-toast-container').forEach((n: Element) => n.remove());
  });
});

describe('AppDialogComponent', () => {
  it('is a modal dialog with the showcase class and a close icon, and closes on the close event', async () => {
    document.querySelectorAll('.e-dlg-container').forEach((n: Element) => n.remove());
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await settle();
    const dialog = document.querySelector('.showcase-dialog') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('.e-dlg-closeicon-btn')).not.toBeNull();
    expect(document.querySelector('.e-dlg-overlay')).not.toBeNull();
    (dialog.querySelector('.e-dlg-closeicon-btn') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open).toBeFalse();
    fixture.destroy();
    expect(document.querySelector('.showcase-dialog')).toBeNull();
  });
  it('defaults to a 560px width', () => {
    expect(new AppDialogComponent().width).toBe('560px');
  });
});

describe('HeaderComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: HostComponent }])] }));

  it('marks Templates current on home and Monitor current under /monitor', async () => {
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(HeaderComponent);
    await router.navigateByUrl('/');
    fixture.detectChanges();
    const links = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('nav a'));
    expect(links()[0].getAttribute('aria-current')).toBe('page');
    expect(links()[1].getAttribute('aria-current')).toBeNull();
    await router.navigateByUrl('/monitor/run-1');
    fixture.detectChanges();
    expect(links()[0].getAttribute('aria-current')).toBeNull();
    expect(links()[1].getAttribute('aria-current')).toBe('page');
    expect(fixture.nativeElement.querySelector('.brand').getAttribute('aria-label')).toBe('Workflow Designer home');
  });
});
