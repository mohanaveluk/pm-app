import { ChangeDetectionStrategy, Component, HostListener, ViewContainerRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { firstValueFrom } from 'rxjs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PermissionService } from '../../core/rbac/permission.service';
import { PERMISSIONS } from '../../core/rbac/permissions.const';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { BidOpeningAuthorizersStore } from './store/bid-opening-authorizers.store';
import {
  AuthorizationSortField, AuthorizationStatus, AuthorizedUserType, BidOpeningAuthorization, initialsOf,
} from './models/bid-opening.model';
import { AuthorizerDrawerComponent, AuthorizerDrawerData, AuthorizerDrawerResult } from './components/authorizer-drawer/authorizer-drawer.component';
import { AuthorizerViewDialogComponent, AuthorizerViewDialogData } from './components/authorizer-view-dialog/authorizer-view-dialog.component';

interface ColumnDef { key: string; label: string; alwaysVisible?: boolean }

const COLUMN_DEFS: ColumnDef[] = [
  { key: 'actions', label: 'Actions', alwaysVisible: true },
  { key: 'project', label: 'Project Code / Name', alwaysVisible: true },
  { key: 'client', label: 'Client' },
  { key: 'users', label: 'Authorized Users', alwaysVisible: true },
  { key: 'internal', label: 'Internal Users' },
  { key: 'external', label: 'External Users' },
  { key: 'minimum', label: 'Minimum Opening Requirement' },
  { key: 'status', label: 'Status', alwaysVisible: true },
  { key: 'createdBy', label: 'Created By' },
  { key: 'createdAt', label: 'Created Date' },
];
const DEFAULT_HIDDEN = ['createdBy'];
const COLUMNS_KEY = 'boa.hiddenColumns';
const AVATAR_LIMIT = 4;

/**
 * Bid Opening Authorizers — who may take part in opening each project's sealed
 * bids, and how many of them an opening needs. Same chrome as the
 * User–Project Mapping master; assigning and editing happen in a right-hand
 * drawer (full screen on phones).
 */
@Component({
  selector: 'app-bid-opening-authorizers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [BidOpeningAuthorizersStore],
  imports: [
    DatePipe, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, MatTableModule, MatSortModule, MatPaginatorModule, MatCheckboxModule, MatDividerModule,
  ],
  templateUrl: './bid-opening-authorizers.component.html',
  styleUrls: ['../user-project-mapping/user-project-mapping.component.scss', './bid-opening-authorizers.component.scss'],
})
export class BidOpeningAuthorizersComponent {
  protected readonly store = inject(BidOpeningAuthorizersStore);
  private readonly permissions = inject(PermissionService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly breakpoints = inject(BreakpointObserver);

  protected readonly PERMISSIONS = PERMISSIONS;
  protected readonly columnDefs = COLUMN_DEFS;
  protected readonly avatarLimit = AVATAR_LIMIT;
  protected readonly initialsOf = initialsOf;
  protected readonly searchTerm = signal('');
  protected readonly clientTerm = signal('');
  protected readonly isFullscreen = signal(false);
  protected readonly compactDensity = signal(false);
  protected readonly hiddenColumns = signal<ReadonlySet<string>>(this.readHidden());
  private readonly isPhone = toSignal(this.breakpoints.observe('(max-width: 640px)').pipe(map((s) => s.matches)), { initialValue: false });

  protected readonly displayedColumns = computed(() =>
    this.columnDefs.filter((c) => c.alwaysVisible || !this.hiddenColumns().has(c.key)).map((c) => c.key));

  can(p: string): boolean { return this.permissions.hasPermission(p); }

  activeUsers(a: BidOpeningAuthorization) { return a.users.filter((u) => u.status === 'ACTIVE'); }
  hiddenNames(a: BidOpeningAuthorization): string {
    return this.activeUsers(a).slice(AVATAR_LIMIT).map((u) => u.name).join(', ');
  }

  // ── Filters / sort / paging ──────────────────────────────────────

  onSearch(event: Event): void {
    const v = (event.target as HTMLInputElement).value;
    this.searchTerm.set(v);
    this.store.typeSearch('search', v);
  }
  onClient(event: Event): void {
    const v = (event.target as HTMLInputElement).value;
    this.clientTerm.set(v);
    this.store.typeSearch('client', v);
  }
  clearSearch(): void { this.searchTerm.set(''); this.store.setFilter({ search: '' }); }
  clearClient(): void { this.clientTerm.set(''); this.store.setFilter({ client: '' }); }
  onUserType(v: 'all' | AuthorizedUserType): void { this.store.setFilter({ userType: v }); }
  onStatus(v: 'all' | AuthorizationStatus): void { this.store.setFilter({ status: v }); }
  resetFilters(): void { this.searchTerm.set(''); this.clientTerm.set(''); this.store.resetFilters(); }
  onSortChange(s: Sort): void {
    if (!s.direction) this.store.setSort('createdAt', 'desc');
    else this.store.setSort(s.active as AuthorizationSortField, s.direction);
  }
  onPage(e: PageEvent): void { this.store.setPage(e.pageIndex, e.pageSize); }

  // ── Table chrome ─────────────────────────────────────────────────

  toggleColumn(key: string): void {
    const next = new Set(this.hiddenColumns());
    if (next.has(key)) next.delete(key); else next.add(key);
    this.hiddenColumns.set(next);
    try { localStorage.setItem(COLUMNS_KEY, JSON.stringify([...next])); } catch { /* storage unavailable */ }
  }
  isColumnVisible(key: string): boolean { return !this.hiddenColumns().has(key); }
  resetColumns(): void { this.hiddenColumns.set(new Set(DEFAULT_HIDDEN)); try { localStorage.removeItem(COLUMNS_KEY); } catch { /* */ } }
  toggleDensity(): void { this.compactDensity.update((v) => !v); }
  toggleFullscreen(): void { this.isFullscreen.update((v) => !v); }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isFullscreen() && !this.dialog.openDialogs.length) this.isFullscreen.set(false);
  }

  // ── Actions ──────────────────────────────────────────────────────

  openAdd(): void { this.openDrawer({}); }

  openEdit(a: BidOpeningAuthorization, event?: Event): void {
    event?.stopPropagation();
    this.openDrawer({ authorizationId: a.id });
  }

  openView(a: BidOpeningAuthorization, event?: Event): void {
    event?.stopPropagation();
    const ref = this.dialog.open<AuthorizerViewDialogComponent, AuthorizerViewDialogData, 'edit' | undefined>(AuthorizerViewDialogComponent, {
      width: '860px', maxWidth: '95vw', viewContainerRef: this.viewContainerRef,
      data: { authorizationId: a.id, canManage: this.can(PERMISSIONS.BID_OPENING_AUTHORIZERS_MANAGE) },
    });
    ref.afterClosed().subscribe((r) => { if (r === 'edit') this.openEdit(a); });
  }

  async toggleStatus(a: BidOpeningAuthorization, event?: Event): Promise<void> {
    event?.stopPropagation();
    const next: AuthorizationStatus = a.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const ok = await this.confirm({
      title: next === 'INACTIVE' ? `Deactivate the authorizers of ${a.projectCode}?` : `Activate the authorizers of ${a.projectCode}?`,
      message: next === 'INACTIVE'
        ? 'No sealed bid of this project can be opened while the authorization is inactive. The users and settings are kept.'
        : 'The authorized users can take part in opening this project\'s sealed bids again.',
      confirmText: next === 'INACTIVE' ? 'Deactivate' : 'Activate',
      color: next === 'INACTIVE' ? 'warn' : 'primary',
      icon: next === 'INACTIVE' ? 'toggle_off' : 'toggle_on',
    });
    if (!ok) return;
    try { await this.store.setStatus(a, next); } catch { /* surfaced by the store */ }
  }

  async remove(a: BidOpeningAuthorization, event?: Event): Promise<void> {
    event?.stopPropagation();
    const ok = await this.confirm({
      title: `Delete the authorizers of ${a.projectCode}?`,
      message: `All ${a.activeUserCount} user authorization(s) of ${a.projectName} end. The history is kept. This cannot be undone.`,
      confirmText: 'Delete', color: 'warn', icon: 'delete',
    });
    if (!ok) return;
    try { await this.store.remove(a); } catch { /* surfaced by the store */ }
  }

  copyCode(a: BidOpeningAuthorization, event?: Event): void {
    event?.stopPropagation();
    navigator.clipboard?.writeText(a.projectCode).then(() => this.snack.open(`Copied "${a.projectCode}"`, 'OK', { duration: 2000 }));
  }

  exportCsv(): void {
    const header = ['Project Code', 'Project Name', 'Client', 'Authorized Users', 'Internal Users', 'External Users', 'Minimum Opening Requirement', 'Status', 'Created By', 'Created Date'];
    const rows = this.store.items().map((a) => [
      a.projectCode, a.projectName, a.clientName ?? '', this.activeUsers(a).map((u) => `${u.name} <${u.email}> (${u.userType.toLowerCase()})`).join('; '),
      String(a.internalUserCount), String(a.externalUserCount), String(a.requiredParticipants), a.status, a.createdBy ?? '', a.createdAt,
    ]);
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const url = URL.createObjectURL(new Blob([[header, ...rows].map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `bid-opening-authorizers-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  print(): void { window.print(); }

  private openDrawer(data: AuthorizerDrawerData): void {
    const phone = this.isPhone();
    const ref = this.dialog.open<AuthorizerDrawerComponent, AuthorizerDrawerData, AuthorizerDrawerResult>(AuthorizerDrawerComponent, {
      data, viewContainerRef: this.viewContainerRef,
      panelClass: ['upm-drawer-panel', ...(phone ? ['upm-drawer-panel--full'] : [])],
      position: { right: '0', top: '0' }, width: phone ? '100vw' : '720px', maxWidth: '100vw', height: '100%', maxHeight: '100vh',
      autoFocus: false, disableClose: true,
    });
    ref.afterClosed().subscribe((r) => {
      if (r && typeof r === 'object') this.openDrawer({ authorizationId: r.editId });
    });
  }

  private confirm(data: ConfirmDialogData): Promise<boolean | undefined> {
    return firstValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { width: '460px', maxWidth: '95vw', data }).afterClosed());
  }

  private readHidden(): ReadonlySet<string> {
    try {
      const raw = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? 'null');
      if (Array.isArray(raw)) return new Set(raw.filter((k) => typeof k === 'string'));
    } catch { /* storage unavailable */ }
    return new Set(DEFAULT_HIDDEN);
  }
}
