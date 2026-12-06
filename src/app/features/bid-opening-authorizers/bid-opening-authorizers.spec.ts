import { vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { PreferencesService } from '../../core/services/preferences.service';
import { DEFAULT_PREFERENCES } from '../../core/models/preferences.model';
import { BidOpeningAuthorizersService } from './services/bid-opening-authorizers.service';
import { BidOpeningAuthorizersStore } from './store/bid-opening-authorizers.store';
import { AuthorizedUser, BidOpeningAuthorization, EligibleExternalUser, initialsOf, matchesTerm, requiredParticipants } from './models/bid-opening.model';
import { AuthorizerDrawerComponent, NEW_EXTERNAL_USER_URL } from './components/authorizer-drawer/authorizer-drawer.component';
import { PermissionService } from '../../core/rbac/permission.service';
import { PERMISSIONS } from '../../core/rbac/permissions.const';
import { AuthorizerViewDialogComponent } from './components/authorizer-view-dialog/authorizer-view-dialog.component';

const user = (over: Partial<AuthorizedUser> = {}): AuthorizedUser => ({
  id: 'au-1', userId: 'u-1', userType: 'INTERNAL', name: 'Priya Nair', email: 'priya@org.test', designation: null,
  organizationOrRole: 'ProcurementManager', companyName: null, roleName: 'ProcurementManager', status: 'ACTIVE',
  invitationStatus: 'NOT_REQUIRED', invitationError: null, accountActive: true, assignedBy: 'Admin', assignedAt: '2026-12-01T00:00:00Z',
  activatedAt: null, validFrom: '2026-12-01', validUntil: null, deactivatedBy: null, deactivatedAt: null, ...over,
});

const AUTH: BidOpeningAuthorization = {
  id: 'a-1', projectId: 'p-1', projectCode: 'PRJ-0001', projectName: 'Harbour Bridge', clientId: 'c-1', clientCode: 'CL-1', clientName: 'Port Authority',
  minimumRequiredParticipants: 3, requireMinimumParticipants: true, requireAllAssignedUsers: false, validFrom: '2026-12-01', validUntil: null,
  status: 'ACTIVE', remarks: null,
  users: [user(), user({ id: 'au-2', userId: 'u-2', userType: 'EXTERNAL', name: 'Ext Auditor', email: 'ext@audit.test', invitationStatus: 'PENDING', accountActive: false, organizationOrRole: 'Audit Co' })],
  activeUserCount: 2, internalUserCount: 1, externalUserCount: 1, requiredParticipants: 3, quorumReachable: false,
  createdBy: 'Admin', createdAt: '2026-12-01T00:00:00Z', updatedBy: null, updatedAt: '2026-12-01T00:00:00Z',
};
const ok = <T>(data: T) => of({ status: true, message: 'ok', data, timestamp: '' });

describe('bid opening model helpers', () => {
  it('matches the API quorum rule', () => {
    expect(requiredParticipants(3, true, false, 5)).toBe(3);
    expect(requiredParticipants(3, false, false, 5)).toBe(1);
    expect(requiredParticipants(3, true, true, 5)).toBe(5);
    expect(requiredParticipants(3, true, true, 2)).toBe(3);
  });

  it('builds initials and matches search terms', () => {
    expect(initialsOf('Priya Nair')).toBe('PN');
    expect(initialsOf('')).toBe('?');
    expect(matchesTerm('harb', 'PRJ-1', 'Harbour Bridge')).toBe(true);
    expect(matchesTerm('zzz', 'PRJ-1', null)).toBe(false);
  });
});

function apiMock() {
  return {
    list: vi.fn(() => ok({ items: [AUTH], total: 1, page: 1, limit: 25 })),
    get: vi.fn(() => ok(AUTH)),
    create: vi.fn(() => ok(AUTH)),
    update: vi.fn(() => ok(AUTH)),
    setStatus: vi.fn(() => ok(AUTH)),
    revokeUser: vi.fn(() => ok({ ...AUTH, users: [AUTH.users[0], { ...AUTH.users[1], status: 'INACTIVE' as const }] })),
    resendInvitation: vi.fn(() => ok(AUTH)),
    remove: vi.fn(() => ok(null)),
  };
}

function providers(api = apiMock(), snack = { open: vi.fn() }) {
  return [
    provideNoopAnimations(),
    BidOpeningAuthorizersStore,
    { provide: BidOpeningAuthorizersService, useValue: api },
    { provide: MatSnackBar, useValue: snack },
    { provide: PreferencesService, useValue: { preferences: signal({ ...DEFAULT_PREFERENCES, defaultPageSize: 50 }) } },
  ];
}

describe('BidOpeningAuthorizersStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('loads with the preferred page size and maps filters to the query', async () => {
    const api = apiMock();
    TestBed.configureTestingModule({ providers: providers(api) });
    const store = TestBed.inject(BidOpeningAuthorizersStore);
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 50, sortBy: 'createdAt', sortOrder: 'DESC' }));
    expect(store.items()).toEqual([AUTH]);
    store.setFilter({ userType: 'EXTERNAL', status: 'ACTIVE' });
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ userType: 'EXTERNAL', status: 'ACTIVE', page: 1 }));
    expect(store.hasActiveFilters()).toBe(true);
    store.resetFilters();
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ userType: undefined, status: undefined }));
  });

  it('creates or updates depending on the id', async () => {
    const api = apiMock();
    TestBed.configureTestingModule({ providers: providers(api) });
    const store = TestBed.inject(BidOpeningAuthorizersStore);
    const body = { projectId: 'p-1', internalUserIds: ['u-1'], externalUserIds: [], minimumRequiredParticipants: 3 } as never;
    await store.save(null, body);
    expect(api.create).toHaveBeenCalledWith(body);
    await store.save('a-1', body);
    expect(api.update).toHaveBeenCalledWith('a-1', body);
    expect(store.saving()).toBe(false);
  });

  it('surfaces API errors (e.g. a duplicate project authorization)', async () => {
    const api = apiMock();
    api.create.mockReturnValue(throwError(() => ({ status: 409, error: { message: 'This project already has bid opening authorizers' } })) as never);
    const snack = { open: vi.fn() };
    TestBed.configureTestingModule({ providers: providers(api, snack) });
    const store = TestBed.inject(BidOpeningAuthorizersStore);
    await expect(store.save(null, {} as never)).rejects.toBeTruthy();
    expect(snack.open.mock.calls.at(-1)?.[0]).toContain('already has bid opening authorizers');
  });
});

describe('AuthorizerViewDialogComponent', () => {
  afterEach(() => { TestBed.inject(MatDialog).closeAll(); vi.restoreAllMocks(); TestBed.resetTestingModule(); });

  async function open(canManage: boolean, confirm = true) {
    const api = apiMock();
    TestBed.configureTestingModule({ providers: providers(api) });
    const dialog = TestBed.inject(MatDialog);
    const ref = dialog.open(AuthorizerViewDialogComponent, { data: { authorizationId: 'a-1', canManage } });
    const close = vi.spyOn(ref, 'close');
    // Later dialogs (the revoke confirmation) answer at once.
    vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(confirm) } as never);
    const fixture = { detectChanges: () => TestBed.tick() };
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    const host = () => document.querySelector('app-authorizer-view-dialog') as HTMLElement;
    return { fixture, cmp: ref.componentInstance!, api, ref: { close }, host };
  }

  it('shows the users, invitation states and the quorum warning', async () => {
    const { host } = await open(false);
    const text = host().textContent as string;
    expect(text).toContain('PRJ-0001');
    expect(text).toContain('Priya Nair');
    expect(text).toContain('Activation pending');
    expect(text).toContain('not enough eligible');
    expect(host().querySelector('button[aria-label="Revoke"]')).toBeNull();
  });

  it('lets an administrator resend an activation and revoke after confirming', async () => {
    const { cmp, api, fixture, host } = await open(true);
    const ext = AUTH.users[1];
    expect(cmp.canResend(ext)).toBe(true);
    await cmp.resend(ext);
    expect(api.resendInvitation).toHaveBeenCalledWith('a-1', 'au-2');
    await cmp.revoke(ext);
    expect(api.revokeUser).toHaveBeenCalledWith('a-1', 'au-2');
    fixture.detectChanges();
    expect(host().textContent).toContain('Revoked');
  });

  it('does not revoke when the confirmation is declined; Edit hands back to the page', async () => {
    const { cmp, api, ref } = await open(true, false);
    await cmp.revoke(AUTH.users[0]);
    expect(api.revokeUser).not.toHaveBeenCalled();
    cmp.edit();
    expect(ref.close).toHaveBeenCalledWith('edit');
  });
});

describe('AuthorizerDrawerComponent — external users', () => {
  afterEach(() => { TestBed.inject(MatDialog).closeAll(); vi.restoreAllMocks(); TestBed.resetTestingModule(); });

  const ext = (id: string, name: string, over: Partial<EligibleExternalUser> = {}): EligibleExternalUser => ({
    id, name, email: `${id}@ext.test`, companyName: null, designation: null, roleName: 'Vendor', accountActive: true, alreadyAssigned: false, ...over,
  });

  async function open(canManageUsers: boolean) {
    const api = {
      ...apiMock(),
      projectOptions: vi.fn(() => ok([{ id: 'p-1', code: 'PRJ-0001', projectName: 'Harbour Bridge', status: 'ACTIVE', clientId: null, clientCode: null, clientName: null, authorizationId: null }])),
      eligibleUsers: vi.fn(() => ok({
        internal: [{ id: 'i-1', name: 'Priya Nair', email: 'priya@org.test', position: null, roleName: 'ProcurementManager', recommended: true, alreadyAssigned: false }],
        external: [ext('e-1', 'Arun Vendor', { companyName: 'Acme Supplies' }), ext('e-2', 'Beth Auditor', { roleName: 'BidOpener' }), ext('e-3', 'Carl Pending', { accountActive: false })],
      })),
    };
    TestBed.configureTestingModule({
      providers: [...providers(api as never), { provide: PermissionService, useValue: { hasPermission: (p: string) => canManageUsers && p === PERMISSIONS.USERS_MANAGE } }],
    });
    const ref = TestBed.inject(MatDialog).open(AuthorizerDrawerComponent, { data: {} });
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();
    const host = () => document.querySelector('app-authorizer-drawer') as HTMLElement;
    const showExternalTab = async () => {
      (Array.from(host().querySelectorAll('[role="tab"]')).find((t) => t.textContent?.includes('External Users')) as HTMLElement).click();
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
      TestBed.tick();
    };
    return { cmp: ref.componentInstance as any, api, host, showExternalTab };
  }

  it('lists the existing external users with checkboxes and no form to create one', async () => {
    const { host, showExternalTab } = await open(true);
    await showExternalTab();
    const list = host().querySelector('[aria-label="External users"]') as HTMLElement;
    expect(list.querySelectorAll('[role="option"] mat-checkbox')).toHaveLength(3);
    expect(list.textContent).toContain('Acme Supplies');
    expect(list.textContent).toContain('Not ready to sign in');
    expect(host().querySelector('input[formcontrolname="fullName"]')).toBeNull();
    expect(host().textContent).not.toContain('Add to selection');
    const link = host().querySelector('a.boa-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(NEW_EXTERNAL_USER_URL);
    expect(link.target).toBe('_blank');
  });

  it('hides the User Management link from those who cannot manage users', async () => {
    const { host, showExternalTab } = await open(false);
    await showExternalTab();
    expect(host().querySelector('a.boa-link')).toBeNull();
    expect(host().textContent).toContain('Ask an administrator');
  });

  it('searches, selects all shown, refreshes without losing the selection, and saves only user ids', async () => {
    const { cmp, api } = await open(true);
    cmp.externalSearch.set('audit');
    expect(cmp.visibleExternal().map((u: EligibleExternalUser) => u.id)).toEqual(['e-2']);
    cmp.externalSearch.set('vendor'); // matches the role
    expect(cmp.visibleExternal().map((u: EligibleExternalUser) => u.id)).toEqual(['e-1', 'e-3']);
    cmp.toggleAllExternal();
    expect([...cmp.selectedExternal()]).toEqual(['e-1', 'e-3']);
    await cmp.refreshUsers();
    expect(api.eligibleUsers).toHaveBeenCalledTimes(2);
    expect([...cmp.selectedExternal()]).toEqual(['e-1', 'e-3']);
    cmp.externalSearch.set('');
    cmp.toggleInternal('i-1', true);
    await cmp.onProjectChange('p-1');
    await cmp.save();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p-1', internalUserIds: ['i-1'], externalUserIds: ['e-1', 'e-3'] }));
    expect((api.create.mock.calls[0] as unknown[])[0]).not.toHaveProperty('newExternalUsers');
  });
});
