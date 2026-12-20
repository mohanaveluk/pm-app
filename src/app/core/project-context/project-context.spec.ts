import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services';
import { TokenStorageService } from '../auth/token-storage.service';
import { ProjectSelectionComponent } from '../../features/project-selection/project-selection.component';
import { ProjectContextService } from './project-context.service';
import { projectContextInterceptor } from './project-context.interceptor';
import { internalUserGuard, projectContextGuard } from './project-context.guard';
import { ActiveProject, ProjectCard, ProjectSelection } from './project-context.model';

const API = `${environment.apiUrl}/v1/project-context`;
const CTX: ActiveProject = {
  organizationId: 'o-1', userId: 'api-u-1', projectId: 'p-1', projectCode: '0001', projectName: 'Anthur Pharma', projectStatus: 'ACTIVE',
  clientId: 'c-1', clientName: 'Anthur Ltd', clientCode: '0001',
};
const card = (over: Partial<ProjectCard> = {}): ProjectCard => ({
  id: 'p-1', code: '0001', projectName: 'Anthur Pharma', clientName: 'Anthur Ltd', location: 'Chennai', projectManagerName: 'Ravi',
  startDate: '2026-01-10', plannedCompletionDate: '2026-12-31', actualCompletionDate: null, status: 'ACTIVE',
  progressPercent: null, assignment: 'ASSIGNED', canEnter: true, ...over,
});
const SELECTION = (items: ProjectCard[]): ProjectSelection => ({
  items, summary: { total: items.length, active: items.filter((i) => i.status === 'ACTIVE').length, planned: 0, onHold: 0, completed: 0, cancelled: 0 },
});

let signedInAs = 'uguid-1';
const tokens = { getUser: () => ({ id: signedInAs }) };

function setup(auth: Partial<Record<keyof AuthService, unknown>> = {}, seed?: () => void) {
  sessionStorage.clear();
  localStorage.clear();
  seed?.();
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      // ensure() refused → the interceptor returns the user to project selection.
      provideRouter([{ path: 'select-project', children: [] }]),
      provideHttpClient(withInterceptors([projectContextInterceptor])),
      provideHttpClientTesting(),
      { provide: TokenStorageService, useValue: tokens },
      { provide: AuthService, useValue: { isExternal: () => false, role: () => 'User', ...auth } },
    ],
  });
  return { http: TestBed.inject(HttpTestingController), ctx: TestBed.inject(ProjectContextService) };
}

afterEach(() => { signedInAs = 'uguid-1'; });

describe('ProjectContextService', () => {
  it('selects through the API, keeps the project for this tab and remembers it as last used', async () => {
    const { http, ctx } = setup();
    const v = ctx.version();
    const p = ctx.select('p-1');
    const req = http.expectOne(`${API}/select`);
    expect(req.request.body).toEqual({ projectId: 'p-1', previousProjectId: null });
    req.flush({ data: CTX });
    await p;
    expect(ctx.projectId()).toBe('p-1');
    expect(ctx.label()).toBe('Anthur Pharma (0001)');
    expect(ctx.version()).toBe(v + 1);
    expect(JSON.parse(sessionStorage.getItem('pm.activeProject')!)).toEqual({ owner: 'uguid-1', ctx: CTX });
    expect(ctx.lastProjectId()).toBe('p-1');
  });

  it('ensure(): adopts the last project in a fresh tab after the API confirms it', async () => {
    const { http, ctx } = setup();
    localStorage.setItem('pm.lastProject.uguid-1', 'p-1');
    const p = ctx.ensure();
    const req = http.expectOne(`${API}/current`);
    expect(req.request.headers.get('X-Project-Id')).toBe('p-1');
    req.flush({ data: CTX });
    expect(await p).toBe(true);
    // Confirmed once per page load.
    expect(await ctx.ensure()).toBe(true);
    http.verify();
  });

  it('ensure(): clears the project when the API refuses it, and is false with nothing to try', async () => {
    const { http, ctx } = setup();
    expect(await ctx.ensure()).toBe(false);
    http.verify();
    TestBed.resetTestingModule();
    const again = setup({}, () => sessionStorage.setItem('pm.activeProject', JSON.stringify({ owner: 'uguid-1', ctx: CTX })));
    expect(again.ctx.projectId()).toBe('p-1');
    const p = again.ctx.ensure();
    again.http.expectOne(`${API}/current`).flush({ message: 'no', errorCode: 'PROJECT_CONTEXT_INVALID' }, { status: 403, statusText: 'Forbidden' });
    expect(await p).toBe(false);
    expect(again.ctx.projectId()).toBeNull();
    expect(sessionStorage.getItem('pm.activeProject')).toBeNull();
    http.verify();
  });

  it("never restores another account's project on this tab", () => {
    sessionStorage.setItem('pm.activeProject', JSON.stringify({ owner: 'someone-else', ctx: CTX }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: TokenStorageService, useValue: tokens }],
    });
    expect(TestBed.inject(ProjectContextService).active()).toBeNull();
  });
});

describe('projectContextInterceptor', () => {
  it('sends X-Project-Id to our API only, once a project is active', async () => {
    const { http, ctx } = setup();
    const client = TestBed.inject(HttpClient);
    void firstValueFrom(client.get(`${environment.apiUrl}/v1/x`));
    expect(http.expectOne(`${environment.apiUrl}/v1/x`).request.headers.has('X-Project-Id')).toBe(false);

    const p = ctx.select('p-1');
    http.expectOne(`${API}/select`).flush({ data: CTX });
    await p;
    void firstValueFrom(client.get(`${environment.apiUrl}/v1/material-requisitions`));
    expect(http.expectOne(`${environment.apiUrl}/v1/material-requisitions`).request.headers.get('X-Project-Id')).toBe('p-1');
    void firstValueFrom(client.get('https://elsewhere.example/x'));
    expect(http.expectOne('https://elsewhere.example/x').request.headers.has('X-Project-Id')).toBe(false);
  });

  it('a project-context refusal clears the project and returns to project selection', async () => {
    const { http, ctx } = setup();
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const p = ctx.select('p-1');
    http.expectOne(`${API}/select`).flush({ data: CTX });
    await p;

    const call = firstValueFrom(TestBed.inject(HttpClient).get(`${environment.apiUrl}/v1/rfqs`)).catch((e) => e);
    http.expectOne(`${environment.apiUrl}/v1/rfqs`).flush(
      { message: 'gone', errorCode: 'PROJECT_CONTEXT_INVALID' }, { status: 403, statusText: 'Forbidden' });
    expect(await call).toBeInstanceOf(HttpErrorResponse);
    expect(ctx.projectId()).toBeNull();
    expect(nav).toHaveBeenCalledWith(['/select-project'], { queryParams: { reason: 'unavailable' } });
  });

  it('an ordinary 403 leaves the project alone', async () => {
    const { http, ctx } = setup();
    const p = ctx.select('p-1');
    http.expectOne(`${API}/select`).flush({ data: CTX });
    await p;
    const call = firstValueFrom(TestBed.inject(HttpClient).get(`${environment.apiUrl}/v1/rfqs`)).catch((e) => e);
    http.expectOne(`${environment.apiUrl}/v1/rfqs`).flush({ message: 'Forbidden resource' }, { status: 403, statusText: 'Forbidden' });
    await call;
    expect(ctx.projectId()).toBe('p-1');
  });
});

describe('project context guards', () => {
  const run = (guard: any, url = '/material-requisitions') =>
    TestBed.runInInjectionContext(() => guard({} as any, { url } as any));

  it('sends a company user without a confirmed project to selection, keeping where they were going', async () => {
    const { http } = setup();
    const result = await run(projectContextGuard);
    http.verify();
    expect(result).toBeInstanceOf(UrlTree);
    expect(String(result)).toBe('/select-project?returnUrl=%2Fmaterial-requisitions');
  });

  it('lets vendors and external bid openers through without a project, and keeps them off the selection page', async () => {
    setup({ isExternal: () => true, role: () => 'ExternalUser' });
    expect(await run(projectContextGuard)).toBe(true);
    expect(String(run(internalUserGuard))).toBe('/vendor-rfqs');
    TestBed.resetTestingModule();
    setup({ isExternal: () => true, role: () => 'BidOpener' });
    expect(String(run(internalUserGuard))).toBe('/authorized-user/security');
  });
});

describe('ProjectSelectionComponent', () => {
  function mount(opts: { items?: ProjectCard[]; admin?: boolean; query?: Record<string, string> } = {}) {
    sessionStorage.clear();
    const context = {
      list: vi.fn().mockResolvedValue(SELECTION(opts.items ?? [card()])),
      select: vi.fn().mockResolvedValue(CTX),
      lastProjectId: () => null,
      active: () => null,
    };
    const auth = {
      user: () => ({ firstName: 'Asha', lastName: 'K', email: 'asha@x.test' }),
      isOrgAdmin: () => !!opts.admin, isSuperAdmin: () => false,
      landingRoute: () => '/dashboard', logout: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [ProjectSelectionComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ProjectContextService, useValue: context },
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(opts.query ?? {}) } } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectSelectionComponent);
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance as any, context, auth, nav, el: () => fixture.nativeElement as HTMLElement };
  }
  const settle = async (f: any) => { await Promise.resolve(); await Promise.resolve(); f.detectChanges(); };

  it('shows compact cards (name, code, status, client) with the other details on hover', async () => {
    const { fixture, el } = mount();
    await settle(fixture);
    const text = el().textContent!;
    expect(text).toContain('Anthur Pharma');
    expect(text).toContain('Anthur Ltd');
    expect(text).toContain('In Progress');
    expect(text).not.toContain('Location');
    const cmp = fixture.componentInstance as any;
    expect(cmp.details(cmp.visible()[0])).toContain('Your access: Project Team');
  });

  it('searches by name, code or client and filters by status', async () => {
    const { fixture, cmp } = mount({ items: [card(), card({ id: 'p-2', code: 'ROC', projectName: 'Rocket Fuel', clientName: 'Nova', status: 'PLANNED' })] });
    await settle(fixture);
    cmp.search.set('nova');
    expect(cmp.visible().map((p: ProjectCard) => p.id)).toEqual(['p-2']);
    cmp.search.set('');
    cmp.status.set('ACTIVE');
    expect(cmp.visible().map((p: ProjectCard) => p.id)).toEqual(['p-1']);
  });

  it('entering a project validates it, then opens the landing page — or where the user was going', async () => {
    const a = mount();
    await settle(a.fixture);
    await a.cmp.enter(card());
    expect(a.context.select).toHaveBeenCalledWith('p-1');
    expect(a.nav).toHaveBeenCalledWith('/dashboard');

    TestBed.resetTestingModule();
    const b = mount({ query: { returnUrl: '/rfqs/abc' } });
    await settle(b.fixture);
    await b.cmp.enter(card());
    expect(b.nav).toHaveBeenCalledWith('/rfqs/abc');

    TestBed.resetTestingModule();
    const c = mount({ query: { returnUrl: '//evil.example' } });
    await settle(c.fixture);
    await c.cmp.enter(card());
    expect(c.nav).toHaveBeenCalledWith('/dashboard');
  });

  it('a cancelled project cannot be entered', async () => {
    const { fixture, cmp, context } = mount({ items: [card({ status: 'CANCELLED', canEnter: false })] });
    await settle(fixture);
    await cmp.enter(cmp.visible()[0]);
    expect(context.select).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Cancelled');
  });

  it('no projects: the user sees who they are and how to get access; an admin is sent to create one', async () => {
    const u = mount({ items: [] });
    await settle(u.fixture);
    expect(u.el().textContent).toContain('No projects have been assigned to your account yet');
    expect(u.el().textContent).toContain('asha@x.test');

    TestBed.resetTestingModule();
    const a = mount({ items: [], admin: true });
    await settle(a.fixture);
    expect(a.el().textContent).toContain('Create a project');
    expect(a.el().querySelector('a[href="/projects/create"]')).not.toBeNull();
  });
});
