import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router, Routes } from '@angular/router';
import { GalleryComponent } from './components/home/gallery.component';
import { StudioComponent } from './components/studio/studio.component';
import { MonitorComponent } from './components/monitor/monitor.component';
import { findTemplate } from './templates';
import { isGeneratedId, loadDraft, loadWorkflow, newScratchId } from './services/store';

type Mode = 'home' | 'build' | 'monitor';

/** The page mode is a body class; the styles use it to show the gallery, the designer or the monitor. */
function setMode(mode: Mode): void {
  document.body.classList.remove('mode-home', 'mode-build', 'mode-monitor');
  document.body.classList.add('mode-' + mode);
}

/** Home keeps a designer with a hidden surface, only for AI Assist. A new page is created on every visit. */
@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [GalleryComponent, StudioComponent],
  template: `<main id="app" class="app-main" tabindex="-1"><app-gallery /></main><app-studio [templateId]="null" />`
})
export class HomePageComponent implements OnDestroy {
  constructor() { setMode('home'); }
  ngOnDestroy(): void { document.body.classList.remove('mode-home'); }
}

/** A workflow view. An unknown template, or a generated workflow that does not exist, goes back home. */
@Component({
  selector: 'app-build-page',
  standalone: true,
  imports: [StudioComponent],
  template: `@for (id of ids; track id) { <app-studio [templateId]="id" /> }`
})
export class BuildPageComponent implements OnDestroy {
  ids: string[] = [];

  constructor(route: ActivatedRoute, private readonly router: Router) {
    route.paramMap.subscribe((params) => {
      const templateId = params.get('templateId');
      // "Create from scratch" always opens a fresh project instance.
      if (templateId === 'scratch') { void this.router.navigateByUrl('/build/' + newScratchId(), { replaceUrl: true }); return; }
      const template = templateId ? findTemplate(templateId) : undefined;
      const missingGenerated = !!templateId && isGeneratedId(templateId) && !(loadDraft(templateId) || loadWorkflow(templateId));
      if (!template || missingGenerated) { void this.router.navigateByUrl('/', { replaceUrl: true }); return; }
      setMode('build');
      // The id is the track key, so a different template destroys the previous designer and creates the next.
      this.ids = [template.id];
    });
  }

  ngOnDestroy(): void { document.body.classList.remove('mode-build'); }
}

@Component({
  selector: 'app-monitor-page',
  standalone: true,
  imports: [MonitorComponent],
  template: `<main id="app" class="app-main" tabindex="-1"><app-monitor /></main>`
})
export class MonitorPageComponent implements OnDestroy {
  constructor() { setMode('monitor'); }
  ngOnDestroy(): void { document.body.classList.remove('mode-monitor'); }
}

export const routes: Routes = [
  { path: '', component: HomePageComponent },
  { path: 'build/:templateId', component: BuildPageComponent },
  { path: 'monitor', component: MonitorPageComponent },
  { path: 'monitor/:runId', component: MonitorPageComponent },
  { path: '**', redirectTo: '' }
];
