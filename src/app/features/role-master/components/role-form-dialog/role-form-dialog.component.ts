import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog, MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatRadioModule } from '@angular/material/radio';
import { RoleStore } from '../../store/role.store';
import { ROLE_TYPE_OPTIONS, Role, RoleType } from '../../models/role.model';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';

export interface RoleFormDialogData {
  mode: 'create' | 'edit';
  /** The role being edited — roles are addressed by their unique guid. */
  roleGuid?: string;
}

export type RoleFormDialogResult =
  | { action: 'saved'; role: Role; saveAndNew: boolean }
  | undefined;

/** Letters, digits, spaces and & ( ) - _ / . — as the API checks (surrounding spaces are trimmed on save). */
const ROLE_NAME_PATTERN = /^\s*[A-Za-z0-9][A-Za-z0-9 &()\-_/.]*$/;

/**
 * Create / Edit dialog for the Role master. The code is server-generated (a
 * per-organization sequence starting at 0001) and is only shown, read-only, in
 * the title when editing. Status is set on create (Active) and changed in edit.
 * The role type cannot change while users have the role (the API refuses it).
 * A built-in role keeps its name, type and status — only its description and
 * remarks can change.
 */
@Component({
  selector: 'app-role-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatButtonModule, MatIconModule, MatSlideToggleModule, MatProgressSpinnerModule,
    MatDividerModule, MatTooltipModule, MatRadioModule,
  ],
  templateUrl: './role-form-dialog.component.html',
  styleUrl: './role-form-dialog.component.scss',
})
export class RoleFormDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<RoleFormDialogComponent, RoleFormDialogResult>);
  private readonly dialog = inject(MatDialog);
  protected readonly store = inject(RoleStore);
  protected readonly data = inject<RoleFormDialogData>(MAT_DIALOG_DATA);

  protected readonly isEdit = this.data.mode === 'edit';
  protected readonly loading = signal(this.isEdit);
  protected readonly loadError = signal('');
  protected readonly saving = this.store.saving;
  protected readonly typeOptions = ROLE_TYPE_OPTIONS;
  /** The role's code (edit only — shown in the title). */
  protected readonly code = signal<string | null>(null);
  /** Users who have the role: its type is then locked. */
  protected readonly userCount = signal(0);
  /** A built-in role: name, type and status are fixed. */
  protected readonly isBuiltIn = signal(false);

  private current: Role | null = null;

  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100), Validators.pattern(ROLE_NAME_PATTERN)]],
    roleType: ['INTERNAL' as RoleType, [Validators.required]],
    isActive: [true],
    description: ['', [Validators.maxLength(2000)]],
    remarks: ['', [Validators.maxLength(2000)]],
  });

  ngOnInit(): void {
    if (this.isEdit && this.data.roleGuid) {
      void this.loadRole(this.data.roleGuid);
    }
  }

  private async loadRole(guid: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const role = await this.store.getRoleByGuid(guid);
      this.current = role;
      this.code.set(role.code);
      this.userCount.set(role.userCount ?? 0);
      this.isBuiltIn.set(!!role.isSystem);
      this.form.patchValue({
        name: role.name,
        roleType: role.roleType,
        isActive: role.isActive,
        description: role.description ?? '',
        remarks: role.remarks ?? '',
      });
      if (role.userCount > 0 || role.isSystem) this.form.controls.roleType.disable();
      if (role.isSystem) {
        this.form.controls.name.disable();
        this.form.controls.isActive.disable();
      }
      this.form.markAsPristine();
    } catch {
      this.loadError.set('Unable to load the role. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(saveAndNew: boolean): Promise<void> {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const base = {
      name: v.name.trim(),
      roleType: v.roleType,
      description: v.description.trim() || null,
      remarks: v.remarks.trim() || null,
    };
    try {
      const role = this.isEdit && this.current
        ? await this.store.updateRole(this.current.guid, this.current.isSystem
          ? { description: base.description, remarks: base.remarks }
          : { ...base, isActive: v.isActive })
        : await this.store.createRole(base);
      if (saveAndNew) {
        this.resetForm();
        return;
      }
      this.dialogRef.close({ action: 'saved', role, saveAndNew: false });
    } catch {
      // Store already surfaced a snackbar; keep the dialog open so the user can correct and retry.
    }
  }

  /** Pre-populates the form (e.g. from "Duplicate") without touching the id being edited. */
  prefill(values: Partial<{ name: string; roleType: RoleType; description: string; remarks: string }>): void {
    this.form.patchValue(values);
    this.form.markAsDirty();
  }

  resetForm(): void {
    if (this.isEdit && this.current) {
      const r = this.current;
      this.form.reset({ name: r.name, roleType: r.roleType, isActive: r.isActive, description: r.description ?? '', remarks: r.remarks ?? '' });
      return;
    }
    this.form.reset({ name: '', roleType: 'INTERNAL', isActive: true, description: '', remarks: '' });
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

  err(field: keyof typeof this.form.controls): string {
    const control = this.form.controls[field];
    if (!control.touched || !control.errors) return '';
    if (control.errors['required']) return field === 'name' ? 'Role name is required.' : 'Choose the role type.';
    if (control.errors['minlength']) return `Minimum ${control.errors['minlength'].requiredLength} characters`;
    if (control.errors['maxlength']) return `Maximum ${control.errors['maxlength'].requiredLength} characters`;
    if (control.errors['pattern']) return 'Use letters, digits, spaces and & ( ) - _ / . only';
    return '';
  }
}
