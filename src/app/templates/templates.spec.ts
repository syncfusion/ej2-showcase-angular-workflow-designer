import { TestBed } from '@angular/core/testing';
import { TEMPLATES, findTemplate } from './index';
import { supportTemplate, engineerFromAi } from './support/support';
import { inventoryTemplate } from './inventory/inventory';
import { incidentTemplate } from './incident/incident';
import { supportStepCard } from './support/support-step-card';
import { inventoryStepCard } from './inventory/inventory-step-card';
import { incidentStepCard } from './incident/incident-step-card';
import { CreateTicketDialogComponent, ViewEngineersDialogComponent, TEAMS } from './support/support-dialogs.component';
import { PlaceOrderDialogComponent, ViewInventoryDialogComponent } from './inventory/inventory-dialogs.component';
import { backendBase } from '../services/backend';
import { registerToast, registerConfirm } from '../services/feedback';

const settle = (ms = 80): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
type Args = { [key: string]: unknown };

describe('Templates', () => {
  let toasts: string[];
  beforeEach(() => { toasts = []; registerToast((kind, title) => toasts.push(kind + ':' + title)); });
  afterEach(() => { registerToast(null); registerConfirm(null); });

  it('lists the three templates and finds each by id', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['support-ticket-routing', 'inventory', 'incident-commander']);
    TEMPLATES.forEach((t) => expect(findTemplate(t.id)).toBe(t));
    expect(findTemplate('nope')).toBeUndefined();
  });

  it('gives every template a fresh workflow with steps and connections', () => {
    TEMPLATES.forEach((t) => {
      const a = t.workflow();
      expect(a.workflowSteps!.length).toBeGreaterThan(2);
      expect(a.workflowConnections!.length).toBeGreaterThan(1);
      expect(t.workflow()).not.toBe(a);
    });
  });

  it('points the inventory workflow at the configured backend only', () => {
    const text = JSON.stringify(inventoryTemplate.workflow());
    expect(text).not.toContain('__INVENTORY_API__');
    expect(text).toContain(backendBase());
  });

  it('keeps the GitHub token empty and sensitive in the incident workflow', () => {
    const publish = incidentTemplate.workflow().workflowSteps!.filter((s) => s.id === 'publish')[0];
    expect((publish.props as Args)['token']).toBe('');
    expect(incidentTemplate.sensitiveFields['github-incident']).toEqual(['token']);
  });

  describe('step cards', () => {
    const cards = { support: supportStepCard, inventory: inventoryStepCard, incident: incidentStepCard };
    Object.keys(cards).forEach((name) => {
      it(name + ' card shows the label and the run state, and escapes markup', () => {
        const step = { id: 'x', stepType: 'AI', label: '<img src=x onerror=alert(1)>', props: {} } as never;
        const card = (cards as { [k: string]: typeof supportStepCard })[name]({ step, state: 'failed', selected: true, uid: 1 });
        expect(card.textContent).toContain('<img src=x onerror=alert(1)>');
        expect(card.querySelector('img')).toBeNull();
        expect(card.className).toContain('--failed');
        expect(card.className).toContain('--selected');
      });
    });

    it('incident card asks for the token on the publish step and gives each AI card its own gradient id', () => {
      const publish = incidentStepCard({ step: { id: 'publish', props: { token: '' } } as never, state: 'idle', selected: false, uid: 2 });
      expect(publish.textContent).toContain('Add your GitHub token');
      const first = incidentStepCard({ step: { id: 'analyse', props: {} } as never, state: 'idle', selected: false, uid: 3 });
      const second = incidentStepCard({ step: { id: 'analyse', props: {} } as never, state: 'idle', selected: false, uid: 4 });
      expect(first.querySelector('linearGradient')!.id).not.toBe(second.querySelector('linearGradient')!.id);
    });
  });

  describe('guardStep', () => {
    [supportTemplate, inventoryTemplate].forEach((t) => {
      it(t.id + ' stops a toolbar run at the webhook trigger and lets other steps pass', () => {
        const blocked: Args = { step: { stepType: 'WebhookTrigger' }, context: { input: {} }, cancel: false };
        t.guardStep!(blocked as never);
        expect(blocked['cancel']).toBeTrue();
        expect(toasts.length).toBe(1);
        const other: Args = { step: { stepType: 'AI' }, context: {}, cancel: false };
        t.guardStep!(other as never);
        expect(other['cancel']).toBeFalse();
        const idKey = t.webhook!.idKey;
        const started: Args = { step: { stepType: 'WebhookTrigger' }, context: { input: { response: { [idKey]: 'T-1' } } }, cancel: false };
        t.guardStep!(started as never);
        expect(started['cancel']).toBeFalse();
      });
    });
  });

  describe('beforeRequestSend', () => {
    [supportTemplate, inventoryTemplate].forEach((t) => {
      it(t.id + ' blocks requests that leave the backend', () => {
        const outside: Args = { requestType: 'ApiRequest', request: { url: 'https://evil.example/x' }, cancel: false };
        t.handlers!.beforeRequestSend!(outside as never);
        expect(outside['cancel']).toBeTrue();
        expect(toasts).toContain('warning:Request blocked');
        const inside: Args = { requestType: 'ApiRequest', request: { url: backendBase() + '/api/x' }, cancel: false };
        t.handlers!.beforeRequestSend!(inside as never);
        expect(inside['cancel']).toBeFalse();
      });
    });

    it('support appends the found engineers to the AI prompt', () => {
      const args: Args = { requestType: 'AI', request: { prompt: 'Pick: ' }, stepResults: [{ id: 'GetAvailableEngineers', response: { engineers: [{ id: 1 }] } }] };
      supportTemplate.handlers!.beforeRequestSend!(args as never);
      expect((args['request'] as Args)['prompt']).toBe('Pick: [{"id":1}]');
    });
  });

  describe('support custom steps', () => {
    it('reads the engineer from the AI answer in any shape', () => {
      expect(engineerFromAi({ engineerId: 7, engineerName: ' Ann ' })).toEqual({ id: '7', name: 'Ann' });
      expect(engineerFromAi({ response: '{"engineerId":"9"}' })).toEqual({ id: '9', name: '' });
      expect(engineerFromAi('nothing')).toBeNull();
    });

    const run = (props: Args, results: unknown[]): Promise<{ complete: jasmine.Spy; fail: jasmine.Spy }> => {
      const spies = { complete: jasmine.createSpy('complete'), fail: jasmine.createSpy('fail') };
      supportTemplate.handlers!.customStepRequested!({ step: { props }, stepResults: results, signal: new AbortController().signal, ...spies } as never);
      return settle().then(() => spies);
    };

    it('sends the action and flags whether engineers were found', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.resolveTo(json({ engineers: [{ id: 1 }] }));
      const spies = await run({ actionType: 'postgres.getAvailableEngineers', productTeam: 'UX' }, []);
      const init = fetchSpy.calls.mostRecent().args[1] as RequestInit;
      expect(JSON.parse(init.body as string)).toEqual({ actionType: 'postgres.getAvailableEngineers', input: { actionType: 'postgres.getAvailableEngineers', productTeam: 'UX' } });
      expect(spies.complete.calls.mostRecent().args[0].hasEngineers).toBeTrue();
    });

    it('fails an assignment when the AI chose nobody, and sends the chosen engineer otherwise', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.resolveTo(json({ ok: true }));
      const none = await run({ actionType: 'postgres.assignEngineer', aiStepId: 'ai' }, []);
      expect(none.fail).toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      await run({ actionType: 'postgres.assignEngineer', aiStepId: 'ai' }, [{ id: 'ai', response: { engineerId: 3, engineerName: 'Bo' } }]);
      const sent = JSON.parse((fetchSpy.calls.mostRecent().args[1] as RequestInit).body as string);
      expect(sent.input.engineerId).toBe('3');
      expect(sent.input.engineerName).toBe('Bo');
    });

    it('fails the step with the backend message', async () => {
      spyOn(window, 'fetch').and.resolveTo(json({ message: 'db down' }, 500));
      const spies = await run({ actionType: 'postgres.getAvailableEngineers' }, []);
      expect(spies.fail.calls.mostRecent().args[0].message).toBe('db down');
    });
  });

  describe('incident GitHub step', () => {
    const analysis = { severity: 'SEV-2', executiveSummary: 'Summary', affectedComponent: 'Diagram', ownerTeam: 'Core', githubLabels: 'Bug, URGENT', immediateActions: 'a; b' };
    const results = [{ id: 'analyse', response: analysis }, { id: 'source', response: { body: { title: 'Broken', html_url: 'https://github.com/o/r/issues/1' } } }];
    const run = (props: Args, stepResults: unknown[] = results): { complete: jasmine.Spy; fail: jasmine.Spy } => {
      const spies = { complete: jasmine.createSpy('complete'), fail: jasmine.createSpy('fail') };
      incidentTemplate.handlers!.customStepRequested!({ step: { customStepId: 'github-incident', props }, stepResults, signal: new AbortController().signal, ...spies } as never);
      return spies;
    };

    it('refuses a step without a token, with a bad target or without an AI answer, and never calls GitHub', () => {
      const fetchSpy = spyOn(window, 'fetch');
      expect(run({ token: '' }).fail).toHaveBeenCalled();
      expect(run({ token: 't', target: 'bad target' }).fail).toHaveBeenCalled();
      expect(run({ token: 't', target: 'o/r' }, []).fail).toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects another custom step id', () => {
      const fail = jasmine.createSpy('fail');
      incidentTemplate.handlers!.customStepRequested!({ step: { customStepId: 'other', props: {} }, fail } as never);
      expect(fail).toHaveBeenCalled();
    });

    it('creates the issue and returns only its number and address, never the token', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.resolveTo(json({ number: 5, html_url: 'https://github.com/o/r/issues/5' }));
      const spies = run({ token: 'SECRET-TOKEN', target: 'o/r', sourceUrl: 'https://github.com/o/r/issues/1', aiStepId: 'analyse' });
      await settle();
      const [url, init] = fetchSpy.calls.mostRecent().args as [string, RequestInit];
      expect(url).toBe('https://api.github.com/repos/o/r/issues');
      expect(JSON.parse(init.body as string).labels).toEqual(['bug', 'urgent']);
      expect(JSON.stringify(spies.complete.calls.mostRecent().args[0])).not.toContain('SECRET-TOKEN');
      expect(spies.complete.calls.mostRecent().args[0].number).toBe(5);
      expect(toasts).toContain('success:GitHub issue created');
    });

    it('redacts the token from a GitHub failure', async () => {
      spyOn(window, 'fetch').and.resolveTo(json({ message: 'Bad credentials SECRET-TOKEN' }, 401));
      const spies = run({ token: 'SECRET-TOKEN', target: 'o/r', aiStepId: 'analyse' });
      await settle();
      const message = spies.fail.calls.mostRecent().args[0].message as string;
      expect(message).toContain('[REDACTED]');
      expect(message).not.toContain('SECRET-TOKEN');
    });
  });

  describe('Reset actions', () => {
    const reset = (t: typeof supportTemplate, label: string) => t.actions!.filter((a) => a.label === label)[0].run!;

    it('does nothing when the confirm is cancelled and calls the reset endpoint when accepted', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() => Promise.resolve(json({})));
      registerConfirm((request) => request.resolve(false));
      reset(inventoryTemplate, 'Reset Inventory')();
      reset(supportTemplate, 'Reset Engineers')();
      await settle();
      expect(fetchSpy).not.toHaveBeenCalled();
      registerConfirm((request) => request.resolve(true));
      reset(inventoryTemplate, 'Reset Inventory')();
      reset(supportTemplate, 'Reset Engineers')();
      await settle();
      expect(fetchSpy.calls.allArgs().map((a) => String(a[0]))).toEqual([backendBase() + '/api/inventory/reset', backendBase() + '/api/engineers/reset']);
      expect(toasts).toContain('success:Inventory reset');
      expect(toasts).toContain('success:Engineers reset');
    });

    it('reports a failed reset', async () => {
      spyOn(window, 'fetch').and.resolveTo(json({ message: 'no' }, 500));
      registerConfirm((request) => request.resolve(true));
      reset(inventoryTemplate, 'Reset Inventory')();
      await settle();
      expect(toasts).toContain('error:Inventory not reset');
    });
  });

  describe('dialogs', () => {
    afterEach(() => { document.querySelectorAll('.e-dlg-container').forEach((n) => n.remove()); });
    const products = [{ id: 'p1', name: 'Pen', category: 'Office', price: 10, stock: 2, icon: 'P' }, { id: 'p2', name: 'Ink', category: 'Office', price: 20, stock: 0, icon: 'I' }];
    const create = async <T extends { onClose: () => void }>(type: new () => T): Promise<{ c: T; closed: jasmine.Spy; detect: () => void }> => {
      const fixture = TestBed.createComponent(type);
      const closed = jasmine.createSpy('closed');
      fixture.componentInstance.onClose = closed;
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      return { c: fixture.componentInstance, closed, detect: () => fixture.detectChanges() };
    };

    it('Create Ticket validates the form before it calls the backend', async () => {
      const fetchSpy = spyOn(window, 'fetch');
      const { c } = await create(CreateTicketDialogComponent);
      c.email = 'not an email';
      c.submit();
      expect(c.error).toContain('valid email');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('Create Ticket posts the ticket, then closes', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.resolveTo(json({ ticket: { TicketId: 'T-9' } }));
      const { c, closed } = await create(CreateTicketDialogComponent);
      c.submit();
      await settle();
      expect(JSON.parse((fetchSpy.calls.mostRecent().args[1] as RequestInit).body as string).productTeam).toBe('Diagram');
      expect(closed).toHaveBeenCalled();
      expect(toasts).toContain('info:Ticket submitted');
    });

    it('Create Ticket shows the backend error and stays open', async () => {
      spyOn(window, 'fetch').and.resolveTo(json({ message: 'Rejected' }, 400));
      const { c, closed } = await create(CreateTicketDialogComponent);
      c.submit();
      await settle();
      expect(c.error).toBe('Rejected');
      expect(c.busy).toBeFalse();
      expect(closed).not.toHaveBeenCalled();
    });

    it('View Engineers loads one list per team and counts the free ones', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() => Promise.resolve(json([
        { id: 'e1', engineerName: 'Ann Lee', isAvailable: true, skillLevel: 'Senior', expertise: 'Core' }, { id: 'e2', engineerName: 'Bo', isAvailable: false }])));
      const { c } = await create(ViewEngineersDialogComponent);
      expect(fetchSpy).toHaveBeenCalledTimes(TEAMS.length);
      expect(c.lists!.length).toBe(TEAMS.length);
      expect(c.free(0)).toBe(1);
      expect(c.initials('Ann Lee')).toBe('AL');
      expect(c.detail(c.lists![0][0])).toBe('Senior · Core');
    });

    it('View Engineers closes with a toast when the backend is unreachable', async () => {
      spyOn(window, 'fetch').and.rejectWith(new TypeError('Failed to fetch'));
      const { closed } = await create(ViewEngineersDialogComponent);
      expect(closed).toHaveBeenCalled();
      expect(toasts).toContain('error:Backend unavailable');
    });

    it('Place Order totals the quantities, rejects fractions and posts the order', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake((url) => Promise.resolve(String(url).endsWith('/api/inventory') ? json(products) : json({ orderId: 'O-1' })));
      const { c, closed } = await create(PlaceOrderDialogComponent);
      expect(c.canPlace()).toBeFalse();
      c.setQuantity('p1', 2.5);
      expect(c.error).toContain('whole number');
      expect(c.canPlace()).toBeFalse();
      c.setQuantity('p1', 3);
      c.setQuantity('p2', 1);
      expect(c.total()).toBe(50);
      expect(c.canPlace()).toBeTrue();
      c.place();
      await settle();
      const body = JSON.parse((fetchSpy.calls.mostRecent().args[1] as RequestInit).body as string);
      expect(body.items).toEqual([{ productId: 'p1', quantity: 3 }, { productId: 'p2', quantity: 1 }]);
      expect(closed).toHaveBeenCalled();
      expect(toasts).toContain('info:Order submitted');
    });

    it('Place Order refuses a bad email and an empty order', async () => {
      spyOn(window, 'fetch').and.resolveTo(json(products));
      const { c } = await create(PlaceOrderDialogComponent);
      c.email = 'x';
      c.place();
      expect(c.error).toContain('valid email');
      c.email = 'a@b.co';
      c.place();
      expect(c.error).toContain('at least 1');
    });

    it('View Inventory flags low and empty stock and closes with a toast when the API is down', async () => {
      spyOn(window, 'fetch').and.resolveTo(json(products));
      const { c } = await create(ViewInventoryDialogComponent);
      expect(c.units()).toBe(2);
      expect(c.level(products[0])[0]).toBe('Low');
      expect(c.level(products[1])[0]).toBe('Out of stock');
      expect(c.level({ ...products[0], stock: 9 })[0]).toBe('In stock');
    });

    it('View Inventory closes when the API is unreachable', async () => {
      spyOn(window, 'fetch').and.rejectWith(new TypeError('Failed to fetch'));
      const { closed } = await create(ViewInventoryDialogComponent);
      expect(closed).toHaveBeenCalled();
      expect(toasts).toContain('error:Inventory API unavailable');
    });
  });
});
