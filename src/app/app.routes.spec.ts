import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { BuildPageComponent, routes } from './app.routes';
import { clearAll, saveWorkflow } from './services/store';

describe('routes', () => {
  it('defines home, build, monitor and a wildcard redirect', () => {
    expect(routes.map((r) => r.path)).toEqual(['', 'build/:templateId', 'monitor', 'monitor/:runId', '**']);
    expect(routes[4].redirectTo).toBe('');
  });
});

describe('BuildPageComponent guard', () => {
  let router: jasmine.SpyObj<Router>;
  const create = (id: string | null): BuildPageComponent => {
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    router.navigateByUrl.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { paramMap: new BehaviorSubject(convertToParamMap(id ? { templateId: id } : {})) } }
      ]
    });
    return TestBed.runInInjectionContext(() => new BuildPageComponent(TestBed.inject(ActivatedRoute), router));
  };
  afterEach(() => { clearAll(); document.body.className = ''; });

  it('redirects scratch to a fresh scratch id', () => {
    create('scratch');
    const [url, options] = router.navigateByUrl.calls.mostRecent().args;
    expect(url).toMatch(/^\/build\/scratch-/);
    expect(options).toEqual({ replaceUrl: true });
  });
  it('redirects an unknown template home', () => {
    create('nope');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
  });
  it('redirects a generated id with no stored workflow home', () => {
    create('generated-missing');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
  });
  it('opens a known template and sets the build mode class', () => {
    const page = create('inventory');
    expect(page.ids).toEqual(['inventory']);
    expect(document.body.classList.contains('mode-build')).toBeTrue();
    page.ngOnDestroy();
    expect(document.body.classList.contains('mode-build')).toBeFalse();
  });
  it('opens a generated workflow that has a saved copy', () => {
    saveWorkflow('generated-abc', '{}');
    expect(create('generated-abc').ids).toEqual(['generated-abc']);
  });
});
