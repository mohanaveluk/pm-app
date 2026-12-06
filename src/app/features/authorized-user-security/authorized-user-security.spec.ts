import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../services/auth.service';
import { AuthorizedUserSecurityService } from './authorized-user-security.service';
import { PASSWORD_PATTERN, apiMessage, passwordChecks, passwordStrength } from './authorized-user-security.model';
import { newPasswordForm } from './password-fields/password-fields.component';
import { AuthorizedUserTokenComponent } from './public/authorized-user-token.component';
import { AuthorizedUserForgotComponent } from './public/authorized-user-forgot.component';
import { AuthorizedUserSecurityComponent } from './security/authorized-user-security.component';

const GOOD = 'Strong#Pass12';

describe('password rules', () => {
  it('mirror the API pattern', () => {
    expect(PASSWORD_PATTERN.test(GOOD)).toBe(true);
    for (const bad of ['short#A1', 'nouppercase#12', 'NOLOWERCASE#12', 'NoDigits#Here', 'NoSymbol12345']) {
      expect(PASSWORD_PATTERN.test(bad)).toBe(false);
    }
    expect(passwordChecks(GOOD).every((c) => c.ok)).toBe(true);
    expect(passwordChecks('abc').filter((c) => c.ok).length).toBe(1);
  });

  it('rates strength', () => {
    expect(passwordStrength('').score).toBe(0);
    expect(passwordStrength('abc').label).toBe('Weak');
    expect(passwordStrength('abcdefghij1').label).toBe('Fair');
    expect(passwordStrength(GOOD).label).toBe('Good');
    expect(passwordStrength('Much#Longer#Pass12').label).toBe('Strong');
  });

  it('new password form needs the rules and a matching confirmation', () => {
    const f = newPasswordForm();
    f.setValue({ password: GOOD, confirmPassword: 'other' });
    expect(f.hasError('mismatch')).toBe(true);
    f.setValue({ password: GOOD, confirmPassword: GOOD });
    expect(f.valid).toBe(true);
    f.setValue({ password: 'weak', confirmPassword: 'weak' });
    expect(f.invalid).toBe(true);
  });

  it('reads API errors', () => {
    expect(apiMessage({ error: { message: ['first', 'second'] } }, 'x')).toBe('first');
    expect(apiMessage({ status: 429 }, 'x')).toContain('Too many attempts');
    expect(apiMessage({}, 'fallback')).toBe('fallback');
  });
});

function api(overrides: Partial<Record<keyof AuthorizedUserSecurityService, unknown>> = {}) {
  return {
    checkActivation: vi.fn(async () => ({ valid: true, firstName: 'Asha' })),
    activate: vi.fn(async () => ({ message: 'ok' })),
    resetPassword: vi.fn(async () => ({ message: 'ok' })),
    forgotPassword: vi.fn(async () => ({ message: 'If an authorized bid opener account exists for this email, a reset link has been sent.' })),
    changePassword: vi.fn(async () => ({ message: 'ok' })),
    profile: vi.fn(async () => ({
      fullName: 'Asha Rao', email: 'asha@vendor.test', organization: 'Audit Co', designation: 'Auditor', country: 'India',
      userType: 'EXTERNAL', accountStatus: 'ACTIVE', activatedAt: '2026-12-01T10:00:00Z', passwordChangedAt: null,
    })),
    ...overrides,
  };
}

function staffAuth() {
  return {
    requestPasswordReset: vi.fn(async () => ({ message: 'If an account exists for this email, a password reset link has been sent.' })),
    resetPasswordWithLink: vi.fn(async () => ({ message: 'ok' })),
  };
}

async function tokenPage(mode: 'activate' | 'reset', token: string | null, svc = api(), audience: 'staff' | 'authorized' = 'authorized', auth = staffAuth()) {
  const location = { path: vi.fn(() => '/authorized-user/activate?token=abc'), replaceState: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]), provideNoopAnimations(),
      { provide: AuthorizedUserSecurityService, useValue: svc },
      { provide: Location, useValue: location },
      { provide: AuthService, useValue: auth },
      { provide: ActivatedRoute, useValue: { snapshot: { data: { mode, audience }, queryParamMap: { get: () => token } } } },
    ],
  });
  const fixture = TestBed.createComponent(AuthorizedUserTokenComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, cmp: fixture.componentInstance, svc, location, auth };
}

describe('AuthorizedUserTokenComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('checks the activation token, strips it from the address bar and shows the form', async () => {
    const { fixture, cmp, svc, location } = await tokenPage('activate', 'abc');
    expect(svc.checkActivation).toHaveBeenCalledWith('abc');
    expect(location.replaceState).toHaveBeenCalledWith('/authorized-user/activate');
    expect(cmp['view']()).toBe('form');
    expect(fixture.nativeElement.textContent).toContain('Welcome, Asha');
  });

  it('shows an expired-link message for an invalid token or none', async () => {
    const bad = await tokenPage('activate', 'abc', api({ checkActivation: vi.fn(async () => ({ valid: false, firstName: null })) }));
    expect(bad.cmp['view']()).toBe('invalid');
    TestBed.resetTestingModule();
    const none = await tokenPage('reset', null);
    expect(none.cmp['view']()).toBe('invalid');
    expect(none.svc.resetPassword).not.toHaveBeenCalled();
  });

  it('does not submit a weak password, then activates with a valid one', async () => {
    const { cmp, svc } = await tokenPage('activate', 'abc');
    cmp['form'].setValue({ password: 'weak', confirmPassword: 'weak' });
    await cmp.submit();
    expect(svc.activate).not.toHaveBeenCalled();
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    await cmp.submit();
    expect(svc.activate).toHaveBeenCalledWith('abc', GOOD, GOOD);
    expect(cmp['view']()).toBe('done');
  });

  it('resets with the token and shows the API error when it fails', async () => {
    const svc = api({ resetPassword: vi.fn(async () => { throw { error: { message: 'This link is invalid or has expired' } }; }) });
    const { cmp } = await tokenPage('reset', 'r1', svc);
    expect(cmp['view']()).toBe('form');
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    await cmp.submit();
    expect(svc.resetPassword).toHaveBeenCalledWith('r1', GOOD, GOOD);
    expect(cmp['error']()).toBe('This link is invalid or has expired');
  });
});

describe('staff / external user reset (shared pages)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('resets a staff password through the auth API, never the bid opener one', async () => {
    const { cmp, svc, auth, fixture } = await tokenPage('reset', 'staff-token', api(), 'staff');
    expect(fixture.nativeElement.textContent).not.toContain('authorized bid opener');
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    await cmp.submit();
    expect(auth.resetPasswordWithLink).toHaveBeenCalledWith('staff-token', GOOD, GOOD);
    expect(svc.resetPassword).not.toHaveBeenCalled();
    expect(cmp['view']()).toBe('done');
  });

  it('points an expired staff link to the staff Forgot password page', async () => {
    const { fixture } = await tokenPage('reset', null, api(), 'staff');
    const link = fixture.nativeElement.querySelector('a[href="/auth/forgot-password"]');
    expect(link?.textContent).toContain('Request a new link');
  });

  it('requests a staff reset link and shows the generic answer', async () => {
    const svc = api();
    const auth = staffAuth();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideNoopAnimations(),
        { provide: AuthorizedUserSecurityService, useValue: svc },
        { provide: AuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { audience: 'staff' } } } },
      ],
    });
    const fixture = TestBed.createComponent(AuthorizedUserForgotComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Authorized bid opener?');
    fixture.componentInstance['email'].setValue('sam@example.com');
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(auth.requestPasswordReset).toHaveBeenCalledWith('sam@example.com');
    expect(svc.forgotPassword).not.toHaveBeenCalled();
    expect(fixture.componentInstance['sentMessage']()).toContain('If an account exists');
  });
});

describe('AuthorizedUserForgotComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('validates the email and shows the generic answer', async () => {
    const svc = api();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideNoopAnimations(), { provide: AuthorizedUserSecurityService, useValue: svc }, { provide: AuthService, useValue: staffAuth() }] });
    const cmp = TestBed.createComponent(AuthorizedUserForgotComponent).componentInstance;
    cmp['email'].setValue('not-an-email');
    await cmp.submit();
    expect(svc.forgotPassword).not.toHaveBeenCalled();
    cmp['email'].setValue(' asha@vendor.test ');
    await cmp.submit();
    expect(svc.forgotPassword).toHaveBeenCalledWith('asha@vendor.test');
    expect(cmp['sentMessage']()).toContain('If an authorized bid opener account exists');
  });

  it('submits from the form itself', async () => {
    const svc = api();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideNoopAnimations(), { provide: AuthorizedUserSecurityService, useValue: svc }, { provide: AuthService, useValue: staffAuth() }] });
    const fixture = TestBed.createComponent(AuthorizedUserForgotComponent);
    fixture.detectChanges();
    fixture.componentInstance['email'].setValue('asha@vendor.test');
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(svc.forgotPassword).toHaveBeenCalledWith('asha@vendor.test');
  });
});

describe('AuthorizedUserSecurityComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function page(svc = api()) {
    const auth = { clearLocalState: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideNoopAnimations(),
        { provide: AuthorizedUserSecurityService, useValue: svc },
        { provide: AuthService, useValue: auth },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AuthorizedUserSecurityComponent);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, cmp: fixture.componentInstance, svc, auth, navigate };
  }

  it('shows the account information only', async () => {
    const { fixture } = await page();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Asha Rao');
    expect(text).toContain('Audit Co');
    expect(text).toContain('External authorized user');
    expect(text).not.toMatch(/RFQ|Project/);
  });

  it('changes the password, then signs out locally and goes to sign in', async () => {
    const { cmp, svc, auth, navigate } = await page();
    cmp['current'].setValue('Old#Password1');
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    await cmp.changePassword();
    expect(svc.changePassword).toHaveBeenCalledWith('Old#Password1', GOOD, GOOD);
    expect(auth.clearLocalState).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('submits from the form itself (Enter / submit button)', async () => {
    const { fixture, svc } = await page();
    const cmp = fixture.componentInstance;
    cmp['current'].setValue('Old#Password1');
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(svc.changePassword).toHaveBeenCalledWith('Old#Password1', GOOD, GOOD);
  });

  it('refuses the same password and shows API errors without signing out', async () => {
    const svc = api({ changePassword: vi.fn(async () => { throw { error: { message: 'The current password is incorrect' } }; }) });
    const { cmp, auth } = await page(svc);
    cmp['current'].setValue(GOOD);
    cmp['form'].setValue({ password: GOOD, confirmPassword: GOOD });
    await cmp.changePassword();
    expect(svc.changePassword).not.toHaveBeenCalled();
    expect(cmp['error']()).toContain('different');
    cmp['current'].setValue('Wrong#Password1');
    await cmp.changePassword();
    expect(cmp['error']()).toBe('The current password is incorrect');
    expect(auth.clearLocalState).not.toHaveBeenCalled();
  });
});
