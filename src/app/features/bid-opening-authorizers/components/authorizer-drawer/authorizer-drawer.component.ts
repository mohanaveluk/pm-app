import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { lastValueFrom } from 'rxjs';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PermissionService } from '../../../../core/rbac/permission.service';
import { PERMISSIONS } from '../../../../core/rbac/permissions.const';
import { BidOpeningAuthorizersService } from '../../services/bid-opening-authorizers.service';
import { BidOpeningAuthorizersStore } from '../../store/bid-opening-authorizers.store';
import {
  AuthorizationProjectOption, AuthorizationStatus, BidOpeningAuthorization, EligibleExternalUser, EligibleInternalUser,
  initialsOf, matchesTerm, requiredParticipants,
} from '../../models/bid-opening.model';

/** User Management's create page, opened with the External user switch on. */
export const NEW_EXTERNAL_USER_URL = '/admin/users/create?type=external';

/** true: saved; { editId }: open that authorization instead. */
export type AuthorizerDrawerResult = boolean | { editId: string };

export interface AuthorizerDrawerData {
  /** Edit an existing authorization; absent to add one. */
  authorizationId?: string;
}

interface SummaryRow {
  key: string;
  name: string;
  type: 'Internal' | 'External';
  org: string;
  email: string;
  status: string;
  remove: () => void;
}

const toIso = (d: Date | null): string | null =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null;
const fromIso = (v: string | null | undefined): Date | null => {
  if (!v) return null;
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};

/**
 * Add / edit a project's bid opening authorizers — right-hand drawer (full
 * screen on phones): project (client read-only), internal users, external
 * users (is_internal = 0 accounts — new ones are created in User Management,
 * opened in a new tab, then picked here after Refresh), a review of the
 * selection and the opening settings. No account or password is created here.
 */
@Component({
  selector: 'app-authorizer-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideNativeDateAdapter()],
  imports: [
    FormsModule, ReactiveFormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatCheckboxModule, MatSlideToggleModule, MatProgressSpinnerModule, MatTooltipModule, MatTabsModule, MatDatepickerModule,
  ],
  templateUrl: './authorizer-drawer.component.html',
  styleUrls: ['../../../user-project-mapping/components/user-project-mapping-drawer/user-project-mapping-drawer.component.scss', './authorizer-drawer.component.scss'],
})
export class AuthorizerDrawerComponent implements OnInit {
  private readonly api = inject(BidOpeningAuthorizersService);
  protected readonly store = inject(BidOpeningAuthorizersStore);
  private readonly ref = inject(MatDialogRef<AuthorizerDrawerComponent, AuthorizerDrawerResult>);
  private readonly dialog = inject(MatDialog);
  private readonly fb = inject(FormBuilder);
  private readonly permissions = inject(PermissionService);
  protected readonly data = inject<AuthorizerDrawerData>(MAT_DIALOG_DATA);
  protected readonly initialsOf = initialsOf;
  protected readonly newExternalUserUrl = NEW_EXTERNAL_USER_URL;
  /** The link to User Management is offered only to those who may create users. */
  protected readonly canManageUsers = this.permissions.hasPermission(PERMISSIONS.USERS_MANAGE);
  protected readonly refreshingUsers = signal(false);

  protected readonly isEdit = !!this.data.authorizationId;
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly attempted = signal(false);
  private dirty = false;

  // Project
  protected readonly projects = signal<AuthorizationProjectOption[]>([]);
  protected readonly projectSearch = signal('');
  protected readonly projectId = signal<string | null>(null);
  protected readonly project = computed(() => this.projects().find((p) => p.id === this.projectId()) ?? null);
  protected readonly visibleProjects = computed(() =>
    this.projects().filter((p) => p.id === this.projectId() || matchesTerm(this.projectSearch(), p.code, p.projectName)));
  /** The chosen project already has authorizers (add mode): edit those instead. */
  protected readonly existingAuthorizationId = computed(() => (this.isEdit ? null : this.project()?.authorizationId ?? null));

  // Users
  protected readonly internalUsers = signal<EligibleInternalUser[]>([]);
  protected readonly externalUsers = signal<EligibleExternalUser[]>([]);
  protected readonly selectedInternal = signal<ReadonlySet<string>>(new Set());
  protected readonly selectedExternal = signal<ReadonlySet<string>>(new Set());
  protected readonly internalSearch = signal('');
  protected readonly externalSearch = signal('');
  protected readonly visibleInternal = computed(() =>
    this.internalUsers().filter((u) => matchesTerm(this.internalSearch(), u.name, u.email, u.position, u.roleName)));
  protected readonly visibleExternal = computed(() =>
    this.externalUsers().filter((u) => matchesTerm(this.externalSearch(), u.name, u.email, u.companyName, u.designation, u.roleName)));
  protected readonly allVisibleInternal = computed(() => {
    const v = this.visibleInternal();
    return v.length > 0 && v.every((u) => this.selectedInternal().has(u.id));
  });
  protected readonly someVisibleInternal = computed(() => !this.allVisibleInternal() && this.visibleInternal().some((u) => this.selectedInternal().has(u.id)));
  protected readonly allVisibleExternal = computed(() => {
    const v = this.visibleExternal();
    return v.length > 0 && v.every((u) => this.selectedExternal().has(u.id));
  });
  protected readonly someVisibleExternal = computed(() => !this.allVisibleExternal() && this.visibleExternal().some((u) => this.selectedExternal().has(u.id)));

  // Settings
  protected readonly settings = this.fb.group({
    minimumRequiredParticipants: this.fb.nonNullable.control(3, [Validators.required, Validators.min(1), Validators.max(50)]),
    requireMinimumParticipants: this.fb.nonNullable.control(true),
    requireAllAssignedUsers: this.fb.nonNullable.control(false),
    validFrom: this.fb.control<Date | null>(new Date(), Validators.required),
    validUntil: this.fb.control<Date | null>(null),
    status: this.fb.nonNullable.control<AuthorizationStatus>('ACTIVE'),
    remarks: this.fb.nonNullable.control('', Validators.maxLength(2000)),
  });
  private readonly settingsValue = signal(this.settings.getRawValue());

  protected readonly summary = computed<SummaryRow[]>(() => [
    ...this.internalUsers().filter((u) => this.selectedInternal().has(u.id)).map((u) => ({
      key: `i:${u.id}`, name: u.name, type: 'Internal' as const, org: [u.roleName, u.position].filter(Boolean).join(' · ') || '—',
      email: u.email, status: 'Active', remove: () => this.toggleInternal(u.id, false),
    })),
    ...this.externalUsers().filter((u) => this.selectedExternal().has(u.id)).map((u) => ({
      key: `e:${u.id}`, name: u.name, type: 'External' as const, org: [u.companyName, u.roleName].filter(Boolean).join(' · ') || '—', email: u.email,
      status: u.accountActive ? 'Active' : 'Not ready to sign in', remove: () => this.toggleExternal(u.id, false),
    })),
  ]);
  protected readonly required = computed(() => {
    const s = this.settingsValue();
    return requiredParticipants(s.minimumRequiredParticipants ?? 3, !!s.requireMinimumParticipants, !!s.requireAllAssignedUsers, this.summary().length);
  });

  ngOnInit(): void {
    this.settings.valueChanges.subscribe(() => { this.settingsValue.set(this.settings.getRawValue()); this.dirty = true; });
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [projects, existing] = await Promise.all([
        lastValueFrom(this.api.projectOptions()),
        this.data.authorizationId ? lastValueFrom(this.api.get(this.data.authorizationId)) : Promise.resolve(null),
      ]);
      const list = projects.data ?? [];
      const a = existing?.data ?? null;
      if (a && !list.some((p) => p.id === a.projectId)) {
        list.unshift({ id: a.projectId, code: a.projectCode, projectName: a.projectName, status: '', clientId: a.clientId, clientCode: a.clientCode, clientName: a.clientName, authorizationId: a.id });
      }
      this.projects.set(list);
      if (a) this.applyExisting(a);
      await this.loadUsers();
    } catch {
      this.loadError.set('Unable to load the projects and users. Close the drawer and try again.');
    } finally {
      this.loading.set(false);
    }
  }

  private applyExisting(a: BidOpeningAuthorization): void {
    this.projectId.set(a.projectId);
    const active = a.users.filter((u) => u.status !== 'INACTIVE');
    this.selectedInternal.set(new Set(active.filter((u) => u.userType === 'INTERNAL').map((u) => u.userId)));
    this.selectedExternal.set(new Set(active.filter((u) => u.userType === 'EXTERNAL').map((u) => u.userId)));
    this.settings.setValue({
      minimumRequiredParticipants: a.minimumRequiredParticipants, requireMinimumParticipants: a.requireMinimumParticipants,
      requireAllAssignedUsers: a.requireAllAssignedUsers, validFrom: fromIso(a.validFrom), validUntil: fromIso(a.validUntil),
      status: a.status, remarks: a.remarks ?? '',
    }, { emitEvent: false });
    this.settingsValue.set(this.settings.getRawValue());
  }

  private async loadUsers(): Promise<void> {
    const res = await lastValueFrom(this.api.eligibleUsers(this.projectId()));
    this.internalUsers.set(res.data?.internal ?? []);
    this.externalUsers.set(res.data?.external ?? []);
  }

  async onProjectChange(id: string): Promise<void> {
    this.projectId.set(id);
    this.dirty = true;
    try { await this.loadUsers(); } catch { /* the lists stay as they were */ }
  }

  /** Hands over to the page, which opens the existing authorization for editing. */
  editExisting(): void {
    const id = this.existingAuthorizationId();
    if (id) this.ref.close({ editId: id });
  }

  toggleInternal(id: string, on?: boolean): void {
    this.selectedInternal.update((s) => {
      const next = new Set(s);
      const add = on ?? !next.has(id);
      if (add) next.add(id); else next.delete(id);
      return next;
    });
    this.dirty = true;
  }

  toggleAllInternal(): void {
    const all = this.allVisibleInternal();
    this.selectedInternal.update((s) => {
      const next = new Set(s);
      for (const u of this.visibleInternal()) { if (all) next.delete(u.id); else next.add(u.id); }
      return next;
    });
    this.dirty = true;
  }

  toggleExternal(id: string, on?: boolean): void {
    this.selectedExternal.update((s) => {
      const next = new Set(s);
      const add = on ?? !next.has(id);
      if (add) next.add(id); else next.delete(id);
      return next;
    });
    this.dirty = true;
  }

  toggleAllExternal(): void {
    const all = this.allVisibleExternal();
    this.selectedExternal.update((s) => {
      const next = new Set(s);
      for (const u of this.visibleExternal()) { if (all) next.delete(u.id); else next.add(u.id); }
      return next;
    });
    this.dirty = true;
  }

  /** Reloads the user lists — e.g. after adding an external user in User Management. The selection is kept. */
  async refreshUsers(): Promise<void> {
    this.refreshingUsers.set(true);
    try { await this.loadUsers(); } catch { /* the lists stay as they were */ } finally { this.refreshingUsers.set(false); }
  }

  /** What still stops the save (shown at the bottom once Save was tried). */
  protected readonly issues = computed(() => {
    const out: string[] = [];
    if (!this.projectId()) out.push('Select the project');
    if (this.existingAuthorizationId()) out.push('This project already has authorizers — edit them instead');
    if (!this.summary().length) out.push('Select at least one internal or external user');
    const s = this.settingsValue();
    if (!s.validFrom) out.push('Set Authorization Valid From');
    if (s.validFrom && s.validUntil && s.validUntil < s.validFrom) out.push('Valid Until must be on or after Valid From');
    if (!s.minimumRequiredParticipants || s.minimumRequiredParticipants < 1) out.push('Minimum Authorized Participants must be at least 1');
    return out;
  });

  async save(): Promise<void> {
    this.attempted.set(true);
    if (this.issues().length || this.settings.invalid) return;
    const s = this.settings.getRawValue();
    const body = {
      ...(this.isEdit ? {} : { projectId: this.projectId()! }),
      internalUserIds: [...this.selectedInternal()],
      externalUserIds: [...this.selectedExternal()],
      minimumRequiredParticipants: Number(s.minimumRequiredParticipants),
      requireMinimumParticipants: !!s.requireMinimumParticipants,
      requireAllAssignedUsers: !!s.requireAllAssignedUsers,
      validFrom: toIso(s.validFrom)!,
      validUntil: toIso(s.validUntil),
      ...(this.isEdit ? { status: s.status } : {}),
      remarks: s.remarks.trim() || null,
    };
    try {
      await this.store.save(this.data.authorizationId ?? null, body);
      this.ref.close(true);
    } catch {
      // The store showed why; the drawer stays open to correct and retry.
    }
  }

  async cancel(): Promise<void> {
    if (!this.dirty) {
      this.ref.close(false);
      return;
    }
    const ok = await lastValueFrom(this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      width: '420px', data: { title: 'Discard changes?', message: 'Your selection and settings are not saved.', confirmText: 'Discard', color: 'warn', icon: 'warning' },
    }).afterClosed());
    if (ok) this.ref.close(false);
  }
}
