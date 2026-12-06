import { vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PreferencesService } from './preferences.service';
import { ThemeService } from './theme.service';
import { SidenavStateService } from './sidenav-state.service';
import { AuthService } from '../../services/auth.service';
import { DEFAULT_PREFERENCES } from '../models/preferences.model';
import { environment } from '../../../environments/environment';

const URL = `${environment.apiUrl}/v1/user-preferences/me`;
const envelope = (data: object) => ({ status: true, message: 'ok', data, timestamp: '' });

function setup(authenticated = true) {
  localStorage.removeItem('pm_preferences');
  const theme = { mode: signal<'light' | 'dark' | 'system'>('system'), setMode: vi.fn((m: 'light' | 'dark' | 'system') => theme.mode.set(m)) };
  const sidenav = { collapsed: signal(false), toggleCollapsed: vi.fn(() => sidenav.collapsed.update((c) => !c)) };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { authenticated: signal(authenticated) } },
      { provide: ThemeService, useValue: theme },
      { provide: SidenavStateService, useValue: sidenav },
    ],
  });
  const svc = TestBed.inject(PreferencesService);
  const http = TestBed.inject(HttpTestingController);
  TestBed.tick();
  return { svc, http, theme, sidenav };
}

const html = () => document.documentElement.classList;

describe('PreferencesService', () => {
  afterEach(() => { TestBed.inject(HttpTestingController).verify(); TestBed.resetTestingModule(); });

  it('loads after sign-in and applies the saved preferences globally', async () => {
    const { svc, http, theme, sidenav } = setup();
    http.expectOne(URL).flush(envelope({
      ...DEFAULT_PREFERENCES, navigationTheme: 'burgundy', applicationTheme: 'dark', tableDensity: 'compact',
      fontSize: 'large', highContrast: true, sidebarBehavior: 'collapsed', updatedAt: '2026-12-01T00:00:00Z', isDefault: false,
    }));
    await svc.load();
    expect(svc.preferences().navigationTheme).toBe('burgundy');
    expect(html().contains('nav-theme-burgundy')).toBe(true);
    expect(html().contains('density-compact')).toBe(true);
    expect(html().contains('font-large')).toBe(true);
    expect(html().contains('high-contrast')).toBe(true);
    expect(theme.setMode).toHaveBeenCalledWith('dark');
    expect(sidenav.toggleCollapsed).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('pm_preferences')!).navigationTheme).toBe('burgundy');
  });

  it('never turns an unknown theme id into a class', () => {
    const { svc, http } = setup();
    http.expectOne(URL).flush(envelope({ ...DEFAULT_PREFERENCES, updatedAt: null, isDefault: true }));
    svc.preview({ navigationTheme: 'evil" onload="x' as never });
    expect([...html()].filter((c) => c.startsWith('nav-theme-'))).toEqual(['nav-theme-default']);
  });

  it('previews without saving and restores the saved set', () => {
    const { svc, http } = setup();
    http.expectOne(URL).flush(envelope({ ...DEFAULT_PREFERENCES, updatedAt: null, isDefault: true }));
    svc.preview({ navigationTheme: 'emerald' });
    expect(html().contains('nav-theme-emerald')).toBe(true);
    expect(svc.preferences().navigationTheme).toBe('default');
    svc.restore();
    expect(html().contains('nav-theme-default')).toBe(true);
    http.expectNone(URL);
  });

  it('batches auto-save changes into one PATCH after a pause', async () => {
    vi.useFakeTimers();
    try {
      const { svc, http } = setup();
      http.expectOne(URL).flush(envelope({ ...DEFAULT_PREFERENCES, autoSaveEnabled: true, updatedAt: null, isDefault: false }));
      svc.queueAutoSave({ tableDensity: 'spacious' });
      svc.queueAutoSave({ fontSize: 'small' });
      expect(svc.preferences().fontSize).toBe('small');
      vi.advanceTimersByTime(900);
      const req = http.expectOne((r) => r.method === 'PATCH' && r.url === URL);
      expect(req.request.body).toEqual({ tableDensity: 'spacious', fontSize: 'small' });
      req.flush(envelope({ ...DEFAULT_PREFERENCES, autoSaveEnabled: true, tableDensity: 'spacious', fontSize: 'small', updatedAt: 'now', isDefault: false }));
      expect(svc.autoSaveState()).toBe('saved');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns to the defaults and makes no request when signed out', () => {
    const { svc, http } = setup(false);
    http.expectNone(URL);
    expect(svc.preferences().navigationTheme).toBe(DEFAULT_PREFERENCES.navigationTheme);
    expect(localStorage.getItem('pm_preferences')).toBeNull();
  });
});
