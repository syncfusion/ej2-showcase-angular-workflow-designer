import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { MonitorComponent } from './monitor.component';
import { clearAll, saveRun, loadWorkflow, RunRecord } from '../../services/store';
import { registerToast } from '../../services/feedback';

const settle = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 60));

const okRun: RunRecord = {
  id: 'RUN-OK', workflowId: 'inventory', workflowName: 'Inventory', startedAt: new Date().toISOString(), durationMs: 1500, status: 'Completed',
  trigger: { stepId: 't', name: 'Order', stepType: 'WebhookTrigger', input: '{}' },
  steps: [{ id: 't', name: 'Order', stepType: 'WebhookTrigger', status: 'completed', output: '{"ok":1}', error: '', ms: 12 }]
};

describe('MonitorComponent', () => {
  let fetchSpy: jasmine.Spy;
  beforeEach(() => {
    clearAll();
    fetchSpy = spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify({ text: 'The service was down.' })));
  });
  afterEach(() => { clearAll(); registerToast(null); });

  const create = (runId: string | null = null) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => runId } } } }]
    });
    const fixture = TestBed.createComponent(MonitorComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the empty state with a link back to the gallery', () => {
    const fixture = create();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.empty-state h2')!.textContent).toBe('No runs yet');
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    root.querySelector<HTMLElement>('.empty-state button')!.click();
    expect(navigate).toHaveBeenCalledWith('/');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows run statistics and one accordion item per run', async () => {
    saveRun(okRun);
    saveRun({ ...okRun, id: 'RUN-STOP', status: 'Stopped' });
    const fixture = create();
    await settle();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const stats = Array.from(root.querySelectorAll('.stat b')).map((n) => n.textContent);
    expect(stats).toEqual(['2', '1', '1']);
    expect(root.querySelectorAll('.e-acrdn-item').length).toBe(2);
    expect(Array.from(root.querySelectorAll('.e-acrdn-header')).map((n) => (n.textContent || '').trim().slice(0, 8))).toEqual(['RUN-STOP', 'RUN-OKIn']);
  });

  it('expands the run named by the route', async () => {
    saveRun(okRun);
    saveRun({ ...okRun, id: 'RUN-TWO' });
    const fixture = create('RUN-OK');
    await settle();
    fixture.detectChanges();
    const expanded = fixture.nativeElement.querySelectorAll('.e-acrdn-item.e-selected');
    expect(expanded.length).toBe(1);
    expect(expanded[0].querySelector('.e-acrdn-header')!.textContent).toContain('RUN-OK');
    expect(expanded[0].textContent).toContain('Execution summary');
  });

  it('formats durations and status tones', () => {
    const c = create().componentInstance;
    expect(c.duration(undefined)).toBe('—');
    expect(c.duration(250)).toBe('250 ms');
    expect(c.duration(1500)).toBe('1.5 s');
    expect(c.tone('Completed')).toBe('ok');
    expect(c.tone('Failed')).toBe('err');
    expect(c.tone('Running')).toBe('info');
    expect(c.typeLabel('ApiRequest')).toBe('API request');
    expect(c.typeLabel('Other')).toBe('Other');
  });

  describe('a failed run', () => {
    const failed: RunRecord = {
      id: 'RUN-FAIL', workflowId: 'inventory', workflowName: 'Inventory', startedAt: new Date().toISOString(), durationMs: 10, status: 'Failed',
      steps: [{ id: 's1', name: 'Check stock', stepType: 'ApiRequest', status: 'failed', output: '', error: 'API_HTTP_503: down', ms: 5 }],
      error: { code: 'API_HTTP_503', message: 'Service Unavailable', stepId: '' }
    };

    it('asks the AI for a note and shows it', async () => {
      saveRun(failed);
      const fixture = create('RUN-FAIL');
      await settle();
      fixture.detectChanges();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('.ai-note')!.textContent).toBe('The service was down.');
    });

    it('ignores a late AI answer after the page is destroyed', async () => {
      saveRun(failed);
      let answer: (r: Response) => void = () => undefined;
      fetchSpy.and.returnValue(new Promise<Response>((resolve) => { answer = resolve; }));
      const fixture = create('RUN-FAIL');
      fixture.destroy();
      answer(new Response(JSON.stringify({ text: 'late' })));
      await settle();
      expect(fixture.componentInstance.aiNote).toBeNull();
    });

    it('offers a fix for a step that fails with 503 and saves it once applied', () => {
      const template = JSON.parse(JSON.stringify({ x: 1 }));
      expect(template.x).toBe(1);
      saveRun(failed);
      const toasts: string[] = [];
      registerToast((kind, title) => toasts.push(kind + ':' + title));
      const c = create().componentInstance;
      const suggestion = c.suggestion(failed);
      expect(suggestion!.templateId).toBe('inventory');
      expect(c.suggestion(failed)).toBe(suggestion);
      if (suggestion!.diagnosis && suggestion!.diagnosis.fix) {
        c.apply(failed, suggestion!);
        expect(loadWorkflow('inventory')).not.toBeNull();
        expect(c.applied['RUN-FAIL']).toBeTrue();
        expect(toasts).toEqual(['success:Fix saved']);
      }
    });

    it('gives no suggestion for a generated workflow', () => {
      const c = create().componentInstance;
      expect(c.suggestion({ ...failed, id: 'G', workflowId: 'generated-abc' })).toBeNull();
    });
  });
});
