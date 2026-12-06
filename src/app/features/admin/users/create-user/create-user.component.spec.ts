import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { CreateUserComponent } from './create-user.component';
import { ApiService } from '../../../../services/api.service';
import { AuthService } from '../../../../services';
import { RoleService } from '../../../role-master/services/role.service';

const ROLES = [
  { id: 4, guid: 'r-admin', name: 'OrganizationAdmin', roleType: 'INTERNAL', isSystem: true },
  { id: 9, guid: 'r-user', name: 'User', roleType: 'INTERNAL', isSystem: true },
  { id: 10, guid: 'r-ext', name: 'ExternalUser', roleType: 'EXTERNAL', isSystem: true },
  { id: 21, guid: 'r-vendor-qa', name: 'Vendor QA', roleType: 'EXTERNAL', isSystem: false },
];

async function setup(roles = ROLES, register: ReturnType<typeof vi.fn> = vi.fn(() => of({})), query: Record<string, string> = {}) {
  const api = { getOrgUsers: () => of([]), register };
  const roleService = { getRoleOptions: () => of({ status: true, message: '', timestamp: '', data: roles }) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: ApiService, useValue: api },
      { provide: RoleService, useValue: roleService },
      { provide: AuthService, useValue: { user: () => ({ organizationId: 'org-1' }) } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { data: { mode: 'create' }, paramMap: { get: () => null }, queryParamMap: { get: (k: string) => query[k] ?? null } } },
      },
    ],
  });
  const fixture = TestBed.createComponent(CreateUserComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  // loadMeta() chains several awaited promises; let them all settle.
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  return { fixture, cmp: fixture.componentInstance, api };
}

describe('CreateUserComponent — External user', () => {
  it('starts as an external user when opened with ?type=external (e.g. from Bid Opening Authorizers)', async () => {
    const { fixture, cmp } = await setup(ROLES, undefined, { type: 'external' });
    expect(cmp.form.value.isExternal).toBe(true);
    expect(cmp.isExternal()).toBe(true);
    expect(cmp.form.value.role_guid).toBe('r-ext');
    expect(fixture.nativeElement.textContent).not.toContain('Work Details');
  });

  it('starts internal with Work Details shown', async () => {
    const { fixture, cmp } = await setup();
    expect(cmp.isExternal()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Work Details');
  });

  it('hides Work Details and preselects the ExternalUser role when switched on', async () => {
    const { fixture, cmp } = await setup();
    cmp.form.patchValue({ position: 'Site Engineer', location: 'Dubai', worksWith: ['A'] });

    cmp.form.controls.isExternal.setValue(true);
    fixture.detectChanges();

    expect(cmp.isExternal()).toBe(true);
    expect(cmp.form.value.role_guid).toBe('r-ext');
    expect(fixture.nativeElement.textContent).not.toContain('Work Details');
    // Stale work details must not be submitted for an account that has none.
    expect(cmp.form.value.position).toBe('');
    expect(cmp.form.value.location).toBe('');
    expect(cmp.form.value.worksWith).toEqual([]);
  });

  it('offers only the roles of the account type', async () => {
    const { cmp } = await setup();
    expect(cmp.roles().map((r) => r.guid)).toEqual(['r-admin', 'r-user']);
    cmp.form.controls.isExternal.setValue(true);
    expect(cmp.roles().map((r) => r.guid)).toEqual(['r-ext', 'r-vendor-qa']);
  });

  it('without an ExternalUser role, preselects the only external role — never an internal one', async () => {
    const one = await setup(ROLES.filter((r) => r.guid !== 'r-ext'));
    one.cmp.form.controls.isExternal.setValue(true);
    expect(one.cmp.form.value.role_guid).toBe('r-vendor-qa');
    TestBed.resetTestingModule();
    const none = await setup(ROLES.filter((r) => r.roleType === 'INTERNAL'));
    none.cmp.form.controls.isExternal.setValue(true);
    expect(none.cmp.form.value.role_guid).toBe('');
  });

  it('clears a role of the other type when the account type changes', async () => {
    const { cmp } = await setup();
    cmp.form.controls.role_guid.setValue('r-user');
    cmp.form.controls.isExternal.setValue(true);
    // The internal role no longer fits; ExternalUser is preselected instead.
    expect(cmp.form.value.role_guid).toBe('r-ext');
  });

  it('undoes its own role preselection when switched back, but not a role the admin chose', async () => {
    const { cmp } = await setup();

    cmp.form.controls.isExternal.setValue(true);
    cmp.form.controls.isExternal.setValue(false);
    expect(cmp.form.value.role_guid).toBe('');

    cmp.form.controls.isExternal.setValue(true);
    cmp.form.controls.role_guid.setValue('r-admin');
    cmp.form.controls.isExternal.setValue(false);
    expect(cmp.form.value.role_guid).toBe('r-admin');
  });

  it('never requires Work Details — an external user can be created without any of them', async () => {
    const { cmp } = await setup();
    cmp.form.patchValue({ firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', password: 'Unique#Pass12' });
    const workFields = ['position', 'location', 'reportTo', 'worksWith', 'projectsWorkedOn'];

    cmp.form.controls.isExternal.setValue(true);
    expect(cmp.form.valid).toBe(true);
    for (const f of workFields) {
      expect(cmp.form.get(f)?.hasError('required')).toBe(false);
    }

    // Internal behaviour is unchanged: these fields were never mandatory there either.
    cmp.form.controls.isExternal.setValue(false);
    cmp.form.controls.role_guid.setValue('r-user');
    for (const f of workFields) {
      expect(cmp.form.get(f)?.hasError('required')).toBe(false);
    }
  });

  it('submits report_to as a string (or omits it) — never an array', async () => {
    const register = vi.fn(() => of({}));
    const { cmp, api } = await setup(ROLES, register);
    cmp.form.patchValue({
      firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', role_guid: 'r-user', password: 'Unique#Pass12',
    });

    await cmp.onSubmit();
    expect(api.register).toHaveBeenCalledTimes(1);
    let payload = (api.register as any).mock.calls[0][0];
    expect(payload.report_to).toBeUndefined();

    cmp.form.patchValue({ reportTo: 'Asha Admin' });
    await cmp.onSubmit();
    payload = (api.register as any).mock.calls[1][0];
    expect(payload.report_to).toBe('Asha Admin');
  });

  it('creates an external user with no Work Details and no report_to', async () => {
    const { cmp, api } = await setup();
    cmp.form.patchValue({ firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', password: 'Unique#Pass12' });
    cmp.form.controls.isExternal.setValue(true);

    await cmp.onSubmit();

    const payload = (api.register as any).mock.calls[0][0];
    expect(payload.report_to).toBeUndefined();
    expect(payload.position).toBeUndefined();
    expect(payload.is_internal).toBe(false);
    expect(payload.role_guid).toBe('r-ext');
  });
});

describe('CreateUserComponent — password', () => {
  it('starts with no pre-filled password and requires the full rule (symbol included)', async () => {
    const { cmp } = await setup(ROLES);
    const pw = cmp.form.controls.password;
    expect(pw.value).toBe('');
    pw.setValue('Welcome123x');
    expect(pw.hasError('pattern')).toBe(true);
    pw.setValue('Unique#Pass12');
    expect(pw.valid).toBe(true);
  });
});
