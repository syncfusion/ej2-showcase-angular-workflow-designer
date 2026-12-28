import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { GalleryComponent } from './gallery.component';
import { ConfirmHostComponent } from '../feedback/confirm-host.component';
import { clearAll, saveWorkflow, saveProject, loadProjects, saveDraft, loadDraft, newGeneratedId } from '../../services/store';
import { registerConfirm } from '../../services/feedback';
import { TEMPLATES } from '../../templates';

describe('GalleryComponent', () => {
  beforeEach(() => {
    clearAll();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => { clearAll(); registerConfirm(null); });

  const create = () => {
    const fixture = TestBed.createComponent(GalleryComponent);
    fixture.detectChanges();
    return fixture;
  };
  const titles = (root: HTMLElement): string[] => Array.from(root.querySelectorAll('.gallery-card .card-title')).map((n) => n.textContent || '');

  it('lists every template plus the create-from-scratch card', () => {
    const root: HTMLElement = create().nativeElement;
    TEMPLATES.forEach((t) => expect(titles(root)).toContain(t.title));
    expect(titles(root)).toContain('Create from scratch');
  });

  it('filters by search and shows the empty message', () => {
    const fixture = create();
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector('input[type=search]') as HTMLInputElement;
    input.value = 'zzzz-nothing';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('.gallery-empty')!.textContent).toContain('zzzz-nothing');
    input.value = TEMPLATES[0].title.toLowerCase();
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('.gallery-empty')).toBeNull();
    expect(titles(root)).toContain(TEMPLATES[0].title);
  });

  it('opens a template and scratch through the build route', () => {
    const fixture = create();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture.componentInstance.open('inventory');
    expect(navigate).toHaveBeenCalledWith(['/build', 'inventory']);
  });

  it('shows saved projects and deletes one only after confirmation', async () => {
    saveProject('scratch-1', 'My Flow');
    saveWorkflow('scratch-1', '{}');
    const fixture = create();
    const root: HTMLElement = fixture.nativeElement;
    expect(titles(root)).toContain('My Flow');
    registerConfirm((r) => r.resolve(false));
    (root.querySelector('.card-delete') as HTMLElement).click();
    await fixture.whenStable();
    expect(loadProjects().length).toBe(1);
    registerConfirm((r) => r.resolve(true));
    (root.querySelector('.card-delete') as HTMLElement).click();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();
    expect(loadProjects().length).toBe(0);
    expect(titles(root)).not.toContain('My Flow');
  });

  it('lists a generated workflow and deletes its draft', async () => {
    const id = newGeneratedId();
    saveDraft(id, { json: '{}', baseline: '{}' });
    const fixture = create();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.gallery-card--generated')).not.toBeNull();
    registerConfirm((r) => r.resolve(true));
    (root.querySelector('.gallery-card--generated .card-delete') as HTMLElement).click();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(loadDraft(id)).toBeUndefined();
  });
});

describe('ConfirmHost registration', () => {
  it('is a component class', () => { expect(ConfirmHostComponent).toBeDefined(); });
});
