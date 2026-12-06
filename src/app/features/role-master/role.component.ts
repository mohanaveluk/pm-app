import { ChangeDetectionStrategy, Component, ViewContainerRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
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
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { PermissionService } from '../../core/rbac/permission.service';
import { PERMISSIONS } from '../../core/rbac/permissions.const';
import { RoleStore } from './store/role.store';
import { ROLE_TYPE_OPTIONS, Role, RoleSortField, RoleType, roleTypeLabel } from './models/role.model';
import {
  RoleFormDialogComponent, RoleFormDialogData, RoleFormDialogResult,
} from './components/role-form-dialog/role-form-dialog.component';
import { RoleViewDialogComponent, RoleViewDialogData } from './components/role-view-dialog/role-view-dialog.component';
import { RoleDeleteDialogComponent, RoleDeleteDialogData } from './components/role-delete-dialog/role-delete-dialog.component';

interface ColumnDef {
  key: string;
  label: string;
  alwaysVisible?: boolean;
  /** Present only for the fields the backend query DTO can sort on. */
  sortField?: RoleSortField;
}

const COLUMN_DEFS: ColumnDef[] = [
  { key: 'actions', label: 'Actions', alwaysVisible: true },
  { key: 'code', label: 'Code', alwaysVisible: true, sortField: 'code' },
  { key: 'name', label: 'Name', alwaysVisible: true, sortField: 'name' },
  { key: 'roleType', label: 'Role Type', alwaysVisible: true, sortField: 'roleType' },
  { key: 'description', label: 'Description' },
  { key: 'userCount', label: 'Users' },
  { key: 'status', label: 'Status', alwaysVisible: true },
  { key: 'createdBy', label: 'Created By' },
  { key: 'createdAt', label: 'Created At', sortField: 'createdAt' },
  { key: 'updatedBy', label: 'Updated By' },
  { key: 'updatedAt', label: 'Updated At' },
];

const DEFAULT_HIDDEN_COLUMNS = new Set(['createdBy', 'updatedBy', 'updatedAt']);

/**
 * Role Master — the roles of the signed-in administrator's organization, each
 * with its code and addressed by its unique guid. Each role is Internal (staff)
 * or External (vendor-side users); the user screens offer only the roles of
 * the user's type. Built-in roles (the ones the application's permissions are
 * written against) can be described but not renamed, retyped, deactivated or
 * deleted.
 *
 * Same page chrome, toolbar, filters, table, dialogs, RBAC and error handling
 * as the Department / Project Type masters (no Organization or Display Order).
 */
@Component({
  selector: 'app-role',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RoleStore],
  imports: [
    CommonModule, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule,
    MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule, MatSortModule, MatPaginatorModule,
    MatChipsModule, MatProgressSpinnerModule, MatCheckboxModule, MatDividerModule,
  ],
  templateUrl: './role.component.html',
  styleUrl: './role.component.scss',
})
export class RoleComponent {
  protected readonly store = inject(RoleStore);
  private readonly permissionService = inject(PermissionService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly viewContainerRef = inject(ViewContainerRef);

  protected readonly PERMISSIONS = PERMISSIONS;
  protected readonly columnDefs = COLUMN_DEFS;
  protected readonly roleTypeOptions = ROLE_TYPE_OPTIONS;
  protected readonly typeLabel = roleTypeLabel;

  protected readonly searchTerm = signal('');
  protected readonly isFullscreen = signal(false);
  protected readonly compactDensity = signal(false);
  protected readonly hiddenColumns = signal(new Set(DEFAULT_HIDDEN_COLUMNS));

  protected readonly displayedColumns = computed(() =>
    this.columnDefs.filter((c) => !this.hiddenColumns().has(c.key)).map((c) => c.key),
  );

  /** Placeholder rows for the skeleton loading state. */
  protected readonly skeletonRows = Array.from({ length: 6 });

  can(permission: string): boolean {
    return this.permissionService.hasPermission(permission);
  }

  /** Built-in roles can be edited (description, remarks) but not deactivated or deleted. */
  canChange(role: Role, permission: string): boolean {
    if (permission === PERMISSIONS.ROLES_UPDATE) return this.can(permission);
    return !role.isSystem && this.can(permission);
  }

  /** Activate / deactivate: not for built-in roles. */
  canToggle(role: Role): boolean {
    return !role.isSystem && this.can(PERMISSIONS.ROLES_UPDATE);
  }

  trackByRoleGuid(_index: number, role: Role): string {
    return role.guid;
  }

  // ── Search / filter / sort / paging ────────────────────────────────

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchTerm.set(value);
    this.store.onSearchInput(value);
  }

  onSearchEnter(): void {
    this.store.applySearch(this.searchTerm());
  }

  clearSearch(): void {
    this.searchTerm.set('');
    this.store.applySearch('');
  }

  onStatusFilterChange(status: 'all' | 'active' | 'inactive'): void {
    this.store.setFilter({ status });
  }

  onRoleTypeFilterChange(roleType: 'all' | RoleType): void {
    this.store.setFilter({ roleType });
  }

  resetFilters(): void {
    this.searchTerm.set('');
    this.store.resetFilters();
  }

  onSortChange(sort: Sort): void {
    if (!sort.direction) {
      this.store.setSort('name', 'asc');
      return;
    }
    this.store.setSort(sort.active as RoleSortField, sort.direction);
  }

  onPageChange(event: PageEvent): void {
    this.store.setPage(event.pageIndex, event.pageSize);
  }

  // ── Table chrome ───────────────────────────────────────────────────

  toggleColumn(key: string): void {
    this.hiddenColumns.update((hidden) => {
      const next = new Set(hidden);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  isColumnVisible(key: string): boolean {
    return !this.hiddenColumns().has(key);
  }

  resetColumns(): void {
    this.hiddenColumns.set(new Set(DEFAULT_HIDDEN_COLUMNS));
  }

  toggleDensity(): void {
    this.compactDensity.update((v) => !v);
  }

  toggleFullscreen(): void {
    this.isFullscreen.update((v) => !v);
  }

  /** Escape leaves fullscreen — matches keyboard expectations for a full-page overlay. */
  onEscape(): void {
    if (this.isFullscreen()) this.isFullscreen.set(false);
  }

  print(): void {
    window.print();
  }

  // ── Export (client-side, the rows already loaded) ─────────────────

  exportCsv(): void {
    const rows = this.store.roles();
    if (!rows.length) {
      this.snack.open('No data to export', 'Close', { duration: 3000 });
      return;
    }
    const header = ['Code', 'Name', 'Role Type', 'Built-in', 'Description', 'Users', 'Status', 'Created By', 'Created At', 'Updated By', 'Updated At'];
    const lines = rows.map((r) => [
      r.code ?? '',
      r.name,
      roleTypeLabel(r.roleType),
      r.isSystem ? 'Yes' : 'No',
      r.description ?? '',
      String(r.userCount),
      r.isActive ? 'Active' : 'Inactive',
      r.createdBy ?? '',
      r.createdAt ?? '',
      r.updatedBy ?? '',
      r.updatedAt ?? '',
    ].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));

    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `roles-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    this.snack.open('Exported current view to CSV', 'OK', { duration: 3000 });
  }

  exportComingSoon(feature: string): void {
    this.snack.open(`${feature} is coming soon.`, 'Dismiss', { duration: 2500 });
  }

  // ── Row actions ────────────────────────────────────────────────────

  openCreateDialog(): void {
    this.openFormDialog({ mode: 'create' });
  }

  openEditDialog(role: Role, event?: Event): void {
    event?.stopPropagation();
    this.openFormDialog({ mode: 'edit', roleGuid: role.guid });
  }

  /** Duplicate works for built-in roles too: it starts a new role from it. */
  openDuplicateDialog(role: Role, event?: Event): void {
    event?.stopPropagation();
    const ref = this.dialog.open<RoleFormDialogComponent, RoleFormDialogData, RoleFormDialogResult>(
      RoleFormDialogComponent,
      { width: '760px', maxWidth: '95vw', disableClose: true, viewContainerRef: this.viewContainerRef, data: { mode: 'create' } },
    );
    ref.componentInstance.prefill({
      name: `${role.name} (Copy)`,
      roleType: role.roleType,
      description: role.description ?? '',
      remarks: role.remarks ?? '',
    });
  }

  copyRoleCode(role: Role, event?: Event): void {
    event?.stopPropagation();
    if (!role.code) return;
    navigator.clipboard?.writeText(role.code).then(() => {
      this.snack.open(`Copied "${role.code}" to clipboard`, 'OK', { duration: 2000 });
    });
  }

  private openFormDialog(data: RoleFormDialogData): void {
    this.dialog.open<RoleFormDialogComponent, RoleFormDialogData, RoleFormDialogResult>(
      RoleFormDialogComponent,
      { width: '760px', maxWidth: '95vw', disableClose: true, viewContainerRef: this.viewContainerRef, data },
    );
  }

  async openViewDialog(role: Role, event?: Event): Promise<void> {
    event?.stopPropagation();
    // Re-fetch so the dialog shows the freshest record rather than a stale grid row.
    let full = role;
    try {
      full = await this.store.getRoleByGuid(role.guid);
    } catch {
      // Fall back to the row we already have — the dialog is read-only either way.
    }
    this.dialog.open<RoleViewDialogComponent, RoleViewDialogData>(
      RoleViewDialogComponent,
      { width: '600px', maxWidth: '95vw', data: { role: full } },
    );
  }

  async deleteRole(role: Role, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (role.isSystem) return;
    const ref = this.dialog.open<RoleDeleteDialogComponent, RoleDeleteDialogData, boolean>(
      RoleDeleteDialogComponent,
      { width: '460px', maxWidth: '95vw', data: { role } },
    );
    const confirmed = await firstValueFrom(ref.afterClosed());
    if (!confirmed) return;
    try {
      await this.store.deleteRole(role);
    } catch {
      // Store already surfaced a snackbar with the failure reason.
    }
  }

  async toggleActive(role: Role, event?: Event): Promise<void> {
    event?.stopPropagation();
    if (role.isSystem) return;
    try {
      await this.store.toggleActive(role);
    } catch {
      // Store already surfaced a snackbar with the failure reason.
    }
  }

  onStatusChipClick(role: Role, event: Event): void {
    if (!this.canToggle(role)) return;
    this.toggleActive(role, event);
  }
}
