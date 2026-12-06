import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, lastValueFrom, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, tap } from 'rxjs/operators';
import { RoleService } from '../services/role.service';
import {
  DEFAULT_ROLE_FILTER, SortDirection, Role, RoleFilter, RoleSortField,
} from '../models/role.model';
import {
  CreateRoleRequest, UpdateRoleRequest, RoleQueryParams,
} from '../models/role-request.model';

const SEARCH_DEBOUNCE_MS = 350;

/**
 * Page-level signal store for the Role master. Provided by RoleComponent (not
 * root) so state resets on each visit and its subscriptions tear down with the
 * component. Status changes go through the same PUT as any other edit (no
 * dedicated enable/disable endpoint), like Department / Project Type.
 */
@Injectable()
export class RoleStore {
  private readonly service = inject(RoleService);
  private readonly snack = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  private readonly reload$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();

  readonly roles = signal<Role[]>([]);
  readonly totalCount = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly deleting = signal(false);

  readonly page = signal(0);
  readonly pageSize = signal(20);
  readonly sortBy = signal<RoleSortField>('name');
  readonly sortDirection = signal<SortDirection>('asc');
  readonly filter = signal<RoleFilter>({ ...DEFAULT_ROLE_FILTER });

  readonly isEmpty = computed(
    () => !this.loading() && !this.error() && this.roles().length === 0,
  );

  readonly hasActiveFilters = computed(() => {
    const f = this.filter();
    return !!(f.search || f.status !== 'all' || f.roleType !== 'all');
  });

  constructor() {
    this.reload$
      .pipe(
        switchMap(() => this.fetch()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.searchInput$
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((term) => this.applySearch(term));

    this.reload$.next();
  }

  /** Reloads the current page while preserving search, filters, sort and paging. */
  refresh(): void {
    this.reload$.next();
  }

  setPage(page: number, pageSize: number): void {
    this.page.set(page);
    this.pageSize.set(pageSize);
    this.reload$.next();
  }

  setSort(sortBy: RoleSortField, sortDirection: SortDirection): void {
    this.sortBy.set(sortBy);
    this.sortDirection.set(sortDirection);
    this.reload$.next();
  }

  /** Debounced as the user types; call applySearch() directly on Enter for an immediate search. */
  onSearchInput(term: string): void {
    this.searchInput$.next(term);
  }

  applySearch(term: string): void {
    this.filter.update((f) => ({ ...f, search: term }));
    this.page.set(0);
    this.reload$.next();
  }

  setFilter(partial: Partial<RoleFilter>): void {
    this.filter.update((f) => ({ ...f, ...partial }));
    this.page.set(0);
    this.reload$.next();
  }

  resetFilters(): void {
    this.filter.set({ ...DEFAULT_ROLE_FILTER });
    this.page.set(0);
    this.reload$.next();
  }

  // ── CRUD + lifecycle ───────────────────────────────────────────────

  async createRole(request: CreateRoleRequest): Promise<Role> {
    this.saving.set(true);
    try {
      const res = await lastValueFrom(this.service.createRole(request));
      this.snack.open('Role created successfully', 'OK', { duration: 3000 });
      this.reload$.next();
      return res.data;
    } catch (err) {
      throw this.toStoreError(err, 'Unable to save Role', {
        409: 'A role with this name already exists, or it is a built-in role name.',
        422: 'Please check the highlighted fields and try again.',
      });
    } finally {
      this.saving.set(false);
    }
  }

  async updateRole(guid: string, request: UpdateRoleRequest): Promise<Role> {
    this.saving.set(true);
    try {
      const res = await lastValueFrom(this.service.updateRole(guid, request));
      this.snack.open('Role updated successfully', 'OK', { duration: 3000 });
      this.reload$.next();
      return res.data;
    } catch (err) {
      throw this.toStoreError(err, 'Unable to save Role', {
        409: 'A role with this name already exists, or it is a built-in role name.',
        422: 'Please check the highlighted fields and try again.',
      });
    } finally {
      this.saving.set(false);
    }
  }

  async deleteRole(role: Role): Promise<void> {
    this.deleting.set(true);
    try {
      await lastValueFrom(this.service.deleteRole(role.guid));
      this.snack.open('Role deleted successfully', 'OK', { duration: 3000 });
      this.reload$.next();
    } catch (err) {
      throw this.toStoreError(err, 'Unable to delete Role', {
        409: 'This role is assigned to users and cannot be deleted — give them another role, or deactivate it.',
      });
    } finally {
      this.deleting.set(false);
    }
  }

  /** Flips the active flag through the same PUT the edit form uses. */
  async toggleActive(role: Role): Promise<void> {
    const nextActive = !role.isActive;
    try {
      await lastValueFrom(this.service.updateRole(role.guid, { isActive: nextActive }));
      this.snack.open(nextActive ? 'Role activated' : 'Role deactivated', 'OK', { duration: 3000 });
      this.reload$.next();
    } catch (err) {
      throw this.toStoreError(err, `Unable to ${nextActive ? 'activate' : 'deactivate'} Role`, {
        409: 'The status of this role cannot be changed right now.',
      });
    }
  }

  async getRoleByGuid(guid: string): Promise<Role> {
    const res = await lastValueFrom(this.service.getRoleByGuid(guid));
    return res.data;
  }

  private fetch(): Observable<void> {
    this.loading.set(true);
    this.error.set(null);

    const f = this.filter();
    const params: RoleQueryParams = {
      page: this.page() + 1,
      limit: this.pageSize(),
      sortBy: this.sortBy(),
      sortOrder: this.sortDirection() === 'asc' ? 'ASC' : 'DESC',
      search: f.search || undefined,
      isActive: f.status === 'all' ? undefined : f.status === 'active',
      roleType: f.roleType === 'all' ? undefined : f.roleType,
    };

    return this.service.getRoles(params).pipe(
      tap((res) => {
        const paged = res.data;
        this.roles.set(paged?.items ?? []);
        this.totalCount.set(paged?.total ?? 0);
        this.totalPages.set(paged?.totalPages ?? 0);
        this.loading.set(false);
      }),
      switchMap(() => of(void 0)),
      // Keeps the long-lived reload$ pipeline alive after a failed request
      // instead of letting the error terminate the outer subscription.
      catchError((err: HttpErrorResponse) => {
        this.error.set(this.messageForStatus(err, 'Unable to load roles. Please try again.', {
          403: 'You do not have permission to view roles.',
        }));
        this.roles.set([]);
        this.totalCount.set(0);
        this.loading.set(false);
        return of(void 0);
      }),
    );
  }

  /**
   * Maps an HTTP failure onto a message safe to show a user. Raw API/SQL text is
   * only surfaced when the backend sent a deliberate `message` field.
   */
  private messageForStatus(
    err: HttpErrorResponse,
    fallback: string,
    statusMessages: Record<number, string> = {},
  ): string {
    const status = err?.status;
    if (status && statusMessages[status]) return statusMessages[status];

    switch (status) {
      case 0:   return 'Cannot reach the server. Check your connection and try again.';
      case 400: return err.error?.message || 'The submitted data is invalid. Please review and try again.';
      case 401: return 'Your session has expired. Please sign in again.';
      case 403: return 'You do not have permission to perform this operation.';
      case 404: return 'Role could not be found. It may have been deleted.';
      case 409: return err.error?.message || 'This operation conflicts with existing data.';
      case 422: return err.error?.message || 'The submitted data failed validation. Please review and try again.';
      case 500: return 'Something went wrong. Please try again.';
      default:  return err?.error?.message || fallback;
    }
  }

  private toStoreError(err: unknown, fallback: string, statusMessages: Record<number, string> = {}): Error {
    const httpErr = err as HttpErrorResponse;
    const message = this.messageForStatus(httpErr, fallback, statusMessages);
    this.snack.open(message, 'Close', { duration: 5000, panelClass: ['error-snackbar'] });
    return new Error(message);
  }
}
