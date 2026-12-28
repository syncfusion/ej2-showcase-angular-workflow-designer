import { Component } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <header class="app-header">
      <a class="brand" routerLink="/" aria-label="Workflow Designer home">
        <span class="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="6" height="5" rx="1" /><rect x="15" y="15" width="6" height="5" rx="1" /><path d="M9 6.5h4a2 2 0 0 1 2 2v6.5" /></svg>
        </span>
        <span class="brand-name">Workflow Designer</span>
      </a>
      <span class="spacer"></span>
      <nav class="app-nav" aria-label="Main">
        <a routerLink="/" [attr.aria-current]="monitor ? null : 'page'">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>Templates
        </a>
        <a routerLink="/monitor" [attr.aria-current]="monitor ? 'page' : null">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l2.5-6 5 12 2.5-6H21" /></svg>Monitor
        </a>
      </nav>
    </header>`
})
export class HeaderComponent {
  constructor(private readonly router: Router) {}
  get monitor(): boolean { return this.router.url.indexOf('/monitor') === 0; }
}
