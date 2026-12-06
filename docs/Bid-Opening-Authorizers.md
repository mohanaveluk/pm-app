# Bid Opening Authorizers, Authorized User Security & User Preferences

Implementation notes for the three modules. pm-api = NestJS (`D:\projects\project-management\pm-api`), pm-app = Angular 20.

## 1. Architecture

Three separate concepts, deliberately kept apart:

| Concept | What it is | Where |
|---|---|---|
| **Bid Opening Authorization** | *Who* may open a project's sealed bids, and the quorum rule | `bid_opening_authorizations` + `bid_opening_authorized_users` |
| **Bid Opening Session** | *An actual opening* of one RFQ's sealed bids: each authorizer authorizes with their own Bid Opening Authorization Password on the Bid Opening screen; the authorization that completes the quorum releases the prices, once, in the same transaction (see [Bid-Opening.md](Bid-Opening.md)) | `bid_opening_sessions` + `bid_opening_session_participants` |
| **Authorized user identity** | External bid openers (auditors, client reps): a `user` row with `is_internal = 0` and the per-organization EXTERNAL role **BidOpener**, plus security data in `authorized_user_accounts` | `user` + `authorized_user_accounts` |

* **Quorum is enforced at opening, not at assignment.** An authorization can be saved with fewer users than the minimum; the drawer, list and view dialog warn that the quorum isn't reachable yet.
  Required participants = `minimumRequiredParticipants` (default 3) when "Require minimum" is on, otherwise 1; when "Require all assigned users" is on, every active eligible user (and never fewer than the minimum).
* **External identity isolation.** External accounts get only the BidOpener role: in pm-app, `AUTHORIZED_USER_SECURITY` and `PREFERENCES_VIEW`, inside the external default-deny list. Admin APIs (`@InternalOnly()` + role guards) return 403. Bid openers authorize an opening themselves, signed in to their own account, with their separate Bid Opening Authorization Password; nobody can authorize for another person.
* **Sealed bids.** For a sealed-bid RFQ, `GET /rfqs/:id` removes every vendor price (`withoutVendorPrices`) and sets `bidsSealed: true` until a session for that RFQ is OPENED. The buyer's "response received" email has no prices for sealed bids. The RFQ workspace shows a "Sealed bid" banner.
* **Preferences.** Defaults are defined in code. A user has a `user_preferences` row only after their first save. `PreferencesService` (pm-app, created at app start-up) applies the preferences globally through `<html>` classes and CSS variables: `nav-theme-*`, `density-*`, `font-*`, `reduced-motion`, `high-contrast`, light/dark/system, and the sidebar start state.

## 2. Files

### pm-api — new
```
src/modules/bid-opening-authorizers/
  bid-opening-authorizers.module.ts / .controller.ts (2 controllers) / .service.ts / bid-opening-session.service.ts
  authorized-user-tokens.ts                 secure tokens (32 random bytes, SHA-256 at rest, timing-safe compare)
  enums/bid-opening.enums.ts                statuses, limits, password rule
  entities/  bid-opening-authorization, bid-opening-authorized-user, authorized-user-account,
             bid-opening-session, bid-opening-session-participant
  dto/bid-opening-authorizers.dto.ts
  bid-opening-authorizers.spec.ts
src/modules/authorized-user-security/
  module / controller / service / dto / public-rate-limit.guard.ts
src/modules/user-preferences/
  constants, entity, dto, service (+ spec), controller, module (@Global)
src/shared/email/templates/bid-opening-authorizer-templates.ts
data/bid-opening-authorizers.sql            production DDL
```
### pm-api — modified
`app.module.ts`, `auth/auth.service.ts` (lockout for authorized accounts; admin default-password reset refused for them), `role/role-seeder.service.ts` (BidOpener), `rfq/rfq.service.ts` + `dto/rfq-response.dto.ts` (`bidsSealed`, price masking), `rfq/rfq-vendor-response.service.ts` (no prices in sealed-bid buyer email), `notification.service.ts` (labels/links, in-app preference filter), `workflow-tracking.enums.ts`, `email.enums.ts`, `templates/rfq-issued-template.ts` (`EMAIL_KIT`).

### pm-app — new
```
features/bid-opening-authorizers/   list page, store, service, model,
  components/authorizer-drawer/     add / edit drawer (full screen on mobile)
  components/authorizer-view-dialog/
  bid-opening-authorizers.spec.ts
features/authorized-user-security/  service, model (password rules), password-fields component,
  security/                          /authorized-user/security
  public/                            activate, reset-password, forgot-password
  authorized-user-security.spec.ts
features/preferences/               /preferences page (+ spec)
core/models/preferences.model.ts, core/services/preferences.service.ts (+ spec)
```
### pm-app — modified
`app.routes.ts`, `app.config.ts` (create PreferencesService at start-up), `styles.scss` (nav theme variables, density/font/motion/contrast), sidenav / menu-tree / admin-header SCSS (use the variables), RBAC (`permissions.const`, `role-permissions.config`, `external-access.config`, `models/role.model`), menus (`menu-registry`, `super-admin-menu.config`, `profile-menu.config`), `services/auth.service.ts` (BidOpener landing page, landing-page preference), RFQ model + workspace (sealed banner).

### Choosing external users (drawer)
The drawer no longer creates people. Its **External Users** tab lists every external user of the organization (`is_internal = 0`) with a checkbox, a search (name, email, organization, designation, role) and "Select all shown". Users missing from the list are added in User Management: the drawer's **Add a new external user** link (shown only with `users.manage`) opens `/admin/users/create?type=external` in a new tab with the External switch on; **Refresh** reloads the lists and keeps the selection.

An external user can sign in to an opening when the account is active and either its email is verified (account from User Management) or, for a bid opener invited earlier with an activation link, the invitation was activated. Others are listed as "Not ready to sign in" and don't count towards the quorum. In a session, a wrong password counts towards the authorized account's lockout, or (for anyone without one) towards the same lockout as the sign-in page. The API still accepts `newExternalUsers` for older clients; pm-app no longer sends it.

## 3. Entities & relationships

```
project_masters 1 ──< bid_opening_authorizations (one live row per project; soft delete; RESTRICT)
bid_opening_authorizations 1 ──< bid_opening_authorized_users (CASCADE; unique authorizationId+userId)
user 1 ──< bid_opening_authorized_users (RESTRICT)
user 1 ── 0..1 authorized_user_accounts (CASCADE; external bid openers only)
rfqs 1 ──< bid_opening_sessions ──< bid_opening_session_participants (CASCADE; unique sessionId+userId)
user 1 ── 0..1 user_preferences (CASCADE)
```

## 4. Migration

* Development: TypeORM synchronize creates everything.
* Production: run `pm-api/data/bid-opening-authorizers.sql` once, **after a backup and before starting the new API**. It creates the 6 tables and extends the `workflow_events` enums (`BID_OPENING_AUTHORIZATION`, `BID_OPENING`, action `OPENED`). The BidOpener role is created per organization by the API at start-up.

## 5. API (all under `/api/v1`, JSON envelope `{ status, message, data, timestamp }`)

### Bid Opening Authorizers — internal OrganizationAdmin / SuperAdmin only
| Method | Path | Purpose |
|---|---|---|
| GET | `/bid-opening-authorizers?page&limit&sortBy&sortOrder&search&client&userType&status` | paged list |
| GET | `/bid-opening-authorizers/project-options` | projects for the select (Planned / Active / On hold; flags those already authorized) |
| GET | `/bid-opening-authorizers/eligible-users` · `/project/:projectId/eligible-users` | active internal users (ProcurementManager recommended) and the organization's external users (`is_internal = 0`: active ones, plus invited bid openers still pending activation) |
| GET | `/bid-opening-authorizers/project/:projectId` | the project's authorization |
| GET | `/bid-opening-authorizers/:id` | one authorization with its users |
| POST | `/bid-opening-authorizers` | create (409 if the project already has one) |
| PUT | `/bid-opening-authorizers/:id` | update settings and the user list (users left out are revoked) |
| POST | `/bid-opening-authorizers/project/:projectId/users` | add users |
| PATCH | `/bid-opening-authorizers/:id/status` | `{ "status": "ACTIVE" \| "INACTIVE" }` |
| POST | `/bid-opening-authorizers/:id/users/:assignmentId/resend-invitation` | new activation link / email again |
| DELETE | `/bid-opening-authorizers/:id/users/:assignmentId` | revoke one user (history kept) |
| DELETE | `/bid-opening-authorizers/:id` | soft delete |

Create request:
```json
{
  "projectId": "8f0c…",
  "internalUserIds": ["2b7e…", "91aa…"],
  "externalUserIds": ["c4d1…"],
  "minimumRequiredParticipants": 3,
  "requireMinimumParticipants": true,
  "requireAllAssignedUsers": false,
  "validFrom": "2026-12-04",
  "validUntil": null,
  "status": "ACTIVE",
  "remarks": "Tender committee"
}
```
Response `data`:
```json
{
  "id": "a1…", "projectId": "8f0c…", "projectCode": "PRJ-0007", "projectName": "Harbour Bridge",
  "clientId": "…", "clientCode": "CL-0003", "clientName": "Port Authority",
  "minimumRequiredParticipants": 3, "requireMinimumParticipants": true, "requireAllAssignedUsers": false,
  "validFrom": "2026-12-04", "validUntil": null, "status": "ACTIVE", "remarks": "Tender committee",
  "users": [
    { "id": "au1…", "userId": "2b7e…", "userType": "INTERNAL", "name": "Priya Nair", "email": "priya@…",
      "organizationOrRole": "ProcurementManager", "status": "ACTIVE", "invitationStatus": "SENT", "accountActive": true,
      "assignedBy": "Org Admin", "assignedAt": "2026-12-04T10:00:00.000Z", "activatedAt": null, "validFrom": "2026-12-04", "validUntil": null },
    { "id": "au3…", "userId": "e9…", "userType": "EXTERNAL", "name": "Asha Rao", "email": "asha.rao@audit.example",
      "organizationOrRole": "Independent Audit Co", "designation": "Auditor", "status": "ACTIVE",
      "invitationStatus": "PENDING", "accountActive": false, "…": "…" }
  ],
  "activeUserCount": 4, "internalUserCount": 2, "externalUserCount": 2,
  "requiredParticipants": 3, "quorumReachable": false,
  "createdBy": "Org Admin", "createdAt": "…", "updatedBy": null, "updatedAt": "…"
}
```
`quorumReachable` only counts users who can actually take part today: active, with an activated account, and inside their validity dates.

### Bid Opening Sessions — internal RFQ buyers
| Method | Path | Body / result |
|---|---|---|
| GET | `/bid-opening-sessions/rfq/:rfqId` | sessions of the RFQ revision, with who authorized |
| POST | `/bid-opening-sessions/:id/cancel` | cancel a session in progress (its authorizations are dropped; the bids stay sealed) |

The earlier start / participant sign-in (email + sign-in password) / open endpoints were removed: authorizing now happens on `/bid-opening` (see [Bid-Opening.md](Bid-Opening.md)).

### Authorized User Security
| Method | Path | Auth |
|---|---|---|
| GET | `/authorized-user-security/activate?token=` → `{ "valid": true, "firstName": "Asha" }` | public, rate-limited |
| POST | `/authorized-user-security/activate` `{ token, password, confirmPassword }` | public, rate-limited |
| POST | `/authorized-user-security/forgot-password` `{ email }`: always answers "If an authorized bid opener account exists for this email, a reset link has been sent." | public, rate-limited |
| POST | `/authorized-user-security/reset-password` `{ token, password, confirmPassword }` | public, rate-limited |
| POST | `/authorized-user-security/change-password` `{ currentPassword, newPassword, confirmPassword }` | JWT, own account only |
| GET | `/authorized-user-security/profile` → `{ fullName, email, organization, designation, country, userType, accountStatus, activatedAt, passwordChangedAt }` | JWT, own account only |

### User Preferences — any signed-in user, own row only
`GET /user-preferences/me` · `PUT /user-preferences/me` (full set) · `PATCH /user-preferences/me` (auto-save, partial) · `POST /user-preferences/me/reset`
```json
{ "autoSaveEnabled": false, "navigationTheme": "royal-blue", "applicationTheme": "system", "language": "en",
  "dateFormat": "DD/MM/YYYY", "timeFormat": "12h", "timeZone": "Asia/Kolkata", "defaultLandingPage": "dashboard",
  "defaultPageSize": 25, "tableDensity": "comfortable", "sidebarBehavior": "remember",
  "inAppNotifications": true, "emailNotifications": true, "assignmentNotifications": true, "approvalNotifications": true,
  "rfqNotifications": true, "bidOpeningNotifications": true, "reminderNotifications": true,
  "fontSize": "medium", "reducedMotion": false, "highContrast": false, "updatedAt": "…", "isDefault": false }
```
Only the listed values are accepted (`IsIn`), including the 9 theme ids. There is no free colour or HEX value.

## 6. Routes (pm-app)

| Route | Who |
|---|---|
| `/admin/bid-opening-authorizers` | `BID_OPENING_AUTHORIZERS_VIEW` (OrganizationAdmin, SuperAdmin); menu: Access Management → Bid Opening Authorizers |
| `/authorized-user/security` | `AUTHORIZED_USER_SECURITY` (BidOpener, which lands here after sign-in) |
| `/authorized-user/activate?token=…` · `/authorized-user/reset-password?token=…` · `/authorized-user/forgot-password` | public. The token is removed from the address bar as soon as it is read |
| `/auth/forgot-password` | redirects to `/authorized-user/forgot-password` (the login page linked to it, but it had no page) |
| `/preferences` · `/settings/preferences` (redirect) | every signed-in user |

## 7. Email templates (existing RFQ email kit)
* **You Have Been Assigned as an Authorized Bid Opener – {project}**: project, client, role, quorum. External users without an account get an **Activate account** button (72 h, single use); everyone else gets **Sign in**. No passwords.
* **Activate Your Bid Opening Account – {project}**: the resend version.
* **Reset Your Authorized Bid Opener Password**: 30-minute, single-use link.
* **Your password was changed / reset / account activated**: confirmation with time, and "contact your administrator if this wasn't you".

Raw tokens are redacted from the email log.

## 8. Security
* No shared or default passwords. External accounts are created **inactive and unverified** with an unusable random bcrypt password. Activation sets the password and verifies the email.
* Tokens: 32 random bytes (base64url). Only their SHA-256 hash is stored, compared in constant time, single use; activation expires after 72 h and reset after 30 min. A new link replaces the old one.
* Password: 10–128 characters with upper case, lower case, digit and symbol. The new password can't be the current one or one of the last 5. Every change revokes refresh tokens and sends a confirmation email.
* Lockout: 5 wrong passwords lock the account for 15 min. This covers login, change password and session authentication. Reset requests are limited to 3 per hour per account, and the public endpoints to 10 requests per 15 min per IP and route. The answer never reveals whether an account exists.
* An admin's default-password reset is refused for authorized accounts; they must use Forgot password.
* No password hashes or token fields in any response. The profile shows no project or RFQ data. Every check is enforced in the API; the UI guards are only for convenience.
* All actions are recorded in the workflow audit trail (assign, revoke, status, start, authenticate, open, cancel).

## 9. Test results (2026-12-04)
* pm-api `npx jest`: **829 / 832**. The 3 failures are pre-existing and unrelated (AppController "Hello World", two VendorService update tests). New specs: 14 bid-opening + 7 preferences.
* Dev-database end-to-end run (earlier): 38 / 38 (activation single-use, lockout, reset, admin reset blocked, prices hidden until a 3-person opening, concurrent open succeeds once, audit, revoke, preferences). Test data removed afterwards.
* pm-app: `ng build` clean (no warnings). Specs: **348 / 349** in the full parallel run. The one failure is the existing `client-workspace` spec timing out under load; it passes on its own. New specs: authorized-user security (14), preferences page (6), PreferencesService (5), bid-opening store and view dialog (8).
* Checked in the browser with temporary accounts (since deleted):
  * activation and reset pages, including the API's invalid-token error;
  * the bid opener lands on Account Security, can't reach the admin page, and the API returns 403 for authorizers and RFQs;
  * a wrong current password shows an error without signing the user out;
  * a theme preview, save and reload keeps Royal Blue;
  * the drawer works on desktop and full screen on mobile.

## 10. Known limitations
* The email-notification preference is stored, but no optional emails exist yet to suppress. Security and procurement emails are always sent. The in-app preference does filter workflow notifications.
* Language, date/time format and time zone are stored but not yet applied across existing screens. Page size is applied to the Bid Opening Authorizers list.
* Auto save applies to the Preferences page only.
* The public rate limiter is in memory, per API instance.
* Access tokens stay valid until they expire after a password change. Refresh tokens are revoked.
* The Bid Opening screen (`/bid-opening`) is described in [Bid-Opening.md](Bid-Opening.md).
