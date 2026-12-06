import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, Subject, lastValueFrom, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { PreferencesService } from '../../../core/services/preferences.service';
import { BidOpeningAuthorizersService } from '../services/bid-opening-authorizers.service';
import {
  AuthorizationFilter, AuthorizationRequest, AuthorizationSortField, AuthorizationStatus, BidOpeningAuthorization,
  DEFAULT_AUTHORIZATION_FILTER,
} from '../models/bid-opening.model';

/** Page store of the Bid Opening Authorizers list (provided by the page). */
@Injectable()
export class BidOpeningAuthorizersStore {
  private readonly api = inject(BidOpeningAuthorizersService);
  private readonly snack = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly prefs = inject(PreferencesService);
  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<{ key: 'search' | 'client'; value: string }>();

  readonly items = signal<BidOpeningAuthorization[]>([]);
  readonly totalCount = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  readonly page = signal(0);
  /** The user's default page size (Preferences). */
  readonly pageSize = signal(this.prefs.preferences().defaultPageSize);
  readonly sortBy = signal<AuthorizationSortField>('createdAt');
  readonly sortDirection = signal<'asc' | 'desc'>('desc');
  readonly filter = signal<AuthorizationFilter>({ ...DEFAULT_AUTHORIZATION_FILTER });

  readonly isEmpty = computed(() => !this.loading() && !this.error() && !this.items().length);
  readonly hasActiveFilters = computed(() => {
    const f = this.filter();
    return !!(f.search || f.client || f.userType !== 'all' || f.status !== 'all');
  });

  constructor() {
    this.reload$.pipe(switchMap(() => this.fetch()), takeUntilDestroyed(this.destroyRef)).subscribe();
    this.search$.pipe(
      debounceTime(350),
      distinctUntilChanged((a, b) => a.key === b.key && a.value === b.value),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ key, value }) => this.setFilter({ [key]: value } as Partial<AuthorizationFilter>));
    this.reload$.next();
  }

  refresh(): void { this.reload$.next(); }
  typeSearch(key: 'search' | 'client', value: string): void { this.search$.next({ key, value }); }

  setFilter(partial: Partial<AuthorizationFilter>): void {
    this.filter.update((f) => ({ ...f, ...partial }));
    this.page.set(0);
    this.reload$.next();
  }

  resetFilters(): void {
    this.filter.set({ ...DEFAULT_AUTHORIZATION_FILTER });
    this.page.set(0);
    this.reload$.next();
  }

  setPage(page: number, size: number): void {
    this.page.set(page);
    this.pageSize.set(size);
    this.reload$.next();
  }

  setSort(field: AuthorizationSortField, direction: 'asc' | 'desc'): void {
    this.sortBy.set(field);
    this.sortDirection.set(direction);
    this.reload$.next();
  }

  async get(id: string): Promise<BidOpeningAuthorization> {
    return (await lastValueFrom(this.api.get(id))).data;
  }

  async save(id: string | null, body: AuthorizationRequest): Promise<BidOpeningAuthorization> {
    this.saving.set(true);
    try {
      const res = await lastValueFrom(id ? this.api.update(id, body) : this.api.create(body));
      this.snack.open(id ? 'Bid opening authorizers updated' : 'Bid opening authorizers assigned — the users have been emailed', 'OK', { duration: 4000 });
      this.reload$.next();
      return res.data;
    } catch (err) {
      throw this.fail(err, 'Unable to save the bid opening authorizers');
    } finally {
      this.saving.set(false);
    }
  }

  async setStatus(a: BidOpeningAuthorization, status: AuthorizationStatus): Promise<void> {
    try {
      await lastValueFrom(this.api.setStatus(a.id, status));
      this.snack.open(status === 'ACTIVE' ? 'Authorization activated' : 'Authorization deactivated', 'OK', { duration: 3000 });
      this.reload$.next();
    } catch (err) {
      throw this.fail(err, 'Unable to change the status');
    }
  }

  async revoke(a: BidOpeningAuthorization, assignmentId: string): Promise<BidOpeningAuthorization> {
    try {
      const res = await lastValueFrom(this.api.revokeUser(a.id, assignmentId));
      this.snack.open('Authorization revoked', 'OK', { duration: 3000 });
      this.reload$.next();
      return res.data;
    } catch (err) {
      throw this.fail(err, 'Unable to revoke the authorization');
    }
  }

  async resend(a: BidOpeningAuthorization, assignmentId: string): Promise<BidOpeningAuthorization> {
    try {
      const res = await lastValueFrom(this.api.resendInvitation(a.id, assignmentId));
      this.snack.open('Invitation sent', 'OK', { duration: 3000 });
      return res.data;
    } catch (err) {
      throw this.fail(err, 'Unable to send the invitation');
    }
  }

  async remove(a: BidOpeningAuthorization): Promise<void> {
    try {
      await lastValueFrom(this.api.remove(a.id));
      this.snack.open('Bid opening authorization deleted', 'OK', { duration: 3000 });
      this.reload$.next();
    } catch (err) {
      throw this.fail(err, 'Unable to delete the authorization');
    }
  }

  private fetch(): Observable<void> {
    this.loading.set(true);
    this.error.set(null);
    const f = this.filter();
    return this.api.list({
      page: this.page() + 1, limit: this.pageSize(), sortBy: this.sortBy(), sortOrder: this.sortDirection() === 'asc' ? 'ASC' : 'DESC',
      search: f.search || undefined, client: f.client || undefined,
      userType: f.userType === 'all' ? undefined : f.userType, status: f.status === 'all' ? undefined : f.status,
    }).pipe(
      map((res) => {
        this.items.set(res.data?.items ?? []);
        this.totalCount.set(res.data?.total ?? 0);
        this.loading.set(false);
      }),
      catchError((err: HttpErrorResponse) => {
        this.error.set(this.message(err, 'Unable to load the bid opening authorizers.'));
        this.items.set([]);
        this.totalCount.set(0);
        this.loading.set(false);
        return of(void 0);
      }),
    );
  }

  private message(err: HttpErrorResponse, fallback: string): string {
    switch (err?.status) {
      case 0: return 'Cannot reach the server. Check your connection and try again.';
      case 401: return 'Your session has expired. Please sign in again.';
      case 403: return err.error?.message || 'You do not have permission to manage bid opening authorizers.';
      case 404: return 'The authorization was not found. It may have been deleted.';
      case 400: case 409: case 422: {
        const m = err.error?.message;
        return Array.isArray(m) ? m.join('; ') : m || fallback;
      }
      case 500: return 'Something went wrong. Please try again.';
      default: return err?.error?.message || fallback;
    }
  }

  private fail(err: unknown, fallback: string): Error {
    const message = this.message(err as HttpErrorResponse, fallback);
    this.snack.open(message, 'Close', { duration: 6000, panelClass: ['error-snackbar'] });
    return new Error(message);
  }
}
