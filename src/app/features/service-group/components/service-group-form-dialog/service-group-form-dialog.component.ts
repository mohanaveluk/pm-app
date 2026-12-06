import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import {
  AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators,
} from '@angular/forms';
import { MatDialog, MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { ServiceGroupStore } from '../../store/service-group.store';
import {
  ALL_PERMISSIONS, CORE_PERMISSIONS, PermissionType, ServiceGroup,
} from '../../models/service-group.model';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';

export interface ServiceGroupFormDialogData {
  mode: 'create' | 'edit';
  /** Required in edit mode. */
  serviceGroupId?: string;
}

export type ServiceGroupFormDialogResult = { action: 'saved' } | undefined;

/** Activity id → granted permissions. An activity with no permission is not assigned. */
export type ActivityGrants = Record<string, PermissionType[]>;

const CODE_PATTERN = /^[A-Za-z0-9_]+$/;

const PERMISSION_LABELS: Record<PermissionType, string> = {
  VIEW: 'View', CREATE: 'Create', MODIFY: 'Modify', DELETE: 'Delete', APPROVE: 'Approve',
  EXPORT: 'Export', IMPORT: 'Import', PRINT: 'Print', SHARE: 'Share', ARCHIVE: 'Archive',
  RESTORE: 'Restore', EXECUTE: 'Execute', CONFIGURE: 'Configure', ASSIGN: 'Assign', PUBLISH: 'Publish',
};

function atLeastOneActivityValidator(control: AbstractControl): ValidationErrors | null {
  const grants = (control.value ?? {}) as ActivityGrants;
  return Object.values(grants).some((p) => p.length > 0) ? null : { required: true };
}

@Component({
  selector: 'app-service-group-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatButtonModule, MatIconModule, MatSlideToggleModule, MatProgressSpinnerModule, MatDividerModule,
    MatTooltipModule, MatCheckboxModule, MatMenuModule, MatButtonToggleModule,
  ],
  templateUrl: './service-group-form-dialog.component.html',
  styleUrl: './service-group-form-dialog.component.scss',
})
export class ServiceGroupFormDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<ServiceGroupFormDialogComponent, ServiceGroupFormDialogResult>);
  private readonly dialog = inject(MatDialog);
  protected readonly store = inject(ServiceGroupStore);
  protected readonly data = inject<ServiceGroupFormDialogData>(MAT_DIALOG_DATA);

  protected readonly isEdit = this.data.mode === 'edit';
  protected readonly loading = signal(this.isEdit);
  protected readonly loadError = signal('');
  protected readonly saving = this.store.saving;

  /** The table columns; the other permission types sit behind each row's "More" menu. */
  protected readonly corePermissions = CORE_PERMISSIONS;
  protected readonly extraPermissions = ALL_PERMISSIONS.filter((p) => !CORE_PERMISSIONS.includes(p));
  protected readonly label = (p: PermissionType) => PERMISSION_LABELS[p];

  /** Search text and the "All / Assigned / Not assigned" view of the activity table. */
  protected readonly search = signal('');
  protected readonly show = signal<'all' | 'assigned' | 'unassigned'>('all');

  /** Assigned activities that are no longer active: the API refuses them, so they are dropped on save. */
  protected readonly droppedInactive = signal<string[]>([]);

  private currentGroup: ServiceGroup | null = null;

  protected readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(50), Validators.pattern(CODE_PATTERN)]],
    name: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(CODE_PATTERN)]],
    description: [''],
    remarks: [''],
    isDefault: [false],
    isActive: [true],
    activities: this.fb.nonNullable.control<ActivityGrants>({}, atLeastOneActivityValidator),
  });

  private readonly grants = toSignal(this.form.controls.activities.valueChanges, {
    initialValue: this.form.controls.activities.value,
  });

  /** Every active activity type of the organization — all of them, whether assigned or not. */
  protected readonly activities = this.store.availableActivities;

  protected readonly assignedCount = computed(
    () => this.activities().filter((a) => (this.grants()[a.id]?.length ?? 0) > 0).length,
  );

  protected readonly visibleActivities = computed(() => {
    const term = this.search().trim().toLowerCase();
    const show = this.show();
    const grants = this.grants();
    return this.activities().filter((a) => {
      const assigned = (grants[a.id]?.length ?? 0) > 0;
      if (show === 'assigned' && !assigned) return false;
      if (show === 'unassigned' && assigned) return false;
      if (!term) return true;
      return [a.name, a.code, a.shortName, a.moduleGroup].some((v) => v?.toLowerCase().includes(term));
    });
  });

  ngOnInit(): void {
    if (this.isEdit) this.loadGroup(this.data.serviceGroupId!);
  }

  private async loadGroup(id: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const group = await this.store.getServiceGroupById(id);
      this.currentGroup = group;
      const grants: ActivityGrants = {};
      for (const activity of group.activities) {
        const allowed = activity.permissions.filter((p) => p.isAllowed).map((p) => p.permissionType);
        if (allowed.length) grants[activity.activityId] = allowed;
      }
      this.form.patchValue({
        code: group.code,
        name: group.name,
        description: group.description ?? '',
        remarks: group.remarks ?? '',
        isDefault: group.isDefault,
        isActive: group.isActive,
        activities: grants,
      });
      this.droppedInactive.set(
        group.activities.filter((a) => !a.isActive).map((a) => a.activityName),
      );
      // Code and name are permanently immutable — lock them even in edit mode.
      this.form.controls.code.disable();
      this.form.controls.name.disable();
      this.form.markAsPristine();
    } catch {
      this.loadError.set('Unable to load Service Group details. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  // ── Activity table ────────────────────────────────────────────────

  protected has(activityId: string, permission: PermissionType): boolean {
    return this.grants()[activityId]?.includes(permission) ?? false;
  }

  /** Permissions of the row beyond the five table columns. */
  protected extrasOf(activityId: string): PermissionType[] {
    return (this.grants()[activityId] ?? []).filter((p) => !CORE_PERMISSIONS.includes(p));
  }

  protected rowState(activityId: string): 'all' | 'some' | 'none' {
    const granted = this.grants()[activityId] ?? [];
    if (granted.length === 0) return 'none';
    return CORE_PERMISSIONS.every((p) => granted.includes(p)) ? 'all' : 'some';
  }

  protected columnState(permission: PermissionType): 'all' | 'some' | 'none' {
    const rows = this.visibleActivities();
    const count = rows.filter((a) => this.has(a.id, permission)).length;
    if (count === 0) return 'none';
    return count === rows.length ? 'all' : 'some';
  }

  togglePermission(activityId: string, permission: PermissionType): void {
    const current = this.grants()[activityId] ?? [];
    this.setRow(
      activityId,
      current.includes(permission) ? current.filter((p) => p !== permission) : [...current, permission],
    );
  }

  /** One click for a whole activity type: grant the five actions, or — when they are all granted — remove every permission. */
  toggleRow(activityId: string): void {
    const current = this.grants()[activityId] ?? [];
    if (this.rowState(activityId) === 'all') {
      this.setRow(activityId, []);
    } else {
      this.setRow(activityId, [...current, ...CORE_PERMISSIONS.filter((p) => !current.includes(p))]);
    }
  }

  /** A column header ticks or unticks that action for every activity currently listed (search and view apply). */
  toggleColumn(permission: PermissionType): void {
    const grant = this.columnState(permission) !== 'all';
    const next = { ...this.grants() };
    for (const a of this.visibleActivities()) {
      const current = next[a.id] ?? [];
      next[a.id] = grant
        ? current.includes(permission) ? current : [...current, permission]
        : current.filter((p) => p !== permission);
    }
    this.writeGrants(next);
  }

  /** Clears every permission of the activities currently listed. */
  clearVisible(): void {
    const next = { ...this.grants() };
    for (const a of this.visibleActivities()) next[a.id] = [];
    this.writeGrants(next);
  }

  private setRow(activityId: string, permissions: PermissionType[]): void {
    this.writeGrants({ ...this.grants(), [activityId]: permissions });
  }

  private writeGrants(next: ActivityGrants): void {
    const control = this.form.controls.activities;
    control.setValue(next);
    control.markAsDirty();
    control.markAsTouched();
  }


  // ── Save / cancel ────────────────────────────────────────────────

  onCodeInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value.toUpperCase();
    this.form.controls.code.setValue(value);
  }

  /** Only active activities with at least one permission are sent; the API replaces the whole set. */
  private activitiesPayload(): { activityId: string; permissions: PermissionType[] }[] {
    const grants = this.grants();
    return this.activities()
      .filter((a) => (grants[a.id]?.length ?? 0) > 0)
      .map((a) => ({ activityId: a.id, permissions: ALL_PERMISSIONS.filter((p) => grants[a.id].includes(p)) }));
  }

  async save(): Promise<void> {
    if (this.saving()) return;

    this.form.markAllAsTouched();
    const activities = this.activitiesPayload();
    if (this.form.invalid || activities.length === 0) return;

    const v = this.form.getRawValue();
    try {
      if (this.isEdit && this.currentGroup) {
        await this.store.updateServiceGroup(this.currentGroup.id, {
          description: v.description.trim() || undefined,
          remarks: v.remarks.trim() || undefined,
          isDefault: v.isDefault,
          isActive: v.isActive,
          activities,
        });
      } else {
        await this.store.createServiceGroup({
          code: v.code,
          name: v.name.trim(),
          description: v.description.trim() || undefined,
          remarks: v.remarks.trim() || undefined,
          isDefault: v.isDefault,
          isActive: v.isActive,
          activities,
        });
      }
      this.dialogRef.close({ action: 'saved' });
    } catch {
      // Store already surfaced a snackbar; keep the dialog open so the user can correct and retry.
    }
  }

  cancel(): void {
    if (!this.form.dirty) {
      this.dialogRef.close(undefined);
      return;
    }
    this.dialog
      .open(ConfirmDialogComponent, {
        width: '420px',
        data: {
          title: 'Discard Changes?',
          message: 'You have unsaved changes. Discard them and close?',
          confirmText: 'Discard',
          color: 'warn',
          icon: 'warning',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.dialogRef.close(undefined);
      });
  }

  err(field: 'code' | 'name'): string {
    const control = this.form.controls[field];
    if (!control.touched || !control.errors) return '';
    if (control.errors['required']) return 'This field is required';
    if (control.errors['maxlength']) return `Maximum ${control.errors['maxlength'].requiredLength} characters`;
    if (control.errors['pattern']) return 'Only letters, numbers and underscore (_) are allowed.';
    return '';
  }
}
