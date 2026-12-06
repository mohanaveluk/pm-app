import { Injectable, Injector, signal, computed, inject } from '@angular/core';
import { User } from '../models/user.models';
import { AppRole, normalizeRole } from '../models/role.model';
import { ApiService } from './api.service';
import { firstValueFrom, Observable } from 'rxjs';
import { Router } from '@angular/router';
import { TokenStorageService } from '../core/auth/token-storage.service';
import { takeReturnUrl } from '../core/auth/return-url';
import { PreferencesService } from '../core/services/preferences.service';
import { ProjectContextService } from '../core/project-context/project-context.service';

/** Role names of vendor (external) accounts — mirrors RFQ_VENDOR_ROLE on the server. */
const VENDOR_ROLES = ['ExternalUser', 'Vendor'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly tokenStorage = inject(TokenStorageService);
  // PreferencesService injects AuthService: resolved lazily to avoid a cycle.
  private readonly injector = inject(Injector);
  private readonly currentUser = signal<User | null>(null);
  private readonly isAuthenticated = signal(false);

  readonly user = this.currentUser.asReadonly();
  readonly authenticated = this.isAuthenticated.asReadonly();
  readonly role = computed<AppRole>(() => this.currentUser()?.role ?? 'User');
  readonly isSuperAdmin = computed(() => this.role() === 'SuperAdmin');
  readonly isOrgAdmin = computed(() => this.role() === 'OrganizationAdmin');
  /** A vendor account: it sees only the vendor screens (RFQs issued to its vendor). */
  readonly isExternal = computed(() => this.currentUser()?.isExternal === true);
  /** A vendor account itself (ExternalUser / Vendor role), as opposed to other external accounts (Client, BidOpener…). */
  readonly isVendor = computed(() => this.currentUser()?.isVendor === true);

  constructor() {
    const user = this.tokenStorage.getUser();
    if (user && this.tokenStorage.getAccessToken()) {
      this.currentUser.set(user);
      this.isAuthenticated.set(true);
    }
  }

  async login(email: string, password: string): Promise<void> {
    const res = await firstValueFrom(this.api.login({ email, password }));
    if (res?.data?.user) {
      this.setSession(res.data);
    }
  }

  async sendVerificationEmail(email: string): Promise<void> {
    await firstValueFrom(this.api.sendVerificationEmail(email));
  }

  async register(data: any): Promise<string> {
    const res = await firstValueFrom(this.api.register(data));
    if (res?.data?.access_token) {
      this.setSession(res.data);
    }
    return res?.data?.userId ?? res?.data?.user?.id ?? res?.user?.id ?? '';
  }

  logout(): void {
    this.clearLocalState();
    this.router.navigate(['/home']);
  }

  /**
   * Resets in-memory session state without navigating. Used by the auth
   * interceptor when a refresh-token attempt fails — it clears storage and
   * redirects itself, but must also invalidate these signals so guards and
   * the header stop treating the (now token-less) user as authenticated.
   */
  clearLocalState(): void {
    this.currentUser.set(null);
    this.isAuthenticated.set(false);
    this.tokenStorage.clearSession();
    this.injector.get(ProjectContextService).clear();
  }

  /** Forgot password for staff / external user accounts. Resolves with the API's generic answer. */
  async requestPasswordReset(email: string): Promise<{ message: string }> {
    return (await firstValueFrom(this.api.passwordResetRequest(email))).data;
  }

  /** Sets the new password with a reset / set-password link. */
  async resetPasswordWithLink(token: string, password: string, confirmPassword: string): Promise<{ message: string }> {
    return (await firstValueFrom(this.api.resetPasswordWithLink(token, password, confirmPassword))).data;
  }

  async updatePasswordLegacy(data: { currentPassword: string; newPassword: string }): Promise<void> {
    await firstValueFrom(this.api.updatePasswordLegacy(data));
  }

  verifyEmail(userGuid: string, verificationCode: string): Observable<any> {
    return this.api.verifyEmail(userGuid, verificationCode);
  }

  resendVerificationMail(userGuid: string): Observable<any> {
    return this.api.resendVerificationMail(userGuid);
  }

  /** Updates the cached user (e.g. after an edit-profile save) without touching tokens. */
  updateCachedUser(user: User): void {
    this.tokenStorage.setUser(user);
    this.currentUser.set(user);
  }

  /** Bridges an externally-obtained session (e.g. Entra ID) into the normal auth/session model. */
  completeExternalLogin(res: { access_token: string; refresh_token: string; user: Record<string, unknown> }): void {
    this.setSession(res);
  }

  private setSession(res: { access_token: string; refresh_token: string; user: Record<string, unknown> }): void {
    const u = res.user;
    const user: User = {
      avatar: u['avatar'] as string,
      id: u['id'] as string,
      email: u['email'] as string,
      firstName: u['firstName'] as string,
      lastName: u['lastName'] as string,
      role: normalizeRole(u['roleName'] as string),
      role_guid: u['role_guid'] as string,
      lastActive: new Date(),
      isVerified: u['is_verified'] as boolean,
      createdAt: u['created_at'] ? new Date(u['created_at'] as string) : new Date(),
      organizationId: u['organizationId'] as string,
      mobile: (u['mobile'] as string | null) ?? undefined,
      isExternal: u['is_internal'] === false || u['is_internal'] === 0 || VENDOR_ROLES.includes(u['roleName'] as string),
      isVendor: VENDOR_ROLES.includes(u['roleName'] as string),
    };
    this.tokenStorage.setSession(res.access_token, res.refresh_token, user);
    // A fresh sign-in always starts from project selection (company users).
    this.injector.get(ProjectContextService).clear();
    this.currentUser.set(user);
    this.isAuthenticated.set(true);
    const returnUrl = takeReturnUrl();
    if (returnUrl) {
      void this.router.navigateByUrl(returnUrl);
      return;
    }
    // The preferred landing page needs the preferences first.
    void this.injector.get(PreferencesService).load().finally(() => this.redirectByRole(user.role, user.isExternal === true));
  }

  private redirectByRole(role: AppRole, external = false): void {
    if (role === 'BidOpener') {
      void this.router.navigate(['/authorized-user/security']);
      return;
    }
    if (external) {
      void this.router.navigate(['/vendor-rfqs']);
      return;
    }
    // Company users choose their project first; the selection screen then opens landingRoute().
    void this.router.navigate(['/select-project']);
  }

  /** Where a company user starts once a project is chosen: the Preferences landing page, else the role's dashboard. */
  landingRoute(): string {
    const landing = this.injector.get(PreferencesService).landingRoute();
    if (landing) return landing;
    const role = this.role();
    const map: Record<AppRole, string> = {
      SuperAdmin: '/admin/dashboard',
      OrganizationAdmin: '/admin/dashboard',
      DepartmentManager: '/manager/dashboard',
      DisciplineLead: '/manager/dashboard',
      ProjectManager: '/manager/dashboard',
      ProcurementManager: '/manager/dashboard',
      QAManager: '/manager/dashboard',
      WarehouseManager: '/manager/dashboard',
      User: '/dashboard',
      BidOpener: '/authorized-user/security',
    };
    return map[role] ?? '/dashboard';
  }
}
