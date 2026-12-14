import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../services';
import { ProjectContextService } from '../../core/project-context/project-context.service';
import {
  ASSIGNMENT_LABELS, PROJECT_STATUS_META, ProjectCard, ProjectContextStatus, ProjectSelection, ProjectSortField,
} from '../../core/project-context/project-context.model';

type StatusFilter = ProjectContextStatus | 'ALL';

/**
 * The first screen after a company user signs in, and the target of "Switch
 * Project": the projects the user may work in. Choosing one is validated by
 * the API before it becomes the active project.
 */
@Component({
  selector: 'app-project-selection',
  imports: [
    FormsModule, RouterLink, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatProgressBarModule, MatProgressSpinnerModule, MatTooltipModule,
  ],
  templateUrl: './project-selection.component.html',
  styleUrl: './project-selection.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSelectionComponent implements OnInit {
  private readonly datePipe = new DatePipe('en-US');
  private readonly auth = inject(AuthService);
  private readonly context = inject(ProjectContextService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snack = inject(MatSnackBar);

  protected readonly STATUS_META = PROJECT_STATUS_META;
  protected readonly ASSIGNMENT_LABELS = ASSIGNMENT_LABELS;
  protected readonly statusOptions = Object.entries(PROJECT_STATUS_META) as [ProjectContextStatus, { label: string }][];

  protected readonly user = this.auth.user;
  protected readonly isAdmin = computed(() => this.auth.isOrgAdmin() || this.auth.isSuperAdmin());
  protected readonly current = this.context.active;
  protected readonly lastProjectId = signal<string | null>(null);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly data = signal<ProjectSelection | null>(null);
  protected readonly entering = signal<string | null>(null);
  /** The previous project was refused by the API (unassigned / closed). */
  protected readonly unavailable = signal(false);

  protected readonly search = signal('');
  protected readonly status = signal<StatusFilter>('ALL');
  protected readonly sortBy = signal<ProjectSortField>('name');

  protected readonly visible = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.status();
    const items = (this.data()?.items ?? []).filter((p) =>
      (status === 'ALL' || p.status === status)
      && (!term || [p.projectName, p.code, p.clientName ?? ''].some((v) => v.toLowerCase().includes(term))));
    const by = this.sortBy();
    return [...items].sort((a, b) => {
      if (by === 'startDate') return (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999');
      if (by === 'progress') return (b.progressPercent ?? -1) - (a.progressPercent ?? -1) || a.projectName.localeCompare(b.projectName);
      return a.projectName.localeCompare(b.projectName);
    });
  });
  protected readonly hasFilters = computed(() => !!this.search().trim() || this.status() !== 'ALL');

  ngOnInit(): void {
    this.unavailable.set(this.route.snapshot.queryParamMap.get('reason') === 'unavailable');
    this.lastProjectId.set(this.context.lastProjectId());
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.data.set(await this.context.list());
    } catch (e) {
      this.error.set(this.messageOf(e, 'Your projects could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** "Back to <current project>" — re-validated like any other choice. */
  protected continueCurrent(projectId: string): void {
    void this.enter({ id: projectId, canEnter: true } as ProjectCard);
  }

  protected async enter(p: ProjectCard): Promise<void> {
    if (!p.canEnter || this.entering()) return;
    this.entering.set(p.id);
    try {
      await this.context.select(p.id);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      const target = returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith('/select-project')
        ? returnUrl : this.auth.landingRoute();
      await this.router.navigateByUrl(target);
    } catch (e) {
      this.snack.open(this.messageOf(e, 'This project could not be opened.'), 'Dismiss', { duration: 6000, panelClass: 'error-snackbar' });
      void this.load();
    } finally {
      this.entering.set(null);
    }
  }

  protected clearFilters(): void {
    this.search.set('');
    this.status.set('ALL');
  }

  protected logout(): void {
    this.auth.logout();
  }

  /** The details the compact card leaves out, shown on hover. */
  protected details(p: ProjectCard): string {
    const day = (v: string | null | undefined) => (v ? this.datePipe.transform(v, 'dd MMM yyyy') : '—');
    return [
      `Client: ${p.clientName || '—'}`,
      `Location: ${p.location || '—'}`,
      `Project Manager: ${p.projectManagerName || '—'}`,
      `Start: ${day(p.startDate)} · Planned completion: ${day(p.plannedCompletionDate)}`,
      ...(p.actualCompletionDate ? [`Completed on: ${day(p.actualCompletionDate)}`] : []),
      `Your access: ${ASSIGNMENT_LABELS[p.assignment]}`,
    ].join('\n');
  }

  protected isCurrent(p: ProjectCard): boolean {
    return this.current()?.projectId === p.id;
  }

  private messageOf(e: unknown, fallback: string): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return 'The server could not be reached. Check your connection and try again.';
      if (e.status === 403 && typeof e.error?.message === 'string') return e.error.message;
    }
    return fallback;
  }
}
