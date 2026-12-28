import { Component } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import { TEMPLATES } from '../../templates';
import { LiveTemplate } from '../../templates/types';
import { loadDraft, loadWorkflow, loadProjects, removeProject, removeGeneratedWorkflow, listGeneratedIds, isGeneratedId, Project } from '../../services/store';
import { confirmDialog } from '../../services/feedback';
import { TemplateIconComponent } from './template-icon.component';
import { HeroWorkflowComponent } from './hero-workflow.component';

interface Card { id: string; icon?: string; title: string; description?: string; badge?: string; meta?: string; action: string; onDelete?: () => void; }

/** The home page: the ready-made templates, and the user's own workflows. */
@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [NgTemplateOutlet, ButtonModule, TemplateIconComponent, HeroWorkflowComponent],
  template: `
    <div class="home-page">
      <app-hero-workflow />
      <div class="home">
        <section class="gallery" aria-labelledby="gallery-title">
          <div class="gallery-head">
            <h2 id="gallery-title">Templates</h2>
            <p class="gallery-sub">Start with a prebuilt workflow and adapt it to your process.</p>
          </div>
          <div class="gallery-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
            <input type="search" [value]="query" (input)="query = $any($event.target).value" placeholder="Search templates..." aria-label="Search templates" />
          </div>
          <div class="gallery-grid">
            @for (card of templateCards(); track card.id) { <ng-container *ngTemplateOutlet="cardTpl; context: { $implicit: card }" /> }
            @if (templateCards().length === 0) { <p class="gallery-empty" role="status">No templates match “{{ query }}”.</p> }
          </div>
        </section>
        <section class="gallery" aria-labelledby="own-title">
          <div class="gallery-head">
            <h2 id="own-title">Your workflows</h2>
            <p class="gallery-sub">Create a new workflow or continue working on a saved one.</p>
          </div>
          <div class="gallery-grid">
            <article class="gallery-card gallery-card--blank">
              <div class="card-top"><span class="card-icon card-icon--blank" aria-hidden="true"><app-template-icon id="blank" /></span></div>
              <h3 class="card-title">Create from scratch</h3>
              <p class="card-text">Build a workflow on an empty canvas.</p>
              <div class="card-actions"><button ejs-button [isPrimary]="true" content="Create" iconCss="e-icons e-plus" aria-label="Create workflow from scratch" (click)="open('scratch')"></button></div>
            </article>
            @for (card of ownCards; track card.id) { <ng-container *ngTemplateOutlet="cardTpl; context: { $implicit: card }" /> }
          </div>
        </section>
      </div>
    </div>
    <ng-template #cardTpl let-card>
      <article class="gallery-card" [class.gallery-card--generated]="isGenerated(card.id)">
        @if (card.onDelete) {
          <button type="button" class="card-delete e-btn e-flat e-small" [title]="'Delete ' + card.title" [attr.aria-label]="'Delete ' + card.title" (click)="card.onDelete()"><span class="e-icons e-trash" aria-hidden="true"></span></button>
        }
        <div class="card-top">
          <span [class]="'card-icon card-icon--' + (card.icon || card.id)" aria-hidden="true"><app-template-icon [id]="card.icon || card.id" /></span>
          @if (card.badge) { <span class="card-badge" [class.card-badge--ai]="card.badge === 'AI-powered'">{{ card.badge }}</span> }
        </div>
        <h3 class="card-title">{{ card.title }}</h3>
        @if (card.description) { <p class="card-text">{{ card.description }}</p> }
        @if (card.meta) { <p class="card-meta">{{ card.meta }}</p> }
        <div class="card-actions"><button ejs-button [isPrimary]="true" [content]="card.action" [attr.aria-label]="card.action + ': ' + card.title" (click)="open(card.id)"></button></div>
      </article>
    </ng-template>`
})
export class GalleryComponent {
  query = '';
  ownCards: Card[] = this.buildOwnCards();

  constructor(private readonly router: Router) {}

  isGenerated = isGeneratedId;
  open(id: string): void { this.router.navigate(['/build', id]); }

  templateCards(): Card[] {
    const q = this.query.trim().toLowerCase();
    return TEMPLATES.filter((t: LiveTemplate) => !q || (t.title + ' ' + t.fix + ' ' + t.tags.join(' ')).toLowerCase().indexOf(q) >= 0)
      .map((t: LiveTemplate) => ({ id: t.id, title: t.title, description: t.fix, badge: t.tags.indexOf('AI') >= 0 ? 'AI-powered' : t.team, action: 'Open template' }));
  }

  private buildOwnCards(): Card[] {
    const projects = loadProjects().filter((p: Project) => !!loadWorkflow(p.id))
      .map((p: Project): Card => ({ id: p.id, icon: 'project', title: p.name, meta: 'Edited recently', action: 'Open', onDelete: () => { void this.remove(p); } }));
    const generated = listGeneratedIds().filter((id: string) => !!(loadDraft(id) || loadWorkflow(id)))
      .map((id: string): Card => {
        const name = this.generatedName(id);
        return { id, icon: 'generated', title: name, meta: 'Edited recently', action: 'Open', onDelete: () => { void this.removeGenerated(id, name); } };
      });
    return projects.concat(generated);
  }

  private generatedName(id: string): string {
    const draft = loadDraft(id);
    const json = draft ? draft.json : loadWorkflow(id);
    try {
      const name = JSON.parse(json || '{}').name;
      return typeof name === 'string' && name.trim() ? name.trim() : 'Generated workflow';
    } catch (e) {
      return 'Generated workflow';
    }
  }

  private async remove(p: Project): Promise<void> {
    if (await confirmDialog('Delete workflow', 'Delete “' + p.name + '”? This cannot be undone.', 'Delete')) { removeProject(p.id); this.ownCards = this.buildOwnCards(); }
  }

  private async removeGenerated(id: string, name: string): Promise<void> {
    if (await confirmDialog('Delete workflow', 'Delete “' + name + '”? This cannot be undone.', 'Delete')) { removeGeneratedWorkflow(id); this.ownCards = this.buildOwnCards(); }
  }
}
