import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ProjectContextService } from './project-context.service';
import { projectLabel } from './project-context.model';

/** The in-between page shown (without changing the address bar) while the project changes. */
export const SWITCHING_PROJECT_URL = '/switching-project';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EDITOR_SEGMENTS = new Set(['create', 'new', 'edit']);

/**
 * Where to land after switching from `url`: the same page, except that a
 * record or editor of the old project (`/rfqs/<id>/edit`, `/material-requisitions/create`)
 * becomes its section's list (`/rfqs`, `/material-requisitions`).
 */
export function landingAfterSwitch(url: string): string {
  const path = url.split(/[?#]/)[0];
  const segments = path.split('/').filter(Boolean);
  const cut = segments.findIndex((s) => UUID.test(s) || EDITOR_SEGMENTS.has(s));
  if (cut < 0) return url;
  return '/' + segments.slice(0, Math.max(cut, 1)).join('/');
}

/**
 * Switches the active project from anywhere (the header's project menu, or
 * "Switch project" on a record of another project) and reloads the current
 * page for the new project.
 *
 * 1. Leaves the page through the router, so an editor with unsaved work can
 *    ask first (its CanDeactivate guard) — cancelling there cancels the switch.
 * 2. Asks the API to switch (it validates the assignment; nothing changes here if it refuses).
 * 3. Opens the page again: lists load the new project's records.
 */
@Injectable({ providedIn: 'root' })
export class ProjectSwitchService {
  private readonly router = inject(Router);
  private readonly context = inject(ProjectContextService);
  private readonly snack = inject(MatSnackBar);

  readonly switching = signal(false);

  /** `keepUrl`: stay on the same record (it belongs to the new project). */
  async switchTo(projectId: string, options: { keepUrl?: boolean } = {}): Promise<boolean> {
    if (this.switching()) return false;
    if (projectId === this.context.projectId()) return true;
    const from = this.router.url;
    const target = options.keepUrl ? from : landingAfterSwitch(from);

    this.switching.set(true);
    try {
      const left = await this.router.navigateByUrl(SWITCHING_PROJECT_URL, { skipLocationChange: true });
      if (!left) return false;
      let label: string;
      try {
        label = projectLabel(await this.context.select(projectId));
      } catch (err) {
        this.snack.open(this.messageOf(err), 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
        await this.router.navigateByUrl(from);
        return false;
      }
      await this.router.navigateByUrl(target);
      this.snack.open(`Switched to ${label}`, 'OK', { duration: 3000 });
      return true;
    } finally {
      this.switching.set(false);
    }
  }

  private messageOf(err: unknown): string {
    const e = err as HttpErrorResponse;
    if (e?.status === 0) return 'Cannot reach the server. The project was not changed.';
    const m = e?.error?.message;
    return typeof m === 'string' && m ? m : 'Unable to switch to that project. It may no longer be available to you.';
  }
}
