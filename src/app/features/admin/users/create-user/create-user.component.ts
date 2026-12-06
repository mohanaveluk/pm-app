import { Component, signal, inject, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ApiService } from '../../../../services/api.service';
import { AuthService } from '../../../../services';
import { RoleService } from '../../../role-master/services/role.service';
import { RoleType } from '../../../role-master/models/role.model';
import { trigger, style, animate, transition } from '@angular/animations';

interface RoleOption  { guid: string; name: string; roleType: RoleType; }
interface UserOption  { uguid: string; fullName: string; email: string; }

type FormMode = 'create' | 'edit';

/**
 * Role preselected for an external (vendor-side) account when there is a choice:
 * the vendor module grants its create/view/edit endpoints to 'ExternalUser'.
 */
const PREFERRED_EXTERNAL_ROLE = 'ExternalUser';

const WORK_DETAIL_FIELDS = ['position', 'location', 'reportTo', 'worksWith', 'projectsWorkedOn'] as const;

const POSITIONS = [
  'Project Manager', 'Site Engineer', 'Civil Engineer', 'Structural Engineer',
  'Mechanical Engineer', 'Electrical Engineer', 'QA / QC Engineer', 'Safety Officer',
  'Site Supervisor', 'Procurement Manager', 'Planning Engineer', 'Cost Estimator',
  'Contracts Manager', 'Design Engineer', 'BIM Coordinator', 'Team Lead',
  'Business Analyst', 'IT Support', 'HR Manager', 'Finance Manager', 'Other',
];

const LOCATIONS = [
  'Remote', 'On-Site', 'Hybrid',
  'Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Kolkata',
  'Dubai', 'Abu Dhabi', 'Riyadh', 'Doha', 'Muscat', 'Kuwait City',
  'London', 'New York', 'Singapore', 'Sydney', 'Toronto', 'Other',
];

const PROJECTS_PLACEHOLDER = [
  'Infrastructure Expansion Phase 1', 'Bridge Rehabilitation', 'Highway Widening Project',
  'Commercial Tower A', 'Residential Complex B', 'Industrial Warehouse Fit-Out',
  'Water Treatment Plant', 'Solar Farm Installation', 'Subway Extension',
];

@Component({
  selector: 'app-create-user',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, ReactiveFormsModule, RouterLink,
    MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule,
    MatIconModule, MatProgressSpinnerModule, MatSnackBarModule,
    MatDatepickerModule, MatNativeDateModule, MatDividerModule, MatTooltipModule,
    MatSlideToggleModule,
  ],
  templateUrl: './create-user.component.html',
  styleUrl:    './create-user.component.scss',
  animations: [
    trigger('fadeUp', [
      transition(':enter', [
        style({ opacity: 0, transform: 'translateY(20px)' }),
        animate('380ms ease', style({ opacity: 1, transform: 'translateY(0)' })),
      ]),
    ]),
  ],
})
export class CreateUserComponent implements OnInit {
  private readonly fb     = inject(FormBuilder);
  private readonly api    = inject(ApiService);
  private readonly roleService = inject(RoleService);
  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route  = inject(ActivatedRoute);
  private readonly snack  = inject(MatSnackBar);
  private readonly cdr    = inject(ChangeDetectorRef);

  readonly loading      = signal(false);
  readonly initLoading  = signal(true);
  readonly showPassword = signal(false);
  readonly serverError  = signal('');
  readonly organizationId  = signal('');

  /** Mirrors the isExternal control so the template can show/hide Work Details. */
  readonly isExternal = signal(false);
  /** Role guid we preselected for an external account, so toggling back can undo it. */
  private autoSelectedRole: string | null = null;

  /** 'create' registers a brand-new account; 'edit' updates an existing one — see app.routes.ts. */
  readonly mode = signal<FormMode>('create');
  readonly targetUguid = signal<string | null>(null);
  readonly isEdit = computed(() => this.mode() === 'edit');

  readonly pageTitle = computed(() => this.isEdit() ? 'Edit User' : 'Create New User');
  readonly pageSubtitle = computed(() => this.isEdit()
    ? 'Update role, profile and work details at any time'
    : 'Add a team member to your organisation');
  readonly submitLabel = computed(() => this.isEdit() ? 'Save Changes' : 'Create User');

  /** Every active role of the organization (system + its own), both types. */
  private readonly allRoles = signal<RoleOption[]>([]);
  /** The role dropdown: only the roles of the account type (internal or external). */
  readonly roles = computed(() => {
    const type: RoleType = this.isExternal() ? 'EXTERNAL' : 'INTERNAL';
    return this.allRoles().filter((r) => r.roleType === type);
  });
  readonly roleTypeLabel = computed(() => (this.isExternal() ? 'external' : 'internal'));
  orgUsers: UserOption[] = [];

  readonly positions     = POSITIONS;
  readonly locations     = LOCATIONS;
  readonly projectOptions = PROJECTS_PLACEHOLDER;

  readonly maxDob = new Date();

  readonly form = this.fb.group({
    firstName:        ['', [Validators.required, Validators.minLength(2)]],
    lastName:         ['', [Validators.required, Validators.minLength(2)]],
    email:            ['', [Validators.required, Validators.email]],
    // No pre-filled or shared password: the administrator sets a unique one (same rule as the API).
    password:         ['', [Validators.required, Validators.minLength(10),
                            Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)]],
    mobile:           ['', [Validators.pattern(/^\+?[\d\s\-()]{7,20}$/)]],
    dob:              [null as Date | null],
    role_guid:        ['', Validators.required],
    // Internal (default) vs external — see AccountType hint in the template.
    // An external account is scoped server-side to only the Vendor Master
    // records it itself creates; internal accounts see the whole organization.
    isExternal:       [false],
    position:         [''],
    location:         [''],
    reportTo:         [''],                  // single-select of org users — a string, not a list
    worksWith:        [[] as string[]],      // dropdown of org users (multi)
    projectsWorkedOn: [[] as string[]],      // dropdown of projects (multi)
  });

  constructor() {
    this.form.controls.isExternal.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.onAccountTypeChange(!!value));
  }

  ngOnInit(): void {
    const mode = (this.route.snapshot.data['mode'] as FormMode) ?? 'create';
    this.mode.set(mode);
    this.targetUguid.set(this.route.snapshot.paramMap.get('uguid'));

    if (mode === 'edit') {
      // Editing never touches the password — the field isn't shown, so it
      // shouldn't block form validity either.
      this.form.get('password')?.clearValidators();
      this.form.get('password')?.updateValueAndValidity({ emitEvent: false });
    }

    void this.loadMeta();
  }

  private async loadMeta(): Promise<void> {
    this.initLoading.set(true);
    try {
      const [rolesRes, usersRaw] = await Promise.all([
        this.roleService.getRoleOptions().toPromise(),
        this.api.getOrgUsers().toPromise(),
      ]);

      // Active roles only (GET /roles/options); the dropdown shows the account type's.
      this.allRoles.set((rolesRes?.data ?? []).map((r) => ({ guid: r.guid, name: r.name, roleType: r.roleType })));

      // ?type=external (e.g. from Bid Opening Authorizers): start as an external account.
      if (!this.isEdit() && this.route.snapshot.queryParamMap?.get('type') === 'external') {
        this.form.controls.isExternal.setValue(true);
      }

      // Get the logged-in user's organizationId to filter users to the same org
      const me = this.auth.user();
      const myOrgId = me?.organizationId ?? null;
      this.organizationId.set(myOrgId ?? '');

      this.orgUsers = (usersRaw ?? [])
        .filter(u => !myOrgId || u.organizationId === myOrgId)
        .map(u => ({
          uguid:    u.uguid,
          fullName: `${u.first_name} ${u.last_name}`.trim(),
          email:    u.email,
        }));

      if (this.isEdit() && this.targetUguid()) {
        await this.loadTargetUser(myOrgId ?? '', this.targetUguid()!);
      }
    } catch {
      // roles/users load failure is non-fatal — form still usable with static data
    } finally {
      this.initLoading.set(false);
      this.cdr.markForCheck();
    }
  }

  /** Prefills the form from the account being edited. */
  private async loadTargetUser(organizationId: string, uguid: string): Promise<void> {
    try {
      const res: any = await this.api.getOrganizationUserById(organizationId, uguid).toPromise();
      const u = res?.data ?? res;
      if (!u) {
        this.serverError.set('This user could not be found.');
        return;
      }

      const splitList = (value: string | null | undefined): string[] =>
        (value ?? '').split(',').map(v => v.trim()).filter(Boolean);

      // emitEvent:false — loading a record must not run the toggle's side effects
      // (clearing work details, preselecting a role) over what is stored.
      this.form.patchValue({
        firstName:        u.first_name ?? '',
        lastName:         u.last_name ?? '',
        email:            u.email ?? '',
        mobile:           u.mobile ?? '',
        dob:              u.dob ? new Date(u.dob) : null,
        role_guid:        u.role?.guid ?? '',
        isExternal:       u.is_internal === 0,
        position:         u.position ?? '',
        location:         u.location ?? '',
        reportTo:         u.report_to ?? '',
        worksWith:        splitList(u.worksWith),
        projectsWorkedOn: splitList(u.projectsWorkedOn),
      }, { emitEvent: false });
      this.isExternal.set(u.is_internal === 0);
      this.dropRoleOfOtherType();
    } catch {
      this.serverError.set('Unable to load this user\'s details. Please try again.');
    }
  }

  /**
   * Account type drives the rest of the form: an external user is just a vendor-side
   * contact, so they get no work details and are preselected the external role.
   */
  private onAccountTypeChange(external: boolean): void {
    this.isExternal.set(external);
    const role = this.form.controls.role_guid;
    // A role of the other type no longer fits the account.
    this.dropRoleOfOtherType();

    if (external) {
      for (const field of WORK_DETAIL_FIELDS) {
        this.form.get(field)?.setValue(Array.isArray(this.form.get(field)?.value) ? [] : '');
      }
      const guid = role.value ? null : this.externalRoleGuid();
      if (guid) {
        this.autoSelectedRole = guid;
        role.setValue(guid);
      }
    } else if (this.autoSelectedRole && role.value === this.autoSelectedRole) {
      // Only undo what we set — a role the admin picked deliberately stays.
      role.setValue('');
      this.autoSelectedRole = null;
    }
    this.cdr.markForCheck();
  }

  /** report_to is one name: an unselected or legacy list value must never reach the API as an array. */
  private reportToValue(value: unknown): string {
    const single = Array.isArray(value) ? value[0] : value;
    return typeof single === 'string' ? single.trim() : '';
  }

  /** ExternalUser when the organization has it, otherwise its only external role (no guess among several). */
  private externalRoleGuid(): string | null {
    const external = this.allRoles().filter((r) => r.roleType === 'EXTERNAL');
    return (external.find((r) => r.name === PREFERRED_EXTERNAL_ROLE) ?? (external.length === 1 ? external[0] : null))?.guid ?? null;
  }

  /** Clears the selected role when it is not of the account's type (it would be refused on save). */
  private dropRoleOfOtherType(): void {
    const role = this.form.controls.role_guid;
    if (!role.value || !this.allRoles().length) return;
    if (!this.roles().some((r) => r.guid === role.value)) {
      role.setValue('');
      role.markAsTouched();
      if (this.autoSelectedRole) this.autoSelectedRole = null;
    }
  }

  // ── Password strength ─────────────────────────────────────────
  get passwordStrength(): number {
    const p = this.form.get('password')?.value ?? '';
    let s = 0;
    if (p.length >= 10)           s++;
    if (/[A-Z]/.test(p))          s++;
    if (/[0-9]/.test(p))          s++;
    if (/[^A-Za-z0-9]/.test(p))   s++;
    return s;
  }
  get strengthLabel(): string { return ['', 'Weak', 'Fair', 'Good', 'Strong'][this.passwordStrength]; }
  get strengthColor(): string { return ['', '#D32F2F', '#ED6C02', '#1976D2', '#2E7D32'][this.passwordStrength]; }

  // ── Submit ────────────────────────────────────────────────────
  async onSubmit(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.serverError.set('');
    try {
      if (this.isEdit()) {
        await this.submitEdit();
      } else {
        await this.submitCreate();
      }
    } catch (err: any) {
      const msg = err?.error?.message || err?.error?.detail || `Failed to ${this.isEdit() ? 'update' : 'create'} user. Please try again.`;
      this.serverError.set(Array.isArray(msg) ? msg.join(' · ') : msg);
    } finally {
      this.loading.set(false);
      this.cdr.markForCheck();
    }
  }

  private async submitCreate(): Promise<void> {
    const v = this.form.value;

    // Convert multi-select arrays to comma-separated strings for the backend
    const worksWithStr        = (v.worksWith        ?? []).join(', ');
    const projectsWorkedOnStr = (v.projectsWorkedOn ?? []).join(', ');

    // report_to: single user's fullName or email stored as a string
    const reportToStr = this.reportToValue(v.reportTo);

    const dobStr = v.dob ? (v.dob as Date).toISOString().split('T')[0] : undefined;

    await this.api.register({
      first_name:        v.firstName!,
      last_name:         v.lastName!,
      email:             v.email!,
      password:          v.password!,
      mobile:            v.mobile || undefined,
      dob:               dobStr,
      position:          v.position || undefined,
      location:          v.location || undefined,
      report_to:         reportToStr || undefined,
      worksWith:         worksWithStr || undefined,
      projectsWorkedOn:  projectsWorkedOnStr || undefined,
      created_at:        new Date().toISOString(),
      updated_at:        null,
      role_guid:         v.role_guid!,
      organizationId: this.organizationId(),
      is_internal:       !v.isExternal,
    }).toPromise();

    this.snack.open('User created successfully! A verification email has been sent.', 'OK', { duration: 5000 });
    setTimeout(() => this.router.navigate(['/admin/users']), 1500);
  }

  private async submitEdit(): Promise<void> {
    const uguid = this.targetUguid();
    if (!uguid) return;
    const v = this.form.value;

    const worksWithStr        = (v.worksWith        ?? []).join(', ');
    const projectsWorkedOnStr = (v.projectsWorkedOn ?? []).join(', ');
    const reportToStr = this.reportToValue(v.reportTo);
    const dobStr = v.dob ? (v.dob as Date).toISOString().split('T')[0] : undefined;

    await this.api.updateUser(uguid, {
      first_name:        v.firstName!,
      last_name:         v.lastName!,
      email:             v.email!,
      mobile:            v.mobile || undefined,
      dob:               dobStr,
      position:          v.position || undefined,
      location:          v.location || undefined,
      report_to:         reportToStr || undefined,
      worksWith:         worksWithStr || undefined,
      projectsWorkedOn:  projectsWorkedOnStr || undefined,
      role_guid:         v.role_guid!,
      is_internal:       !v.isExternal,
    }).toPromise();

    this.snack.open('User updated successfully', 'OK', { duration: 4000 });
    setTimeout(() => this.router.navigate(['/admin/users']), 800);
  }

  onReset(): void {
    this.form.reset();
    this.serverError.set('');
  }

  err(field: string): string {
    const c: AbstractControl | null = this.form.get(field);
    if (!c?.touched || !c.errors) return '';
    if (c.hasError('required'))   return 'This field is required';
    if (c.hasError('email'))      return 'Enter a valid email address';
    if (c.hasError('minlength'))  return `Minimum ${c.errors['minlength'].requiredLength} characters`;
    if (c.hasError('pattern'))    return field === 'password'
      ? 'Must contain uppercase, lowercase, a number and a symbol'
      : 'Invalid format';
    return '';
  }
}
