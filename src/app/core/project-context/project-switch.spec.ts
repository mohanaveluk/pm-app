import { vi } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenStorageService } from '../auth/token-storage.service';
import { ProjectContextService } from './project-context.service';
import { projectContextInterceptor } from './project-context.interceptor';
import { ProjectSwitchService, SWITCHING_PROJECT_URL, landingAfterSwitch } from './project-switch.service';
import { ActiveProject } from './project-context.model';

const API = `${environment.apiUrl}/v1/project-context`;
const ID_A = '22222222-2222-2222-2222-222222222222';
const ctxOf = (projectId: string, name: string): ActiveProject => ({
  organizationId: 'o-1', userId: 'u-1', projectId, projectCode: name.slice(0, 4), projectName: name, projectStatus: 'ACTIVE',
  clientId: 'c-1', clientName: 'Client', clientCode: '0001',
});

@Component({ template: '' })
class Blank {}

let allowLeave = true;

function setup() {
  sessionStorage.clear();
  localStorage.clear();
  allowLeave = true;
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      provideRouter([
        { path: 'switching-project', component: Blank },
        { path: 'rfqs', component: Blank },
        { path: 'rfqs/:id/edit', component: Blank, canDeactivate: [() => allowLeave] },
        { path: 'rfqs/:id', component: Blank },
      ]),
      provideHttpClient(withInterceptors([projectContextInterceptor])),
      provideHttpClientTesting(),
      { provide: TokenStorageService, useValue: { getUser: () => ({ id: 'uguid-1' }) } },
    ],
  });
  return {
    http: TestBed.inject(HttpTestingController),
    ctx: TestBed.inject(ProjectContextService),
    router: TestBed.inject(Router),
    switcher: TestBed.inject(ProjectSwitchService),
    snack: TestBed.inject(MatSnackBar),
  };
}

async function startIn(env: ReturnType<typeof setup>, url: string) {
  const p = env.ctx.select('p-old');
  env.http.expectOne(`${API}/select`).flush({ data: ctxOf('p-old', 'Old Project') });
  await p;
  await env.router.navigateByUrl(url);
}

/** Lets the router and the pending HTTP call settle between steps. */
const tick = () => new Promise((r) => setTimeout(r));

describe('landingAfterSwitch', () => {
  it('keeps list pages and sends records / editors of the old project to their list', () => {
    expect(landingAfterSwitch('/rfqs')).toBe('/rfqs');
    expect(landingAfterSwitch('/rfqs?status=DRAFT')).toBe('/rfqs?status=DRAFT');
    expect(landingAfterSwitch(`/rfqs/${ID_A}/edit`)).toBe('/rfqs');
    expect(landingAfterSwitch(`/rfqs/${ID_A}?tab=vendors`)).toBe('/rfqs');
    expect(landingAfterSwitch('/material-requisitions/create')).toBe('/material-requisitions');
    expect(landingAfterSwitch(`/material-requisitions/reviews/${ID_A}`)).toBe('/material-requisitions/reviews');
    expect(landingAfterSwitch(`/bid-opening/${ID_A}`)).toBe('/bid-opening');
    expect(landingAfterSwitch('/dashboard')).toBe('/dashboard');
  });
});

describe('ProjectSwitchService', () => {
  it('leaves the page, switches through the API, then reopens the list for the new project', async () => {
    const env = setup();
    await startIn(env, `/rfqs/${ID_A}/edit`);
    const urls: string[] = [];
    const nav = vi.spyOn(env.router, 'navigateByUrl');
    const done = env.switcher.switchTo('p-new');
    expect(env.switcher.switching()).toBe(true);
    await tick();
    const req = env.http.expectOne(`${API}/select`);
    expect(req.request.body).toEqual({ projectId: 'p-new', previousProjectId: 'p-old' });
    req.flush({ data: ctxOf('p-new', 'New Project') });
    expect(await done).toBe(true);
    nav.mock.calls.forEach((c) => urls.push(String(c[0])));
    expect(urls).toEqual([SWITCHING_PROJECT_URL, '/rfqs']);
    expect(env.router.url).toBe('/rfqs');
    expect(env.ctx.projectId()).toBe('p-new');
    expect(env.switcher.switching()).toBe(false);
  });

  it('an editor that refuses to be left (unsaved work kept) cancels the switch — nothing changes', async () => {
    const env = setup();
    await startIn(env, `/rfqs/${ID_A}/edit`);
    allowLeave = false;
    expect(await env.switcher.switchTo('p-new')).toBe(false);
    env.http.expectNone(`${API}/select`);
    expect(env.ctx.projectId()).toBe('p-old');
    expect(env.router.url).toBe(`/rfqs/${ID_A}/edit`);
  });

  it('a refused switch keeps the old project and returns to the page', async () => {
    const env = setup();
    await startIn(env, '/rfqs');
    const open = vi.spyOn(env.snack, 'open');
    const done = env.switcher.switchTo('p-new');
    await tick();
    env.http.expectOne(`${API}/select`).flush(
      { message: 'You are not assigned to this project.' }, { status: 403, statusText: 'Forbidden' });
    expect(await done).toBe(false);
    expect(env.ctx.projectId()).toBe('p-old');
    expect(env.router.url).toBe('/rfqs');
    expect(open).toHaveBeenCalledWith('You are not assigned to this project.', 'Close', expect.anything());
  });

  it('the current project is not switched again', async () => {
    const env = setup();
    await startIn(env, '/rfqs');
    expect(await env.switcher.switchTo('p-old')).toBe(true);
    env.http.expectNone(`${API}/select`);
  });
});

describe('projectContextInterceptor — record of another project', () => {
  it('offers to switch to the project the record belongs to, staying on the record', async () => {
    vi.useFakeTimers();
    try {
      const env = setup();
      const p = env.ctx.select('p-old');
      env.http.expectOne(`${API}/select`).flush({ data: ctxOf('p-old', 'Old Project') });
      await p;
      const switchTo = vi.spyOn(env.switcher, 'switchTo').mockResolvedValue(true);
      const open = vi.spyOn(env.snack, 'open').mockReturnValue({ onAction: () => of(void 0) } as any);

      const call = firstValueFrom(TestBed.inject(HttpClient).get(`${environment.apiUrl}/v1/rfqs/${ID_A}`)).catch((e) => e);
      env.http.expectOne(`${environment.apiUrl}/v1/rfqs/${ID_A}`).flush({
        message: 'This RFQ belongs to project Rocket (0002).', errorCode: 'RECORD_IN_OTHER_PROJECT',
        project: { id: 'p-rocket', name: 'Rocket', code: '0002' },
      }, { status: 403, statusText: 'Forbidden' });
      expect(await call).toBeInstanceOf(HttpErrorResponse);
      // The project is kept: the user decides.
      expect(env.ctx.projectId()).toBe('p-old');
      vi.runAllTimers();
      expect(open).toHaveBeenCalledWith('This record belongs to Rocket (0002).', 'Switch project', expect.anything());
      expect(switchTo).toHaveBeenCalledWith('p-rocket', { keepUrl: true });
    } finally {
      vi.useRealTimers();
    }
  });
});
