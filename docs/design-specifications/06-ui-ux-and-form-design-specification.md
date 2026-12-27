# 06 — UI/UX and Form Design Specification

| Field | Value |
| --- | --- |
| Document | 06 — UI/UX and Form Design Specification |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`); updated for UI-B3 (auth screens, doc 08 §4H.5) UI-B4 (Profile and KYC, §4H.6), UI-B5 (money forms, §4H.7), UI-B6 (Overview and My Wallet, §4H.8) UI-B7 (Transactions section, §4H.9), 2026-12-23, UI-B8 (staff review screens and Wallet management, §4H.10) UI-B9 (staff Dashboard, §4H.11) and UI-B10 (QA pass, Investigations and the Audit log, §4H.12), 2026-12-24, UI-B11 (Forms, §4N.1) and UI-B12 (Staff feedback, §4N.2), 2026-12-25, and UI-B13 (Customer, §4N.3) and UI-B14 (Consistency, §4N.4), 2026-12-26, and PR 15 (movement detail in the history dialog, §4P), 2026-12-27 |
| Date | 2026-12-22 |
| Status | Draft (as-built specification) |
| Previous version | 0.1 at `27dca4b`, archived in [revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/06-ui-ux-and-form-design-specification.md) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [07 Traceability](07-traceability-and-open-questions.md) |

This document describes the as-built React SPA in `frontend/`. Paths are relative to `frontend/src/` unless they start with `backend/` or `openapi/`. Endpoint contracts are in [03](03-api-interface-specification.md). Example values are synthetic. Status labels are explained in the [README](README.md#status-labels).

## 1. UX overview

### 1.1 Platform and shell

| Aspect | As built | Status / evidence |
| --- | --- | --- |
| Stack | React 19.3.1, react-router 7.18.5, Vite 8.3.7, Tailwind CSS 4.3.3, TypeScript 6.0.3. No state or query library | IMPLEMENTED `frontend/package.json`; doc 08 §4D D2 |
| Router | `createBrowserRouter(routes)`; one route table | IMPLEMENTED `App.tsx:4`, `routes/router.tsx:40-165` |
| Hosting | nginx serves the SPA and proxies `/api/` and `/actuator/health` from the same origin | IMPLEMENTED `frontend/nginx.conf:37,73,78-79` |
| CSP | `style-src 'self'`. No `style=` attribute in the markup; the activity chart sets a few sizes and colours through React `style` props (`ActivityChart.tsx`, `OverviewDashboard.tsx:240`), which React applies through the CSSOM (INFERRED: not blocked by `style-src 'self'`; to confirm in the browser under the nginx CSP) | IMPLEMENTED `nginx.conf:33` |
| Page title | "{route title} · Digital Wallet" per route, from `handle.title` in the route table (titles listed in §1.3). A title can differ from the page h1 (`/register`: title "Create account", h1 "Create an account") | IMPLEMENTED `routes/RouteFocus.tsx`, `routes/router.tsx` (B2; closes U1) |
| Shell | Skip link → a frame chosen by the session (B2, 2026-12-14): public header (brand, "Demo — simulated money" badge, Sign in and Register when signed out); customer shell or admin shell (navy sidebar from `lg`, sticky top bar with the menu button below `lg`, demo badge and profile menu) → `<main id="main-content" tabIndex=-1>`. In the shells `<main>` is `flex-1 px-4 py-6 lg:px-8` with no max width (each page sets its own); in the public frame it is `mx-auto max-w-5xl px-4 py-6`. Sidebar `w-64` (navy-900), drawer `w-72 max-w-[85vw]`. The staff shell shows "Staff console" under the brand. No footer, no breadcrumbs | IMPLEMENTED `routes/RootLayout.tsx:20-46`, `shell/AppShell.tsx:26-99`, `shell/parts.tsx:25-31`, `shell/PublicLayout.tsx:16-44` |
| Render error | `RouteErrorPage` replaces the whole layout: "Something went wrong", "This page could not be shown. Please try again.", "Portfolio demo — simulated money only." and a full-reload link "Reload the home page" | IMPLEMENTED `pages/RouteErrorPage.tsx:7-22` |

### 1.2 Roles in the UI

| Role | UI test | Evidence |
| --- | --- | --- |
| `CUSTOMER` | `hasRole('CUSTOMER')` | `auth/roles.ts:10` |
| `COMPLIANCE_OFFICER` | `COMPLIANCE_ROLES` (KYC reviews, Transfer reviews, Investigations) | `pages/admin/staffNav.ts:27` |
| `ADMIN` | `ADMIN_ROLES` (Wallet management) | `staffNav.ts:30` |
| `ADMIN` or `COMPLIANCE_OFFICER` | `AUDIT_LOG_ROLES` (Audit log; MVP-ADR-28) | `staffNav.ts:33` |
| Staff guard | `STAFF_ROLES` = both staff roles, used on `/admin` | `auth/roles.ts:8` |
| Staff (derived) | Has a staff role **and no** `CUSTOMER` role | `auth/roles.ts:13-15` |
| Anonymous | `status === 'signedOut'` | `auth/authContext.ts:6` |

Roles are decoded from the JWT `roles` claim for display only; only the three known names are kept (`auth/tokenStore.ts:65-91`). The server enforces access on every call ([05 §5.6.3](05-error-handling-and-security-constraints.md#563-path-authorisation-rules)). Status: IMPLEMENTED.

### 1.3 Routes and guards

`RequireAuth` and `RequireRole` are UI guards only:
- While the session is being restored, both show "Checking your session…".
- A signed-out user goes to `/login`, keeping `from` or a session-end notice.
- `RequireRole` shows **"Not available / This page is not available for your account."** for a wrong role. It does not redirect.

- `RedirectSignedIn` (UI-B3) wraps `/register`, `/verify`, `/forgot-password` and `/reset-password`: it shows "Checking your session…" while restoring and sends a signed-in user (replace) to `afterLoginPath(undefined, roles)`, i.e. `/` for a customer and `/admin` for staff. `/login` is not wrapped and keeps its "You are signed in" view.

Evidence: `auth/RequireAuth.tsx:21-38`, `auth/RequireRole.tsx:11-32`, `auth/RedirectSignedIn.tsx`. Status: IMPLEMENTED.

| Route | Element | Tab title (`handle.title`) | Guard |
| --- | --- | --- | --- |
| `/` | `HomePage` (content depends on role; h1 "Overview" for a customer, "Home" otherwise; signed out, a welcome card since UI-B13) | Home | none |
| `/register` | `RegisterPage` | Create account | `RedirectSignedIn` |
| `/verify` | `VerifyPage` | Verify your account | `RedirectSignedIn` |
| `/login` | `LoginPage` (says "You are signed in" when already signed in) | Sign in | none |
| `/forgot-password` | `PasswordResetPage start="request"` | Forgot password | `RedirectSignedIn` |
| `/reset-password` | `PasswordResetPage start="code"` | Reset password | `RedirectSignedIn` |
| `/settings/password` | `ChangePasswordPage` | Change password | `RequireAuth` (any role) |
| `/profile` | `ProfilePage` | Profile | `RequireRole [CUSTOMER]` |
| `/kyc` | `KycPage` | KYC verification | `RequireRole [CUSTOMER]` |
| `/wallet` | `MyWalletPage` (UI-B6) | My Wallet | `RequireRole [CUSTOMER]` |
| `/deposit`, `/withdraw` | `MoneyMovementPage kind="deposit"` / `"withdrawal"` | Deposit / Withdrawal | `RequireRole [CUSTOMER]` |
| `/transfer` | `TransferPage` | Transfer | `RequireRole [CUSTOMER]` |
| `/transfers`, `/transfers/:id` | `TransfersPage` (Transfers tab), `TransferDetailPage` (h1 "Transfer receipt" when completed, else "Transfer details") | Transfers / Transfer details | `RequireRole [CUSTOMER]` |
| `/transactions` | `TransactionsPage` (Activity tab; `TransactionsLayout` gives both tabs the h1 "Transactions", UI-B7) | Transactions | `RequireRole [CUSTOMER]` |
| `/admin` | `StaffDashboard` (UI-B9; replaces the `AdminHome` redirect) | Dashboard | `RequireRole STAFF_ROLES` |
| `/admin/kyc`, `/admin/kyc/:id` | `KycQueuePage`, `KycReviewPage` | KYC reviews / KYC review | staff guard plus `COMPLIANCE_ROLES` |
| `/admin/transfer-reviews`, `/admin/transfer-reviews/:transferId` | `TransferReviewQueuePage`, `TransferReviewPage` | Transfer reviews / Transfer review | staff guard plus `COMPLIANCE_ROLES` |
| `/admin/investigations`, `/admin/investigations/:investigationId` | `InvestigationsPage`, `InvestigationPage` (PR 10) | Investigations / Investigation | staff guard plus `COMPLIANCE_ROLES` |
| `/admin/customers` | `CustomerWalletPage` ("Wallet management", PR 12) | Wallet management | staff guard plus `ADMIN_ROLES` |
| `/admin/audit-log` | `AuditLogPage` (PR 11) | Audit log | staff guard plus `AUDIT_LOG_ROLES` (ADMIN, COMPLIANCE_OFFICER) |
| `/admin/*` | `NotFoundPage` | Page not found | staff guard: a signed-out user goes to `/login` and a customer gets "Not available", so only staff see "Page not found" |
| `*` | `NotFoundPage` | Page not found | none |

The root route's `errorElement` is `RouteErrorPage`.

Evidence: `routes/router.tsx:40-165`, `pages/admin/StaffDashboard.tsx`, `pages/admin/staffNav.ts:35-79`. Status: IMPLEMENTED.

**Where the user lands after sign-in** (`auth/redirect.ts:16-54`):
- The `from` path is used only if `safeRedirectPath` accepts it: one leading `/`, no backslash, no control or space characters, not an auth page, at most 2048 characters.
- Staff go to `/admin`, unless `from` is an `/admin…` page or `/settings/password`.
- Customers never land on `/admin…`; their default is `/`.

### 1.4 Main navigation per role

Updated 2026-12-14 (UI-B2, doc 08 §4H.4). The frame is chosen by the session in `RootLayout`, not by the URL: a customer gets the customer shell, a staff user the admin shell ("Staff console"), anyone else the public header. In the shells, `<nav aria-label="Main">` is the sidebar (from `lg`, 1024 px), grouped in sections with icons; below `lg` the same items open from the top bar's "Open menu" button in a drawer (a `Dialog` titled "Menu" with a nav labelled "Mobile"), which closes on Escape, on Close and on choosing an item. The active item has `aria-current="page"`. Items are listed only for screens that exist (`shell/navModel.ts:35-79`, `pages/admin/staffNav.ts:35-74`). Staff sections are built from each item's `section` in list order, then *Account* (`navModel.ts:63-79`). Icons: Investigations `SearchIcon`, Audit log `ListIcon`, Wallet management `LockIcon`. Status: IMPLEMENTED.

| State / role | Items |
| --- | --- |
| Restoring | Brand and demo badge only (avoids flicker) |
| Signed out | Sign in · Register |
| `CUSTOMER` | Overview · My Wallet (UI-B6) · Deposit · Withdrawal · Transfer; *Activity:* Transactions (current on `/transactions`, `/transfers` and `/transfers/:id`, UI-B7 B7-Q1; `NavItem.alsoCurrentOn`); *Account:* Profile · Verification · Security |
| `COMPLIANCE_OFFICER` | *Overview:* Dashboard (UI-B9; current on `/admin` only, `end`); *Reviews:* KYC reviews · Transfer reviews · Investigations; *Oversight:* Audit log; *Account:* Account settings |
| `ADMIN` | *Overview:* Dashboard (UI-B9); *Wallets:* Wallet management; *Oversight:* Audit log; *Account:* Account settings |

- The profile menu (top bar) is a disclosure button showing the role label (Customer, Compliance officer, Administrator), with Security or Account settings and Sign out. It closes on Escape, an outside click, Tab out and navigation. No email or name is shown (B2-2).
- Sign out is a `<button>`. It shows "Signing out…" and is disabled while it runs, and a ref guard blocks a double click.
- Deposit, Withdrawal and Transfer stay in the nav even when the customer has no wallet or a frozen one; the target page explains what is wrong.
- The ADMIN item is "Wallet management" (doc 08 §4H U7). Since PR 12 the page has the same heading and h1: it finds one customer by exact email or wallet number, shows a masked summary and the wallet, and offers freeze or unfreeze according to the wallet status (MVP-ADR-29; `CustomerWalletPage.tsx:86-492`). MVP-ADR-29 calls it the "Customers screen"; the UI never uses that name.
- A user holding CUSTOMER and a staff role gets the customer shell (`isStaff` is false when CUSTOMER is present).
- A staff user on `/` is sent to the Dashboard at `/admin` (`HomePage.tsx`, UI-B9 B9-Q4); the former "Staff area" list is gone. A user holding both staff roles sees every staff item and both Dashboard sections. On the Audit log, the ADMIN category wins (`AuditLogPage.tsx:80`).
- Every route has a title (`handle.title`): the tab shows "{title} · Digital Wallet". After a path change (not a query-only change) focus moves to the page's `h1`, or `<main>` when no heading has rendered yet, unless the page already moved focus inside `<main>` (`routes/RouteFocus.tsx`). The first load does not move focus, but a redirect during it does (for example `/` → the staff Dashboard, or a guarded page → `/login`): the user lands on the heading of the page they are sent to.
- Signing in or out changes only the chrome: one `Frame` component keeps `<main>` and the routed page in place, so the page is not remounted.
- A signed-in user with no role the UI knows gets the public header with Sign out.
- Any navigation closes the profile menu and the drawer, Back and Forward included.

### 1.5 Authentication in the UI

| Concern | As built | Evidence |
| --- | --- | --- |
| Token storage | The access token lives in a module variable only: never in storage, the URL or React state | `auth/tokenStore.ts:1-7,46` |
| Refresh | One silent refresh on page load. Within a tab, only one refresh runs at a time; across tabs, a `navigator.locks` lock named `wallet-refresh` | `AuthProvider.tsx:39-47`; `auth/refresh.ts:15,38-53` |
| Session end | A second 401, or a refused refresh, sends the user to `/login` with "Your session has ended. Please sign in again." | `api/client.ts:139-146`; `authContext.ts:36` |
| User switch | No retry if the refreshed `sub` differs from the original (D12) | `client.ts:102-106` |
| Registration hand-off | The password is passed to `/verify` through a memory-only hand-off, never router state | `pages/auth/registrationHandoff.ts:13-32` |
| Reset token | Component state only | `PasswordResetPage.tsx:62` |
| API client | `apiRequest` adds the bearer token (except on public auth paths), `X-Correlation-Id` and the optional `Idempotency-Key`. On a 401 it refreshes once and retries with the same body, key and correlation id. It refuses `/internal*` | `api/client.ts:24-119` |

All IMPLEMENTED.

## 2. User journeys

### J1 Customer onboarding

```mermaid
flowchart TD
  A["/register: email, mobile, password"] -->|"201 (same for new or existing)"| B["/verify: code (email and password from memory hand-off)"]
  B -->|"Send a new code"| B
  B -->|"200"| C["Account verified: Sign in button"]
  C --> D["/login"]
  D -->|"200"| E["/ Overview: Complete KYC to continue"]
  E --> F["/profile: save date of birth and country"]
  F --> G["/kyc: Apply, Save draft (DRAFT)"]
  G --> H["Edit draft or Submit for review"]
  H -->|"Yes, submit"| I["Waiting for review (PENDING_REVIEW)"]
  I -->|"Refresh or window focus"| J{"Decision"}
  J -->|"APPROVED"| K["Approved: Go to your wallet"]
  J -->|"REJECTED"| L["Not approved: reason shown, Apply again"]
  L --> G
  K --> M["/ Overview: balance, this month, activity; /wallet: details and limits"]
```

Break points:
- Reloading `/verify` loses the hand-off, so the user has to enter the email and password again.
- The KYC decision appears only after Refresh or a window focus; nothing polls.

### J2 Session restore, sign-in and sign-out

```mermaid
flowchart TD
  A["Page load"] --> B["One silent POST /auth/refresh under Web Lock"]
  B -->|"refreshed"| C["signedIn: role navigation"]
  B -->|"401 or 403"| D["signedOut"]
  D -->|"protected route"| E["/login with from"]
  E -->|"200"| F{"Staff?"}
  F -->|"yes"| G["/admin: the staff Dashboard"]
  F -->|"no"| H["from if safe, else /"]
  C -->|"Sign out"| I["POST /auth/logout (refresh first if token is stale)"]
  I -->|"confirmed"| J["/login"]
  I -->|"not confirmed"| K["/login with Sign-out could not be confirmed alert"]
  C -->|"second 401 or refused refresh"| L["/login: Your session has ended"]
  C -->|"29 minutes without activity"| M["/login: You were signed out after 30 minutes without activity"]
```

### J3 Password reset and change

```mermaid
flowchart TD
  A["/forgot-password: Email"] -->|"202 always"| B["Enter your code: neutral code-sent notice"]
  A2["/reset-password"] --> B
  B -->|"verify-otp PASSWORD_RESET"| C["Choose a new password (token in component state)"]
  C -->|"200"| D["/login: Password reset notice"]
  C -->|"INVALID_RESET_TOKEN or 401"| E["Expired alert with Start again"]
  E --> A
  P["/settings/password"] -->|"200"| Q["Session ends: /login Password changed"]
  P -->|"401"| R["Current password is incorrect"]
```

### J4 Deposit or withdrawal

```mermaid
flowchart TD
  A["/deposit or /withdraw"] --> B{"Wallet"}
  B -->|"none"| K["Complete KYC to continue"]
  B -->|"not ACTIVE"| N["Amber explanation and Back to your wallet"]
  B -->|"ACTIVE"| C["Amount form (deposit also has optional Note)"]
  C -->|"Review: format check only"| D["Confirm step: Idempotency-Key bound to the draft"]
  D -->|"Edit"| C
  D -->|"201"| E["Completed: amount, reference, status, ledger chip"]
  D -->|"stored refusal"| F["Error notice, key renewed"]
  D -->|"network or 5xx"| G["Could not confirm notice and history link, key kept"]
  E -->|"Make another"| C
```

### J5 Transfer, hold and cancel

```mermaid
flowchart TD
  A["/transfer: recipient's wallet number"] -->|"GET /wallets/lookup"| B{"Lookup"}
  B -->|"404"| A1["No wallet can receive money at this number"]
  B -->|"429"| A2["Too many wallet number checks, Wait N s"]
  B -->|"200"| C["Amount step: masked name and number, amount, description"]
  C -->|"Review"| D["Confirm your transfer"]
  D -->|"201 COMPLETED"| E["Transfer completed"]
  D -->|"201 PENDING_REVIEW"| F["Transfer held for review: deadline in Bangkok time"]
  F -->|"Cancel transfer, then confirm"| G["Cancelled: held amount back"]
  D -->|"403 RISK_BLOCKED"| H["The transfer was refused"]
  D -->|"SELF_TRANSFER or 404"| I["Change recipient shown as primary"]
  E --> J["/transfers/:id details"]
  F --> J
```

Break point: the customer gets no in-app notice when a held transfer is decided.

### J6 Customer self-freeze and ADMIN wallet management

```mermaid
flowchart TD
  A["/wallet My Wallet: Freeze wallet"] --> B["Inline confirm: Freeze your wallet?"]
  B -->|"Yes, freeze my wallet"| C["POST /wallet/freeze, 200 FROZEN"]
  C --> D["Money actions replaced by frozen explanation: contact support"]
  D --> E["ADMIN /admin/customers: Search by Email or Wallet number"]
  E -->|"client check fails"| E0["Error on the field, no request"]
  E -->|"POST /admin/customers/search 404"| E1["No customer found."]
  E -->|"429 with Retry-After"| E2["Too many searches countdown, Search disabled"]
  E -->|"200"| F["Customer card: masked name and email, account status, KYC status, wallet"]
  F -->|"wallet ACTIVE"| G["Reason, then Freeze wallet (danger)"]
  F -->|"wallet FROZEN"| G2["Reason, then Unfreeze wallet"]
  F -->|"no wallet or CLOSED"| H["No action offered"]
  G --> I["ConfirmDialog: Freeze this wallet?"]
  G2 --> I2["ConfirmDialog: Unfreeze this wallet?"]
  I -->|"200"| J["GET /admin/customers/customerId/wallet, success notice with the status"]
  I2 -->|"200"| J
  I -->|"404"| K["We could not find a wallet for this customer. Search again."]
  J -->|"re-read fails"| L["Details may be out of date: Reload details, no action offered"]
  J -->|"re-read 404"| M["This customer is no longer available."]
```

The PR 12 search ends the old dead end, where the ADMIN typed a customer UUID and could not see the wallet status (MVP-ADR-29, superseding doc 08 §4D D5). Status: IMPLEMENTED (`pages/admin/CustomerWalletPage.tsx:170-312`, `customerWalletText.ts`). The customer still cannot unfreeze; only an ADMIN can (`customerWalletText.ts:162`).

### J7 Compliance KYC review

```mermaid
flowchart TD
  A["/admin/kyc: status filter, default Pending review"] --> B["Row link: Review or Details"]
  B --> C["/admin/kyc/:id detail"]
  C -->|"PENDING_REVIEW only"| D{"Approve or Reject"}
  D -->|"Approve, confirm"| E["Application approved, wallet created"]
  D -->|"Reject: reason, Continue, confirm"| F["Application rejected"]
  D -->|"409 INVALID_KYC_STATE"| G["Already decided notice and reload"]
```

### J8 Compliance transfer review

```mermaid
flowchart TD
  A["/admin/transfer-reviews: held transfers, soonest deadline, Overdue chip"] --> B["Review"]
  B --> C["/admin/transfer-reviews/:transferId: transfer, risk, parties, history"]
  C -->|"PENDING_REVIEW only"| D{"Approve or Reject"}
  D -->|"200 COMPLETED"| E["Transfer approved"]
  D -->|"200 REJECTED after approve"| F["Not approved: a wallet is frozen or closed"]
  D -->|"Reject with staff-only reason"| G["Transfer rejected"]
  D -->|"403"| H["Reviewer is a party: nothing changed"]
  D -->|"409"| I["No longer held: reload"]
```

### J9 Compliance investigation (PR 10)

```mermaid
flowchart TD
  A["/admin/investigations: Status filter, default Open"] --> B["Row link: Review (OPEN) or Details (CLOSED)"]
  B --> C["/admin/investigations/:investigationId: details, risk assessment, transfer, sender"]
  C -->|"OPEN only"| D["Close this investigation: Outcome"]
  D -->|"Close investigation, client check fails"| D1["Error on Outcome, focus"]
  D -->|"Close investigation, valid"| E["ConfirmDialog: Close this investigation?"]
  E -->|"Yes, close it: 200"| F["The investigation is closed notice, outcome shown"]
  E -->|"409 INVALID_INVESTIGATION_STATE"| G["This investigation is no longer open, details reloaded"]
  E -->|"400 naming outcome"| H["Dialog closes, error on Outcome, focus"]
  E -->|"404"| I["We could not find this investigation."]
```

The system opens an investigation when the risk rules block a transfer. The customer never sees it (`investigationText.ts:56-59`). Status: IMPLEMENTED.

### J10 Staff audit-log read (PR 11)

```mermaid
flowchart TD
  A["/admin/audit-log opens: From and To today (Bangkok)"] -->|"GET /admin/audit-logs"| B["Entries, page 1, newest first"]
  A --> C["Change filters, Apply"]
  C -->|"client check fails"| D["Field errors, focus first invalid"]
  C -->|"valid"| B
  B -->|"Refresh, or Next or Previous"| B
  B -->|"empty"| E["No audit entries in this range."]
  B -->|"400 VALIDATION_ERROR"| F["Error notice without Try again"]
  B -->|"other failure"| G["Error notice with Try again"]
```

Reading the log is itself audited, so the page never refetches on window focus (`AuditLogPage.tsx:82-88`). Status: IMPLEMENTED.

## 3. Screen inventory

| # | Screen | Route | Role | Guard | Purpose | Status |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Home (anonymous) | `/` | anonymous | none | Landing page and platform status | IMPLEMENTED |
| S02 | Overview | `/` | CUSTOMER | none (content by role) | Balance, status, money actions, this month, activity chart, latest transactions (UI-B6) | IMPLEMENTED |
| S03 | Staff home | `/` | staff | none | Redirect to the Dashboard at `/admin` (UI-B9 B9-Q4); the "Staff area" list was removed | IMPLEMENTED |
| S04 | Create an account | `/register` | anonymous | none | Registration | IMPLEMENTED |
| S05 | Verify your account | `/verify` | anonymous | none | OTP verification and resend | IMPLEMENTED |
| S06 | Sign in | `/login` | anonymous | none | Sign in, session notices | IMPLEMENTED |
| S07 | Reset your password | `/forgot-password` | anonymous | none | Three steps: request, code, new password | IMPLEMENTED |
| S08 | Enter your code | `/reset-password` | anonymous | none | The same flow, starting at the code step | IMPLEMENTED |
| S09 | Change password | `/settings/password` | any signed-in | RequireAuth | Change password; ends all sessions | IMPLEMENTED |
| S10 | Profile | `/profile` | CUSTOMER | RequireRole | Masked contact details; date of birth and country | IMPLEMENTED |
| S11 | KYC verification | `/kyc` | CUSTOMER | RequireRole | Apply, edit the draft, submit, see status | IMPLEMENTED |
| S12 | Deposit | `/deposit` | CUSTOMER | RequireRole | Simulated deposit | IMPLEMENTED |
| S13 | Withdrawal | `/withdraw` | CUSTOMER | RequireRole | Simulated withdrawal | IMPLEMENTED |
| S14 | Transfer | `/transfer` | CUSTOMER | RequireRole | Lookup, amount, confirm, result, cancel | IMPLEMENTED |
| S15 | Transactions: Transfers tab | `/transfers` | CUSTOMER | RequireRole | Paged list of transfers | IMPLEMENTED |
| S16 | Transfer receipt / details | `/transfers/:id` | CUSTOMER | RequireRole | One transfer as a printable receipt when completed; cancel while held | IMPLEMENTED |
| S17 | Transactions: Activity tab | `/transactions` | CUSTOMER | RequireRole | Paged ledger history with server-side filters (type, From, To; PR 17) and a detail dialog per row | IMPLEMENTED |
| S18 | Dashboard | `/admin` | staff | staff guard | The staff landing page: review counts for COMPLIANCE_OFFICER, the dashboard figures and task cards for ADMIN (PR 18), Service status (UI-B9) | IMPLEMENTED |
| S19 | KYC reviews | `/admin/kyc` | COMPLIANCE_OFFICER | staff + compliance | Review queue by status | IMPLEMENTED |
| S20 | KYC application | `/admin/kyc/:id` | COMPLIANCE_OFFICER | staff + compliance | Detail, approve, reject | IMPLEMENTED |
| S21 | Transfer reviews | `/admin/transfer-reviews` | COMPLIANCE_OFFICER | staff + compliance | Queue of held transfers | IMPLEMENTED |
| S22 | Transfer review | `/admin/transfer-reviews/:transferId` | COMPLIANCE_OFFICER | staff + compliance | Detail, risk, parties, history, approve, reject | IMPLEMENTED |
| S23 | Wallet management | `/admin/customers` | ADMIN | staff + admin | Find a customer by exact email or wallet number, read the masked summary and wallet, freeze or unfreeze with a reason | IMPLEMENTED (PR 12) |
| S24 | Page not found | `*` (none); `/admin/*` (staff guard, so customers see S25 and signed-out users go to `/login`) | any / staff | none / staff | Unknown path | IMPLEMENTED |
| S25 | Not available | any role-guarded route | wrong role | RequireRole | Role refusal | IMPLEMENTED |
| S26 | Checking your session | any guarded route | any | RequireAuth | Shown while the session is restored | IMPLEMENTED |
| S27 | Something went wrong | any (`errorElement`) | any | none | Render failure | IMPLEMENTED |
| S28 | Investigations | `/admin/investigations` | COMPLIANCE_OFFICER | staff + compliance | Paged list filtered by status (Open, All, Closed) | IMPLEMENTED (PR 10) |
| S29 | Investigation | `/admin/investigations/:investigationId` | COMPLIANCE_OFFICER | staff + compliance | Details, risk assessment, transfer, sender; close with a staff-only outcome | IMPLEMENTED (PR 10) |
| S30 | Audit log | `/admin/audit-log` | ADMIN, COMPLIANCE_OFFICER | staff + audit-log roles | Read-only audit entries of the role's category in a Bangkok day range | IMPLEMENTED (PR 11) |
| S31 | My Wallet | `/wallet` | CUSTOMER | RequireRole | Wallet details with Copy, limits, entry points, self-freeze (moved from `/` in UI-B6) | IMPLEMENTED |

## 4. Design system (as built)

### 4.1 Tokens

**Updated 2026-12-14 (UI modernization B1, doc 08 §4H); re-verified 2026-12-22 at `d7d904a`:**
- `frontend/src/index.css` defines the design tokens in Tailwind 4's `@theme`. The theme is **light only** (U1): `color-scheme: light`, and the `dark:` variant is redefined to apply only under a `.dark` class that no element gets. No `dark:` class is left in `src` (removed screen by screen in B3–B10); `src/uiSources.test.ts` fails if one comes back, and the variant definition stays so one that slips in still never applies (UI-B10, B10-Q4).
- The font is **Inter**, self-hosted from `frontend/public/fonts/InterVariable.woff2` under the SIL OFL (U2), with the system stack as a fallback.
- `src/styles/tokens.test.ts` checks the WCAG contrast of the text pairs (at least 4.5:1) and of the input border (at least 3:1).
- Status: IMPLEMENTED.

| Token | Value | Use |
| --- | --- | --- |
| `navy-900` / `-950` / `-800` / `-700` | `#101c36` / `#0b1326` / `#1b2a4a` / `#2a3c63` | `-900` sidebar, drawer and dialog backdrop (`/50`); `-800` nav hover; `-700` active nav item |
| `primary-600` / `-700` / `-800`; `-50`, `-100` | `#2563eb` / `#1d4ed8` / `#1e40af`; `#eff6ff`, `#dbeafe` | Primary action (hover `-700`), links (`-700`), focus ring (`-600`), info tint |
| `success-600` / `-700` / `-50` | `#16a36a` / `#0f7a4f` / `#ecfdf3` | `-600` for fills, icons and borders only; `-700` for text |
| `warning-500` / `-800` / `-50` | `#f59e0b` / `#92400e` / `#fffbeb` | `-500` for fills, icons and borders only; `-800` for text |
| `danger-600` / `-700` / `-50` | `#dc2626` / `#b91c1c` / `#fef2f2` | Danger button (`-600`), error text and field border |
| `canvas` | `#f1f5f9` | Page background (`body`) |
| `surface` | `#ffffff` | Cards, inputs, dialogs |
| `border-input` | `#76859b` | Input and secondary-button border (3:1 against white) |
| `radius-card` | `0.75rem` | Cards and dialogs; controls use `rounded-md`, chips `rounded-full` |
| `shadow-card` | `0 1px 2px rgb(16 28 54 / 0.06), 0 1px 3px rgb(16 28 54 / 0.08)` | Cards and toasts, the only elevation besides dialogs |

General text stays on Tailwind's slate scale (`slate-900` primary, `slate-600` secondary). Status chips use `-700`/`-800` text on the `-50` tint with a visible border.

**Typography:**

| Element | Classes |
| --- | --- |
| Brand ("Digital Wallet" link) | `text-lg font-semibold`; white on the sidebar, slate-900 in the top bar |
| h1 | `text-xl font-semibold` |
| h2 | `text-lg font-semibold` (`Dialog`, `CardHeader`, the staff decision and close panels, the audit-log results; UI-B10); `text-base font-semibold` for the customer name (h3) and the "Wallet" h4 on Wallet management (since UI-B14, F22; `CustomerWalletPage.tsx`) |
| Body | `text-base` |
| Labels, hints, tables, buttons | `text-sm` |
| Inputs | `text-base` (prevents iOS zoom) |
| Available balance | `text-lg font-semibold` |
| Codes and IDs | `font-mono` on every system ID and reference, customer and staff, including the error and refresh-failure "Reference" (UI-B14, F21); never on user-typed text (`text-xs` in the audit-log table) |
| Nav section headings | `text-xs font-semibold tracking-wider uppercase text-slate-300` (`shell/NavList.tsx:28`) |

**Spacing:**
- Forms use `space-y-4`; step pages use `space-y-5`.
- Padding: `Card` `p-5 sm:p-6`, the cancel-transfer panel `p-4`, notices `p-3`, buttons `px-4 py-2` (`md`) or `px-3 py-1.5` (`sm`), inputs `px-3 py-2`, dialog `p-6`, sidebar and drawer `p-4`.
- Gap between buttons: `gap-2`.

**Widths:**

| Width | Used by |
| --- | --- |
| `max-w-5xl` | Public frame `<main>` and header; `RouteErrorPage`. The shells' `<main>` has no max width, so list pages use the whole content area |
| `max-w-4xl` | Deposit, Withdrawal, Transfer (UI-B5: main column plus a 20rem wallet card from `lg`); My Wallet (UI-B6) |
| `max-w-3xl` | Transfer review detail, Investigation detail |
| `max-w-2xl` | KYC (customer), Profile (UI-B4), KYC review detail, Wallet management |
| `max-w-xl` | Transfer details |
| `max-w-md` | Auth pages (`AuthPage`); centred `Dialog` |
| `max-w-sm` | `EmptyState` text |
| `max-w-xs` | KYC queue and Investigations status filter |
| `w-64` / `w-72 max-w-[85vw]` / `w-56` | Sidebar / mobile drawer / profile-menu panel |

**Breakpoints:** `sm` (640 px): label/value grids, card padding, the role label in the profile button. `lg` (1024 px): the sidebar and the menu button (`shell/AppShell.tsx:46-86`), and the three-column audit-log filter grid (`AuditLogPage.tsx:171`). There are no `md:` or `xl:` layout classes (`md` exists only as a `Button` size name).

**Radius:** `rounded` on links and the brand, `rounded-md` on buttons, inputs, notices and nav items, `rounded-lg` on the cancel-transfer panel (`CancelTransfer.tsx:124`, the only one left), `rounded-card` on `Card`, the centred `Dialog` and the profile-menu panel, `rounded-r-card` on the drawer, `rounded-full` on chips.

**Shadows:** `shadow-xs` on inputs, `shadow-card` on `Card`, toasts and the profile-menu panel, `shadow-xl` on dialogs and the drawer. The cancel-transfer panel has no shadow.

**Design-system debt:** none left on the staff screens since UI-B10: Investigations use `Card`, `Notice` (the closed message) and a warning-tone `Card` for the close form, like Wallet management (PR 12).

### 4.2 Shared components

| Component | Variants / API | Accessibility | Evidence |
| --- | --- | --- | --- |
| `Button`, `ButtonLink`, `buttonClasses`, `RefreshButton` | variants primary, secondary, ghost, danger; sizes `sm`, `md`; `fullWidth`; `busy`, `busyText`; `Button` takes a `ref` (React 19 prop). Since UI-B14 (F8) every button and button-styled link uses them; the `*_BUTTON_CLASSES` constants are gone, and `buttonClasses()` styles only the public header's `NavLink`s. `RefreshButton` (F15): secondary, small, decorative refresh icon, "Refresh", busy "Refreshing…" | focus-visible ring; disabled and `aria-busy` while busy | `components/Button.tsx`, `components/RefreshButton.tsx` |
| Primary, secondary and link styles | Legacy class constants, now built from `buttonClasses` | focus-visible ring | `components/SubmitButton.tsx` |
| `SubmitButton` | `busy`, `busyText`; built on `Button` | disabled and `aria-busy` while busy | `SubmitButton.tsx` |
| `Field` | label, required marker, hint, control, error with icon | the `*` marker sits beside the `<label>` and is `aria-hidden`, so the accessible name is exactly the label; the control carries `required`. `RequiredLegend` (UI-B3, `components/RequiredLegend.tsx`) shows "Fields marked * are required." and is linked by the form's `aria-describedby`; used on the auth forms (UI-B3), Profile and KYC (UI-B4), the money forms (UI-B5), and the KYC and transfer reject forms and both Wallet management forms (UI-B8); the Investigation close and Audit log filter forms (UI-B10) (WCAG 3.3.2) | `components/Field.tsx`, `fieldIds.ts` |
| `TextField` | `type` text, email, tel, password or date; `hint`, `error`, `maxLength`, `max`, `readOnly`, `inputMode`; built on `Field` | label, hint and error linked via `aria-describedby`; `aria-invalid` | `components/TextField.tsx` |
| `PasswordField` | Show/Hide toggle | toggle has `aria-label` and `aria-controls` | `components/PasswordField.tsx` |
| `SelectField`, `TextAreaField` | native `<select>`; `<textarea>` with `rows` defaulting to 3; built on `Field`. Optional `singleLine` (Enter submits the form, not while an input method composes; typed or pasted line breaks become one space, caret kept) and `counter` ("N / max", read as "N of max characters" through `aria-describedby`, not live; red over the limit) (UI-B11) | same as TextField | `SelectField.tsx`, `TextAreaField.tsx` |
| `StatusChip` | tones success, warning, danger, info, neutral | meaning carried by text; border as a non-colour cue | `StatusChip.tsx` |
| `Notice` | tones info, success, warning, danger; optional title and icon | `role="alert"` for danger, `role="status"` otherwise | `components/Notice.tsx` |
| `Card`, `CardHeader` | `as` section, div or article; `padding="none"`; header with title, description, actions and heading level | real heading element | `components/Card.tsx` |
| `Skeleton`, `LoadingSkeleton` | grey blocks; a labelled loading region ("Loading audit entries…"). Used by every data screen and, since UI-B10, Deposit, Withdrawal and Transfer ("Loading your wallet…") | blocks `aria-hidden`; `role="status"` with a visually hidden "Loading…" | `components/Skeleton.tsx` |
| `EmptyState` | icon, title, description, action; text `max-w-sm`. Since UI-B14 (F20) the empty state of every list page and queue (Transactions, Transfers, KYC reviews, Transfer reviews, Investigations, Audit log), with "Go to the first page" as its action past the last page; an empty section inside a card or detail stays a plain `<p>` | — | `components/EmptyState.tsx` |
| `Stepper` (UI-B4) | ordered list with an accessible name; each step a label and a text state (Done, Current, Not started, Unknown, or a custom text such as "Approved", "Not approved"); decorative markers; vertical on small screens. Used by the KYC page | `aria-current="step"` on the current step; no progress bar role | `components/Stepper.tsx` |
| Icons | 25 original line icons | `aria-hidden` unless titled (then `role="img"`) | `components/icons.tsx` |
| `Dialog`, `ConfirmDialog` | native `<dialog>`; title, description, footer; `dismissible`; `variant` `center` (`max-w-md`) or `drawer` (left, navy, full height); ConfirmDialog tone primary or danger, `busy` (Cancel disabled, not dismissible), `error` shown inside. Used by the mobile nav (drawer), Wallet management freeze/unfreeze, Investigation close, the KYC submit confirmation and the Activity detail dialog (center) | modal, focus moves in and returns to the opener. Opening and closing run in a layout effect (UI-B8), so a page that closes the dialog and focuses a result or a field in the same update (`useFocusOn`) does so once the dialog is closed and the page is no longer inert; focus that is already outside the dialog when it closes (the new page's heading) is left there; Escape closes unless busy; errors inside as `role="alert"` | `components/Dialog.tsx`, `ConfirmDialog.tsx` |
| `ToastProvider`, `useToast` | tones info, success, warning, danger; at most 3; auto-dismiss after 5 s. Mounted in `App.tsx`; used only by `CopyButton` ("{Label} copied.") on My Wallet, the transfer receipt, KYC review, Transfer review and Investigation | polite `aria-live="polite"` region (deliberately not `role="status"`); "Dismiss notification" button. Never used for a money result or as the only error feedback (U8) | `components/Toast.tsx`, mounted in `App.tsx` |
| Domain chips | `WalletStatusChip`, `LedgerStatusChip`, `TransferStatusChip`, `TransferLedger`. An unknown value is shown as sent | sr-only "Not posted" | `pages/wallet/WalletChips.tsx`, `pages/transfer/TransferParts.tsx:14-46` |
| `ErrorNotice` / `LoadErrorNotice` | message plus "Reference: {correlationId}"; optional actions | `role="alert"`, receives focus | `components/ErrorNotice.tsx` (built on `Notice`) |
| `InfoNotice`, `RefreshFailed`, `KycRequiredNotice`, `KycStatusNotice` | status text; inline refresh error; "Complete KYC to continue." with "Go to KYC"; on the Overview since UI-B13 (U10) `KycStatusNotice` names the application status (not sent yet, being reviewed, approved and the wallet being set up, not approved with "See why") and falls back to `KycRequiredNotice` | `role="status"` (RefreshFailed too since UI-B10) | `ErrorNotice.tsx`, `RefreshFailed.tsx`, `KycRequiredNotice.tsx`, `pages/wallet/KycStatusNotice.tsx` |
| `Pager` | Previous / "Page N of M" / Next; hidden when there is one page; `disabled` disables both (the Audit log while a read runs, UI-B10) | `<nav aria-label>` | `components/Pager.tsx:7-48` |
| `BangkokTime`, `formatMoney` | "19 Nov 2026, 17:30 (Bangkok time)"; "1,500.00 THB", formatted from the decimal text and never rounded | `<time dateTime>`; signs written as text | `BangkokTime.tsx`, `format/money.ts:45-72` |
| `HealthStatus` | "Service status" Card (UI-B9, R16): "Checking the service…", "The service is up" or "The service is unavailable"; no status names or codes | `aria-live="polite"` | `HealthStatus.tsx` |
| Hooks | `useSubmitGuard`, `useFocusFirstInvalid`, `useFocusOn`, `useCountdown`; `useLoad`, `useRefetchOnFocus`, `usePageParam` | — | `components/formHooks.ts`, `dataHooks.ts` |
| Shell: `Frame`, `NavList`, `MobileNavDrawer`, `ProfileMenu`, `SignOutButton`, `PublicHeader`, `Brand`, `DemoBadge`, `MainContent` | frame modes restoring, signedOut, noRole, customer, staff; nav sections with icons; active item `border-l-4 border-primary-600 bg-navy-700` | sidebar `<aside aria-label="Sidebar">` with `<nav aria-label="Main">`; drawer nav "Mobile"; profile button `aria-expanded`/`aria-controls`, role label `sr-only` below `sm`; DemoBadge is an info `StatusChip` "Demo — simulated money" | `shell/*.tsx` |
| Radio group | native `<input type="radio">` in a `<fieldset>`/`<legend>`, `accent-primary-600`; no shared component | native semantics | `CustomerWalletPage.tsx:332-350` (only use) |

**Patterns** (all IMPLEMENTED):

| Pattern | As built |
| --- | --- |
| Load state | `loading`, then `error` (with "Try again") or `loaded`. If a refresh fails, the old data stays on screen with a red line |
| Refresh | A Refresh button (`RefreshButton`, one pattern since UI-B14) plus refetch when the window regains focus (`useLoad`). Nothing polls (D7). Exception: the Audit log refreshes only on Apply or Refresh, never on focus, because each read is audited |
| Page number and filter | `?page=N` in the URL: 1-based in the UI, 0-based in the API, size 20. List filters live in `?status=` (KYC queue, Investigations; the default has no parameter). Exception: the Audit log keeps its filters and page in component state, not the URL (ids are not kept in links) |
| Inline confirm panel | An amber section (the KYC and transfer review decisions: a `Card` with the warning tone since UI-B8, and the final "Yes, reject…" in the danger style, B8-Q2). Its heading takes focus; it has a "Yes, …" primary and a Cancel. Escape closes them (the money confirms through `useEscapeKey`, `MoneyMovementPage.tsx:378`, `TransferPage.tsx:519`). Still used by customer self-freeze, cancel transfer, money confirms, and the KYC and transfer review decisions |
| Modal confirm (`ConfirmDialog`) | Used by the screens built after B1: Wallet management freeze/unfreeze (danger tone for freeze), Investigation close and the KYC submit confirmation. Shows the typed reason/outcome quoted; errors inside the dialog; a server field error closes it and focuses the field |
| Step flow on one route | form → confirm → result, held in component state |
| Retry-After countdown | The button shows "Wait N s" on money confirm, recipient lookup and resend code (`useCountdown`), and since UI-B12 (R7) on the staff KYC and transfer decision confirmations, the freeze/unfreeze and investigation close confirmations and the audit-log Apply, Refresh and Try again (`useRateLimitWait`). Wallet management search has its own countdown: a warning Notice "Too many searches. Try again in N seconds.", Search disabled, then "You can search again now." (`CustomerWalletPage.tsx:134-151,375-389`) |
| Unknown values | Every label map falls back to the raw code |

**Not present** (re-verified 2026-12-22):
- date picker (the native `type="date"` is used: profile date of birth, audit-log From/To), checkbox, shared radio component, tabs, breadcrumbs, tooltip, search-as-you-type, theme toggle;
- spinner (loading is a `LoadingSkeleton` everywhere since UI-B10);
- placeholders.

Now present, and wrongly listed as missing in v0.1: modal `Dialog`/`ConfirmDialog`, toasts (used by `CopyButton`), copy-to-clipboard (`CopyButton`), icons, skeleton, the mobile menu (drawer) and the danger button variant (the customer and ADMIN freeze, and the final KYC and transfer rejects).

## 5. Page specifications

All pages share the shell from §1.1.

| Screen | Layout | Data displayed (response field) | APIs | States |
| --- | --- | --- | --- | --- |
| S01 Home (anonymous) | h1 "Home", then (since UI-B13, U3) a welcome card: h2 "Welcome to Digital Wallet", three steps (account and email, KYC, then deposit, withdraw and send THB; `pages/homeText.ts`), the simulated-money note, "Create an account" (`/register`, primary) and "Sign in" (`/login`); then Service status | `status` from health: "The service is up", otherwise (another status, an error response or no answer) "The service is unavailable" (UI-B9, R16) | `GET /actuator/health` | checking / ok / bad |
| S02 Overview | h1 "Overview" (UI-B6, `pages/wallet/OverviewDashboard.tsx`). **Balance** card (with Refresh, which reloads the wallet, the monthly totals and the latest items), then a grid from `lg`: **This month** and **Activity** (2 columns), then **Latest transactions**; Service status | Available balance (`text-4xl`, R18), Reserved, Status chip, "View wallet details" (`/wallet`), Deposit / Withdraw / Transfer. This month: Money in (`DEPOSIT` + `TRANSFER_IN`) and Money out (`WITHDRAWAL` + `TRANSFER_OUT`) of the Bangkok month, the server's exact sums over every completed movement (PR 17, `GET /transactions/monthly-totals`), handled in satang (`pages/wallet/activity.ts`). Activity: grouped columns for the last 6 Bangkok months, hand-written SVG (`ActivityChart.tsx`; U3). Latest: 5 items with type, Bangkok time and signed amount, "See all transactions" | `GET /wallet` (no limits), and in parallel `GET /transactions/monthly-totals?months=6` and `GET /transactions?page=0&size=5` (PR 17) | Loading skeletons. No wallet: KycRequiredNotice and no activity. Wallet error: "Try again". Totals error: an alert in the Activity card with "Try again"; latest-items error: an alert in Latest transactions with "Try again"; the balance stays (B6-Q5). Unreadable totals: "Your monthly figures could not be read. Try again later." and no This month card. Not active: the warning explanation replaces the actions. Since PR 17 there are no "at least" or "Not covered" figures (test plan PI-08). Empty: "No transactions yet." Since UI-B13 (U10): decision notices at the top, from this session only (no polling, D7): "Your KYC application was approved. Your wallet is ready." and, for a transfer this tab saw held for review, "…was approved and sent", "…was rejected after review…" or "…expired…", each with "Open the transfer" and Dismiss; the Overview (and its Refresh) re-reads each held transfer by id. Without a wallet the KYC status notice replaces the cards, and an approval found by its read reloads the wallet. |
| S31 My Wallet | `max-w-4xl`; h1 "My Wallet" (`MyWalletPage.tsx`). **Wallet details** card (with Refresh), **Limits** card, Service status not shown | Available balance (`text-3xl`), Reserved, Wallet number with **Copy** (`aria-label` "Copy wallet number"; toast "Wallet number copied." or "The wallet number could not be copied."; hidden without `navigator.clipboard`, B6-Q7), Status chip, Tier, Created. Limits table as before | `GET /wallet`, then `GET /wallet/limits`; `POST /wallet/freeze` | As the former S02: Loading, KycRequiredNotice, Try again, limits error with the wallet still shown, not-active explanation, "Your wallet is now frozen." |
| S03 Staff home | `<Navigate replace>` to `/admin` (UI-B9) | — | — | — |
| S04 Register | `AuthPage`: centred B1 `Card` (`max-w-md`) with the `h1`, an intro line, the form with the required legend, and the secondary links in a card footer (UI-B3) | — | `POST /auth/register` | "Creating account…"; a field `VALIDATION_ERROR` on its field, other errors in the top notice |
| S05 Verify | `AuthPage` card; one code input (`font-mono tabular-nums tracking-widest`); resend block (ghost button, countdown beside it); "Register again" in the footer | email in the intro, if handed over | `POST /auth/verify-otp`, `POST /auth/resend-otp` | done: "Account verified" with a Sign in link |
| S06 Sign in | `AuthPage` card; router-state notices above the form; links in the footer | — | `POST /auth/login` | every 401: `LOGIN_FAILED_MESSAGE` |
| S07/S08 Reset | `AuthPage`; title changes per step | — | forgot-password, verify-otp, reset-password, resend-otp | expired: "Start again" |
| S09 Change password | `AuthPage`; text "signs you out everywhere" | — | `POST /auth/change-password` | success: back to /login with a notice |
| S10 Profile | h1 "Profile" with a Refresh button; "Your details" card, then the "Date of birth and country" card (form with the required legend, or, while the KYC status is `PENDING_REVIEW` or `APPROVED`, the lock text and a "See your KYC status" link) (UI-B4) | Email and Mobile number (masked), Legal name (`firstName lastName`, or "Not set yet…"), Date of birth, Country ("Thailand (TH)") | `GET`/`PUT /customers/me`, `GET /kyc/status` | loading skeleton; "Profile saved."; 409 lock text; Refresh and refetch on focus (the form is re-initialised only if neither field was edited; a failed refresh keeps the data) |
| S11 KYC | `max-w-2xl`; a four-step progress stepper (1 Personal details, 2 Application, 3 Submit, 4 Review and decision; `components/Stepper.tsx`, mapping in `pages/kyc/kycSteps.tsx`; step 1 from `GET /customers/me`, read alongside the status without delaying it: "Unknown" while that read is pending or if it fails, "Done" after a submit whatever it says; UI-B4), then the "Current status" card (Status, Verification level, Wallet created) plus a body per status: NONE → Apply; DRAFT → draft with Edit/Submit; PENDING_REVIEW → waiting; APPROVED → "Go to your wallet"; REJECTED → reason and "Apply again" | `GET /kyc/status` (`status`, `verificationLevel`, `walletCreated`, `applicationId`); `GET /kyc/applications/{id}` (level, type, masked `documentReference`, names, `createdAt`, `submittedAt`, `decidedAt`, `rejectionReason`) | status, detail, create, update, submit | conflicts: notice and reload |
| S12/S13 Deposit / Withdrawal | `max-w-4xl` (UI-B5): a wallet card (balance and operation limits; beside the main column from `lg`), a `Stepper` card (Details, Review, Done) and the step card: form (required legend) → review (`components/MoneyReview.tsx`: amount large in `tabular-nums`, then "From: Simulated bank (demo)" on a deposit or "To: Simulated bank (demo)" on a withdrawal, then the detail rows) → result card. `h1` "Withdrawal" on `/withdraw` (B5-Q5) | Result: Amount (`amount`), Reference (`reference`), Status (`status`), Ledger chip (`ledgerStatus`). `id` and `walletNumber` are not shown | `GET /wallet`, `GET /wallet/limits`, `POST /wallet/deposits` or `/withdrawals` | not active: amber box instead of the form; unknown outcome: history link |
| S14 Transfer | `max-w-4xl` (UI-B5): wallet card, `Stepper` card (Recipient, Details, Review, Done) and the step card: recipient → details (required legend) → review (`MoneyReview`, no bank line) → result card | Recipient (`maskedName`, `maskedWalletNumber`); result `TransferSummary` (Status, Reason, Direction, To, Amount, Reference, Created, Review deadline, Ledger) | lookup, `POST /transfers`, `GET /transfers/{id}`, cancel | held: amber with deadline; blocked: "The transfer was refused." with a "See your transfers" link (B5-Q3) |
| S15 Transfers tab | full width; `TransactionsLayout` (h1 "Transactions", tabs Activity / Transfers with `aria-current`, "Make a transfer"), intro, list Card (h2 "Your transfers, page N", Refresh), table and Pager | Created, Direction, Other party (masked), Amount (signed, right-aligned, `tabular-nums`, R17), Status chip with category, Ledger, Details link | `GET /transfers?page&size` | Loading skeleton; empty: "No transfers yet." Since UI-B13 the transfer decision notices also show here. |
| S16 Transfer receipt / details | `max-w-xl`; h1 "Transfer receipt" (`COMPLETED`) or "Transfer details" (other statuses, loading, errors), [Print receipt] (completed only, `window.print`) and Refresh, then a Card; print styles hide the shell, navigation, buttons and the back link (B7-Q3) | Status chip (check icon when completed), amount (`text-3xl`; signed only when completed, as no money moved otherwise), held note, Reason (rejected), Direction, From and To ("You" and the masked other party), Reference with Copy (toast), Created, Review deadline (held), Ledger; Cancel while held | `GET /transfers/{id}`, cancel | Loading skeleton. 404/400: "We could not find this transfer." |
| S17 Activity tab | full width; `TransactionsLayout`, intro, the filter form "Transaction filters" (Type: All types, Money in, Money out, Deposits, Withdrawals, Transfers received, Transfers sent; From and To date inputs, Bangkok days included; **Apply**; **Clear filters** when any is set; a From after To says "From must be on or before To." at From and sends nothing), kept in `?type=&from=&to=` (an unknown value is ignored), list Card (h2 "Transactions, page N", Refresh), table and Pager | Posted (`postedAt`), Type, In or out, Amount (signed, right-aligned, `tabular-nums`), Reference, Ledger, [Details] (`aria-label` "Details of {reference}") opening a `Dialog` with the focus on Close: type as title, signed amount, In or out, From/To "Simulated bank (demo)" for a deposit/withdrawal, Posted, Reference with Copy (inline live message, as a toast would sit behind the modal), Ledger. With a `movementId` (PR 15, §4P): a deposit or withdrawal loads its record (`GET /wallet/deposits/{id}` or `/withdrawals/{id}`) into a "Record details" list (Wallet in mono, Status, and for a deposit the Note as text or "No note"), with a skeleton while loading and an error notice with Try again, the item's fields staying on screen; a transfer item says its other party, description and status are on its own page, with a "View transfer" link to `/transfers/{movementId}`. Without one, a transfer item links to the Transfers tab (P15-Q5) | `GET /transactions?page&size&type&from&to` | Loading skeleton; empty: "No transactions yet."; empty with filters: "No transactions match these filters." with **Clear filters** |
| S18 Dashboard | h1 "Dashboard" (`StaffDashboard.tsx`, UI-B9). One section per staff role held. **Reviews** (COMPLIANCE_OFFICER): "Updated {Bangkok time}" with a snapshot note and Refresh; a grid from `lg` of three Cards (**Pending KYC**, **Held transfers**, **Open investigations**), each with a large `tabular-nums` count and a "Go to …" link to its queue; then **Next to review**, a table of the first 5 held transfers. **Administration** (ADMIN; PR 18, MVP-ADR-30): "Updated {asOf}" with a note and Refresh, then Cards **Customers** (active accounts large; waiting for verification, frozen and suspended accounts, active and frozen wallets), **Today's completed movements** (table: type, count, amount), **Transfers not completed today** (rejected, expired, cancelled, risk blocks, each labelled), **Waiting now** (KYC applications and held transfers to review, open investigations, emails that could not be sent) and **Reconciliation** (last run time, outcome chip, mismatches per check, or "No reconciliation run has finished since the service started"), then **Wallet management** and **Audit log** task cards with links. Every link reads "Go to {navigation label}", taken from `staffNav` ("Go to Audit log"; UI-B14, F16). Then Service status | Pending KYC: `page.totalElements` ("1 application", "3 applications") and "Oldest waiting since {submittedAt}" (the list is oldest first). Held transfers: `totalElements`, the overdue count of the 100 read (soonest deadline first, so exact; "{n} or more overdue" when all 100 read are overdue and more exist; `dashboardText.ts`), the Overdue chip, "Earliest deadline {reviewExpiresAt}". Open investigations: `totalElements`. Next to review: reference (mono), amount (right, `tabular-nums`), review deadline with the Overdue chip, Review link | `GET /admin/kyc/applications?page=0&size=1&status=PENDING_REVIEW`, `GET /admin/transfer-reviews?page=0&size=100`, `GET /admin/investigations?page=0&size=1&status=OPEN`, each in its own read; ADMIN: `GET /admin/dashboard`, one read (no audit-log read, as each read writes an `AUDIT_LOG_READ` row, B9-Q3) | Each card has its own skeleton and shows its figure as soon as its read answers; a failed first read shows its own error with "Try again" (which reads that card again), the others stay (no Next to review without the transfer read); a failed refresh keeps the figure with "The {figure} could not be refreshed." and does not move the focus; "Updated" is the time of the oldest figure shown, hidden while none is; empty: "Nothing waiting."; Refresh and window focus reload all three (D7), no polling; no toast (U8). ADMIN: one skeleton, one error with "Try again" for the whole figure set (one read), a failed refresh keeps the figures with "The administration figures could not be refreshed."; the task cards always show |
| S19 KYC reviews | full width; Status select (`max-w-xs`), list Card (h2 "{status}, page N", Refresh, skeleton while loading), table, Pager | Submitted, Name (`maskedName`, Customer ID), Level, Document (type plus masked reference, mono), Status chip, Decided, Review/Details | `GET /admin/kyc/applications` | per-status empty messages |
| S20 KYC application | `max-w-2xl`; header Card (status chip, Refresh, result notice), then Cards **Applicant**, **Document**, **Review**, **Identifiers**, then the decision panel (B8-Q3) | Applicant: Legal name, DOB and Country (at submission). Document: level, type, masked reference. Review: Submitted, Decided, Rejection reason, Reviewer ID. Identifiers: Customer ID and Application ID, each with **Copy** (toast; B8-Q4), Created, Last updated | detail, approve, reject | 409 stale: reload |
| S21 Transfer reviews | full width; two notes, list Card (h2 "Held for review, page N", Refresh, skeleton), table, Pager | Reference (mono), Amount (right-aligned, `tabular-nums`), Held, Review deadline with "Overdue" chip (client clock), Score (right-aligned, `tabular-nums`) | `GET /admin/transfer-reviews` | empty: "No transfers are waiting for review." |
| S22 Transfer review | `max-w-3xl`. Order: header Card (status chip, "Overdue" chip, amount `text-2xl tabular-nums`, Refresh, notices), Cards **Transfer**, **Risk assessment**, **Sender** and **Recipient** (side by side from `sm`), **Review history** (an ordered list in server order), then the **decision buttons** (B8-Q3; order since UI-B12, R10). The confirmations repeat the amount, reference and both names (R21) | Transfer fields, Reference and Transfer ID with **Copy**; `risk.score`, `decision`, `assessedAt`, rules (code, weight right-aligned); parties (full name, masked number, customer ID with **Copy**); history entries. Copy never on a name, email or reason (B8-Q4) | detail, approve, reject | success message depends on the returned status |
| S28 Investigations | full width; intro, Status select (`max-w-xs`), list heading "{filter}, page N" with Refresh, table, Pager (§5.2) | Opened (`openedAt`), Status chip (`status`), Amount (`amount`, `currency`, right-aligned), Score (`score`), Closed (`closedAt` or "Not closed"), Review/Details link | `GET /admin/investigations?page&size[&status]` | per-filter empty messages |
| S29 Investigation | `max-w-3xl`; status chip and Refresh, notices, Investigation details, Risk assessment, Transfer, Sender, then the close panel (OPEN only; UI-B12, R10) (§5.3) | `investigation.*`, `assessment.*` with `rules[].{code,weight}`, `transfer.{reference,status,transferId}`, `sender.{firstName,lastName,customerId}` | `GET /admin/investigations/{id}`, `POST …/close` | 404/400: "We could not find this investigation." |
| S30 Audit log | full width; intro, filter form (grid 1/2/3 columns), results heading "Entries, page N" with Refresh, table, Pager (§5.4) | `occurredAt`, `action`, `result`, `actorType`, `actorId`, `resource`, `resourceId`, `correlationId` | `GET /admin/audit-logs` | skeleton; EmptyState; 400 without Try again |
| S23 Wallet management | `max-w-2xl`; h1, intro, search Card, status/notice area, Customer Card with an action form, ConfirmDialog (detail in §5.1) | `maskedLegalName`, `maskedEmail`, `accountStatus`, `kycStatus`, `wallet.{maskedWalletNumber,status,tier,createdAt}` | `POST /admin/customers/search`, `GET /admin/customers/{customerId}/wallet`, `POST …/freeze`, `POST …/unfreeze` | §5.1 |
| S24–S27 | system texts | — | — | — |

Evidence: the page files named in §3, together with 3a (`WalletDashboard.tsx:29-277`, `KycPage.tsx:27-654`, `MoneyMovementPage.tsx:39-485`, `TransferPage.tsx:79-685`, `KycReviewPage.tsx:32-203`, `TransferReviewPage.tsx:42-400`, `CustomerWalletPage.tsx:86-550`, `InvestigationsPage.tsx:47-261`, `InvestigationPage.tsx:32-312`, `InvestigationClose.tsx:24-147`, `AuditLogPage.tsx:78-390`). Status: IMPLEMENTED.

### 5.1 S23 Wallet management (`/admin/customers`, ADMIN) — IMPLEMENTED (PR 12)

- **Purpose:** find one customer by an exact email or wallet number, read a masked summary, and freeze or unfreeze the wallet with a staff-only reason (MVP-ADR-29; `CustomerWalletPage.tsx:74-85`).
- **Navigation:** staff sidebar *Wallets* → "Wallet management". It is ADMIN's landing screen from `/admin`.
- **Layout (top to bottom), `max-w-2xl space-y-4`:**
  1. h1 "Wallet management", then the intro: "Find a customer by exact email or wallet number, check the wallet, then freeze or unfreeze it. Every search and every change is audited with your staff ID. A search never records what you typed; a change records your reason." (`customerWalletText.ts:70-71`)
  2. Search `Card` holding a form labelled "Find a customer": a "Search by" radio group (Email | Wallet number; switching clears the term, its error and the outcome), then a TextField "Customer email" or "Customer wallet number" with a hint, then a Search button ("Searching…" while busy).
  3. A `role="status"` area: the warning Notice for the rate-limit countdown, or "You can search again now."
  4. An outcome Notice: info "No customer found." / "This customer is no longer available." / "We could not find a wallet for this customer. Search again.", or an `ErrorNotice`.
  5. A success Notice that receives focus: `resultMessage`, for example "Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent."
  6. A stale warning: "The details below may be out of date, so no action is offered until they are reloaded.", with a "Reload details" button.
  7. Customer `Card` with CardHeader "Customer":
     - h3 = `maskedLegalName` or "Name not on file" (receives focus after a search; h3 since UI-B14, F22).
     - dl: Email (`maskedEmail`), Account status chip (Active green, Frozen amber, Suspended red), KYC status (Not started, Draft, Pending review, Approved, Rejected).
     - h4 "Wallet" with dl: Wallet number (`maskedWalletNumber`, mono), Wallet status chip, Tier (Basic or Verified), Created (BangkokTime). Or "No wallet".
     - An action form "Change wallet status" with TextAreaField "Reason" and hints "Staff only: the reason is kept in the audit log. The email to the customer never includes it." and "Write it on one line, at most 500 characters.".
     - The button is "Freeze wallet" (danger) when ACTIVE, "Unfreeze wallet" (primary) when FROZEN, and absent for CLOSED, no wallet, an unknown status, or stale data (`customerWalletText.ts:144-148`; `CustomerWalletPage.tsx:315`).
  8. `ConfirmDialog`:
     - Title "Freeze this wallet?" or "Unfreeze this wallet?".
     - Body: a warning and the repeat note "If the wallet is already frozen, nothing changes and no email is sent.", then Wallet (masked number) and "Your reason (staff only)" quoted.
     - Buttons "Yes, freeze the wallet" (danger) or "Yes, unfreeze the wallet"; busy text "Freezing…" or "Unfreezing…".
- **Data never shown (by design, MVP-ADR-29 B-Q2):** balance, phone, date of birth, full name, full wallet number. The customer id is used only in request paths (`CustomerWalletPage.tsx:80-82`).
- **States:**
  - Idle: no summary.
  - Searching: Search busy, radios disabled.
  - Found: summary focused.
  - Not found.
  - Rate-limited: countdown; a 429 without Retry-After gives the error "Too many searches. Try again later.".
  - Confirming.
  - Changing: dialog not dismissible.
  - Success: re-read and success notice focused.
  - Re-read failed: stale, no action.
  - Customer gone.
  - Error.
- Older responses are dropped through a sequence counter (`CustomerWalletPage.tsx:110,182-196,256-276`).
- **No Idempotency-Key, no refetch on focus.** A **Refresh** on the Customer card (UI-B12, U17) reads the summary again, one read at a time with the actions (each read is audited); a failure keeps the summary with a `RefreshFailed` line, a 404 returns to the search. The term and reason stay in component state, never in the URL or storage.
- **Responsive:** label/value grid `grid-cols-1`, and `sm:grid-cols-[10rem_1fr]` from `sm`.

### 5.2 S28 Investigations (`/admin/investigations`, COMPLIANCE_OFFICER) — IMPLEMENTED (PR 10)

- **Layout:**
  - h1 "Investigations", then the intro "The system opens an investigation when a transfer is blocked by the risk rules. The list opens on the open ones.".
  - Status `SelectField` (Open | All | Closed, default Open). The filter is kept in `?status=`, the default has no parameter, and a change resets to page 1 (`InvestigationsPage.tsx:30-40`; `investigationText.ts:16-22`).
  - h2 "{Open|All|Closed}, page N" (focused after a page change), with Refresh ("Refreshing…").
  - The list in a `Card` (UI-B10). Table (caption "Investigations, newest first"): Opened, Status chip (Open amber, Closed neutral), Amount (right, nowrap, `tabular-nums`), Score (right, `tabular-nums`, "N / 100", "—" if null; R23), Closed ("Not closed"), and a link "Review" (OPEN) or "Details" with sr-only "of the investigation for {amount}".
  - Pager "Investigation pages".
- **States:**
  - Loading: `LoadingSkeleton` "Loading investigations…".
  - Error: LoadErrorNotice with "Try again".
  - Refresh failure: RefreshFailed, old data kept.
  - Empty: "There are no open investigations." / "There are no closed investigations." / "There are no investigations.".
  - Empty page > 1: "There are no investigations on this page." with "Go to the first page".
- Refetches on window focus (`useLoad`).
- **API:** `GET /api/v1/admin/investigations?page&size[&status=OPEN|CLOSED]` (`api/investigations.ts:46-54`; `InvestigationController.java:64`).

### 5.3 S29 Investigation (`/admin/investigations/:investigationId`, COMPLIANCE_OFFICER) — IMPLEMENTED (PR 10)

- **Layout, `max-w-3xl`:**
  - h1 "Investigation", then a header `Card` (UI-B10): status chip and Refresh ("Refreshing…"), RefreshFailed, and the "Closed" success `Notice` (focused, with an outline): "The investigation is closed. The outcome is recorded as shown below."
  - Stale ErrorNotice.
  - Each section below is a `Card` with a `CardHeader` h2.
  - **Investigation details:** Opened, Closed ("Not closed"), Closed by (`closedBy`), Outcome (staff only), Investigation ID with Copy ("Copy investigation ID", B10-Q2).
  - **Close this investigation** (warning-tone `Card`, OPEN only; the form named by its heading and described by the required legend; "Yes, close it" stays primary, B10-Q1):
    - TextAreaField "Outcome" with the hint "Staff only. Record the result of the investigation in your own words, at most 500 characters. The customer never sees it."
    - Button "Close investigation".
    - ConfirmDialog "Close this investigation?": "Closing is final: … cannot be reopened or changed. Customers never see it.", the outcome quoted, "Yes, close it" / "Closing…".
  - **Risk assessment:** Score ("N / 100", R23), Decision (label plus mono code), Amount, Assessed (score, amount and weights `tabular-nums`); a "Triggered rules" table (Rule label plus code, Weight), or "No rules were triggered.".
  - **Transfer:** Reference (mono, with Copy), Status (`TransferStatusChip`), Transfer ID; or "No transfer recorded".
  - **Sender:** Legal name (`firstName lastName`, full), Customer ID (with Copy).
  - Link "Back to investigations".
- **States:**
  - Loading: `LoadingSkeleton` "Loading the investigation…".
  - 404 or 400 on load: "We could not find this investigation.".
  - Other error: Try again.
  - 404 on close: the same not-found message replaces the page.
  - 409: the "This investigation is no longer open." ErrorNotice, then reload.
- Refetches on focus.
- No recipient and no wallet numbers are shown (`api/investigations.ts:16-19`).
- **API:** `GET /api/v1/admin/investigations/{investigationId}`, `POST …/close` `{outcome}` (`InvestigationController.java:85,96`).

### 5.4 S30 Audit log (`/admin/audit-log`, ADMIN and COMPLIANCE_OFFICER) — IMPLEMENTED (PR 11)

- **Layout:**
  - h1 "Audit log", then the intro "A read-only record of the actions in your area, newest first. Days are Bangkok calendar days. Reading the log is itself recorded.".
  - Form "Audit log filters" in a `Card`, described by the required legend (UI-B10), in a grid (`grid gap-4 sm:grid-cols-2 lg:grid-cols-3`):
    - From and To (`type="date"`, default today in Bangkok; To hint "Up to 31 days, From and To included.").
    - Action select: "All actions", plus the role's category in `<optgroup>`s by area, each as "Plain label (CODE)"; the code is sent (UI-B12, R25).
    - Resource (hint "Optional, for example WALLET.", maxLength 60).
    - Resource ID and Actor ID (hint "Optional, a UUID.").
    - Outcome select (All outcomes, Success, Failure, Denied).
    - Apply ("Applying…" while its read runs).
  - Results `Card`: h2 "Entries, page N" (focused after a page change) with Refresh ("Refreshing…").
  - Table (caption "Audit entries, newest first"): Time (BangkokTime), Action (mono), Outcome chip (Success green, Failure red, Denied amber), Actor (type label, then mono id or "—"), Resource (mono resource, then mono resourceId or "—", with **Copy**), Correlation ID (mono or "—", with **Copy**) (UI-B12, R19). For a compliance officer the Resource cell links to the screen: "Open the KYC application" (`KYC_APPLICATION` on SUBMIT, APPROVE or REJECT rows; a draft is not visible to staff), "Open the investigation" (`INVESTIGATION`), "Open the transfer review" (`TRANSFER` on `TRANSFER_REVIEW` rows) (U18).
  - Pager "Audit log pages", disabled while a read runs (`AuditLogPage.tsx:92-476`).
- **Role category:** ADMIN if the user has ADMIN, else COMPLIANCE_OFFICER (`AuditLogPage.tsx:94`; `api/auditLogs.ts:26-70`). The list only fills the select; the server enforces the category.
- **Request:** From/To become `[00:00+07:00 of From, 00:00+07:00 of the day after To)`. `to` is capped at "now" once per search, so paging stays stable (`auditLogText.ts:58-68,170-177`).
- **States:**
  - Loading: `LoadingSkeleton` "Loading audit entries…".
  - Error: LoadErrorNotice; "Try again" is hidden for `400 VALIDATION_ERROR`.
  - Empty: `EmptyState` "No audit entries in this range." with "Try another range or other filters.", or on page > 1 "There are no entries on this page." with "Entries can move to earlier pages while you page through them." and "Go to the first page".
  - Refresh failure: the rows stay, with `RefreshFailed` "The audit entries could not be refreshed. …" (R27, UI-B10).
- **One read at a time** (R26, UI-B10): while one runs, Apply, Refresh, Try again and the pager are disabled, and a ref ignores a second click before the re-render, so a double click never sends a second audited read. The button that started the read gets the focus back when it settles, because a browser moves the focus off a button that becomes disabled.
- **No refetch on focus.** Filters and page are not in the URL.
- **API:** `GET /api/v1/admin/audit-logs?from&to&action&resource&resourceId&actorId&result&page&size` (`AuditLogController.java:42,71`).

## 6. Form specifications

### 6.0 Conventions shared by every form (IMPLEMENTED)

| Topic | As built | Evidence |
| --- | --- | --- |
| Native validation | Every `<form>` has `noValidate`; `required` is set for assistive technology only | e.g. `pages/auth/RegisterPage.tsx:74` |
| When checks run | On submit only. There is no validation on blur or while typing. A field error stays until the next submit | Grep for `onBlur` finds no matches |
| Focus | Moves to the first `[aria-invalid="true"]` field | `components/formHooks.ts:33-43` |
| Required marker | Every field passed `required` shows a red `*` after the label. The `*` is `aria-hidden`, so the accessible name is exactly the label, and the control carries `required`. Optional fields say "(optional)" in the label. The auth forms (§6.1–6.5) show the `RequiredLegend` "Fields marked * are required.", linked by `aria-describedby` on the `<form>`, and each auth form is labelled by the page heading (`aria-labelledby`); on the reset flow the "Step N of 3" text describes the `h1`. Profile, KYC (UI-B4), the money forms (UI-B5) and the staff review and Wallet management forms (UI-B8) have it too; the Investigation close and Audit log filters get it in B10 (see §4.2). There are no placeholders anywhere; examples are given in hint text | `components/Field.tsx:29-38`; grep for `placeholder=` finds no matches |
| Field layout | Label (with `*`), then the hint **above** the control, then the control, then the error line with an alert icon. Hint and error are linked by `aria-describedby`; an error sets `aria-invalid` and a red border | `components/Field.tsx:39-53`, `TextField.tsx:64-82` |
| Request error | `ErrorNotice` (`role="alert"`, receives focus) shows the message plus "Reference: {correlationId}" | `ErrorNotice.tsx:12-32` |
| Error text | `describeError` uses a fixed text per error code. The server's own text is shown only for `VALIDATION_ERROR`, rewritten as "{Label} {detail}." Network failure: "The service cannot be reached. Check your connection and try again." 429 or 503 adds "Please wait N seconds and try again." | `api/errorMessages.ts:32-75, 145-152, 195-226` |
| Server error placed on a field | `validationErrorField` reads the `field:` prefix. Profile, the KYC form, the staff forms and (since UI-B3) the auth forms put the error on the field and focus it; the money forms (UI-B5) return to the form step with the field marked for `amount`, the deposit note (`reference`) and the transfer `description`, keeping the Idempotency-Key. On the auth forms only a `VALIDATION_ERROR` naming one of the form's request fields moves to the field (`pages/auth/serverFieldError.ts`); 401, OTP and reset-token errors, 429 and network errors stay in the top notice | `errorMessages.ts:170-175`; `pages/auth/serverFieldError.ts` |
| Server error shape | The server returns only the **first** field error, as `"field: message"` | `backend/.../GlobalExceptionHandler#handleValidation` |
| Duplicate submit | `useSubmitGuard` (a ref guard) plus a disabled, `aria-busy` submit button | `formHooks.ts:7-26` |
| Reset button / unsaved-changes warning | No reset button. `UnsavedChangesGuard` (UI-B11, R20) asks "Leave this page?" ("Stay on this page" focused, "Leave" danger) before an in-app navigation to another path while a form has unsent input, and `beforeunload` covers reload and tab close. Guarded: KYC application, Profile edit, Deposit, Withdrawal and Transfer (an amount or note entered, until done or a send that may have happened: unknown outcome, `RISK_BLOCKED`), the KYC and transfer reject reasons, the wallet status reason and the investigation outcome. Never held back: `/login` (session end, sign-out), a search-parameter change, navigation after a send | `components/UnsavedChangesGuard.tsx` |
| Sensitive values | Passwords use `PasswordField` and are never put in the URL or router state. The KYC document reference is never prefilled. The recipient wallet number stays in component state only | `PasswordField.tsx`; `KycApplicationForm.tsx:79`; `TransferPage.tsx:45-50` |

**Idempotency-Key lifecycle** for deposit, withdrawal and transfer (`api/idempotency.ts`; doc 08 §4D D13). Status: IMPLEMENTED.

| Moment | Key |
| --- | --- |
| [Review] opens the confirm step | `open(fingerprint)`: the held key is reused if the draft is unchanged, otherwise a new UUID v4 is created |
| Confirm clicked, retried, double-clicked, or retried once by the client after a 401 refresh | Same key and same correlation id |
| Success, a stored refusal, `IDEMPOTENCY_KEY_REUSED`, or `RISK_BLOCKED` (transfer) | `renew()`: the next attempt gets a new key |
| Network error or 5xx (outcome unknown) | Key kept. The user sees "We could not confirm whether this went through…" with a history link |
| `VALIDATION_ERROR`, `INVALID_AMOUNT`, `CURRENCY_MISMATCH`, 429, 404 | Key kept (the server stored nothing) |
| Leaving the page | Key forgotten |

### 6.1 Register (`/register` → `POST /api/v1/auth/register`)

**Overview**

| Item | Value |
| --- | --- |
| Purpose | Create a customer account |
| Role | public |
| Form type | single-step create |
| Success | Always 201. The email and password go to the hand-off, then the page navigates to `/verify` |

**Fields**

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email, `maxLength=254` | string | Yes | none | "" | Yes | No | Client: not blank and contains `@`. Server: `@NotBlank @Email @Size(254)`, no Cc/Cs | 254 | Always | — | "Enter your email address." / "Enter an email address like name@example.com." | `email` (trimmed) | PII |
| phoneNumber | Mobile number | TextField tel | string | Yes | none | "" | Yes | No | Client (UI-B3): trimmed value matches `^\+[0-9]{8,15}$`, the server pattern. Server: `\+[0-9]{8,15}` | 8–15 digits | Always | "International format with country code, for example +66812345678." | "Enter your mobile number." / "Enter the number in international format, for example +66812345678." / server: "Mobile number is not in the expected format." | `phoneNumber` (trimmed) | PII |
| password | Password | PasswordField new-password | string | Yes | none | "" | Yes | No | Both client and server: 12–128 code points after NFC. Server also rejects Cs | 12/128 | Always | "12 to 128 characters." | "Enter a password." / "Password must be 12 to 128 characters." | `password` | Secret |
| confirmPassword | Confirm password | PasswordField | string | Yes | none | "" | Yes | No | Client only: must equal the password | — | Always | — | "Enter the password again." / "The passwords do not match." | not sent | Secret |

**Actions:**
- Primary: "Create account" ("Creating account…").
- Links: Sign in; "enter a verification code".

**Errors:** a `VALIDATION_ERROR` naming `email`, `phoneNumber` or `password` is shown on that field, which takes focus; every other server error is shown in the top notice. Values are kept.

### 6.2 Verify account (`/verify` → `POST /api/v1/auth/verify-otp`, purpose `REGISTRATION`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email, `maxLength=254` | string | Yes | none | Hand-off email or "" | Yes | No | Client: contains `@`. Server `identifier`: `@Size(254)`, no `@Email` | 254 | **Hidden** when the user arrives from /register | — | As in §6.1 | `identifier` | PII |
| password | Password | PasswordField current-password | string | Yes (client) | none | Hand-off password or "" | Yes | No | Server: optional. Missing or wrong gives `INVALID_OTP` | — | Hidden when the user arrives from /register | "The password you chose when you registered." | "Enter your password." | `password` | Secret |
| otp | Verification code | TextField numeric, `one-time-code`, `maxLength=6` | string | Yes | none | "" | Yes | No | Client: `^[0-9]{6}$`. Server: `@NotBlank @Size(64)`, any shape | 6 | Always | "The 6-digit code from our email. A code expires 5 minutes after it is sent." | "Enter the 6-digit code." / "The code is 6 digits." / `INVALID_OTP`: "The code is wrong or has expired. Check the latest email we sent, or request a new code." | `otp` | OTP |

**Actions:**
- "Verify" ("Verifying…").
- On success the page shows "Account verified" (focused) with a Sign in link.
- The user is **not** signed in.
- The intro reads "Enter the 6-digit code we sent to {email}." after /register, otherwise "Enter your email, your password and the 6-digit code from our email."
- A link "Register again" is shown below the form, under "Forgot the password you registered with?".

**Resend code** (`POST /auth/resend-otp`; always 202):
- Button "Send a new code" ("Sending…"), ghost with a border, small, `type="button"`, with the countdown text beside it (UI-B3). It is disabled while sending or during the countdown, and the text "You can request a new code in N seconds." is linked to it by `aria-describedby`.
- The countdown starts at 60 s on arrival from /register (or after "Send code" on the reset flow), and at 0 on a direct visit. Each successful send restarts it at 60 s. A 429 restarts it from `Retry-After` (60 s if the header is missing).
- Success notice: "If this email is waiting for a code, we have sent a new one. A new code replaces the old one and expires after 5 minutes."
- A blank email triggers the email field's own error.

The same component is used on the reset-password code step.

### 6.3 Sign in (`/login` → `POST /api/v1/auth/login`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email, `maxLength=254` | string | Yes | none | "" | Yes | No | Client: not blank, contains `@`. Server: `@NotBlank @Size(254)`, no Cc/Cs, **no `@Email`** | 254 | Always | — | As in §6.1 | `email` | PII |
| password | Password | PasswordField current-password | string | Yes | none | "" | Yes | No | Client: not blank. Server: `@NotNull`, no lone surrogates (Cs) | — | Always | — | "Enter your password." | `password` | Secret |

**Notices shown on this page** (taken from router state):
- `sessionEnded`, `passwordChanged`, `passwordReset`, `idleSignedOut` (UI-B13): info notices.
- `logoutUnconfirmed`: an alert.

**Behaviour:**
- Every 401 shows "Email or password is incorrect, or the account is temporarily locked. Check your details or try again later."
- The password is cleared after any attempt.
- On success the user goes to `afterLoginPath`.
- If the user is already signed in, the form is replaced by "You are signed in. Go to the home page".
- Links: "Forgot your password?" (/forgot-password) and "New here? Create an account" (/register).

### 6.4 Password reset (`/forgot-password`, `/reset-password`): one form, three steps

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email, `maxLength=254` | string | Yes | none | "" | Yes | No | Client: not blank, contains `@`. Server (forgot-password): `@Email @Size(254)` | 254 | `request` and `code` steps | — | As in §6.1 | `email` / `identifier` | PII |
| otp | Verification code | TextField numeric, `maxLength=6` | string | Yes | none | "" | Yes | No | As in §6.2 | 6 | `code` step | OTP hint | As in §6.2 | `otp` | OTP |
| newPassword | New password | PasswordField new-password | string | Yes | none | "" | Yes | No | Client: 12–128. Server: 12–128 and not one of the last `history-depth` (5) passwords | 12/128 | `password` step | "12 to 128 characters. It cannot be one of your last 5 passwords." | Client messages / server: "New password must not repeat a recent password." | `newPassword` | Secret |
| confirmPassword | Confirm new password | PasswordField | string | Yes | none | "" | Yes | No | Client match | — | `password` step | — | As in §6.1 | not sent | Secret |
| resetToken | — | component state | string | — | — | from verify-otp | No | — | Server: `@NotBlank @Size(128)`; valid for 15 min | 128 | never rendered | — | — | `resetToken` | Secret |

**Headings:** "Reset your password" (request), "Enter your code" (code), "Choose a new password" (password).

**Buttons:** "Send code" → "Continue" → "Set new password" ("Please wait…" / "Saving…"). A text "Step N of 3" (request 1, code 2, password 3; a plain paragraph, not a progress bar) sits above the heading. The step heading takes focus after each step change, not on first load. The code step after "Send code" shows the info notice "If an account exists for this email, we have sent it a 6-digit code. The code expires after 5 minutes." The code step also has the resend control (§6.2). A "Back to sign in" link is always shown.

**Expired token:** `INVALID_RESET_TOKEN` or a 401 shows "This password reset has expired or was already used. Start again to get a new code." The submit button is hidden and a [Start again] button appears.

**Password refused:** a policy refusal is shown on the New password field (focused), stays on the `password` step and the token is kept. It remains usable on the server (03 §4.1.5).

**Success:** the user goes to `/login` with the "Password reset" notice.

### 6.5 Change password (`/settings/password` → `POST /api/v1/auth/change-password`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| currentPassword | Current password | PasswordField current-password | string | Yes | none | "" (cleared only after a 401, UI-B3) | Yes | No | Client: not blank. Server: a wrong value gives 401 | — | Always | — | "Enter your current password." / 401: "Current password is incorrect." | `currentPassword` | Secret |
| newPassword | New password | PasswordField new-password | string | Yes | none | "" | Yes | No | As in §6.4 | 12/128 | Always | As in §6.4 | As in §6.4 (a server refusal appears on this field) | `newPassword` | Secret |
| confirmPassword | Confirm new password | PasswordField | string | Yes | none | "" | Yes | No | Client match | — | Always | — | As in §6.1 | not sent | Secret |

**Before submit:** a stale access token is refreshed first, and a 401 triggers no automatic retry.

**Actions:** "Change password" ("Changing password…"). A warning `Notice` (not an alert) above the form says "Changing your password signs you out everywhere, including this browser."

**Success:** the session ends and the user goes to `/login` with "Password changed. Sign in again." Staff use the same form.

### 6.6 Profile: date of birth and country (`/profile` → `PUT /api/v1/customers/me`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dateOfBirth | Date of birth | TextField `type=date`, `bday` | date | Yes | none | from the profile, or "" | Yes, except while the KYC status is `PENDING_REVIEW` or `APPROVED` (UI-B4: the form is replaced by the lock text) | No | Client: a real date, not after Bangkok today. Server: `@NotNull`, not in the future (business day); `409 INVALID_KYC_STATE` once locked | `max=today` | Always | — | "Enter your date of birth." / "Enter a real date." / "Date of birth cannot be in the future." / 409: "Your date of birth and country cannot be changed while your KYC application is under review or after it is approved." | `dateOfBirth` | PII |
| countryCode | Country code | TextField `country`, `maxLength=2`, upper-case styling, with the browser's country name beside it once 2 known letters are typed ("Thailand (TH)", polite live text; UI-B4) | string | Yes | none | from the profile, or "" | Yes | No | Client: trimmed and upper-cased, then `^[A-Z]{2}$`. Server: `[A-Z]{2}` **plus the ISO 3166-1 list** | 2 | Always | "The 2-letter ISO country code, for example TH for Thailand." | "Enter your country code." / "Enter 2 letters, for example TH." / server: "Country must be an ISO 3166-1 alpha-2 code." | `countryCode` | PII |

**Actions:** "Save" ("Saving…"). A server field error is shown on the field and in the top notice. Success: "Profile saved." The form has the required legend. If the KYC status read fails (first load or refresh), the form stays editable, a line says "The KYC status could not be refreshed…" with the reference, and the server's 409 decides. A save refused with `409 INVALID_KYC_STATE` keeps the lock alert and reloads both reads, so the lock card replaces the form.

### 6.7 KYC application (`/kyc`: create, apply again, edit draft) and submit

| Item | Value |
| --- | --- |
| Endpoints | `POST /api/v1/kyc/applications` (create), `PUT /kyc/applications/{id}` (edit), `POST …/{id}/submit` (submit) |
| Component | `KycApplicationForm`, reused in three places: "Apply" (NONE), "Apply again" (REJECTED) and "Edit draft" (DRAFT; has Save changes and Cancel) |

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| verificationLevel | Verification level | SelectField Basic/Full | enum | Yes | — | `BASIC` or the draft value | Yes | No | Server: `BASIC\|FULL` | — | Always | "The level sets your wallet limits. Both levels need only a document type and reference: no upload and no selfie. Full gives the "Verified" wallet tier, with higher transfer limits." (UI-B4) | server message on the field | `verificationLevel` | KYC |
| documentType | Document type | SelectField ID card/Passport | enum | Yes | — | `ID_CARD` or the draft value | Yes | No | Server: `ID_CARD\|PASSPORT` | — | Always | — | server message | `documentType` | KYC |
| documentReference | Document reference | TextField `autoComplete=off`, `maxLength=50` | string | Yes | none | **always ""** (the server returns it masked) | Yes | No | Client: not blank, ≤ 50. Server: `@NotBlank @Size(50)`, no Cc/Cs/Cf, NFC/trim | 50 | Always | Create: "The number on your document, up to 50 characters. It is only shown masked after saving." Edit: "Enter the reference again: it is only shown masked after saving. Up to 50 characters." | "Enter the document reference." / "Use at most 50 characters." / server on the field | `documentReference` | KYC |
| firstName | First name | TextField `given-name`, `maxLength=100` | string | Yes | none | "" or the draft value | Yes | No | Client: not blank, ≤ 100 (UTF-16 units). Server: `@NotBlank @Size(100) @LegalNamePart` (must contain a letter; no control or format characters, except ZWJ/ZWNJ between letters; length counted in code points) | 100 | Always | "As on your document." | "Enter the first name." / server: "First name must contain a letter." | `firstName` | PII |
| lastName | Last name | TextField `family-name`, `maxLength=100` | string | Yes | none | "" or the draft value | Yes | No | Same rules as firstName | 100 | Always | — | "Enter the last name." | `lastName` | PII |

**Conflicts.** These codes show a page-level notice above the panels and reload the status:

| Code | Notice |
| --- | --- |
| `KYC_ALREADY_ACTIVE` | "You already have an active KYC application. The latest status is shown below." |
| `INVALID_KYC_STATE` | "This application can no longer be changed: it has already been submitted or decided. The latest status is shown below." |
| 404 | "We could not find this application. The latest status is shown below." |

**Success:** "Draft saved. Check it, then submit it for review." Focus moves to the "Current status" heading.

**Submit confirmation:**
- A `ConfirmDialog` (UI-B4) "Submit your application?" with [Yes, submit] ("Submitting…") and [Not yet]. Escape and Not yet close it and return focus to "Submit for review"; Escape is ignored while submitting.
- A 400 naming `dateOfBirth` or `countryCode` shows "Date of birth must be set in the profile before submitting." inside the dialog with an "Update your profile" link.
- A conflict closes the dialog, shows the page-level notice (focused) and reloads the status.
- Success: "Application submitted for review."

### 6.8 Deposit and withdrawal (`/deposit`, `/withdraw` → `POST /wallet/deposits` or `POST /wallet/withdrawals`, with `Idempotency-Key`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| amount | Amount (THB) | TextField `inputMode=decimal`, `autoComplete=off` | decimal text | Yes | none | "" (kept on Edit) | Yes | Shown in confirm | Client format only: digits with an optional `.`, greater than 0, a non-zero third decimal is refused, at most 17 integer digits, normalised to `N.NN`, sent as a JSON number. Server: `@NotNull`, then `INVALID_AMOUNT` (scale, sign, size, minimum), `CURRENCY_MISMATCH`, single and daily limits, and balance for withdrawals | > 0; limits are shown, not enforced (D8) | Wallet ACTIVE | "Thai baht, digits only, with up to 2 decimal places, for example 150.50." | "Enter an amount." / "Amount must use digits only, …" / "Amount must be more than 0." / "Amount can have at most 2 decimal places." / "Amount has too many digits." | `amount` | Financial |
| reference | Note (optional) | TextField `maxLength=100` | string | No | none | "" | Yes | Shown in confirm | Client: after trimming, no Cc/Cf, must contain a letter or digit, ≤ 100. Server: `@Size(100)`, no Cc/Cs/Cf, must contain a letter or digit | 100 | **Deposit only** | "For your own records, up to 100 characters. Our reference number is created when the deposit is made." | "Note cannot contain control or formatting characters." / "Note must contain at least one letter or digit." / "Note can have at most 100 characters." | `reference` (left out when empty) | Personal note |
| currency | — | constant | `THB` | — | — | THB | No | — | Server: THB only | — | — | "(THB)" in the label | "Only Thai baht (THB) is supported." | `currency` | — |
| fundingSource | — | never sent | — | — | — | — | — | — | Server: `@Null` | — | — | — | — | left out | — |

**Steps:**
1. **Form.** [Review] runs the client check only. [Cancel] goes back to /.
2. **Confirm (review).** "Confirm your deposit / withdrawal" takes focus and shows the amount (large, `tabular-nums`), the row "From" (deposit) or "To" (withdrawal) with "Simulated bank (demo)" (U6, B5-Q7) and a simulated-money note. Escape goes back to the form like [Edit], except while confirming (B5-Q1). Buttons: [Confirm …] ("Depositing…" / "Withdrawing…" / "Wait N s") and [Edit]. Confirm is disabled while busy, during a countdown, or after `WALLET_FROZEN`.
3. **Result.** Green "Deposit completed" / "Withdrawal completed" with Amount, Reference, Status ("Completed") and a Ledger chip. Buttons: [Back to your wallet] and [Make another …].

**Error mapping:**

| Code | Message |
| --- | --- |
| `INVALID_AMOUNT` | "This amount cannot be used. Check the minimum amount and use at most 2 decimal places." |
| `CURRENCY_MISMATCH` | "Only Thai baht (THB) is supported." |
| `SINGLE_LIMIT_EXCEEDED` | "The amount is above the limit for a single transaction. Use a smaller amount." |
| `DAILY_LIMIT_EXCEEDED` | "Daily limit exceeded. Wait until tomorrow or upgrade your level." |
| `INSUFFICIENT_BALANCE` | "Insufficient balance. Deposit or reduce the amount." |
| `WALLET_FROZEN` | "Wallet frozen. Contact support." plus the hint, and the wallet is reloaded; when it comes back frozen, the steps are replaced by the frozen notice with "Back to your wallet" (UI-B5, B5-Q4) |
| `KYC_REQUIRED` | `KycRequiredNotice` |
| `IDEMPOTENCY_KEY_REUSED` | "This confirmation no longer matches your request. Check the details and confirm again." |
| 429 / 503 | wait text plus a countdown |
| 5xx / network | unknown-outcome notice |

All of these are shown in the confirm panel, except a `VALIDATION_ERROR` naming `amount` or the note (`reference`, deposit only), which returns to the form with that field marked and focused; the Idempotency-Key is kept (UI-B5, B5-Q2).

### 6.9 Transfer (`/transfer`): recipient lookup, details, confirm, result

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| walletNumber | Recipient's wallet number | TextField numeric (**no `maxLength`**) | digits | Yes | none | "" (kept when the recipient is changed) | Yes | Masked in later steps | Client: trimmed, `^[0-9]{11}$`; check digit not checked. Server: format check (400, not counted), then counted. A missing, frozen or closed wallet, a bad check digit and the caller's own wallet all return the same 404 | 11 | Recipient step | "The 11-digit number shown on the recipient's wallet. We show their masked name so you can check it before you send." | "Enter the wallet number." / "A wallet number has exactly 11 digits, …" / 404: "No wallet can receive money at this number. …" / 429: "Too many wallet number checks. Please wait N seconds and try again." | query `walletNumber`, then `receiverWalletNumber` | Lookup key |
| amount | Amount (THB) | TextField decimal | decimal text | Yes | none | "" | Yes | Shown in confirm | As in §6.8. Server adds `RISK_BLOCKED` and `SELF_TRANSFER` | As §6.8 | Details step | As §6.8 | As §6.8 | `amount` | Financial |
| description | Description (optional) | TextField (**no `maxLength`**) | string | No | none | "" | Yes | Shown in confirm | Client, **not trimmed**: no Cc/Cs/Cf, ≤ 140 code points. Server: the same | 140 code points | Details step | "For your own records, up to 140 characters, on one line. The recipient does not see it." | "Description cannot contain control or formatting characters, …" / "Description can have at most 140 characters." | `description` (left out when empty) | Note, never returned |

**Steps:**
1. **Recipient.** [Find recipient] ("Checking…" / "Wait N s") and [Cancel].
2. **Details.** The recipient box shows `maskedName` and `maskedWalletNumber`. Buttons: [Change recipient], [Review], [Cancel].
3. **Confirm.** "Confirm your transfer". Buttons: [Confirm transfer] ("Sending…"), [Edit], [Change recipient]. [Change recipient] becomes the primary button after `NOT_FOUND` or `SELF_TRANSFER`.
4. **Result.**
   - Title by status: "Transfer completed" (green), "Transfer held for review" (amber, with the deadline text), "Transfer cancelled" or "Transfer submitted".
   - A `TransferSummary` of the transfer.
   - CancelTransfer when the transfer is held.
   - Buttons: [Back to your wallet] (primary, first since UI-B14, F18), [View receipt] or [View transfer details], [Make another transfer].

**Error mapping:**

| Code | Message |
| --- | --- |
| `RISK_BLOCKED` | "The transfer was refused." (no reason is given, per MVP-ADR-24) |
| `SELF_TRANSFER` | "You cannot send money to your own wallet." In practice the lookup already returns 404 for the caller's own wallet, so this is not reached |
| `SYSTEM_ERROR` | Unknown-outcome text with an "Open your transfers" link ([07 X8](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)) |
| any other code | as in §6.8 |

```mermaid
sequenceDiagram
  actor C as Customer
  participant UI as TransferPage
  participant API as Backend
  C->>UI: "Find recipient"
  UI->>API: "GET /api/v1/wallets/lookup?walletNumber=..."
  alt found
    API-->>UI: "200 maskedName and maskedWalletNumber"
  else 404, 429, 409 or 403
    API-->>UI: "error"
    UI-->>C: "one 404 text, countdown on 429, KYC notice on 403"
  end
  C->>UI: "Review"
  UI->>UI: "open(fingerprint): reuse key for the same draft, else new UUID v4"
  C->>UI: "Confirm transfer"
  UI->>API: "POST /api/v1/transfers with Idempotency-Key"
  alt 201 COMPLETED or PENDING_REVIEW
    UI->>UI: "renew key, clear inputs, reload wallet"
    UI-->>C: "Result, held shows deadline and Cancel"
  else stored refusal, RISK_BLOCKED or KEY_REUSED
    UI->>UI: "renew key"
    UI-->>C: "ErrorNotice in confirm panel"
  else network or 5xx
    UI-->>C: "Unknown outcome notice, same key kept"
  end
```

### 6.10 Confirmation-only actions (customer)

| Action | Where | Panel | Endpoint | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| Cancel held transfer | Transfer result step; `/transfers/:id`. Shown only when `SENT` and `PENDING_REVIEW` | "Cancel this transfer?" with [Yes, cancel the transfer] (danger since UI-B14, F4; "Cancelling…") and [Keep the transfer]. Escape closes it | `POST /transfers/{id}/cancel` (no key) | "The transfer was cancelled. The held amount is back in your available balance." | 409: "This transfer can no longer be cancelled: it has already been decided or has expired." plus a reload; 404: "We could not find this transfer." |
| Self-freeze | My Wallet (`/wallet`, since UI-B6); shown only when the wallet is ACTIVE | "Freeze your wallet?" with a warning, [Yes, freeze my wallet] ("Freezing…") and [Cancel]. Escape closes it | `POST /wallet/freeze` | "Your wallet is now frozen." (focused); the wallet is reloaded | 404/403: reload; other errors are shown in the panel |

### 6.11 Staff forms

All staff forms follow §6.0. Staff actions send **no** `Idempotency-Key`:
- repeating a KYC or transfer decision, or an investigation close, returns 409;
- repeating a freeze or unfreeze returns 200 and changes nothing (`api/admin.ts:1-5`, `api/investigations.ts:4-5`).

Only the ADMIN customer search has a 429 countdown (§6.11.4). On every other staff form the buttons stay enabled during a 429 and the wait is shown in the error notice (IMPLEMENTED; R7).

#### 6.11.1 KYC queue status filter (`/admin/kyc` → `GET /admin/kyc/applications?status=&page=&size=20`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| status | Status | SelectField (Pending review, Approved, Rejected) | enum | always set | — | `PENDING_REVIEW`. An unknown `?status=` value falls back to it silently | Yes | No | Server: any other value gives 400 | — | Always | — | — | query `status` | No |

Changing the status replaces the search parameters and resets to page 1. There is no search, date filter or sort control.

#### 6.11.2 KYC decision (`/admin/kyc/:id` → `POST …/approve`, `POST …/reject {reason}`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| reason | Reason | TextAreaField (3 rows, no `maxLength`) (one line: Enter submits, line breaks become spaces; "N / 500" counter in UTF-16 units, as `@Size`; UI-B11) | string, sent as typed | Yes | none | "" (kept on Cancel) | Yes | Quoted in the confirm step | Client, in order: not blank after trim, ≤ 500 UTF-16 units, no CR or LF, no Cc/Cs/Cf, must contain a letter or digit. Server: `@NotBlank @Size(500)` plus the same patterns; the domain normalises (NFC, strip), counts code points (≤ 500), and **rejects a reason that contains the document reference**. That last check runs on the server only | 1–500 | `rejectEdit` stage | "The customer sees this reason, so do not include identity details such as the document reference, name or date of birth." / "Write it on one line, at most 500 characters." | "Enter a reason." / "Reason must have at most 500 characters." / "Reason must be on one line, without line breaks." / "Reason must not contain control characters or invisible formatting characters." / "Reason must contain a letter or a digit." / server: on the field | `reason` | Shown to the customer |

**Stages:**

| Stage | Content and buttons |
| --- | --- |
| idle | [Approve] [Reject] |
| approve | "Approve this application?" (warning "…creates the customer's wallet straight away. This cannot be undone."). [Yes, approve and create the wallet] [Cancel] |
| rejectEdit | The reason field. [Continue] [Cancel] |
| rejectConfirm | "Reject this application?" with the reason the customer will see. [Yes, reject the application] [Change the reason] [Cancel] |

**Behaviour:**
- Escape closes the panel and returns focus to the button that opened it.
- Success notices:
  - "Application approved. The customer's wallet has been created."
  - "Application rejected. The customer can see the reason and may apply again."

**Error mapping:**

| Code | Message and behaviour |
| --- | --- |
| 409 `INVALID_KYC_STATE` | Page notice "This application is no longer pending review: …", then a reload |
| 400 naming `reason` | Back on the field |
| 403 | "You cannot decide your own KYC application, and only a compliance officer can decide applications. Nothing has changed." The panel closes and the text shows as a focused error in the header, without a reload (UI-B12, R8); covers the reviewer deciding their own application ([07 X15](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)) |
| 404 | "We could not find this KYC application." |

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> ApproveConfirm: Approve
    ApproveConfirm --> Idle: Cancel or Escape
    ApproveConfirm --> Decided: 200
    ApproveConfirm --> StaleReload: 409 INVALID_KYC_STATE
    Idle --> RejectEdit: Reject
    RejectEdit --> RejectConfirm: Continue
    RejectEdit --> Idle: Cancel or Escape
    RejectConfirm --> RejectEdit: Change the reason or 400 on reason
    RejectConfirm --> Idle: Cancel or Escape
    RejectConfirm --> Decided: 200
    RejectConfirm --> StaleReload: 409 INVALID_KYC_STATE
    StaleReload --> [*]
    Decided --> [*]
```

#### 6.11.3 Transfer review decision (`/admin/transfer-reviews/:transferId` → `POST …/approve`, `POST …/reject {reason}`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| reason | Reason | TextAreaField (3 rows) (one line: Enter submits, line breaks become spaces; "N / 500" counter in code points after NFC and strip; UI-B11) | string | Yes | none | "" | Yes | Quoted in the confirm step as "Your reason (staff only)" | Client: NFC, strip, then not blank, no CR/LF, no Cc/Cs/Cf, ≤ 500 **code points**, letter or digit. Server: **no DTO validation**; `TextRules.requireReason` runs **only before the deadline**. After the deadline any reject returns 409 and expires the transfer | 1–500 | `rejectEdit` stage | "Staff only: the customer never sees this text, only a generic category ("Declined after review")." / one-line hint | The same five client messages as §6.11.2 | `reason` | Staff only |

**Confirm buttons:**
- Approve: "Yes, approve and send the money". Its warning says that if a wallet is frozen or closed, the transfer is rejected instead.
- Reject: "Yes, reject and return the money".

**Success message, chosen from the status the server returns:**

| Returned status | Message |
| --- | --- |
| COMPLETED | "Transfer approved. …" |
| REJECTED after an approve | "Not approved: a wallet is frozen or closed, so the transfer was rejected instead and the held amount has returned to the sender. The recipient received nothing." |
| REJECTED after a reject | "Transfer rejected. The held amount has returned to the sender." |

**Error mapping:**

| Code | Message and behaviour |
| --- | --- |
| 409 | Page notice, then a reload |
| 403 (reviewer is a party) | "You cannot review a transfer you take part in as the sender or the recipient, …". The panel closes; no reload |
| 400 naming `reason` | On the field |
| 404 | "We could not find this transfer review." |

#### 6.11.4 Wallet management (`/admin/customers`, ADMIN): find a customer, then freeze or unfreeze

| Item | Value | Status / evidence |
| --- | --- | --- |
| Screen / role | "Wallet management", ADMIN only (route guard `ADMIN_ROLES`) | IMPLEMENTED `routes/router.tsx:130-139`, `pages/admin/staffNav.ts:30,60-66` |
| Forms | (a) **Find a customer**: `POST /api/v1/admin/customers/search`. (b) **Change wallet status**: `POST /api/v1/admin/customers/{customerId}/freeze` or `/unfreeze` with `{reason}`, then `GET /api/v1/admin/customers/{customerId}/wallet` | IMPLEMENTED `api/admin.ts:177-252`, `CustomerWalletPage.tsx:170-312` |
| Privacy | The search term and the reason stay in component state only: never in the URL, storage or console. The search is a POST so the term stays out of access logs. `customerId` comes from the search result, is used only in request paths and is never displayed | IMPLEMENTED `CustomerWalletPage.tsx:74-85`; `backend/.../admin/web/CustomerSearchController.java:27-30` |
| Success destination | Same page. The summary card shows the status read again and a focused success notice | IMPLEMENTED |

**(a) Find a customer: fields**

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| searchMode | Search by (legend) | Radio group: "Email", "Wallet number" | enum `email` / `walletNumber` | always set | — | Email | Yes. Disabled while a search or a change runs | No | Switching clears the term, its error and the search message | — | Always | — | — | Chooses which body field is sent (exactly one) | No |
| email | Customer email | `TextField` type text, `inputMode=email`, `autoComplete=off` | string | Yes | none | "" | Yes | No | **Client:** trimmed; not blank; ≤ 254 characters; refused only where `@Email` certainly refuses (split at the last `@`, unquoted local part of atoms ≤ 64, ASCII domain labels without a leading or trailing `-`, ≤ 63 each and ≤ 255 in all; quoted local parts, IP literals and other non-ASCII domains left to the server) (`searchEmail.ts`, UI-B11). **Server** (after the request is counted): exactly one of email/walletNumber; `@Email @Size(max=254)`, no Cc/Cs characters; matched exactly, case-insensitive | 1–254 | searchMode = email | "The customer's full email. Surrounding spaces are ignored." | "Enter the customer email." / "Email must have at most 254 characters." / "Enter a valid email, such as name@example.com." / server 400 naming `email`, shown on the field | body `email` (trimmed) | Personal data; component state only |
| walletNumber | Customer wallet number | `TextField` type text, `inputMode=numeric`, `autoComplete=off` | string of digits | Yes | none | "" | Yes | No | **Client:** not empty; `^[0-9]{11}$`; sent **as typed** (not trimmed). **Server:** 11 digits; a wrong check digit gives the same 404 as "not found" | 11 | searchMode = walletNumber | "Exactly 11 digits, without spaces or dashes." | "Enter the wallet number." / "Wallet number must be exactly 11 digits." / server 400 naming `walletNumber`, on the field | body `walletNumber` | Identifier; component state only |

Evidence: `CustomerWalletPage.tsx:325-372`, `customerWalletText.ts:20-63`, `pages/auth/validation.ts:12,21-28`, `backend/.../admin/web/CustomerSearchRequest.java:11-25`, `backend/.../admin/application/CustomerSearchService.java:79-81,281-308`. The client and server email checks differ (Discrepancy D3).

**Search behaviour:**
- **Submit button.** [Search] is a submit button; Enter in the field submits. While busy it reads "Searching…". It is disabled while a wallet change runs or while a 429 countdown is active. A double submit is blocked by `useSubmitGuard`.
- **A new search clears the previous customer:** summary, reason, result and dialog.
- **Stale answers.** An answer that is not the latest is dropped (`latest` ref) (`CustomerWalletPage.tsx:170-199,109-112`).

**Search error mapping:**

| Response | Shown | Where |
| --- | --- | --- |
| 200 | Summary card; focus moves to its heading (the masked name) | Card under the form |
| 404 (unknown term, wrong check digit, staff account, unverified account: one identical answer) | "No customer found." | Info notice under the form |
| 400 naming `email` / `walletNumber` | The server text, on the field; focus moves to the field | Field |
| 429 with `Retry-After` | "Too many searches. Try again in N seconds." The number counts down live; [Search] is disabled. At 0: "You can search again now." | Warning notice inside a `role="status"` region. The ticking text is `aria-hidden`, and one sr-only sentence states the initial wait |
| 429 without `Retry-After` | "Too many searches. Try again later." | `ErrorNotice` (focused, `role="alert"`) |
| Other (403, 5xx, network) | Standard text, with the staff overrides (`FORBIDDEN` → "Your staff role does not allow this action.") | `ErrorNotice` |

Evidence: `CustomerWalletPage.tsx:100-151,201-234,375-395`, `customerWalletText.ts:78,89-97`, `errorMessages.ts:83-86`. The server counts every request that reaches the service toward 10 a minute per ADMIN, a 400 included; a 429 is not counted (`CustomerSearchController.java:49-52`). Status: IMPLEMENTED.

**Summary card (read-only):**

| Item | Value |
| --- | --- |
| Heading (h2, focus target) | `maskedLegalName`, or "Name not on file" when it is null (before KYC approval) |
| Customer details | Email = `maskedEmail`; Account status = chip from `accountStatus` (Active/success, Frozen/warning, Suspended/danger); KYC status = label from `kycStatus` (Not started, Draft, Pending review, Approved, Rejected) |
| "Wallet" section | Wallet number = `wallet.maskedWalletNumber` (mono); Wallet status = chip (Active/success, Frozen/warning, Closed/neutral); Tier = Basic or Verified; Created = `wallet.createdAt` as Bangkok time. When `wallet` is null: "No wallet" |
| Unknown values | Shown exactly as the server sent them |

Evidence: `CustomerWalletPage.tsx:494-550`, `customerWalletText.ts:99-148`, `backend/.../admin/web/CustomerSummaryResponse.java:14-34`. Status: IMPLEMENTED.

**(b) Change wallet status: field**

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| reason | Reason | `TextAreaField` (3 rows, no `maxLength`) (one line: Enter acts as the action button, line breaks become spaces; "N / 500" counter in UTF-16 units, as `@Size`; UI-B11) | string, sent as typed | Yes | none | "" (**cleared after a 200**, and by a new search) | Yes | Quoted in the dialog as "Your reason (staff only)" | **Client** (`staffReasonError`, in order): not blank after trim; ≤ 500 UTF-16 units; no CR/LF; no Cc/Cs/Cf; contains a letter or a digit. **Server:** `@NotBlank @Size(max=500)`, `NO_CONTROL_CHARACTERS`, `HAS_LETTER_OR_DIGIT` | 1–500 | Only when the wallet is ACTIVE or FROZEN **and** the summary is not stale. Hidden when there is no wallet, the wallet is CLOSED, or the re-read failed | "Staff only: the reason is kept in the audit log. The email to the customer never includes it." / "Write it on one line, at most 500 characters." | "Enter a reason." / "Reason must have at most 500 characters." / "Reason must be on one line, without line breaks." / "Reason must not contain control characters or invisible formatting characters." / "Reason must contain a letter or a digit." / server 400 naming `reason`: on the field | body `reason` | Staff only, audited |

Evidence: `CustomerWalletPage.tsx:425-458`, `staffReason.ts:12-29`, `customerWalletText.ts:66-75,144-148`, `backend/.../admin/web/WalletStatusReasonRequest.java:13-22`.

**Actions and dialog:**
- **One action button, chosen from the wallet status** (`actionFor`): ACTIVE → [Freeze wallet] (`danger` variant); FROZEN → [Unfreeze wallet] (`primary`). It is a `type="button"`, and the form's submit is a no-op, so **Enter never submits**. It is disabled while a change runs or the dialog is open. A click validates the reason, then opens the dialog.
- **Dialog content.** `ConfirmDialog`, a modal native `<dialog>`, titled "Freeze this wallet?" or "Unfreeze this wallet?". It shows:
  - the warning (freeze: "Freezing stops all money movement: … until an admin unfreezes it. The customer is emailed that the wallet was frozen; the email does not include your reason.");
  - the repeat note ("If the wallet is already frozen, nothing changes and no email is sent." / "…already active…");
  - Wallet = the masked wallet number;
  - the reason, quoted.
- **Dialog buttons.** [Cancel] and [Yes, freeze the wallet] (danger) or [Yes, unfreeze the wallet] (primary); busy text "Freezing…" or "Unfreezing…". While busy, Cancel is disabled and Escape does nothing. Otherwise Escape or Cancel closes the dialog and focus returns to the action button.

Evidence: `CustomerWalletPage.tsx:236-253,462-489`, `components/ConfirmDialog.tsx:12-57`, `customerWalletText.ts:150-180`. Status: IMPLEMENTED.

**Result and error mapping:**

| Response | Behaviour |
| --- | --- |
| 200 | The dialog closes and the reason is cleared. Then `GET …/{customerId}/wallet`; on success the card is replaced and a focused success notice appears: "Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent." (unfreeze: the same pattern with ACTIVE). If the returned status is not the target: "The server reports the wallet status as {status}, not {target}." |
| Re-read 404 | The customer is cleared; info notice "This customer is no longer available." |
| Re-read fails otherwise | The success notice stays. An `ErrorNotice` appears, plus a warning "The details below may be out of date, so no action is offered until they are reloaded." with [Reload details]. The action form is hidden until a reload succeeds |
| 400 naming `reason` | The dialog closes; the error goes on the field, which gets focus |
| 404 (unknown customer or no wallet: one text) | The customer is cleared; info notice "We could not find a wallet for this customer. Search again." |
| Other (403, 429, 5xx, network) | `ErrorNotice` inside the dialog; the dialog stays open so the admin can retry. After a 429 with `Retry-After` the confirm button shows "Wait N s" and is disabled until it has passed (R7) |

Evidence: `CustomerWalletPage.tsx:255-312,397-419`, `customerWalletText.ts:80-87,187-194`. The response is only `{status}`, and a repeat is also 200, so no text claims that this request changed the wallet (`api/admin.ts:189-196`). Status: IMPLEMENTED.

**Duplicate submissions.** `useSubmitGuard` covers search and change separately. No `Idempotency-Key`: a repeat freeze is 200 and changes nothing.

**Unsaved changes.** `UnsavedChangesGuard` while a reason is typed (R20, UI-B11).

**Mobile.** `max-w-2xl` column; the summary `dl` is one column, then `[10rem_1fr]` from `sm`.

#### 6.11.5 Investigation list status filter (`/admin/investigations` → `GET /admin/investigations?[status=]&page=&size=20`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| status | Status | `SelectField` (Open, All, Closed) | enum `OPEN` / `ALL` / `CLOSED` | always set | — | `OPEN` (no URL parameter). An unknown `?status=` value falls back to Open silently | Yes | No | **Server:** `status` must be OPEN or CLOSED, otherwise 400. "All" sends no `status` | — | Always | Page intro: "The system opens an investigation when a transfer is blocked by the risk rules. The list opens on the open ones." | — | query `status` (left out for All) | No |

Changing the filter replaces the search parameters and resets to page 1. There is no search, date filter or sort control.

Empty texts:
- Open: "There are no open investigations."
- Closed: "There are no closed investigations."
- All: "There are no investigations."
- An empty page after page 1: "There are no investigations on this page." with [Go to the first page].

Evidence: `InvestigationsPage.tsx:26-85,183-194`, `investigationText.ts:12-36`, `api/investigations.ts:46-54`, `backend/.../admin/web/InvestigationController.java:63-71`. Status: IMPLEMENTED.

#### 6.11.6 Close investigation (`/admin/investigations/:investigationId` → `POST /admin/investigations/{investigationId}/close {outcome}`)

| Item | Value |
| --- | --- |
| Role / visibility | COMPLIANCE_OFFICER. The panel "Close this investigation" is shown only while `investigation.status === 'OPEN'` (a UI check only; the server decides) (`InvestigationPage.tsx:111,147-154`) |
| Position | Under "Investigation details" and **above** the risk assessment, transfer and sender sections (R10) |
| Success destination | Same page. The detail is replaced by the 200 response, and a focused `role="status"` notice says "The investigation is closed. The outcome is recorded as shown below." |

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| outcome | Outcome | `TextAreaField` (3 rows) (one line: Enter submits, line breaks become spaces; "N / 500" counter in code points after NFC and strip; UI-B11) | string, sent as typed | Yes | none | "" | Yes | Quoted in the dialog as "Your outcome (staff only)" | **Client** (`reasonTextError`, the same as the transfer reject reason): NFC and strip, then not blank; no CR/LF; no Cc/Cs/Cf; ≤ 500 **code points**; contains a letter or a digit. **Server:** no Bean Validation on the DTO; the service applies `TextRules.requireReason` (required, ≤ 500, letter or digit, no control or format characters) | 1–500 | While OPEN | "Staff only. Record the result of the investigation in your own words, at most 500 characters. The customer never sees it." | "Enter an outcome." / "Outcome must be on one line, without line breaks." / "Outcome must not contain control characters or invisible formatting characters." / "Outcome must have at most 500 characters." / "Outcome must contain a letter or a digit." / server 400 naming `outcome`: on the field | body `outcome` | Staff only; stored in `risk.investigations.outcome`, not in the audit row |

Evidence: `InvestigationClose.tsx:35-146`, `investigationText.ts:56-74`, `transferReviewText.ts:154-179`, `backend/.../admin/web/CloseInvestigationRequest.java:5-19`, `InvestigationController.java:90-108`.

**Actions:**
- [Close investigation] is a submit button, disabled while the dialog is open. It validates, then opens a `ConfirmDialog`:
  - title "Close this investigation?";
  - warning "Closing is final: the outcome is recorded for staff and the investigation cannot be reopened or changed. Customers never see it.";
  - the outcome, quoted;
  - [Cancel] and [Yes, close it] (`primary` tone; busy text "Closing…").
- Escape and Cancel are blocked while busy.

**Error mapping:**

| Response | Behaviour |
| --- | --- |
| 409 `INVALID_INVESTIGATION_STATE` | The dialog closes; a page `ErrorNotice` says "This investigation is no longer open."; the detail reloads |
| 404 | The whole detail is replaced by "We could not find this investigation." |
| 400 naming `outcome` | The dialog closes; the error goes on the field, which gets focus after the dialog has returned focus |
| Other (403, 429, 5xx, network) | `ErrorNotice` inside the dialog, with the staff overrides |

Evidence: `InvestigationClose.tsx:72-102`, `InvestigationPage.tsx:70-89`, `errorMessages.ts:74`. Duplicate prevention: `useSubmitGuard`; a repeat is 409. Status: IMPLEMENTED.

#### 6.11.7 Audit-log filters (`/admin/audit-log` → `GET /admin/audit-logs`)

| Item | Value |
| --- | --- |
| Roles | ADMIN and COMPLIANCE_OFFICER (`AUDIT_LOG_ROLES`). The server shows each role only its own category of actions |
| Form | "Audit log filters", `noValidate`; a grid of 1, then 2 (`sm`), then 3 (`lg`) columns; one [Apply] submit button |
| State | Filters and page live in component state, **not in the URL**, by design: an actor or resource ID is not something to keep in a link (`AuditLogPage.tsx:82-88`) |
| First load | Today to today (Bangkok), all actions, all outcomes, loaded on mount |

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| from | From | `TextField type="date"` (native date picker) | Bangkok calendar day `YYYY-MM-DD` | Yes | — | today (Bangkok) | Yes | No | **Client:** present; a real calendar day. **Server:** `from` required, ISO-8601 with an offset | — | Always | — | "Enter the From date." / "Enter the From date as a valid date." | query `from` = `{day}T00:00:00+07:00` | No |
| to | To | `TextField type="date"` | Bangkok day | Yes | — | today | Yes | No | **Client:** present; real; on or after From; at most 31 days with both ends included. **Server:** `[from, to)`, at most 31 days; `to` defaults to the server's current time | 1–31 days | Always | "Up to 31 days, From and To included." | "Enter the To date." / "Enter the To date as a valid date." / "The To date must be on or after the From date." / "The range can be at most 31 days." | query `to` = 00:00 +07:00 of the day after To, **capped at the browser's "now"** (never before `from`), fixed once per search | No |
| action | Action | `SelectField`: "All actions" plus the role's action codes in `<optgroup>`s, shown as "Plain label (CODE)" (R25) | string | No | — | "" (all) | Yes | No | **Server:** an action outside the caller's category → 400 naming `action`. The client lists only the caller's category (ADMIN: 20 codes; COMPLIANCE_OFFICER: 14) | — | Always | — | server 400 in the results area | query `action` | No |
| resource | Resource | `TextField`, `maxLength=60` | string | No | — | "" | Yes | No | **Client:** trimmed; `^[A-Z_]{1,60}$`. **Server:** 1–60 characters A–Z and `_` | 1–60 | Always | "Optional, for example WALLET." | "Use 1 to 60 capital letters A to Z and underscores, for example WALLET." | query `resource` | No |
| resourceId | Resource ID | `TextField` | UUID | No | — | "" | Yes | No | **Client:** trimmed; UUID pattern (case-insensitive). **Server:** UUID | 36 | Always | "Optional, a UUID." | "Enter a resource ID as a UUID." | query `resourceId` | Identifier |
| actorId | Actor ID | `TextField` | UUID | No | — | "" | Yes | No | as resourceId | 36 | Always | "Optional, a UUID." | "Enter an actor ID as a UUID." | query `actorId` | Identifier |
| result | Outcome | `SelectField` (All outcomes, Success, Failure, Denied) | enum | No | — | "" (all) | Yes | No | **Server:** SUCCESS, FAILURE or DENIED | — | Always | — | — | query `result` | No |

Evidence: `AuditLogPage.tsx:46-80,92-270`, `auditLogText.ts:7-132,170-177`, `api/auditLogs.ts:19-123`, `backend/.../admin/web/AuditLogController.java:56-111`.

**Behaviour:**
- **Apply.** Client checks run; on failure, focus moves to the first `aria-invalid` field. On success the page resets to 1 and a new search is issued. Empty optional filters are left out; `+` is encoded as `%2B`.
- **Busy state** (R26, UI-B10): Apply shows "Applying…" and is disabled while its read runs; while any read runs, Apply, Refresh ("Refreshing…"), Try again ("Trying again…") and the pager are disabled, and a ref ignores a second click before the re-render (`AuditLogPage.tsx:92-140,234-244,340-390`).
- **Results area:**
  - Loading: skeleton "Loading audit entries…".
  - Table columns: Time (Bangkok) · Action (mono) · Outcome chip (Success/success, Failure/danger, Denied/warning) · Actor (type label and ID, or —) · Resource (code and ID, or —; Copy, and the U18 link) · Correlation ID (Copy). The sr-only caption is "Audit entries, newest first".
  - Empty: `EmptyState` "No audit entries in this range." with "Try another range or other filters." (page 1), or "There are no entries on this page." and [Go to the first page].
  - Refresh failure: the rows stay and `RefreshFailed` is shown (R27).
- **Server errors appear in the results area**, not on the fields:
  - 400 `VALIDATION_ERROR` → the server text in a `LoadErrorNotice`, **without** [Try again];
  - any other error → a staff-override text with [Try again].
- **No refetch on window focus and no polling**, because every successful read is itself audited (`AUDIT_LOG_READ`) (`AuditLogPage.tsx:82-88`; `AuditLogController.java:63`).

Status: IMPLEMENTED.

## 7. Interaction and event specification

Form submits are covered in §6. This section covers the other interactive elements. Status: IMPLEMENTED.

### 7.1 Global

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback | Loading |
| --- | --- | --- | --- | --- | --- | --- |
| Skip link | focus, then Enter | — | Jumps to `#main-content` | — | — | — |
| Nav links | click | Items are filtered by role; none are shown while the session is restoring | `NavLink` to the route | — | Active style | — |
| Sign out (inside the profile menu panel) | click | Disabled while signing out; a ref guard blocks a second click | Refreshes the token if needed, calls logout, retries once on 401, and clears local state in every case | `POST /auth/logout` (with `X-Requested-With`) | Goes to `/login`. If logout was not confirmed, `/login` shows an alert | "Signing out…" |
| Profile menu button (role label) | click | shell only | Toggles the panel (`aria-expanded`, `aria-controls`) holding "Security" (customer) or "Account settings" (staff) → /settings/password, and Sign out. Escape closes it and refocuses the button; an outside mousedown, Tab out or any navigation closes it | — | — | — |
| Open menu (below `lg`) | click | shell only | Opens the navigation drawer (native modal `<dialog>`, title "Menu", `nav aria-label="Mobile"`). Escape, "Close", choosing an item or any navigation close it; focus returns to the opener | — | — | — |
| Route change | navigation | — | `document.title` = "{route title} · Digital Wallet"; focus moves to the page `h1` (or `<main>`), unless the page already focused something inside `<main>` | — | — | — |
| Session restore | page load | — | One silent refresh, under a Web Lock | `POST /auth/refresh` | Guarded pages show "Checking your session…" | status text |
| Session ended | token store event | — | `onSessionEnded` | — | `/login` with "Your session has ended. Please sign in again." | — |
| Idle warning (UI-B13, U12) | 24 minutes after the last activity in any tab (an answered request with a token, or a new session; a sign-out's own requests do not count; shared by `BroadcastChannel`, `auth/activity.ts`) | signed in | Dialog "Are you still there?" with an M:SS countdown (screen readers get "within N minutes", from the time left when it opens). "Stay signed in" (focused; Escape does the same) refreshes the token; a refused refresh, or one that answers for another user, goes to /login with "session ended"; "Sign out" signs out. At 29 minutes the SPA signs out, before the server's 30-minute idle timeout (MVP-ADR-23) | `POST /auth/refresh` or `POST /auth/logout` | `/login` with "You were signed out after 30 minutes without activity." | "Staying signed in…" |

### 7.2 Data screens: dashboard, lists, details, KYC, staff queues and details

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback |
| --- | --- | --- | --- | --- | --- |
| Page mount | load | role passes the guard | `useLoad(fetcher)` | the screen's GET calls (§5) | `LoadingSkeleton`, then data, or `LoadErrorNotice` with [Try again] |
| Refresh | click | Available only once loaded; disabled while refreshing | `reload()` | same | "Refreshing…". On failure `RefreshFailed` ("The {what} could not be refreshed. {message} Reference: …") and the old data stays on screen |
| Window focus | `focus` event | only once loaded | Refetch, no polling (D7). **Not wired on Wallet management or Audit log** (Profile since UI-B4) (the audit log on purpose: every read is audited, `AuditLogPage.tsx:82-88`) | same | same as Refresh |
| Try again | click | first load failed | `retry()` | same | skeleton |
| Pager "Previous page" / "Next page" (`nav aria-label` "Transfer pages" / "History pages") | click | Previous is disabled on page 1; Next is disabled on the last page; the pager is hidden when there is only one page | Writes `?page=` to the URL and focuses the list heading | GET with `page-1` | "Page N of M" |
| Go to the first page | click | an empty page beyond page 1 | `onPage(1)` | GET page 0 | — |
| Row links (Details, Review) | click | the row has an id | navigation | — | sr-only context, e.g. "of transfer {reference}" |
| Activity [Details] | click | — | Opens the detail dialog for that row; Close or Escape closes it and focus returns to the button | — | — |
| Transactions tabs | click | — | Link to `/transactions` or `/transfers` (no `?page=`; each tab keeps its own) | the tab's GET | Route focus to the h1 (B2) |
| Print receipt | click | transfer `COMPLETED` | `window.print()` | — | The browser's print dialog |
| KYC queue / investigation list status select | change | — | Replaces the search params (the default, Pending review or Open, has no parameter); resets to page 1. Investigations "All" sends no `status` | `GET /admin/kyc/applications…&status=` · `GET /admin/investigations…[&status=]` | Heading "{Status}, page 1" (`KycQueuePage.tsx:32-42`, `InvestigationsPage.tsx:30-40,119`) |
| Investigation row link | click | the row has `investigationId` | Navigate to `/admin/investigations/{id}`. The label is "Review" when OPEN, otherwise "Details", with sr-only "of the investigation for {amount}" | — | — (`InvestigationsPage.tsx:243-252`) |
| Audit log Apply | submit | disabled while any read runs; "Applying…" during its own (R26) | Client checks, then a new search on page 1; the `to` instant is fixed for every page of the search | `GET /admin/audit-logs?from=&to=&…&page=&size=20` | Skeleton, then table, empty state or `LoadErrorNotice` |
| Audit log Refresh | click | shown once loaded; disabled while any read runs ("Refreshing…") | Same filters, with `to` recomputed from the end of the To day (so newer rows appear); the rows stay on screen. A failure keeps them and shows `RefreshFailed` (R27) | same | — (`AuditLogPage.tsx:132-140,322-390`) |
| Audit log pager | click | as other pagers; disabled while a read runs | The page is kept in component state, **not** in `?page=`; focuses "Entries, page N" | GET with `page-1` | "Page N of M" |
| Back links ("Back to …") | click | — | `Link`. The queue filter and page are **not** kept | — | — |
| Deposit / Withdraw / Transfer (Overview, My Wallet) | click | wallet `ACTIVE` | `Link` | — | When the wallet is not active, a warning explanation is shown instead |
| Overview Refresh | click | wallet loaded; disabled while a read runs | Reloads `GET /wallet`, `GET /transactions/monthly-totals` and `GET /transactions` | all | "Refreshing…"; a failed refresh keeps the data and shows `RefreshFailed` ("The activity could not be refreshed. …" or "The latest transactions could not be refreshed. …") |
| Activity month column | mouse enter / leave | — | Shows a tooltip with the month, Money in and Money out ("at least" or "Not covered" when so) | — | Mouse only; the drawing is `aria-hidden` |
| "Show the figures" | toggle (`<details>`) | — | Opens a table with the same figures per month | — | Keyboard and screen readers; also the contrast relief for the orange series |
| Copy wallet number | click | `navigator.clipboard` exists | `navigator.clipboard.writeText` | — | Toast (success or danger); never for a money result (U8) |
| `/admin` | route entry | staff guard passes | The staff Dashboard (UI-B9) | its reads (§5) | — |

### 7.3 Multi-step money flows

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback |
| --- | --- | --- | --- | --- | --- |
| Review (deposit, withdraw, transfer) | submit | wallet ACTIVE | Client check, then open the confirm step and choose the Idempotency-Key | — | Errors on the fields |
| Confirm | click | Disabled when busy, during a countdown, or after `WALLET_FROZEN` | POST with the key | §6.8 / §6.9 | Result or ErrorNotice |
| Edit | click | not busy | Back to the form; values are kept | — | The form heading takes focus |
| Change recipient | click | details or confirm step | Back to the recipient step; the number is kept | — | — |
| Make another … | click | result step | Back to the first step (form, or recipient for a transfer). The inputs were already cleared on success; the step heading takes focus | — | — |
| Money confirm after `409 WALLET_FROZEN` (all three pages since UI-B5, B5-Q4) | — | — | The wallet is reloaded. When it comes back `FROZEN`, the whole step area (including the confirm panel and its alert) and the stepper are replaced by the frozen notice (`pages/wallet/WalletNotActive.tsx`) and "Back to your wallet". If it comes back still active, the alert stays and Confirm is disabled | `GET /wallet` | `TransferPage.tsx`, `MoneyMovementPage.tsx`; tests in both page test files |
| Open your transaction history / Open your transfers | click | after an unknown outcome | navigation | — | — |

```mermaid
sequenceDiagram
  actor C as Customer
  participant UI as MoneyMovementPage
  participant API as Backend
  C->>UI: "Review (amount, optional note)"
  UI->>UI: "checkAmount and noteError, then open(fingerprint)"
  UI-->>C: "Confirm your deposit or withdrawal"
  C->>UI: "Confirm"
  UI->>API: "POST /api/v1/wallet/deposits or /withdrawals with Idempotency-Key"
  alt 201
    API-->>UI: "id, amount, status COMPLETED, reference, ledgerStatus POSTED"
    UI->>UI: "renew key, clear inputs, reload wallet"
    UI-->>C: "Deposit completed or Withdrawal completed"
  else 409 limit, balance or frozen
    UI->>UI: "renew key"
    UI-->>C: "ErrorNotice, frozen disables Confirm"
  else 429 or 503
    UI-->>C: "ErrorNotice and Wait N s countdown, key kept"
  else network or 5xx
    UI-->>C: "Unknown outcome, link to history, key kept"
  end
```

### 7.4 Staff decision flows

| Element | Event | Preconditions | Behaviour | API | Feedback |
| --- | --- | --- | --- | --- | --- |
| Approve / Reject (KYC, transfer) | click | status `PENDING_REVIEW` (UI only) | Opens the panel and focuses its heading | — | — |
| Copy reference or ID (KYC review, transfer review, Investigation) | click | `navigator.clipboard` exists | `navigator.clipboard.writeText` | — | Toast "{Label} copied." or "The {label} could not be copied."; only the transfer reference, Transfer ID, Application ID and customer IDs (B8-Q4), and on the Investigation its ID, the transfer reference and the sender's customer ID (B10-Q2) |
| Continue (reject) | submit | `rejectEdit` stage | Client check of the reason | — | Error on the field |
| Confirm (Yes, …) | click | not busy | `run(...)` | POST approve or reject | A focused status notice, and the detail is replaced by the response |
| Change the reason / Cancel / Escape | click / key | not busy | Back to the previous stage, or close; focus returns to the opening button | — | — |
| Search by (radio) | change | not busy | Switches the field (email or wallet number); clears the term, its error and the message | — | — |
| Search | submit | not busy; no change running; no 429 countdown | Client check, then POST; an older answer is ignored | `POST /admin/customers/search` | Summary (heading focused), "No customer found.", error on the field, countdown, or `ErrorNotice` |
| Freeze wallet / Unfreeze wallet | click | summary loaded and not stale; wallet ACTIVE (Freeze) or FROZEN (Unfreeze); not busy; dialog closed | Validates the reason, then opens the modal `ConfirmDialog` | — | Error on the field |
| Yes, freeze / unfreeze the wallet | click | not busy | POST with `{reason}`, then on 200 a re-read | `POST /admin/customers/{customerId}/freeze` or `/unfreeze`, then `GET /admin/customers/{customerId}/wallet` | Focused success notice with the returned status; see §6.11.4 for errors |
| Cancel / Escape (dialog) | click / key | not busy | Closes; focus returns to the opener | — | — |
| Reload details | click | re-read failed (stale) | Reads the summary again | `GET /admin/customers/{customerId}/wallet` | The action form returns on success |
| Close investigation | submit | investigation OPEN; dialog closed | Validates the outcome, then opens `ConfirmDialog` | — | Error on the field |
| Yes, close it | click | not busy | POST `{outcome}` | `POST /admin/investigations/{id}/close` | 200: detail replaced and a focused notice; 409: page alert and reload; 404: "not found" replaces the detail |

```mermaid
sequenceDiagram
    participant O as Compliance officer
    participant UI as TransferDecision
    participant S as Backend
    O->>UI: "Approve, then Yes, approve and send the money"
    UI->>S: "POST /api/v1/admin/transfer-reviews/{transferId}/approve"
    alt 200 COMPLETED
        S-->>UI: "detail"
        UI->>UI: "Transfer approved notice, detail replaced"
    else 200 REJECTED
        S-->>UI: "detail with WALLET_UNAVAILABLE"
        UI->>UI: "Not approved: a wallet is frozen or closed notice"
    else 403
        S-->>UI: "reviewer is a party"
        UI->>UI: "close panel, page alert, no reload"
    else 409 INVALID_TRANSFER_STATE
        S-->>UI: "decided, cancelled, expired or late"
        UI->>UI: "close panel, page alert, reload detail"
    end
```

```mermaid
sequenceDiagram
    actor A as Admin
    participant UI as CustomerWalletPage
    participant S as Backend
    A->>UI: "Search by wallet number 12345678903"
    UI->>S: "POST /api/v1/admin/customers/search (walletNumber)"
    alt 200
        S-->>UI: "masked summary with wallet ACTIVE"
        UI-->>A: "Customer card, Freeze wallet offered"
    else 404
        UI-->>A: "No customer found."
    else 429 with Retry-After
        UI-->>A: "Too many searches, live countdown, Search disabled"
    end
    A->>UI: "Reason, Freeze wallet, then Yes, freeze the wallet"
    UI->>S: "POST /api/v1/admin/customers/{customerId}/freeze (reason)"
    alt 200 status FROZEN
        UI->>S: "GET /api/v1/admin/customers/{customerId}/wallet"
        S-->>UI: "summary with wallet FROZEN"
        UI-->>A: "Freeze completed notice, Unfreeze wallet offered"
    else 400 on reason
        UI-->>A: "Dialog closes, error on Reason"
    else 404
        UI-->>A: "We could not find a wallet for this customer. Search again."
    end
```

```mermaid
sequenceDiagram
    participant O as Compliance officer
    participant UI as InvestigationClose
    participant S as Backend
    O->>UI: "Outcome, Close investigation, then Yes, close it"
    UI->>S: "POST /api/v1/admin/investigations/{investigationId}/close (outcome)"
    alt 200
        S-->>UI: "detail with status CLOSED"
        UI-->>O: "Detail replaced, closed notice focused"
    else 409 INVALID_INVESTIGATION_STATE
        UI-->>O: "Page alert, detail reloaded"
    else 400 on outcome
        UI-->>O: "Dialog closes, error on Outcome"
    else 404
        UI-->>O: "We could not find this investigation."
    end
```

## 8. API-to-UI mapping

| Screen / form | Endpoint | Request fields | Response fields shown | Error codes handled specifically |
| --- | --- | --- | --- | --- |
| Register | `POST /auth/register` | email, phoneNumber, password | none (the page navigates) | VALIDATION_ERROR, 429 |
| Verify / Resend | `POST /auth/verify-otp`; `POST /auth/resend-otp` | otp, purpose, identifier, password; identifier, purpose | — | INVALID_OTP; 429 with Retry-After |
| Sign in | `POST /auth/login` | email, password | accessToken and expiresIn (kept in memory) | 401 (generic text), ACCOUNT_LOCKED (same text) |
| Password reset | `POST /auth/forgot-password`, `/verify-otp`, `/reset-password` | email; otp, identifier; resetToken, newPassword | resetToken (component state) | INVALID_OTP, INVALID_RESET_TOKEN, 401, VALIDATION_ERROR |
| Change password | `POST /auth/change-password` | currentPassword, newPassword | — | 401, VALIDATION_ERROR |
| Session | `POST /auth/refresh`, `POST /auth/logout` | cookie; `X-Requested-With` | accessToken | 401 or 403 means signed out |
| Profile | `GET` / `PUT /customers/me` | dateOfBirth, countryCode | email and phoneNumber (masked), firstName, lastName, dateOfBirth, countryCode | VALIDATION_ERROR (on the field), INVALID_KYC_STATE |
| KYC | `GET /kyc/status`, `GET /kyc/applications/{id}`, `POST /kyc/applications`, `PUT /kyc/applications/{id}`, `POST …/submit` | level, type, documentReference, names | status, level, walletCreated, applicationId; masked reference, names, rejectionReason, timestamps | KYC_ALREADY_ACTIVE, INVALID_KYC_STATE, 404, VALIDATION_ERROR |
| My Wallet and money pages (Overview: `GET /wallet` only) | `GET /wallet`, `GET /wallet/limits` | — | balances, walletNumber, status, tier, createdAt; all nine limit values; today's used, held and remaining amounts and `limitDate` (UI-B15) | WALLET_NOT_FOUND / KYC_REQUIRED |
| Self-freeze | `POST /wallet/freeze` | — | status | WALLET_NOT_FOUND |
| Deposit / withdraw | `POST /wallet/deposits`, `/withdrawals` (Idempotency-Key) | amount, currency, reference (deposit only) | amount, reference, status, ledgerStatus (not `id` or `walletNumber`) | full list in §6.8 |
| Transfer | `GET /wallets/lookup`; `POST /transfers` (Idempotency-Key); `GET /transfers/{id}` | walletNumber; receiverWalletNumber, amount, currency, description | maskedName, maskedWalletNumber; the full Transfer | NOT_FOUND, SELF_TRANSFER, RISK_BLOCKED, WALLET_FROZEN, KYC_REQUIRED, 429, plus the money codes |
| Transfers / detail / cancel | `GET /transfers`, `GET /transfers/{id}`, `POST /transfers/{id}/cancel` | page, size | Transfer fields (never the description) | 404/400 (not found), INVALID_TRANSFER_STATE |
| History | `GET /transactions` | page, size, type (repeated), from, to | reference, type, amount, currency, postedAt, ledgerStatus, movementId (dialog) | `400` on a bad filter: the error notice |
| History detail dialog | `GET /wallet/deposits/{id}`, `GET /wallet/withdrawals/{id}` | movementId | walletNumber, status, note | error notice with Try again in the dialog |
| Overview activity | `GET /transactions/monthly-totals?months=6`; `GET /transactions?page=0&size=5` | months | month, moneyIn, moneyOut (this month and chart); reference, type, amount, currency, postedAt (latest 5) | an alert in the card whose read failed |
| KYC queue / detail / decisions | `GET /admin/kyc/applications`, `GET …/{id}`, `POST …/approve`, `POST …/reject` | status, page, size; reason | §5 S19/S20 (not shown: `createdAt` in the list, `page.totalElements`) | INVALID_KYC_STATE, VALIDATION_ERROR (reason), FORBIDDEN, NOT_FOUND |
| Transfer queue / detail / decisions | `GET /admin/transfer-reviews`, `GET …/{transferId}`, `POST …/approve`, `POST …/reject` | page, size; reason | §5 S21/S22 | INVALID_TRANSFER_STATE, 403, VALIDATION_ERROR (reason), NOT_FOUND |
| Wallet management: search | `POST /admin/customers/search` | email or walletNumber (body, exactly one) | maskedLegalName, maskedEmail, accountStatus, kycStatus, wallet.{maskedWalletNumber, status, tier, createdAt}; `customerId` used only in later paths | 404 (one text), VALIDATION_ERROR (`email`/`walletNumber` on the field), RATE_LIMITED with Retry-After (countdown) |
| Wallet management: freeze / unfreeze | `POST /admin/customers/{customerId}/freeze`, `/unfreeze` | customerId (path, from the search), reason | `status` (result text only) | VALIDATION_ERROR (`reason`), 404, FORBIDDEN (dialog) |
| Wallet management: re-read | `GET /admin/customers/{customerId}/wallet` | customerId (path) | the same summary fields as the search | 404 ("no longer available"), other errors (stale warning and Reload details) |
| Investigations list | `GET /admin/investigations` | status (optional), page, size=20 | openedAt, status, amount and currency, score, closedAt; investigationId (link) | load error with Try again (no specific code) |
| Investigation detail / close | `GET /admin/investigations/{investigationId}`, `POST …/close` | outcome | investigation.{status, openedAt, closedAt, closedBy, outcome, id}; assessment.{score, decision, amount, currency, assessedAt, rules[code, weight]}; transfer.{reference, status, transferId} or "No transfer recorded"; sender.{firstName, lastName, customerId}. Not shown: `assessment.assessmentId`, `assessment.transferId` | 404/400 (one "not found"), INVALID_INVESTIGATION_STATE, VALIDATION_ERROR (`outcome`) |
| Audit log | `GET /admin/audit-logs` | from, to, action, resource, resourceId, actorId, result, page, size=20 | occurredAt, action, result, actorType, actorId, resource, resourceId, correlationId (`id` used as the row key only); `page.totalPages` | VALIDATION_ERROR (server text, no Try again), FORBIDDEN |
| Service status | `GET /actuator/health` | — | status | plain text only, no code (UI-B9, R16) |
| Dashboard: Pending KYC | `GET /admin/kyc/applications` | status=PENDING_REVIEW, page=0, size=1 | `page.totalElements`, `items[0].submittedAt` | error in the card with Try again |
| Dashboard: Held transfers, Next to review | `GET /admin/transfer-reviews` | page=0, size=100 | `page.totalElements`; per item reviewExpiresAt (overdue count), and for the first 5 reference, amount, currency, transferId (link) | error in the card with Try again |
| Dashboard: Open investigations | `GET /admin/investigations` | status=OPEN, page=0, size=1 | `page.totalElements` | error in the card with Try again |
| Dashboard: Administration (ADMIN) | `GET /admin/dashboard` | none | asOf, businessDay, currency; customers, wallets, today (deposits, withdrawals, transfers `{count, amount}`, transfersRejected, transfersExpired, transfersCancelled, riskBlocks), attention, reconciliation (finishedAt, completed, mismatches, mismatchesByCheck) | one error for the section with Try again; FORBIDDEN never reached (ADMIN only) |

**Coverage** (`openapi/openapi.json` at `d7d904a`: **46 operations**, 48 since PR 15; call sites checked by Grep, IMPLEMENTED). The UI calls **43**, 45 since PR 15 (#45a, #45b). Three are never called, and `GET /actuator/health` is the only UI call that is not in `openapi.json` (expected for actuator).

| # | operationId | Method and path (`/api/v1`) | UI call site (api function → screen) |
| --- | --- | --- | --- |
| 1 | listAuditLogs | GET /admin/audit-logs | `listAuditLogs` (`api/auditLogs.ts:119`) → `AuditLogPage.tsx:243` |
| 2 | searchCustomer | POST /admin/customers/search | `searchCustomer` (`api/admin.ts:222`) → `CustomerWalletPage.tsx:188` |
| 3 | freezeCustomerWallet | POST /admin/customers/{customerId}/freeze | `freezeCustomerWallet` (`api/admin.ts:197`) → `CustomerWalletPage.tsx:290` |
| 4 | unfreezeCustomerWallet | POST /admin/customers/{customerId}/unfreeze | `unfreezeCustomerWallet` (`api/admin.ts:247`) → `CustomerWalletPage.tsx:291` |
| 5 | getCustomerWalletSummary | GET /admin/customers/{customerId}/wallet | `getCustomerWalletSummary` (`api/admin.ts:236`) → `CustomerWalletPage.tsx:259` |
| 6 | listInvestigations | GET /admin/investigations | `listInvestigations` (`api/investigations.ts:46`) → `InvestigationsPage.tsx:100` |
| 7 | getInvestigation | GET /admin/investigations/{investigationId} | `getInvestigation` → `InvestigationPage.tsx:61` |
| 8 | closeInvestigation | POST /admin/investigations/{investigationId}/close | `closeInvestigation` → `InvestigationClose.tsx:96` |
| 9 | listKycApplicationsForReview | GET /admin/kyc/applications | `listKycApplications` → `KycQueuePage.tsx:96` |
| 10 | getKycApplicationForReview | GET /admin/kyc/applications/{id} | `getKycApplication` → `KycReviewPage.tsx:60` |
| 11 | approveKycApplication | POST /admin/kyc/applications/{id}/approve | `approveKycApplication` → `KycDecision.tsx:130` |
| 12 | rejectKycApplication | POST /admin/kyc/applications/{id}/reject | `rejectKycApplication` → `KycDecision.tsx:142` |
| 13 | listTransferReviews | GET /admin/transfer-reviews | `listTransferReviews` → `TransferReviewQueuePage.tsx:66` |
| 14 | getTransferReview | GET /admin/transfer-reviews/{transferId} | `getTransferReview` → `TransferReviewPage.tsx:80` |
| 15 | approveTransferReview | POST /admin/transfer-reviews/{transferId}/approve | `approveTransferReview` → `TransferDecision.tsx:145` |
| 16 | rejectTransferReview | POST /admin/transfer-reviews/{transferId}/reject | `rejectTransferReview` → `TransferDecision.tsx:157` |
| 17 | changePassword | POST /auth/change-password | `changePassword` (`api/auth.ts:161`) → Change password |
| 18 | requestPasswordReset | POST /auth/forgot-password | `forgotPassword` (`api/auth.ts:74`) → Password reset |
| 19 | loginUser | POST /auth/login | `login` (`api/auth.ts:86`) → Sign in |
| 20 | logoutUser | POST /auth/logout | `logout` (`api/auth.ts:111`) → Sign out (shell) |
| 21 | refreshAccessToken | POST /auth/refresh | `REFRESH_PATH` (`auth/refresh.ts:16`) → session restore and the 401 retry |
| 22 | registerAccount | POST /auth/register | `register` (`api/auth.ts:52`) → Register |
| 23 | resendOtp | POST /auth/resend-otp | `resendOtp` (`api/auth.ts:69`) → Verify / reset code step |
| 24 | resetPassword | POST /auth/reset-password | `resetPassword` (`api/auth.ts:78`) → Password reset |
| 25 | verifyOtp | POST /auth/verify-otp | `verifyOtp` (`api/auth.ts:60-65`) → Verify, Password reset |
| 26 | getCustomerProfile | GET /customers/me | `getProfile` (`api/customer.ts:13`) → Profile |
| 27 | updateCustomerProfile | PUT /customers/me | `updateProfile` (`api/customer.ts:18`) → Profile |
| 28 | createKycApplication | POST /kyc/applications | `createApplication` (`api/kyc.ts:39`) → KYC |
| 29 | getKycApplication | GET /kyc/applications/{id} | `getApplication` (`api/kyc.ts:58`) → KYC |
| 30 | updateKycApplication | PUT /kyc/applications/{id} | `updateApplication` (`api/kyc.ts:47`) → KYC |
| 31 | submitKycApplication | POST /kyc/applications/{id}/submit | `submitApplication` (`api/kyc.ts:66`) → KYC |
| 32 | getKycStatus | GET /kyc/status | `getKycStatus` (`api/kyc.ts:74`) → KYC, Home |
| 33 | listTransactions | GET /transactions | `listTransactions` (`api/transactions.ts`, filters through `transactionQueryString`) → History, Overview |
| 33a | getMonthlyTransactionTotals | GET /transactions/monthly-totals | `getMonthlyTotals` (`api/transactions.ts`) → Overview |
| 34 | listTransfers | GET /transfers | `listTransfers` (`api/transfers.ts:63`) → Transfers |
| 35 | createTransfer | POST /transfers | `createTransfer` (`api/transfers.ts:49`) → Transfer |
| 36 | getTransfer | GET /transfers/{id} | `getTransfer` (`api/transfers.ts:68`) → Transfer detail and result |
| 37 | cancelTransfer | POST /transfers/{id}/cancel | `cancelTransfer` (`api/transfers.ts:76`) → Transfer result and detail |
| 38 | getTransferStatus | GET /transfers/{id}/status | **Not called.** `getTransfer` returns the status and more |
| 39 | getWallet | GET /wallet | `getWallet` (`api/wallet.ts:42`) → Overview, My Wallet, money pages |
| 40 | getWalletBalance | GET /wallet/balance | **Not called.** `getWallet` returns the balances |
| 41 | createDeposit | POST /wallet/deposits | `deposit` (`api/wallet.ts:68`) → Deposit |
| 42 | freezeWallet | POST /wallet/freeze | `freezeWallet` (`api/wallet.ts:64`) → My Wallet self-freeze |
| 43 | getWalletLimits | GET /wallet/limits | `getLimits` (`api/wallet.ts:47`) → My Wallet, money pages |
| 44 | getWalletStatus | GET /wallet/status | **Not called.** `getWallet` returns the status |
| 45 | createWithdrawal | POST /wallet/withdrawals | `withdraw` (`api/wallet.ts:77`) → Withdrawal |
| 45a | getDeposit | GET /wallet/deposits/{id} | `getMovement` (`api/wallet.ts`) → History detail dialog (PR 15) |
| 45b | getWithdrawal | GET /wallet/withdrawals/{id} | `getMovement` (`api/wallet.ts`) → History detail dialog (PR 15) |
| 46 | lookupWallet | GET /wallets/lookup | `lookupWallet` (`api/wallet.ts:58`) → Transfer recipient step |

Not in `openapi.json`: `GET /actuator/health` → `getGatewayHealth` (`api/health.ts:8`) → `HealthStatus`.

## 9. Validation and error presentation

| Rule | As built |
| --- | --- |
| Where checks run | The browser checks **format only**. Money minimums, limits and balance are always decided by the server; limits are shown on screen but not enforced (D8) |
| Order of messages | Client field errors appear on submit, and focus moves to the first invalid field. Server errors then appear in a focused `ErrorNotice` with a Reference |
| Server field errors | Only one is returned (the first `FieldError`). It is placed on the field in Profile, KYC and the staff forms (customer search, reasons, investigation outcome), and only in the top notice elsewhere. Exception: the audit-log filters show a server 400 in the results area, without Try again (`AuditLogPage.tsx:275-287`) |
| Identical not-found | A 404 and a 400 for a malformed id both show the same "We could not find …" text |
| Never echoed | Only `VALIDATION_ERROR` uses server text. Every other code shows a fixed text; unknown codes show "Something went wrong. Please try again." |
| Limits | Displayed in a table on My Wallet and as a per-operation list on the money pages, together with the Bangkok-day note |

Client and server rules differ in these places (details in [07](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)):
- phone format;
- email `@Email`;
- the country ISO list;
- the KYC name and reference character rules;
- the KYC reason must not contain the document reference;
- the staff-reason length unit (UTF-16 units vs code points).
- the customer-search email: the client checks only for `@`; the server applies `@Email @Size(254)` and rejects control characters, and a 400 counts toward the search limit (D3).

## 10. Responsive behaviour and accessibility

### 10.1 Responsive behaviour

All IMPLEMENTED.
- **Breakpoints:** `sm` (640 px) in pages; `lg` (1024 px) for the shells (B2).
- **Shell:** sidebar from `lg` up; below it a top bar with the brand and an "Open menu" button for the navigation drawer.
- **Navigation:** see §1.4.
- **Detail lists:** one column, becoming two (`[auto_1fr]`) or three (staff) columns from `sm`.
- **Tables:** sit inside `overflow-x-auto` and scroll sideways; they never become cards.
- **Forms:** inputs are `w-full`; button rows wrap.
- **Transfer review parties:** side by side from `sm`.

### 10.2 Accessibility

**In place** (IMPLEMENTED):
- Skip link and landmarks (`header`, `main`; in the shells `aside aria-label="Sidebar"` holding `nav aria-label="Main"`, and the drawer's `nav aria-label="Mobile"` while it is open).
- Per-route `document.title`, and focus moved to the new page on a route change (B2).
- Sections use `aria-labelledby`.
- `role="status"` for loading and success, `role="alert"` (focused) for errors.
- `aria-invalid` and `aria-describedby` on fields; `aria-busy` on busy buttons.
- The activity chart (UI-B6) is `aria-hidden`; its legend names both series and "Show the figures" opens the same numbers as a table.
- Tables have sr-only captions. Chips carry their meaning in text. Money signs ("+"/"−") are written out.
- Escape closes the freeze, cancel and staff panels, and focus returns to the opening button.

**Missing:** none found in the UI-B10 QA pass. `RefreshFailed` became a polite `role="status"`, and KYC submit (a `ConfirmDialog`) and the money confirms close on Escape.

## Recommendations

Every item here is PROPOSED. None replaces an as-built decision without the owner's approval.

| # | Observation (location) | Recommendation | Benefit | Needs backend? |
| --- | --- | --- | --- | --- |
| R1 | **Done in UI-B3:** client check `^\+[0-9]{8,15}$` with the error on the field (`validation.ts` `phoneNumberError`) | — | Saves a round trip | No |
| R2 | **Decided in UI-B4 (B4-Q1): no select.** The country stays a 2-letter input with the browser's country name shown beside it; a shipped list could drift from the server's ISO list | — | Fewer invalid codes | No |
| R3 | **Done in UI-B4 (B4-Q2):** the date of birth and country are read-only while the KYC status is `PENDING_REVIEW` or `APPROVED`. A server lock flag stays a later option | — | No wasted edits | Optional |
| R4 | **Done in UI-B5 (B5-Q2):** a server `VALIDATION_ERROR` naming the amount, the note (`reference`) or the transfer `description` returns to the form step with that field marked, and the key is kept (`MoneyMovementPage.tsx` `ConfirmStep`, `TransferPage.tsx`); the amount refusals (`INVALID_AMOUNT`, `SINGLE_LIMIT_EXCEEDED`) stay in the review-step notice (UI-B11, B11-Q1) | — | Error appears next to its cause | No |
| R5 | **Done in UI-B3:** change password clears the current password only on a 401 | — | Less retyping | No |
| R6 | **Done in UI-B11 (B11-Q2, Q3):** the four staff texts stay 3-row fields but take one line: Enter submits, line breaks become spaces at once, and a "N / 500" counter counts as the server counts each field | — | Input type matches the rule | No |
| R7 | **Done in UI-B12 (B12-Q1):** after a 429 with `Retry-After`, the KYC and transfer approve and reject confirmations, the freeze and unfreeze confirmation, the investigation close confirmation and the audit-log Apply, Refresh and Try again show "Wait N s" and are disabled until it has passed (`useRateLimitWait`); without `Retry-After` the error notice only. The customer search keeps its own countdown | — | No hammering; consistent staff feedback | No |
| R8 | **Done in UI-B12 (B12-Q2):** a 403 on a KYC decision closes the panel and shows a focused header error naming both causes: "You cannot decide your own KYC application, and only a compliance officer can decide applications. Nothing has changed." No reload, no new error code (`KycDecision.tsx` `onRefused`) | — | Accurate wording | No |
| R9 | **Partly done in UI-B9:** the Dashboard shows the pending KYC, held transfer and open investigation totals. The list pages still show no count (KYC, transfer reviews, investigations, audit log) | Show "12 pending" and "N entries" from `page.totalElements` | Visible backlog | No |
| R10 | **Done in UI-B12 (B12-Q3):** the transfer decision comes after Transfer, Risk assessment, Sender, Recipient and Review history; the investigation close form after Investigation details, Risk assessment, Transfer and Sender | — | Decisions based on the evidence | No |
| R11 | **Decided:** the final KYC and transfer rejects use `danger` (UI-B8, B8-Q2); "Yes, close it" stays primary, because it records a review outcome, not a rejection or a money action (UI-B10, B10-Q1) | — | Destructive intent is clear and consistent | No |
| R13 | **Done in UI-B15 (B15-Q1…Q5):** the My Wallet limits table adds "Used today" and "Left today" columns, and the Deposit, Withdrawal and Transfer limits add the same two lines. "Used today" is used + held; on Transfer, when something is held, a line "includes … held for review" follows. "Left today" is the server's remainder. A note names the server's Bangkok day. The figures are read again after a completed movement and when the window regains focus | — | Explains `DAILY_LIMIT_EXCEEDED` before it happens | Yes (done) |
| R16 | **Done in UI-B9 (B9-Q5):** the panel is the "Service status" Card with plain wording and no codes. It stays on the anonymous home, the customer Overview and the staff Dashboard (the owner chose not to limit it to signed-out visitors) | — | Accurate, no technical codes | No |
| R17 | **Done:** the customer tables in UI-B7, the staff tables in UI-B8 to UI-B10, the limits table in UI-B10 (right-aligned, `tabular-nums`) | — | Easier scanning | No |
| R18 | **Done in UI-B6:** the available balance is the dominant element of the Overview (`text-4xl`) and of My Wallet (`text-3xl`) | — | Dashboard hierarchy | No |
| R19 | **Done in UI-B6 for the wallet number** (My Wallet, B6-Q7), in UI-B7 for transfer references, and in UI-B8 for the KYC and transfer review IDs (B8-Q4), and in UI-B10 for the investigation ID, transfer reference and sender's customer ID (B10-Q2), and **in UI-B12 for the audit table's Resource ID and Correlation ID** (B12-Q6; no button when the value is missing) | — | Easier hand-off | No |
| R20 | **Done in UI-B11 (B11-Q4, Q5):** `UnsavedChangesGuard` on the KYC, Profile, money and staff forms; see "Reset button / unsaved-changes warning" | — | No lost input | No |
| R21 | **Done in UI-B12 (B12-Q4):** the KYC confirmations repeat the legal name, verification level and document type; the transfer confirmations the amount, reference and both parties' names (`DecisionFacts`); the freeze and unfreeze dialog the masked name, masked email and masked wallet number | — | Fewer decisions on the wrong record | No |
| R22 | **Done in UI-B13 (B13-Q1):** after `RISK_BLOCKED` the notice says "The transfer was refused.", then "No money left your wallet." and "If you think this is a mistake, contact support and give the reference above.", with "See your transfers" (from UI-B5). A refused transfer's detail shows the money sentence and a hint naming the transfer's reference. Never a reason (MVP-ADR-24) | — | A clear next step | No |
| R23 | **Done in UI-B12:** the risk score shows as "62 / 100" on the transfer review queue and detail and the investigation list and detail (`riskScore.ts`; 0–100 per `InvestigationSummaryResponse.java:15`) | — | Easier to read | No |
| R24 | Two confirm patterns for staff: the KYC and transfer decisions use inline warning-tone `Card`s (`KycDecision.tsx`, `TransferDecision.tsx`); freeze and investigation close use the modal `ConfirmDialog` | Move the decisions onto `ConfirmDialog` (focus trap, inert page) | One consistent pattern for staff | No |
| R25 | **Done in UI-B12 (B12-Q5):** the Action select shows plain labels with the code in brackets, "Wallet frozen (WALLET_FREEZE)", in `<optgroup>`s by area for the role's category (`AUDIT_ACTION_GROUPS`); the code is what is sent | — | Faster filtering | No |
| R26 | **Done in UI-B10 (B10-Q3):** one read at a time; Apply, Refresh, Try again and the pager wait for the read in flight, so a double click sends one audited read | — | Fewer duplicate audit rows; clear feedback | No |
| R27 | **Done in UI-B10 (B10-Q3):** a failed Refresh keeps the rows and shows `RefreshFailed`, like the other lists | — | Consistent; no lost context | No |
| R28 | **Done in UI-B11 (B11-Q6):** the customer search refuses only what `@Email` certainly refuses (`searchEmail.ts`; each case checked against Hibernate Validator 9.1.5) | — | Fewer wasted searches before a lock-out | No |

Removed since 0.1 because they are done: R12 (PR 12: the ADMIN finds a customer and reads the wallet status), R14 and R15 (UI-B2). The other ids are kept stable for [07](07-traceability-and-open-questions.md).

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):
- **Client vs server:** X1–X23 (new in 0.2: X20 customer-search email, X21 check digit, X22 audit-log Apply and Refresh, X23 dual staff roles, which is unreachable).
- **UI gaps:** U1–U18 (new in 0.2: U14 unused toasts, U15 staff 429 countdown, U16 list totals, U17 Wallet management refresh, U18 cross-links).
- **Doc and code-comment discrepancies:** D-16, D-17, D-29 to D-32.
- **UX open questions:** Q-UX1 to Q-UX10, OQ-29 to OQ-32.
