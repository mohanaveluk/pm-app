import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, firstValueFrom, of } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from './theme.service';
import { SidenavStateService } from './sidenav-state.service';
import {
  DEFAULT_PREFERENCES, NAVIGATION_THEMES, UserPreferences, UserPreferencesResponse,
} from '../models/preferences.model';

interface Envelope<T> { data: T; message?: string }

/** Classes on <html> that carry the preferences (styles.scss defines what they do). */
const NAV_THEME_PREFIX = 'nav-theme-';
const CLASS_GROUPS = {
  density: ['density-compact', 'density-comfortable', 'density-spacious'],
  font: ['font-small', 'font-medium', 'font-large'],
};
const CACHE_KEY = 'pm_preferences';

export type AutoSaveState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * The signed-in user's preferences, applied globally:
 * - light / dark / system mode (through ThemeService),
 * - the navigation colour preset (CSS variables of `.nav-theme-<id>`),
 * - table density, font size, reduced motion, high contrast (classes on <html>),
 * - the sidebar's start state.
 * Loaded after sign-in (defaults until then — the last user's choices are kept
 * in localStorage so the page does not flash), cleared at sign-out. Feature
 * code reads `preferences()`; no feature repeats any of this.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);
  private readonly sidenav = inject(SidenavStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly baseUrl = `${environment.apiUrl}/v1/user-preferences/me`;
  private readonly autoSave$ = new Subject<Partial<UserPreferences>>();

  readonly preferences = signal<UserPreferences>(this.cached());
  readonly loaded = signal(false);
  readonly isDefault = signal(true);
  readonly updatedAt = signal<string | null>(null);
  readonly autoSaveState = signal<AutoSaveState>('idle');

  constructor() {
    this.apply(this.preferences());
    // Load after sign-in, back to the defaults after sign-out.
    effect(() => {
      if (this.auth.authenticated()) void this.load();
      else this.clear();
    });
    // Auto-save: changes are batched and saved after a short pause (one request).
    let pending: Partial<UserPreferences> = {};
    this.autoSave$.pipe(
      map((p) => (pending = { ...pending, ...p })),
      debounceTime(800),
      switchMap(() => {
        const body = pending;
        pending = {};
        this.autoSaveState.set('saving');
        return this.patch$(body).pipe(
          map(() => this.autoSaveState.set('saved')),
          catchError(() => { this.autoSaveState.set('failed'); return of(void 0); }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  private loading: Promise<void> | null = null;

  /** Loads the signed-in user's preferences (one request at a time). */
  load(): Promise<void> {
    this.loading ??= this.fetch().finally(() => { this.loading = null; });
    return this.loading;
  }

  private async fetch(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<Envelope<UserPreferencesResponse>>(this.baseUrl));
      this.accept(res.data);
    } catch {
      // Keep the current (cached or default) preferences — the app stays usable.
    } finally {
      this.loaded.set(true);
    }
  }

  /** Applies at once (live preview) without saving. */
  preview(values: Partial<UserPreferences>): void {
    this.apply({ ...this.preferences(), ...values });
  }

  /** Back to what is saved (e.g. after a cancelled preview). */
  restore(): void {
    this.apply(this.preferences());
  }

  /** Saves the whole set (Save Preferences). */
  async save(values: UserPreferences): Promise<void> {
    const res = await firstValueFrom(this.http.put<Envelope<UserPreferencesResponse>>(this.baseUrl, values));
    this.accept(res.data);
  }

  /** Applies at once and saves after a short pause (Auto Save on). */
  queueAutoSave(values: Partial<UserPreferences>): void {
    this.preferences.update((p) => ({ ...p, ...values }));
    this.apply(this.preferences());
    this.autoSave$.next(values);
  }

  async reset(): Promise<void> {
    const res = await firstValueFrom(this.http.post<Envelope<UserPreferencesResponse>>(`${this.baseUrl}/reset`, {}));
    this.accept(res.data);
  }

  /** The route the user wants to land on after sign-in (null: the role's own dashboard). */
  landingRoute(): string | null {
    const page = this.preferences().defaultLandingPage;
    return page === 'projects' || page === 'my-projects' ? '/projects' : null;
  }

  private patch$(values: Partial<UserPreferences>): Observable<void> {
    return this.http.patch<Envelope<UserPreferencesResponse>>(this.baseUrl, values).pipe(map((res) => this.accept(res.data)));
  }

  private accept(p: UserPreferencesResponse): void {
    const { updatedAt, isDefault, ...values } = p;
    const clean: UserPreferences = { ...DEFAULT_PREFERENCES, ...values };
    this.preferences.set(clean);
    this.isDefault.set(isDefault);
    this.updatedAt.set(updatedAt);
    this.apply(clean, true);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(clean)); } catch { /* storage unavailable */ }
  }

  private clear(): void {
    this.preferences.set({ ...DEFAULT_PREFERENCES, applicationTheme: this.theme.mode() });
    this.loaded.set(false);
    try { localStorage.removeItem(CACHE_KEY); } catch { /* storage unavailable */ }
    this.apply(this.preferences());
  }

  private apply(p: UserPreferences, fromServer = false): void {
    const root = document.documentElement;
    // Light / dark / system.
    if (this.theme.mode() !== p.applicationTheme) this.theme.setMode(p.applicationTheme);
    // Navigation colours: only a known preset id ever becomes a class.
    const navId = NAVIGATION_THEMES.some((t) => t.id === p.navigationTheme) ? p.navigationTheme : 'default';
    [...root.classList].filter((c) => c.startsWith(NAV_THEME_PREFIX)).forEach((c) => root.classList.remove(c));
    root.classList.add(`${NAV_THEME_PREFIX}${navId}`);
    // Density, font size, motion, contrast.
    CLASS_GROUPS.density.forEach((c) => root.classList.remove(c));
    root.classList.add(`density-${p.tableDensity}`);
    CLASS_GROUPS.font.forEach((c) => root.classList.remove(c));
    root.classList.add(`font-${p.fontSize}`);
    root.classList.toggle('reduced-motion', p.reducedMotion);
    root.classList.toggle('high-contrast', p.highContrast);
    // Sidebar start state (only when the saved preferences arrive, not on every preview).
    if (fromServer && p.sidebarBehavior !== 'remember') {
      const collapsed = p.sidebarBehavior === 'collapsed';
      if (this.sidenav.collapsed() !== collapsed) this.sidenav.toggleCollapsed();
    }
  }

  private cached(): UserPreferences {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    } catch { /* storage unavailable */ }
    return { ...DEFAULT_PREFERENCES, applicationTheme: this.theme.mode() };
  }
}
