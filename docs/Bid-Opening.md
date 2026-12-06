# Sealed Bid & Bid Opening (phase 1)

How a sealed-bid RFQ's prices stay restricted and how the project's authorized bid openers release them.
Who may be an authorizer of a project is set up on **Bid Opening Authorizers** ([Bid-Opening-Authorizers.md](Bid-Opening-Authorizers.md)).

## Rules (all enforced by pm-api)

| Rule | Where |
|---|---|
| **Sealed Bid only for Commercial or Technical and Commercial RFQs.** Create and update of a draft are refused (400, "Sealed Bid is allowed only for Commercial or Technical and Commercial RFQs."); issue is blocked while a sealed draft has another type. | `RfqService.assertSealedType`, `issueBlockers` |
| **Technical RFQ: no pricing.** A vendor response with a unit price, exchange rate, quoted currency or other charge is refused (400, "Pricing is not allowed for a Technical RFQ."). Submit needs Bid / Not to Bid per line, not prices. | `RfqVendorResponseService.saveResponse` |
| **Sealed prices hidden** from every company user's RFQ view, PDF and shared response until the opening is released. Vendors always see their own response. Sharing a sealed response "with prices" is refused (409). | `RfqService.findOne` (`bidsSealed`, `withoutVendorPrices`), `RfqShareService.share` |
| **Sealed responses are final once the bid closing day is over** (409 on save). | `RfqVendorResponseService.saveResponse` |
| **Opening starts after the bid closing day** (bid closing date < today). | `biddingClosed()` |
| **Only eligible authorizers** of the RFQ's project: active authorization valid today, active grant within its dates, active user, external account ready. Anyone else gets 403 (audited). | `BidOpeningSessionService` |
| **Separate Bid Opening Authorization Password** — never the sign-in password; bcrypt; 5 wrong → locked 15 min. | `BidOpeningPasswordService.check` |
| **One identity counts once** (unique session + user; checked again inside the transaction). | `authorize` |
| **Quorum** = the project's configured minimum (default 3, or every assigned user when "all" is required). The authorization that completes it releases the prices **in the same transaction**; the RFQ row is locked so two authorizations never race; a released opening cannot be released again. No separate "Open" step. | `authorize` |

## Bid Opening Authorization Password

Set (first time) and reset (forgotten) work the same way, for the signed-in user only:

1. **Send code** — a 6-digit code (`crypto.randomInt`) is emailed to the account's own address. Stored as HMAC-SHA256 keyed with `BID_OPENING_OTP_KEY` (or `JWT_SECRET`); the email is sent without the default copy recipients and the code is redacted in `email_history`.
   Limits: expires in 10 min; one new code per 60 s; at most 5 codes an hour.
2. **Verify code** — 5 wrong codes burn the code. A correct code is used up and exchanged for a single-use ticket (10 min; only its SHA-256 is stored).
3. **New password** — with the ticket: the shared password rule (10+ chars, upper, lower, digit, symbol) and **different from the sign-in password**. A confirmation email follows (no password in it). Lockout counters are cleared.

There is no public "forgot" endpoint: the user is already signed in, so no address is looked up from input and nothing can be enumerated.

## Screens (pm-app)

* **Bid Opening** (`/bid-opening`, menu *Procurement → Bid Opening* / *Bid Opening*): the sealed-bid RFQs of the projects where you are an authorizer — RFQ, project, bid closing date, responses received (count only), authorizations *n / required*, status (*Bidding open*, *Awaiting authorization*, *Authorization in progress*, *Opened — prices released*). Search, status and closing-date filters, sorting, paging. Set / reset the Bid Opening Password from the toolbar.
* **Opening detail** (`/bid-opening/:rfqId`): progress, the authorizers with a tick for each who authorized, the authorization log, and your action — *Authorize Bid Opening* (password dialog with *Forgot Bid Opening Password?*), *Set Bid Opening Password*, or why you can't act now. After release, buyers get *Open the RFQ*.
* **RFQ workspace**: sealed banner "Sealed Bid – Prices are restricted until the required bid opening authorization is completed." with *Go to Bid Opening*. The *Sealed bid* checkbox is disabled for Technical / Budgetary (tooltip with the rule); choosing Technical or Budgetary on a sealed draft asks to turn Sealed Bid off.
* **Vendor response, Technical RFQ**: no currency, price, exchange-rate or total columns and no Other Charges; a note says pricing is not allowed.

Permission `bid-opening.view` is in every internal role's baseline and in the external BidOpener role (and the external allow-list). It only shows the screen; the API decides what each user sees.

## API

All under `/api/v1`, JWT required. No role list on `/bid-opening` (external BidOpener accounts use it too); the service checks the project's authorization for every call.

| Method | Path | Body / result |
|---|---|---|
| GET | `/bid-opening` | `search, stage (AWAITING_CLOSING / PENDING / IN_PROGRESS / OPENED / ALL), closingFrom, closingTo, page, limit, sortBy (bidClosingDate / rfqNumber / projectName / stage), sortOrder` → `{ items, total, page, limit }` |
| GET | `/bid-opening/:rfqId` | detail: list row + `authorizations`, `authorizers`, `hasPassword`, `blockedReason` (403 when not an authorizer of the project) |
| POST | `/bid-opening/:rfqId/authorize` | `{ "password": "…" }` → detail. 400 wrong password · 403 not eligible / locked · 409 closing date not passed, already authorized, already opened, password not set |
| GET | `/bid-opening/password` | `{ hasPassword, passwordSetAt, locked, lockedUntil, resendAvailableAt, maskedEmail }` |
| POST | `/bid-opening/password/request-otp` | → `{ maskedEmail, expiresInSeconds, resendAfterSeconds }` · 429 too soon / hourly limit |
| POST | `/bid-opening/password/verify-otp` | `{ "code": "123456" }` → `{ resetTicket, expiresInSeconds }` |
| POST | `/bid-opening/password` | `{ "resetTicket": "…", "newPassword": "…" }` → password status |
| GET | `/rfq-access-audit/rfq/:rfqId` | OrganizationAdmin / SuperAdmin: the RFQ's access audit, newest first (`page`, `limit`) |

Buyers keep `GET /bid-opening-sessions/rfq/:rfqId` and `POST /bid-opening-sessions/:id/cancel`.

## Audit — `rfq_access_audit_logs` (append-only)

Insert-only from the API (`RfqAccessAuditService.record` never updates or deletes, and never throws). Metadata keys that could hold a secret or a price (`pass`, `otp`, `token`, `ticket`, `price`, `amount`, `total`, `charge`) are dropped.

Events: `RFQ_OPENED`, `PRICES_VIEWED` / `PRICES_RESTRICTED` (sealed RFQ viewed with / without prices), `RFQ_PDF_DOWNLOADED`, `BID_OPENING_VIEWED`, `AUTHORIZATION_SUCCEEDED`, `AUTHORIZATION_FAILED` (with reason), `UNAUTHORIZED_ACCESS`, `PRICES_RELEASED`, `BID_OPENING_CANCELLED`, `OTP_REQUESTED`, `OTP_VERIFIED`, `OTP_FAILED`, `BID_PASSWORD_SET`. Each row: organization, RFQ, project, user and type, resource, sealed flag, opening status, prices visible, granted / denial reason, IP, user agent, time.

## Workflow & notifications

Each authorization is a `BID_OPENING` workflow step on the RFQ's timeline (its trackingId; entityId = the RFQ revision):
`CREATED` (first authorization, silent) → `APPROVED` per authorization ("Authorization *n* of *m*") → `OPENED` on release; `CANCELLED` when a buyer cancels.
The audience is the RFQ's buyer and the project's active authorizers (minus the actor). The link opens `/bid-opening/:rfqId`. No notification or email carries a price.

## Schema (production)

Run `pm-api/data/bid-opening-phase1.sql`: creates `bid_opening_credentials` and `rfq_access_audit_logs`. No `workflow_events` change.

## Tests

* pm-api `src/modules/bid-opening-authorizers/bid-opening.spec.ts`: sealed/type rule, Technical price detection, closing-day rule, audit (no secrets, insert-only, never throws), OTP (hash only, confidential email, resend and hourly limits, wrong / burnt / expired codes, single-use ticket), password (≠ sign-in password, bcrypt, lockout), authorization (3rd distinct authorization releases once, duplicate refused, not eligible 403, expired grant, not sealed, before closing, no authorization, not set / wrong / locked password, no password in audit, quorum unreachable, external eligibility).
* pm-app `src/app/features/bid-opening/bid-opening.spec.ts`: error mapping, password rule, authorize dialog, set / reset password dialog.

## Not in this phase

Budgetary quotation upload, "No Bid" / "Submit Bid" wording and review summary, Checklist tab position, material sources (Budgetary Excel/PDF upload, Purchase Order shown disabled), auto-save, and an audit viewer screen (the API endpoint exists).
