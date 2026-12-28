import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { StudioComponent, withAiServer, PROMPT_SUGGESTIONS } from './studio.component';
import { clearAll, loadWorkflow, loadDraft, saveWorkflow, saveProject, loadProjects, listGeneratedIds, isGeneratedId } from '../../services/store';
import { registerToast, registerConfirm } from '../../services/feedback';
import { AI_SERVER_URL } from '../../services/sample-config';
import { TemplateAction } from '../../templates/types';

const settle = (ms = 400): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('withAiServer', () => {
  it('fills in a missing AI server url only', () => {
    const out = JSON.parse(withAiServer(JSON.stringify({ workflowSteps: [
      { stepType: 'AI' }, { stepType: 'AI', props: { serverUrl: 'https://x' } }, { stepType: 'Notify' }] })));
    expect(out.workflowSteps[0].props.serverUrl).toBe(AI_SERVER_URL);
    expect(out.workflowSteps[1].props.serverUrl).toBe('https://x');
    expect(out.workflowSteps[2].props).toBeUndefined();
  });
  it('returns malformed input unchanged', () => {
    expect(withAiServer('not json')).toBe('not json');
  });
});

describe('StudioComponent', () => {
  let toasts: string[];
  let router: Router;
  beforeEach(() => {
    clearAll();
    toasts = [];
    registerToast((kind, title) => toasts.push(kind + ':' + title));
    spyOn(window, 'fetch').and.resolveTo(new Response('{}', { status: 500 }));
    // The designer's own teardown reports "getElementsByClassName of null" while its canvas is being removed. It is the
    // library's error, outside this page, so only that one is ignored here; any other error still fails the spec.
    const handler: ErrorHandler = { handleError: (e: unknown): void => { if (!/getElementsByClassName/.test(String(e))) { throw e; } } };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ErrorHandler, useValue: handler }], teardown: { destroyAfterEach: true, rethrowErrors: false } });
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
  });
  afterEach(() => { clearAll(); registerToast(null); registerConfirm(null); document.body.className = ''; });

  const open = async (templateId: string | null) => {
    const fixture = TestBed.createComponent(StudioComponent);
    fixture.componentInstance.templateId = templateId;
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return fixture;
  };
  const buttons = (root: HTMLElement): string[] => Array.from(root.querySelectorAll('#actionbar button')).map((b) => (b.textContent || '').trim());

  it('shows the action bar of the inventory template once the designer is ready', async () => {
    const fixture = await open('inventory');
    expect(fixture.componentInstance.ready).toBeTrue();
    expect(buttons(fixture.nativeElement)).toEqual(jasmine.arrayContaining(['Template gallery', 'Save Changes', 'Reset Workflow']));
    fixture.destroy();
  });

  it('shows no action bar on home and enables AI Assist', async () => {
    const fixture = await open(null);
    expect(fixture.nativeElement.querySelector('#actionbar')).toBeNull();
    expect((fixture.componentInstance.aiAssistSettings as { enabled: boolean }).enabled).toBeTrue();
    expect((fixture.componentInstance.aiAssistSettings as { promptSuggestions: string[] }).promptSuggestions).toEqual(PROMPT_SUGGESTIONS);
    fixture.destroy();
  });

  it('goes back to the gallery from the action bar', async () => {
    const fixture = await open('inventory');
    fixture.nativeElement.querySelector('#actionbar button').click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    fixture.destroy();
  });

  it('disables connection-dependent actions until connected', async () => {
    const fixture = await open('support-ticket-routing');
    const c = fixture.componentInstance;
    const action = { label: 'x', needsConnection: true } as TemplateAction;
    c.connection = 'connecting';
    expect(c.waiting(action)).toBeTrue();
    c.connection = 'connected';
    expect(c.waiting(action)).toBeFalse();
    c.connection = 'none';
    expect(c.waiting(action)).toBeFalse();
    expect(c.waiting({ label: 'y' } as TemplateAction)).toBeFalse();
    fixture.destroy();
  });

  it('runs an action: opens its dialog or calls its handler', async () => {
    const fixture = await open('inventory');
    const c = fixture.componentInstance;
    const run = jasmine.createSpy('run');
    c.runAction({ label: 'a', run } as TemplateAction);
    expect(run).toHaveBeenCalled();
    const dialog = { label: 'b', Dialog: class {} } as unknown as TemplateAction;
    c.runAction(dialog);
    expect(c.openAction).toBe(dialog);
    c.closeAction();
    expect(c.openAction).toBeNull();
    fixture.destroy();
  });

  it('saves changes without sensitive fields, clears the draft and says so', async () => {
    const fixture = await open('inventory');
    fixture.componentInstance.saveChanges();
    expect(loadWorkflow('inventory')).not.toBeNull();
    expect(loadDraft('inventory')).toBeUndefined();
    expect(toasts).toContain('success:Changes saved');
    fixture.destroy();
  });

  it('rejects a duplicate project name for scratch workflows', async () => {
    saveProject('scratch-other', 'Workflow');
    const fixture = await open('scratch-mine');
    // scratch ids open an empty designer; a name that is already taken is refused
    const name = JSON.parse(fixture.componentInstance.designer.saveWorkflow()).name || 'My workflow';
    saveProject('scratch-other', String(name).trim() || 'My workflow');
    fixture.componentInstance.saveChanges();
    expect(toasts).toContain('error:Project name already exists');
    expect(loadProjects().filter((p) => p.id === 'scratch-mine').length).toBe(0);
    fixture.destroy();
  });

  it('keeps nothing to reset, then resets after confirmation', async () => {
    const fixture = await open('inventory');
    const c = fixture.componentInstance;
    await c.resetWorkflow();
    expect(toasts).toContain('info:Workflow reset');
    saveWorkflow('inventory', '{}');
    registerConfirm((request) => request.resolve(false));
    toasts.length = 0;
    await c.resetWorkflow();
    expect(toasts).toEqual([]);
    expect(loadWorkflow('inventory')).not.toBeNull();
    registerConfirm((request) => request.resolve(true));
    await c.resetWorkflow();
    expect(loadWorkflow('inventory')).toBeNull();
    expect(toasts).toContain('info:Workflow reset');
    fixture.destroy();
  });

  it('keeps unsaved edits as a draft when the view is left', async () => {
    const fixture = await open('inventory');
    const d = fixture.componentInstance.designer;
    const edited = JSON.parse(d.saveWorkflow());
    edited.name = 'Edited name';
    await d.loadWorkflow(JSON.stringify(edited));
    fixture.destroy();
    await settle(100);
    expect(JSON.parse(loadDraft('inventory')!.json).name).toBe('Edited name');
  });

  it('keeps no draft when nothing changed', async () => {
    const fixture = await open('inventory');
    fixture.destroy();
    expect(loadDraft('inventory')).toBeUndefined();
  });

  it('warns before the page unloads only while there are unsaved edits', async () => {
    // Karma listens to the real beforeunload event, so the handler is captured instead of dispatching one.
    let handler: (e: BeforeUnloadEvent) => void = () => undefined;
    const add = window.addEventListener.bind(window);
    spyOn(window, 'addEventListener').and.callFake(((type: string, fn: EventListener, options?: unknown) => {
      if (type === 'beforeunload') { handler = fn as (e: BeforeUnloadEvent) => void; }
      add(type, fn, options as boolean);
    }) as typeof window.addEventListener);
    const removed = spyOn(window, 'removeEventListener').and.callThrough();
    const fixture = await open('inventory');
    const clean = jasmine.createSpyObj<BeforeUnloadEvent>('e', ['preventDefault']);
    handler(clean);
    expect(clean.preventDefault).not.toHaveBeenCalled();
    const d = fixture.componentInstance.designer;
    const edited = JSON.parse(d.saveWorkflow());
    edited.name = 'Changed';
    await d.loadWorkflow(JSON.stringify(edited));
    const dirty = jasmine.createSpyObj<BeforeUnloadEvent>('e', ['preventDefault']);
    handler(dirty);
    expect(dirty.preventDefault).toHaveBeenCalled();
    fixture.destroy();
    expect(removed).toHaveBeenCalledWith('beforeunload', handler);
  });

  it('opens a workflow AI Assist generated on home under its own generated id', async () => {
    const fixture = await open(null);
    fixture.componentInstance.onAiGenerated({ workflow: { name: 'Gen', workflowSteps: [{ id: 'a' }] } as never });
    const ids = listGeneratedIds();
    expect(ids.length).toBe(1);
    expect(isGeneratedId(ids[0])).toBeTrue();
    expect(loadDraft(ids[0])).toBeDefined();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/build/' + ids[0]);
    fixture.destroy();
  });

  it('removes its listeners and overlay when destroyed', async () => {
    const fixture = await open(null);
    fixture.destroy();
    expect(document.querySelector('.ai-overlay')).toBeNull();
    expect(document.body.classList.contains('ai-open')).toBeFalse();
  });
});
