import { incidentTemplate } from '../templates/incident/incident';
import { stripSensitiveFields, redactSecrets, prettyJson } from './secrets';
import { clearAll, loadDraft, loadProjects, loadRuns, loadWorkflow, saveWorkflow, listGeneratedIds } from './store';

const TOKEN = 'ghp_SECRET_TOKEN_VALUE';

describe('Security and data', () => {
  beforeEach(() => clearAll());
  afterEach(() => { clearAll(); window.localStorage.clear(); });

  it('never writes a typed GitHub token to storage when a workflow is saved', () => {
    const workflow = incidentTemplate.workflow();
    workflow.workflowSteps!.forEach((s) => { if (s.id === 'publish') { (s.props as { token: string }).token = TOKEN; } });
    const stripped = stripSensitiveFields(workflow, incidentTemplate.sensitiveFields);
    saveWorkflow('incident-commander', JSON.stringify(stripped));
    const everything = Object.keys(window.localStorage).map((k) => window.localStorage.getItem(k)).join('|');
    expect(everything).not.toContain(TOKEN);
    expect(loadWorkflow('incident-commander')).not.toContain(TOKEN);
  });

  it('leaves the workflow it was given untouched while stripping a copy', () => {
    const workflow = incidentTemplate.workflow();
    workflow.workflowSteps!.forEach((s) => { if (s.id === 'publish') { (s.props as { token: string }).token = TOKEN; } });
    stripSensitiveFields(workflow, incidentTemplate.sensitiveFields);
    expect(JSON.stringify(workflow)).toContain(TOKEN);
  });

  it('redacts secret-named properties wherever they are nested, for logs and displays', () => {
    const value = { a: { token: TOKEN, list: [{ apiKey: TOKEN, Authorization: TOKEN, password: TOKEN, ok: 'visible' }] }, client_secret: TOKEN };
    expect(JSON.stringify(redactSecrets(value))).not.toContain(TOKEN);
    expect(prettyJson(value)).not.toContain(TOKEN);
    expect(prettyJson(value)).toContain('visible');
  });

  it('ignores malformed or wrongly shaped stored data instead of failing', () => {
    ['runs', 'projects', 'generated'].forEach((key) => window.localStorage.setItem('wf-showcase:' + key, '{not json'));
    window.localStorage.setItem('wf-showcase:draft:x', '{not json');
    expect(loadRuns()).toEqual([]);
    expect(loadProjects()).toEqual([]);
    expect(listGeneratedIds()).toEqual([]);
    expect(loadDraft('x')).toBeUndefined();
    expect(loadWorkflow('missing')).toBeNull();
  });

  it('does not put the token in the console when a step fails', () => {
    const logged: string[] = [];
    spyOn(console, 'log').and.callFake((...a: unknown[]) => { logged.push(a.join(' ')); });
    spyOn(console, 'error').and.callFake((...a: unknown[]) => { logged.push(a.join(' ')); });
    spyOn(window, 'fetch').and.resolveTo(new Response(JSON.stringify({ message: 'bad ' + TOKEN }), { status: 401 }));
    const fail = jasmine.createSpy('fail');
    incidentTemplate.handlers!.customStepRequested!({
      step: { customStepId: 'github-incident', props: { token: TOKEN, target: 'o/r', aiStepId: 'a' } },
      stepResults: [{ id: 'a', response: { severity: 'SEV-3' } }], signal: new AbortController().signal, complete: () => undefined, fail
    } as never);
    return new Promise<void>((resolve) => setTimeout(() => {
      expect(fail).toHaveBeenCalled();
      expect(logged.join('\n')).not.toContain(TOKEN);
      expect(fail.calls.mostRecent().args[0].message).not.toContain(TOKEN);
      resolve();
    }, 80));
  });
});
