import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenStorageService } from '../auth/token-storage.service';
import {
  ActiveProject, PROJECT_CONTEXT_HEADER, ProjectSelection, projectLabel,
} from './project-context.model';

interface Envelope<T> { data: T }

/** This tab's active project (each tab can work in its own project). */
const TAB_KEY = 'pm.activeProject';
/** The last project chosen by a user, to pre-select it in a new tab (still validated by the API). */
const lastKey = (userId: string) => `pm.lastProject.${userId}`;

/**
 * The Active Project Context in the browser — the single place that knows the
 * user's current project. The auth interceptor sends it with every request
 * (`X-Project-Id`); the API validates it on every call, so this is never the
 * security boundary, only the user's choice.
 *
 * Project-scoped stores read `projectId()` / react to `version()` instead of
 * keeping their own project filter.
 */
@Injectable({ providedIn: 'root' })
export class ProjectContextService {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenStorageService);
  private readonly baseUrl = `${environment.apiUrl}/v1/project-context`;

  private readonly state = signal<ActiveProject | null>(this.restore());
  /** Whether the API confirmed the current project since this page was loaded. */
  private validated = false;

  readonly active = this.state.asReadonly();
  readonly projectId = computed(() => this.state()?.projectId ?? null);
  readonly label = computed(() => projectLabel(this.state()));
  /** Bumped on every select / switch / clear, so project-scoped caches can reset. */
  readonly version = signal(0);

  /** The project last used by the signed-in user (a hint for the selection screen). */
  lastProjectId(): string | null {
    const userId = this.tokens.getUser()?.id;
    try { return userId ? localStorage.getItem(lastKey(userId)) : null; } catch { return null; }
  }

  /** The projects the user may work in, with the status summary. */
  async list(): Promise<ProjectSelection> {
    return (await firstValueFrom(this.http.get<Envelope<ProjectSelection>>(`${this.baseUrl}/projects`))).data;
  }

  /** Select or switch: the API validates the assignment before anything changes here. */
  async select(projectId: string): Promise<ActiveProject> {
    const previousProjectId = this.state()?.projectId ?? null;
    const ctx = (await firstValueFrom(
      this.http.post<Envelope<ActiveProject>>(`${this.baseUrl}/select`, { projectId, previousProjectId }),
    )).data;
    this.set(ctx);
    this.validated = true;
    return ctx;
  }

  /**
   * Confirms the project held by this tab (once per page load), or adopts the
   * user's last project in a fresh tab. Resolves false — with the context
   * cleared — when there is none or the API no longer allows it.
   */
  async ensure(): Promise<boolean> {
    if (this.state() && this.validated) return true;
    const candidate = this.state()?.projectId ?? this.lastProjectId();
    if (!candidate) return false;
    try {
      const ctx = (await firstValueFrom(this.http.get<Envelope<ActiveProject>>(`${this.baseUrl}/current`, {
        headers: new HttpHeaders({ [PROJECT_CONTEXT_HEADER]: candidate }),
      }))).data;
      this.set(ctx);
      this.validated = true;
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  /** Forget this tab's project (sign-out, or the API refused it). Keeps the "last used" hint. */
  clear(): void {
    this.validated = false;
    if (this.state()) {
      this.state.set(null);
      this.version.update((v) => v + 1);
    }
    try { sessionStorage.removeItem(TAB_KEY); } catch { /* storage unavailable */ }
  }

  private set(ctx: ActiveProject): void {
    const changed = this.state()?.projectId !== ctx.projectId;
    this.state.set(ctx);
    if (changed) this.version.update((v) => v + 1);
    // Stored against the app's user id (the signed-in account), not the API's internal id.
    const owner = this.tokens.getUser()?.id ?? '';
    try {
      sessionStorage.setItem(TAB_KEY, JSON.stringify({ owner, ctx }));
      if (owner) localStorage.setItem(lastKey(owner), ctx.projectId);
    } catch { /* storage unavailable: kept in memory for this page */ }
  }

  private restore(): ActiveProject | null {
    try {
      const raw = sessionStorage.getItem(TAB_KEY);
      const saved = raw ? JSON.parse(raw) as { owner: string; ctx: ActiveProject } : null;
      // Never carry one user's project over to another account signed in on this tab.
      return saved?.ctx && saved.owner && saved.owner === this.tokens.getUser()?.id ? saved.ctx : null;
    } catch {
      return null;
    }
  }
}
