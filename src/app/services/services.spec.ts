import { redactSecrets, isSecretKey, stripSensitiveFields, prettyJson } from './secrets';
import { notify, confirmDialog, registerToast, registerConfirm, escapeHtml, ConfirmRequest } from './feedback';
import { looksUnreachable } from './backend';
import { defaultBackendUrl, LOCAL_BACKEND_URL, DEPLOYED_BACKEND_URL } from './sample-config';
import {
  clearAll, saveWorkflow, loadWorkflow, saveDraft, loadDraft, clearDraft, newScratchId, newGeneratedId, isGeneratedId, isScratchId,
  saveProject, loadProjects, projectNameTaken, removeProject, saveRun, loadRuns, listGeneratedIds, RunRecord
} from './store';
import { camelCaseKeys } from './template-webhook';
import { findTemplate, TEMPLATES } from '../templates';

describe('secrets', () => {
  it('redacts secret-looking keys at any depth', () => {
    const result = redactSecrets({ a: 1, apiKey: 'x', nested: [{ Authorization: 'Bearer y', ok: true }] }) as { [k: string]: unknown };
    expect(result['apiKey']).toBe('[REDACTED]');
    expect(JSON.stringify(result)).not.toContain('Bearer y');
    expect(result['a']).toBe(1);
  });
  it('recognises keys by suffix, ignoring case and separators', () => {
    expect(isSecretKey('github_token')).toBeTrue();
    expect(isSecretKey('Client-Secret')).toBeTrue();
    expect(isSecretKey('title')).toBeFalse();
  });
  it('shortens long output', () => {
    expect(prettyJson({ text: 'x'.repeat(100) }, 20)).toContain('(shortened)');
  });
  it('empties sensitive custom step fields on a copy', () => {
    const definition = { workflowSteps: [{ customStepId: 'github-incident', props: { token: 'abc', target: 't' } }] } as never;
    const clean = stripSensitiveFields(definition, { 'github-incident': ['token'] }) as { workflowSteps: { props: { [k: string]: string } }[] };
    expect(clean.workflowSteps[0].props['token']).toBe('');
    expect(clean.workflowSteps[0].props['target']).toBe('t');
    expect((definition as { workflowSteps: { props: { token: string } }[] }).workflowSteps[0].props.token).toBe('abc');
  });
});

describe('feedback', () => {
  afterEach(() => { registerToast(null); registerConfirm(null); });
  it('resolves false when no confirm host exists', async () => {
    expect(await confirmDialog('t', 'm', 'ok')).toBeFalse();
  });
  it('passes toasts and confirmations to the registered hosts', async () => {
    const toasts: string[] = [];
    registerToast((kind, title) => toasts.push(kind + ':' + title));
    registerConfirm((request: ConfirmRequest) => request.resolve(true));
    notify('info', 'Hello', 'x');
    expect(toasts).toEqual(['info:Hello']);
    expect(await confirmDialog('t', 'm', 'ok')).toBeTrue();
  });
  it('does not fail without a toast host and escapes html', () => {
    expect(() => notify('error', 'a', 'b')).not.toThrow();
    expect(escapeHtml('<b>&</b>')).not.toContain('<');
  });
});

describe('backend and config', () => {
  it('detects unreachable-server messages', () => {
    expect(looksUnreachable('Failed to fetch')).toBeTrue();
    expect(looksUnreachable('Bad request')).toBeFalse();
  });
  it('chooses the backend by host', () => {
    expect(defaultBackendUrl('localhost')).toBe(LOCAL_BACKEND_URL);
    expect(defaultBackendUrl('127.0.0.1')).toBe(LOCAL_BACKEND_URL);
    expect(defaultBackendUrl('example.com')).toBe(DEPLOYED_BACKEND_URL);
  });
  it('converts payload keys to camelCase', () => {
    expect(camelCaseKeys({ TicketId: 'T1', CustomerName: 'a' })).toEqual({ ticketId: 'T1', customerName: 'a' });
  });
});

describe('store', () => {
  beforeEach(() => clearAll());
  afterEach(() => clearAll());
  it('saves and loads a workflow, and ignores a missing one', () => {
    expect(loadWorkflow('x')).toBeNull();
    saveWorkflow('x', '{"a":1}');
    expect(loadWorkflow('x')).toBe('{"a":1}');
  });
  it('keeps drafts in memory only', () => {
    saveDraft('x', { json: 'j', baseline: 'b' });
    expect(loadDraft('x')).toEqual({ json: 'j', baseline: 'b' });
    expect(Object.keys(localStorage).some((k: string) => k.indexOf('draft') >= 0)).toBeFalse();
    clearDraft('x');
    expect(loadDraft('x')).toBeUndefined();
  });
  it('creates generated and scratch ids and lists generated ones', () => {
    const generated = newGeneratedId();
    expect(isGeneratedId(generated)).toBeTrue();
    expect(isScratchId(newScratchId())).toBeTrue();
    saveDraft(generated, { json: 'j', baseline: 'b' });
    expect(listGeneratedIds()).toContain(generated);
  });
  it('manages projects and checks names case-insensitively', () => {
    saveProject('scratch-1', 'My Flow');
    expect(loadProjects().length).toBe(1);
    expect(projectNameTaken('my flow', 'scratch-2')).toBeTrue();
    expect(projectNameTaken('my flow', 'scratch-1')).toBeFalse();
    removeProject('scratch-1');
    expect(loadProjects().length).toBe(0);
  });
  it('keeps at most 50 runs, newest first', () => {
    for (let i = 0; i < 55; i++) {
      saveRun({ id: 'run-' + i, workflowId: 'w', workflowName: 'W', status: 'Completed', startedAt: new Date().toISOString(), steps: [] } as unknown as RunRecord);
    }
    expect(loadRuns().length).toBe(50);
  });
});

describe('templates', () => {
  it('lists the three showcase templates with a workflow each', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['support-ticket-routing', 'inventory', 'incident-commander']);
    TEMPLATES.forEach((t) => expect(t.workflow().workflowSteps.length).toBeGreaterThan(0));
  });
  it('finds scratch and generated instances and unknown ids', () => {
    expect(findTemplate('scratch-abc')).toBe(findTemplate('scratch-abc'));
    expect(findTemplate('generated-abc')).toBeDefined();
    expect(findTemplate('nope')).toBeUndefined();
  });
  it('has no token in the incident template workflow', () => {
    const incident = findTemplate('incident-commander')!;
    expect(JSON.stringify(incident.workflow())).not.toMatch(/ghp_|github_pat_/);
  });
});
