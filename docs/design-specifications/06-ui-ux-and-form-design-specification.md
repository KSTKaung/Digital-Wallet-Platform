# 06 — UI/UX and Form Design Specification

| Field | Value |
| --- | --- |
| Document | 06 — UI/UX and Form Design Specification |
| Version | 0.1 |
| Baseline commit | `27dca4b33c94e3d94926be08c066f3a4f1540789` (`main`) |
| Date | 2026-11-27 |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [07 Traceability](07-traceability-and-open-questions.md) |

This document describes the as-built React SPA in `frontend/`. Paths are relative to `frontend/src/` unless they start with `backend/` or `openapi/`. Endpoint contracts are in [03](03-api-interface-specification.md). Example values are synthetic. Status labels are explained in the [README](README.md#status-labels).

## 1. UX overview

### 1.1 Platform and shell

| Aspect | As built | Status / evidence |
| --- | --- | --- |
| Stack | React 19.3.1, react-router 7.18.5, Vite 8.3.5, Tailwind CSS 4.3.3, TypeScript 6.0.3. No state or query library | IMPLEMENTED `frontend/package.json`; doc 08 §4D D2 |
| Router | `createBrowserRouter(routes)`; one route table | IMPLEMENTED `App.tsx:4`, `routes/router.tsx:34` |
| Hosting | nginx serves the SPA and proxies `/api/` and `/actuator/health` from the same origin | IMPLEMENTED `frontend/nginx.conf:37,73,78-79` |
| CSP | `style-src 'self'`; no inline `style=` anywhere in `src` | IMPLEMENTED `nginx.conf:33` |
| Page title | "{route title} · Digital Wallet" per route, from `handle.title` in the route table; the title follows the page heading ("Home", "Change password") until a later batch renames the page | IMPLEMENTED `routes/RouteFocus.tsx`, `routes/router.tsx` (B2; closes U1) |
| Shell | Skip link → a frame chosen by the session (B2, 2026-12-14): public header (brand, "Demo — simulated money" badge, Sign in and Register when signed out); customer shell or admin shell (navy sidebar from `lg`, sticky top bar with the menu button below `lg`, demo badge and profile menu) → `<main id="main-content" tabIndex=-1>`. No footer, no breadcrumbs | IMPLEMENTED `routes/RootLayout.tsx`, `shell/` |
| Render error | `RouteErrorPage` replaces the whole layout: "Something went wrong" with a full-reload link | IMPLEMENTED `pages/RouteErrorPage.tsx:5-23` |

### 1.2 Roles in the UI

| Role | UI test | Evidence |
| --- | --- | --- |
| `CUSTOMER` | `hasRole('CUSTOMER')` | `auth/roles.ts:10` |
| `COMPLIANCE_OFFICER` | `COMPLIANCE_ROLES` | `pages/admin/staffNav.ts:15` |
| `ADMIN` | `ADMIN_ROLES` | `staffNav.ts:18` |
| Staff (derived) | Has a staff role **and no** `CUSTOMER` role | `auth/roles.ts:13-15` |
| Anonymous | `status === 'signedOut'` | `auth/authContext.ts:6` |

Roles are decoded from the JWT `roles` claim for display only; only the three known names are kept (`auth/tokenStore.ts:65-91`). The server enforces access on every call ([05 §5.6.3](05-error-handling-and-security-constraints.md#563-path-authorisation-rules)). Status: IMPLEMENTED.

### 1.3 Routes and guards

`RequireAuth` and `RequireRole` are UI guards only:
- While the session is being restored, both show "Checking your session…".
- A signed-out user goes to `/login`, keeping `from` or a session-end notice.
- `RequireRole` shows **"Not available / This page is not available for your account."** for a wrong role. It does not redirect.

Evidence: `auth/RequireAuth.tsx:21-38`, `auth/RequireRole.tsx:11-32`. Status: IMPLEMENTED.

| Route | Element | Guard |
| --- | --- | --- |
| `/` | `HomePage` (content depends on role) | none |
| `/register`, `/verify`, `/login` | auth pages | none (the Login page says "You are signed in" when already signed in) |
| `/forgot-password`, `/reset-password` | `PasswordResetPage start="request"` / `start="code"` | none |
| `/settings/password` | `ChangePasswordPage` | `RequireAuth` (any role) |
| `/profile`, `/kyc`, `/deposit`, `/withdraw`, `/transfer`, `/transfers`, `/transfers/:id`, `/transactions` | customer pages | `RequireRole [CUSTOMER]` |
| `/admin` | `AdminHome`: redirects to the role's first staff screen | `RequireRole [COMPLIANCE_OFFICER, ADMIN]` |
| `/admin/kyc`, `/admin/kyc/:id`, `/admin/transfer-reviews`, `/admin/transfer-reviews/:transferId` | compliance pages | staff guard plus `[COMPLIANCE_OFFICER]` |
| `/admin/customers` | `CustomerWalletPage` ("Wallet freeze") | staff guard plus `[ADMIN]` |
| `/admin/*`, `*` | `NotFoundPage` | staff guard / none |

Evidence: `routes/router.tsx:34-91`. Status: IMPLEMENTED.

**Where the user lands after sign-in** (`auth/redirect.ts:16-54`):
- The `from` path is used only if `safeRedirectPath` accepts it: one leading `/`, no backslash, no control or space characters, not an auth page, at most 2048 characters.
- Staff go to `/admin`, unless `from` is an `/admin…` page or `/settings/password`.
- Customers never land on `/admin…`; their default is `/`.

### 1.4 Main navigation per role

Updated 2026-12-14 (UI-B2, doc 08 §4H.4). The frame is chosen by the session in `RootLayout`, not by the URL: a customer gets the customer shell, a staff user the admin shell ("Staff console"), anyone else the public header. In the shells, `<nav aria-label="Main">` is the sidebar (from `lg`, 1024 px), grouped in sections with icons; below `lg` the same items open from the top bar's "Open menu" button in a drawer (a `Dialog` titled "Menu" with a nav labelled "Mobile"), which closes on Escape, on Close and on choosing an item. The active item has `aria-current="page"`. Items are listed only for screens that exist (`shell/navModel.ts`, `pages/admin/staffNav.ts`). Status: IMPLEMENTED.

| State / role | Items |
| --- | --- |
| Restoring | Brand and demo badge only (avoids flicker) |
| Signed out | Sign in · Register |
| `CUSTOMER` | Overview · Deposit · Withdrawal · Transfer; *Activity:* Transactions · Transfers; *Account:* Profile · Verification · Security |
| `COMPLIANCE_OFFICER` | *Reviews:* KYC reviews · Transfer reviews; *Account:* Account settings |
| `ADMIN` | *Wallets:* Wallet management; *Account:* Account settings |

- The profile menu (top bar) is a disclosure button showing the role label (Customer, Compliance officer, Administrator), with Security or Account settings and Sign out. It closes on Escape, an outside click, Tab out and navigation. No email or name is shown (B2-2).
- Sign out is a `<button>`. It shows "Signing out…" and is disabled while it runs, and a ref guard blocks a double click.
- Deposit, Withdrawal and Transfer stay in the nav even when the customer has no wallet or a frozen one; the target page explains what is wrong.
- The ADMIN item is "Wallet management" (doc 08 §4H U7). Since PR 12 the page has that heading and finds the customer by email or wallet number before a freeze or unfreeze (MVP-ADR-29).
- A user holding CUSTOMER and a staff role gets the customer shell (`isStaff` is false when CUSTOMER is present).
- Every route has a title (`handle.title`): the tab shows "{title} · Digital Wallet". After a path change (not a query-only change) focus moves to the page's `h1`, or `<main>` when no heading has rendered yet, unless the page already moved focus inside `<main>` (`routes/RouteFocus.tsx`). The first load does not move focus, but a redirect during it does (for example `/admin` → the first staff screen, or a guarded page → `/login`): the user lands on the heading of the page they are sent to.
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
  D -->|"200"| E["/ Home: Complete KYC to continue"]
  E --> F["/profile: save date of birth and country"]
  F --> G["/kyc: Apply, Save draft (DRAFT)"]
  G --> H["Edit draft or Submit for review"]
  H -->|"Yes, submit"| I["Waiting for review (PENDING_REVIEW)"]
  I -->|"Refresh status or window focus"| J{"Decision"}
  J -->|"APPROVED"| K["Approved: Go to your wallet"]
  J -->|"REJECTED"| L["Not approved: reason shown, Apply again"]
  L --> G
  K --> M["/ Home: wallet with balance and limits"]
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
  F -->|"yes"| G["/admin, then first staff screen"]
  F -->|"no"| H["from if safe, else /"]
  C -->|"Sign out"| I["POST /auth/logout (refresh first if token is stale)"]
  I -->|"confirmed"| J["/login"]
  I -->|"not confirmed"| K["/login with Sign-out could not be confirmed alert"]
  C -->|"second 401 or refused refresh"| L["/login: Your session has ended"]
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

### J6 Customer self-freeze, and the ADMIN freeze dead end

```mermaid
flowchart TD
  A["Dashboard: Freeze wallet"] --> B["Inline confirm: Freeze your wallet?"]
  B -->|"Yes, freeze my wallet"| C["POST /wallet/freeze, 200 FROZEN"]
  C --> D["Money actions replaced by frozen explanation: contact support"]
  D --> E["ADMIN /admin/customers: types the customer UUID and a reason"]
  E -->|"Freeze or Unfreeze, then confirm"| F["Result: status FROZEN or ACTIVE"]
  E -->|"404"| G["Could not find a wallet for this customer ID"]
```

Dead end: the ADMIN has no screen that shows a customer's ID or the wallet's current status (GAP, needs backend).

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

## 3. Screen inventory

| # | Screen | Route | Role | Guard | Purpose | Status |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Home (anonymous) | `/` | anonymous | none | Landing page and platform status | IMPLEMENTED |
| S02 | Wallet dashboard | `/` | CUSTOMER | none (content by role) | Balance, status, limits, entry points, self-freeze | IMPLEMENTED |
| S03 | Staff home | `/` | staff | none | Links to the role's staff screens | IMPLEMENTED |
| S04 | Create an account | `/register` | anonymous | none | Registration | IMPLEMENTED |
| S05 | Verify your account | `/verify` | anonymous | none | OTP verification and resend | IMPLEMENTED |
| S06 | Sign in | `/login` | anonymous | none | Sign in, session notices | IMPLEMENTED |
| S07 | Reset your password | `/forgot-password` | anonymous | none | Three steps: request, code, new password | IMPLEMENTED |
| S08 | Enter your code | `/reset-password` | anonymous | none | The same flow, starting at the code step | IMPLEMENTED |
| S09 | Change password | `/settings/password` | any signed-in | RequireAuth | Change password; ends all sessions | IMPLEMENTED |
| S10 | Profile | `/profile` | CUSTOMER | RequireRole | Masked contact details; date of birth and country | IMPLEMENTED |
| S11 | KYC verification | `/kyc` | CUSTOMER | RequireRole | Apply, edit the draft, submit, see status | IMPLEMENTED |
| S12 | Deposit | `/deposit` | CUSTOMER | RequireRole | Simulated deposit | IMPLEMENTED |
| S13 | Withdraw | `/withdraw` | CUSTOMER | RequireRole | Simulated withdrawal | IMPLEMENTED |
| S14 | Transfer | `/transfer` | CUSTOMER | RequireRole | Lookup, amount, confirm, result, cancel | IMPLEMENTED |
| S15 | Transfers | `/transfers` | CUSTOMER | RequireRole | Paged list of transfers | IMPLEMENTED |
| S16 | Transfer details | `/transfers/:id` | CUSTOMER | RequireRole | One transfer; cancel while held | IMPLEMENTED |
| S17 | History | `/transactions` | CUSTOMER | RequireRole | Paged ledger history | IMPLEMENTED |
| S18 | Admin landing | `/admin` | staff | staff guard | Redirect to the first allowed screen | IMPLEMENTED |
| S19 | KYC reviews | `/admin/kyc` | COMPLIANCE_OFFICER | staff + compliance | Review queue by status | IMPLEMENTED |
| S20 | KYC application | `/admin/kyc/:id` | COMPLIANCE_OFFICER | staff + compliance | Detail, approve, reject | IMPLEMENTED |
| S21 | Transfer reviews | `/admin/transfer-reviews` | COMPLIANCE_OFFICER | staff + compliance | Queue of held transfers | IMPLEMENTED |
| S22 | Transfer review | `/admin/transfer-reviews/:transferId` | COMPLIANCE_OFFICER | staff + compliance | Detail, risk, parties, history, approve, reject | IMPLEMENTED |
| S23 | Wallet freeze | `/admin/customers` | ADMIN | staff + admin | Freeze or unfreeze a wallet by customer ID | IMPLEMENTED |
| S24 | Page not found | `*`, `/admin/*` | any | none / staff | Unknown path | IMPLEMENTED |
| S25 | Not available | any role-guarded route | wrong role | RequireRole | Role refusal | IMPLEMENTED |
| S26 | Checking your session | any guarded route | any | RequireAuth | Shown while the session is restored | IMPLEMENTED |
| S27 | Something went wrong | any (`errorElement`) | any | none | Render failure | IMPLEMENTED |

## 4. Design system (as built)

### 4.1 Tokens

**Updated 2026-12-14 (UI modernization B1, doc 08 §4H):**
- `frontend/src/index.css` defines the design tokens in Tailwind 4's `@theme`. The theme is **light only** (U1): `color-scheme: light`, and the `dark:` variant is redefined to apply only under a `.dark` class that no element gets. The `dark:` classes still in page files are dead and are removed screen by screen (B3–B8).
- The font is **Inter**, self-hosted from `frontend/public/fonts/InterVariable.woff2` under the SIL OFL (U2), with the system stack as a fallback.
- `src/styles/tokens.test.ts` checks the WCAG contrast of the text pairs (at least 4.5:1) and of the input border (at least 3:1).
- Status: IMPLEMENTED.

| Token | Value | Use |
| --- | --- | --- |
| `navy-900` (`-950`, `-800`, `-700`) | `#101c36` | Shell, dark surfaces, dialog backdrop |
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
| Brand | `text-2xl font-semibold` |
| h1 | `text-xl font-semibold` |
| h2 | `text-lg font-medium` (pages not yet redesigned); `text-lg font-semibold` in `Dialog` and `CardHeader` |
| Body | `text-base` |
| Labels, hints, tables, buttons | `text-sm` |
| Inputs | `text-base` (prevents iOS zoom) |
| Available balance | `text-lg font-semibold` |
| Codes and IDs | `font-mono`, staff screens only |

**Spacing:**
- Forms use `space-y-4`; step pages use `space-y-5`.
- Padding: panels `p-4`, notices `p-3`, buttons `px-4 py-2`, inputs `px-3 py-2`.
- Gap between buttons: `gap-2`.

**Widths:**

| Width | Used by |
| --- | --- |
| `max-w-5xl` | Shell and list pages |
| `max-w-3xl` | Transfer review detail |
| `max-w-2xl` | KYC (customer), KYC review detail, Wallet freeze |
| `max-w-xl` | Deposit, Withdraw, Transfer, Transfer details |
| `max-w-md` | Auth pages and Profile |
| `max-w-xs` | KYC queue filter |

**Breakpoints:** only `sm` (640 px). There are no `md:`, `lg:` or `xl:` classes.

**Radius:** `rounded` on nav links and links, `rounded-md` on buttons, inputs and notices, `rounded-lg` on panels not yet redesigned, `rounded-card` on `Card` and `Dialog`, `rounded-full` on chips.

**Shadows:** `shadow-xs` on inputs, `shadow-card` on `Card` and toasts, `shadow-xl` on dialogs. Panels not yet redesigned have no shadow.

### 4.2 Shared components

| Component | Variants / API | Accessibility | Evidence |
| --- | --- | --- | --- |
| `Button`, `ButtonLink`, `buttonClasses` | variants primary, secondary, ghost, danger; sizes `sm`, `md`; `fullWidth`; `busy`, `busyText` | focus-visible ring; disabled and `aria-busy` while busy | `components/Button.tsx` |
| Primary, secondary and link styles | Legacy class constants, now built from `buttonClasses` | focus-visible ring | `components/SubmitButton.tsx` |
| `SubmitButton` | `busy`, `busyText`; built on `Button` | disabled and `aria-busy` while busy | `SubmitButton.tsx` |
| `Field` | label, required marker, hint, control, error with icon | the `*` marker sits beside the `<label>` and is `aria-hidden`, so the accessible name is exactly the label; the control carries `required`. Known gap until each form is redesigned (B3–B8): no form yet shows a "* Required field" legend for sighted users (WCAG 3.3.2) | `components/Field.tsx`, `fieldIds.ts` |
| `TextField` | `type` text, email, tel, password or date; `hint`, `error`, `maxLength`, `max`, `readOnly`, `inputMode`; built on `Field` | label, hint and error linked via `aria-describedby`; `aria-invalid` | `components/TextField.tsx` |
| `PasswordField` | Show/Hide toggle | toggle has `aria-label` and `aria-controls` | `components/PasswordField.tsx` |
| `SelectField`, `TextAreaField` | native `<select>`; `<textarea>` with `rows` defaulting to 3; built on `Field` | same as TextField | `SelectField.tsx`, `TextAreaField.tsx` |
| `StatusChip` | tones success, warning, danger, info, neutral | meaning carried by text; border as a non-colour cue | `StatusChip.tsx` |
| `Notice` | tones info, success, warning, danger; optional title and icon | `role="alert"` for danger, `role="status"` otherwise | `components/Notice.tsx` |
| `Card`, `CardHeader` | `as` section, div or article; `padding="none"`; header with title, description, actions and heading level | real heading element | `components/Card.tsx` |
| `Skeleton`, `LoadingSkeleton` | grey blocks; a labelled loading region | blocks `aria-hidden`; `role="status"` with a visually hidden "Loading…" | `components/Skeleton.tsx` |
| `EmptyState` | icon, title, description, action | — | `components/EmptyState.tsx` |
| Icons | 25 original line icons | `aria-hidden` unless titled (then `role="img"`) | `components/icons.tsx` |
| `Dialog`, `ConfirmDialog` | native `<dialog>`; title, description, footer; `dismissible`; confirm tone primary or danger, `busy`, `error` | modal, focus moves in and returns to the opener; Escape closes unless busy; errors inside as `role="alert"` | `components/Dialog.tsx`, `ConfirmDialog.tsx` |
| `ToastProvider`, `useToast` | tones info, success, warning, danger; at most 3; auto-dismiss after 5 s | polite `role="status"` region; "Dismiss notification" button. Never used for a money result or as the only error feedback (U8) | `components/Toast.tsx`, mounted in `App.tsx` |
| Domain chips | `WalletStatusChip`, `LedgerStatusChip`, `TransferStatusChip`, `TransferLedger`. An unknown value is shown as sent | sr-only "Not posted" | `pages/wallet/WalletChips.tsx`, `pages/transfer/TransferParts.tsx:14-46` |
| `ErrorNotice` / `LoadErrorNotice` | message plus "Reference: {correlationId}"; optional actions | `role="alert"`, receives focus | `components/ErrorNotice.tsx` (built on `Notice`) |
| `InfoNotice`, `RefreshFailed`, `KycRequiredNotice` | status text; inline refresh error; "Complete KYC to continue." with "Go to KYC" | `role="status"` (RefreshFailed has none) | `ErrorNotice.tsx`, `RefreshFailed.tsx`, `KycRequiredNotice.tsx` |
| `Pager` | Previous / "Page N of M" / Next; hidden when there is one page | `<nav aria-label>` | `components/Pager.tsx:7-45` |
| `BangkokTime`, `formatMoney` | "19 Nov 2026, 17:30 (Bangkok time)"; "1,500.00 THB", formatted from the decimal text and never rounded | `<time dateTime>`; signs written as text | `BangkokTime.tsx`, `format/money.ts:45-72` |
| `HealthStatus` | "Platform status" panel | `aria-live="polite"` | `HealthStatus.tsx:10-68` |
| Hooks | `useSubmitGuard`, `useFocusFirstInvalid`, `useFocusOn`, `useCountdown`; `useLoad`, `useRefetchOnFocus`, `usePageParam` | — | `components/formHooks.ts`, `dataHooks.ts` |

**Patterns** (all IMPLEMENTED):

| Pattern | As built |
| --- | --- |
| Load state | `loading`, then `error` (with "Try again") or `loaded`. If a refresh fails, the old data stays on screen with a red line |
| Refresh | A Refresh button plus refetch when the window regains focus. Nothing polls (D7) |
| Page number | `?page=N` in the URL: 1-based in the UI, 0-based in the API, size 20 |
| Inline confirm panel | An amber section. Its heading takes focus; it has a "Yes, …" primary and a Cancel. Escape closes most of them (not KYC submit or the money confirms) |
| Step flow on one route | form → confirm → result, held in component state |
| Retry-After countdown | The button shows "Wait N s" on money confirm, recipient lookup and resend code |
| Unknown values | Every label map falls back to the raw code |

**Not present:**
- modal dialog (`role="dialog"`) and a shared `ConfirmDialog` component (Discrepancy X1);
- toast, date picker (the native `type="date"` is used), checkbox or radio, tabs, breadcrumbs, tooltip;
- spinner or skeleton (loading is text), icons, search input, copy-to-clipboard;
- mobile menu, theme toggle, danger button variant;
- a visible required-field marker. Only optional fields are marked "(optional)", and there are no placeholders.

## 5. Page specifications

All pages share the shell from §1.1.

| Screen | Layout | Data displayed (response field) | APIs | States |
| --- | --- | --- | --- | --- |
| S01 Home (anonymous) | h1 "Home", then Platform status | `status` from health: "Gateway is up", "Gateway returned {code} ({errorCode})" or "Gateway is unreachable" | `GET /actuator/health` | checking / ok / bad |
| S02 Wallet dashboard | h1 "Home". **Wallet** panel (with Refresh), **Limits** panel, Platform status | Available balance (`availableBalance`, `currency`), Reserved (`reservedBalance`), Wallet number (`walletNumber`), Status chip (`status`), Tier (`tier`), Created (`createdAt`). Limits table: Minimum, Per transaction and Per day for Deposit, Withdrawal and Transfer (`min*`, `single*`, `daily*`) | `GET /wallet`, then `GET /wallet/limits`; `POST /wallet/freeze` | Loading "Loading your wallet…". No wallet: KycRequiredNotice. Error: "Try again". Limits error: wallet still shown. Not active: amber explanation replaces the actions. Freeze done: "Your wallet is now frozen." |
| S03 Staff home | h1, "Staff area" list, Platform status | links | health | — |
| S04 Register | `AuthPage` (`max-w-md`) | — | `POST /auth/register` | "Creating account…"; errors in the top notice |
| S05 Verify | `AuthPage`; resend block; "Register again" | email in the intro, if handed over | `POST /auth/verify-otp`, `POST /auth/resend-otp` | done: "Account verified" with a Sign in link |
| S06 Sign in | `AuthPage`; router-state notices above the form | — | `POST /auth/login` | every 401: `LOGIN_FAILED_MESSAGE` |
| S07/S08 Reset | `AuthPage`; title changes per step | — | forgot-password, verify-otp, reset-password, resend-otp | expired: "Start again" |
| S09 Change password | `AuthPage`; text "signs you out everywhere" | — | `POST /auth/change-password` | success: back to /login with a notice |
| S10 Profile | `AuthPage`; detail card, then the form | Email and Mobile number (masked), Legal name (`firstName lastName`, or "Not set yet…"), Date of birth, Country ("Thailand (TH)") | `GET`/`PUT /customers/me` | "Loading your profile…"; "Profile saved."; 409 lock text. **No Refresh button and no refetch on focus** |
| S11 KYC | `max-w-2xl`; "Current status" panel (Status, Verification level, Wallet created) plus a body per status: NONE → Apply; DRAFT → draft with Edit/Submit; PENDING_REVIEW → waiting; APPROVED → "Go to your wallet"; REJECTED → reason and "Apply again" | `GET /kyc/status` (`status`, `verificationLevel`, `walletCreated`, `applicationId`); `GET /kyc/applications/{id}` (level, type, masked `documentReference`, names, `createdAt`, `submittedAt`, `decidedAt`, `rejectionReason`) | status, detail, create, update, submit | conflicts: notice and reload |
| S12/S13 Deposit / Withdraw | `max-w-xl`; "Your wallet" panel (balance plus operation limits); then form → confirm → result | Result: Amount (`amount`), Reference (`reference`), Status (`status`), Ledger chip (`ledgerStatus`). `id` and `walletNumber` are not shown | `GET /wallet`, `GET /wallet/limits`, `POST /wallet/deposits` or `/withdrawals` | not active: amber box instead of the form; unknown outcome: history link |
| S14 Transfer | `max-w-xl`; steps recipient → details → confirm → result | Recipient (`maskedName`, `maskedWalletNumber`); result `TransferSummary` (Status, Reason, Direction, To, Amount, Reference, Created, Review deadline, Ledger) | lookup, `POST /transfers`, `GET /transfers/{id}`, cancel | held: amber with deadline; blocked: "The transfer was refused." |
| S15 Transfers | full width; table and Pager | Created, Direction, Other party (masked), Amount (signed), Status chip with category, Ledger, Details link | `GET /transfers?page&size` | empty: "No transfers yet." |
| S16 Transfer details | `max-w-xl` | `TransferSummary` and held note | `GET /transfers/{id}`, cancel | 404/400: "We could not find this transfer." |
| S17 History | full width | Posted (`postedAt`), Type, In or out, Amount (signed), Reference, Ledger | `GET /transactions?page&size` | empty: "No transactions yet." |
| S18 Admin landing | `<Navigate replace>` | — | — | — |
| S19 KYC reviews | full width; Status select (`max-w-xs`), table, Pager | Submitted, Name (`maskedName`, Customer ID), Level, Document (type plus masked reference, mono), Status chip, Decided, Review/Details | `GET /admin/kyc/applications` | per-status empty messages |
| S20 KYC application | `max-w-2xl`; status chip, detail rows, decision block | Legal name, DOB and Country (at submission), level, type, masked reference, Submitted, Decided, Rejection reason, Reviewer ID, Customer ID, Application ID, Created, Last updated | detail, approve, reject | 409 stale: reload |
| S21 Transfer reviews | full width; two notes, table, Pager | Reference (mono), Amount (right-aligned), Held, Review deadline with "Overdue" chip (client clock), Score | `GET /admin/transfer-reviews` | empty: "No transfers are waiting for review." |
| S22 Transfer review | `max-w-3xl`. Order: Transfer, **decision buttons**, Risk, Sender/Recipient, History | Transfer fields; `risk.score`, `decision`, `assessedAt`, rules (code, weight); parties (full name, masked number, customer ID); history entries | detail, approve, reject | success message depends on the returned status |
| S23 Wallet freeze | `max-w-2xl`; intro, "cannot show the current status" note, form or confirm panel | only the `status` returned by the action | freeze / unfreeze | 404 back on the form |
| S24–S27 | system texts | — | — | — |

Evidence: the page files named in §3, together with 3a (`WalletDashboard.tsx:29-277`, `KycPage.tsx:27-654`, `MoneyMovementPage.tsx:39-485`, `TransferPage.tsx:79-685`, `KycReviewPage.tsx:32-203`, `TransferReviewPage.tsx:42-400`, `CustomerWalletPage.tsx:74-292`). Status: IMPLEMENTED.

## 6. Form specifications

### 6.0 Conventions shared by every form (IMPLEMENTED)

| Topic | As built | Evidence |
| --- | --- | --- |
| Native validation | Every `<form>` has `noValidate`; `required` is set for assistive technology only | e.g. `pages/auth/RegisterPage.tsx:74` |
| When checks run | On submit only. There is no validation on blur or while typing. A field error stays until the next submit | Grep for `onBlur` finds no matches |
| Focus | Moves to the first `[aria-invalid="true"]` field | `components/formHooks.ts:33-43` |
| Required marker | None is shown. Optional fields say "(optional)". There are no placeholders anywhere; examples are given in hint text | Grep for `placeholder=` finds no matches |
| Request error | `ErrorNotice` (`role="alert"`, receives focus) shows the message plus "Reference: {correlationId}" | `ErrorNotice.tsx:11-30` |
| Error text | `describeError` uses a fixed text per error code. The server's own text is shown only for `VALIDATION_ERROR`, rewritten as "{Label} {detail}." Network failure: "The service cannot be reached. Check your connection and try again." 429 or 503 adds "Please wait N seconds and try again." | `api/errorMessages.ts:32-71, 133-140, 200-209` |
| Server error placed on a field | `validationErrorField` reads the `field:` prefix. **Only Profile, the KYC form and the staff forms** put the error on the field; the auth and money forms show it only in the top notice | `errorMessages.ts:158-163` |
| Server error shape | The server returns only the **first** field error, as `"field: message"` | `backend/.../GlobalExceptionHandler.java:70-78` |
| Duplicate submit | `useSubmitGuard` (a ref guard) plus a disabled, `aria-busy` submit button | `formHooks.ts:7-26` |
| Reset button / unsaved-changes warning | Neither exists. Leaving a page drops its state, including any held Idempotency-Key | Grep finds no matches |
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
| email | Email | TextField email | string | Yes | none | "" | Yes | No | Client: not blank and contains `@`. Server: `@NotBlank @Email @Size(254)`, no Cc/Cs | 254 | Always | — | "Enter your email address." / "Enter an email address like name@example.com." | `email` (trimmed) | PII |
| phoneNumber | Mobile number | TextField tel | string | Yes | none | "" | Yes | No | Client: **not blank only**. Server: `\+[0-9]{8,15}` | 8–15 digits | Always | "International format with country code, for example +66812345678." | "Enter your mobile number." / server: "Mobile number is not in the expected format." | `phoneNumber` (trimmed) | PII |
| password | Password | PasswordField new-password | string | Yes | none | "" | Yes | No | Both client and server: 12–128 code points after NFC. Server also rejects Cs | 12/128 | Always | "12 to 128 characters." | "Enter a password." / "Password must be 12 to 128 characters." | `password` | Secret |
| confirmPassword | Confirm password | PasswordField | string | Yes | none | "" | Yes | No | Client only: must equal the password | — | Always | — | "Enter the password again." / "The passwords do not match." | not sent | Secret |

**Actions:**
- Primary: "Create account" ("Creating account…").
- Links: Sign in; "enter a verification code".

**Errors:** every server error is shown in the top notice. Values are kept.

### 6.2 Verify account (`/verify` → `POST /api/v1/auth/verify-otp`, purpose `REGISTRATION`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email | string | Yes | none | Hand-off email or "" | Yes | No | Client: contains `@`. Server `identifier`: `@Size(254)`, no `@Email` | 254 | **Hidden** when the user arrives from /register | — | As in §6.1 | `identifier` | PII |
| password | Password | PasswordField current-password | string | Yes (client) | none | Hand-off password or "" | Yes | No | Server: optional. Missing or wrong gives `INVALID_OTP` | — | Hidden when the user arrives from /register | "The password you chose when you registered." | "Enter your password." | `password` | Secret |
| otp | Verification code | TextField numeric, `one-time-code` | string | Yes | none | "" | Yes | No | Client: `^[0-9]{6}$`. Server: `@NotBlank @Size(64)`, any shape | 6 | Always | "The 6-digit code from our email. A code expires 5 minutes after it is sent." | "Enter the 6-digit code." / "The code is 6 digits." / `INVALID_OTP`: "The code is wrong or has expired. Check the latest email we sent, or request a new code." | `otp` | OTP |

**Actions:**
- "Verify" ("Verifying…").
- On success the page shows "Account verified" (focused) with a Sign in link.
- The user is **not** signed in.

**Resend code** (`POST /auth/resend-otp`; always 202):
- Starts a client-side 60 s countdown. A 429 restarts it from `Retry-After`.
- Success notice: "If this email is waiting for a code, we have sent a new one. A new code replaces the old one and expires after 5 minutes."
- A blank email triggers the email field's own error.

The same component is used on the reset-password code step.

### 6.3 Sign in (`/login` → `POST /api/v1/auth/login`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email | string | Yes | none | "" | Yes | No | Client: contains `@`. Server: `@NotBlank @Size(254)`, **no `@Email`** | 254 | Always | — | As in §6.1 | `email` | PII |
| password | Password | PasswordField current-password | string | Yes | none | "" | Yes | No | Client: not blank. Server: `@NotNull` | — | Always | — | "Enter your password." | `password` | Secret |

**Notices shown on this page** (taken from router state):
- `sessionEnded`, `passwordChanged`, `passwordReset`: info notices.
- `logoutUnconfirmed`: an alert.

**Behaviour:**
- Every 401 shows "Email or password is incorrect, or the account is temporarily locked. Check your details or try again later."
- The password is cleared after any attempt.
- On success the user goes to `afterLoginPath`.

### 6.4 Password reset (`/forgot-password`, `/reset-password`): one form, three steps

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| email | Email | TextField email | string | Yes | none | "" | Yes | No | Client: contains `@`. Server (forgot-password): `@Email @Size(254)` | 254 | `request` and `code` steps | — | As in §6.1 | `email` / `identifier` | PII |
| otp | Verification code | TextField numeric | string | Yes | none | "" | Yes | No | As in §6.2 | 6 | `code` step | OTP hint | As in §6.2 | `otp` | OTP |
| newPassword | New password | PasswordField new-password | string | Yes | none | "" | Yes | No | Client: 12–128. Server: 12–128 and not one of the last `history-depth` (5) passwords | 12/128 | `password` step | "12 to 128 characters. It cannot be one of your last 5 passwords." | Client messages / server: "New password must not repeat a recent password." | `newPassword` | Secret |
| confirmPassword | Confirm new password | PasswordField | string | Yes | none | "" | Yes | No | Client match | — | `password` step | — | As in §6.1 | not sent | Secret |
| resetToken | — | component state | string | — | — | from verify-otp | No | — | Server: `@NotBlank @Size(128)`; valid for 15 min | 128 | never rendered | — | — | `resetToken` | Secret |

**Buttons:** "Send code" → "Continue" → "Set new password" ("Please wait…" / "Saving…"). The step heading takes focus on each step.

**Expired token:** `INVALID_RESET_TOKEN` or a 401 shows "This password reset has expired or was already used. Start again to get a new code." The submit button is hidden and a [Start again] button appears.

**Password refused:** a policy refusal stays on the `password` step and the token is kept. It remains usable on the server (03 §4.1.5).

**Success:** the user goes to `/login` with the "Password reset" notice.

### 6.5 Change password (`/settings/password` → `POST /api/v1/auth/change-password`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| currentPassword | Current password | PasswordField current-password | string | Yes | none | "" (**cleared after any server error**) | Yes | No | Client: not blank. Server: a wrong value gives 401 | — | Always | — | "Enter your current password." / 401: "Current password is incorrect." | `currentPassword` | Secret |
| newPassword | New password | PasswordField new-password | string | Yes | none | "" | Yes | No | As in §6.4 | 12/128 | Always | As in §6.4 | As in §6.4 (server errors appear in the top notice) | `newPassword` | Secret |
| confirmPassword | Confirm new password | PasswordField | string | Yes | none | "" | Yes | No | Client match | — | Always | — | As in §6.1 | not sent | Secret |

**Before submit:** a stale access token is refreshed first, and a 401 triggers no automatic retry.

**Actions:** "Change password" ("Changing password…"). The page also says "Changing your password signs you out everywhere, including this browser."

**Success:** the session ends and the user goes to `/login` with "Password changed. Sign in again." Staff use the same form.

### 6.6 Profile: date of birth and country (`/profile` → `PUT /api/v1/customers/me`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dateOfBirth | Date of birth | TextField `type=date`, `bday` | date | Yes | none | from the profile, or "" | Yes (**the UI never locks it**) | No | Client: a real date, not after Bangkok today. Server: `@NotNull`, not in the future (business day); `409 INVALID_KYC_STATE` once locked | `max=today` | Always | — | "Enter your date of birth." / "Enter a real date." / "Date of birth cannot be in the future." / 409: "Your date of birth and country cannot be changed while your KYC application is under review or after it is approved." | `dateOfBirth` | PII |
| countryCode | Country code | TextField `country`, `maxLength=2` | string | Yes | none | from the profile, or "" | Yes | No | Client: trimmed and upper-cased, then `^[A-Z]{2}$`. Server: `[A-Z]{2}` **plus the ISO 3166-1 list** | 2 | Always | "The 2-letter ISO country code, for example TH for Thailand." | "Enter your country code." / "Enter 2 letters, for example TH." / server: "Country must be an ISO 3166-1 alpha-2 code." | `countryCode` | PII |

**Actions:** "Save" ("Saving…"). A server field error is shown on the field and in the top notice. Success: "Profile saved."

### 6.7 KYC application (`/kyc`: create, apply again, edit draft) and submit

| Item | Value |
| --- | --- |
| Endpoints | `POST /api/v1/kyc/applications` (create), `PUT /kyc/applications/{id}` (edit), `POST …/{id}/submit` (submit) |
| Component | `KycApplicationForm`, reused in three places: "Apply" (NONE), "Apply again" (REJECTED) and "Edit draft" (DRAFT; has Save changes and Cancel) |

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| verificationLevel | Verification level | SelectField Basic/Full | enum | Yes | — | `BASIC` or the draft value | Yes | No | Server: `BASIC\|FULL` | — | Always | "The level sets your wallet limits. Both levels need only a document type and reference: no upload and no selfie." | server message on the field | `verificationLevel` | KYC |
| documentType | Document type | SelectField ID card/Passport | enum | Yes | — | `ID_CARD` or the draft value | Yes | No | Server: `ID_CARD\|PASSPORT` | — | Always | — | server message | `documentType` | KYC |
| documentReference | Document reference | TextField `autoComplete=off` | string | Yes | none | **always ""** (the server returns it masked) | Yes | No | Client: not blank, ≤ 50. Server: `@Size(50)`, no Cc/Cs/Cf, NFC/trim | 50 | Always | Create: "The number on your document, up to 50 characters. It is only shown masked after saving." Edit: "Enter the reference again: …" | "Enter the document reference." / "Use at most 50 characters." / server on the field | `documentReference` | KYC |
| firstName | First name | TextField `given-name` | string | Yes | none | "" or the draft value | Yes | No | Client: not blank, ≤ 100 (UTF-16 units). Server: `@Size(100) @LegalNamePart` (must contain a letter; no control or format characters, except ZWJ/ZWNJ between letters; length counted in code points) | 100 | Always | "As on your document." | "Enter the first name." / server: "First name must contain a letter." | `firstName` | PII |
| lastName | Last name | TextField `family-name` | string | Yes | none | "" or the draft value | Yes | No | Same rules as firstName | 100 | Always | — | "Enter the last name." | `lastName` | PII |

**Conflicts.** These codes show a page-level notice above the panels and reload the status:

| Code | Notice |
| --- | --- |
| `KYC_ALREADY_ACTIVE` | "You already have an active KYC application. The latest status is shown below." |
| `INVALID_KYC_STATE` | "This application can no longer be changed: it has already been submitted or decided. The latest status is shown below." |
| 404 | "We could not find this application. The latest status is shown below." |

**Success:** "Draft saved. Check it, then submit it for review." Focus moves to the "Current status" heading.

**Submit confirmation:**
- An amber panel "Submit your application?" with [Yes, submit] ("Submitting…") and [Not yet]. It does **not** close on Escape.
- A 400 naming `dateOfBirth` or `countryCode` shows "Date of birth must be set in the profile before submitting." with an "Update your profile" link.
- Success: "Application submitted for review."

### 6.8 Deposit and withdrawal (`/deposit`, `/withdraw` → `POST /wallet/deposits` or `POST /wallet/withdrawals`, with `Idempotency-Key`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| amount | Amount (THB) | TextField `inputMode=decimal` | decimal text | Yes | none | "" (kept on Edit) | Yes | Shown in confirm | Client format only: digits with an optional `.`, greater than 0, a non-zero third decimal is refused, at most 17 integer digits, normalised to `N.NN`, sent as a JSON number. Server: `@NotNull`, then `INVALID_AMOUNT` (scale, sign, size, minimum), `CURRENCY_MISMATCH`, single and daily limits, and balance for withdrawals | > 0; limits are shown, not enforced (D8) | Wallet ACTIVE | "Thai baht, digits only, with up to 2 decimal places, for example 150.50." | "Enter an amount." / "Amount must use digits only, …" / "Amount must be more than 0." / "Amount can have at most 2 decimal places." / "Amount has too many digits." | `amount` | Financial |
| reference | Note (optional) | TextField `maxLength=100` | string | No | none | "" | Yes | Shown in confirm | Client: after trimming, no Cc/Cf, must contain a letter or digit, ≤ 100. Server: `@Size(100)`, no Cc/Cs/Cf, must contain a letter or digit | 100 | **Deposit only** | "For your own records, up to 100 characters. Our reference number is created when the deposit is made." | "Note cannot contain control or formatting characters." / "Note must contain at least one letter or digit." / "Note can have at most 100 characters." | `reference` (left out when empty) | Personal note |
| currency | — | constant | `THB` | — | — | THB | No | — | Server: THB only | — | — | "(THB)" in the label | "Only Thai baht (THB) is supported." | `currency` | — |
| fundingSource | — | never sent | — | — | — | — | — | — | Server: `@Null` | — | — | — | — | left out | — |

**Steps:**
1. **Form.** [Review] runs the client check only. [Cancel] goes back to /.
2. **Confirm.** "Confirm your deposit / withdrawal" takes focus and shows the amount, the note and a simulated-money note. Buttons: [Confirm …] ("Depositing…" / "Withdrawing…" / "Wait N s") and [Edit]. Confirm is disabled while busy, during a countdown, or after `WALLET_FROZEN`.
3. **Result.** Green "Deposit completed" / "Withdrawal completed" with Amount, Reference, Status ("Completed") and a Ledger chip. Buttons: [Back to your wallet] and [Make another …].

**Error mapping:**

| Code | Message |
| --- | --- |
| `INVALID_AMOUNT` | "This amount cannot be used. Check the minimum amount and use at most 2 decimal places." |
| `CURRENCY_MISMATCH` | "Only Thai baht (THB) is supported." |
| `SINGLE_LIMIT_EXCEEDED` | "The amount is above the limit for a single transaction. Use a smaller amount." |
| `DAILY_LIMIT_EXCEEDED` | "Daily limit exceeded. Wait until tomorrow or upgrade your level." |
| `INSUFFICIENT_BALANCE` | "Insufficient balance. Deposit or reduce the amount." |
| `WALLET_FROZEN` | "Wallet frozen. Contact support." plus the hint, and the wallet is reloaded |
| `KYC_REQUIRED` | `KycRequiredNotice` |
| `IDEMPOTENCY_KEY_REUSED` | "This confirmation no longer matches your request. Check the details and confirm again." |
| 429 / 503 | wait text plus a countdown |
| 5xx / network | unknown-outcome notice |

All of these are shown in the confirm panel. A server error about the note is **not** marked on the field.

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
   - Buttons: [View transfer details], [Back to your wallet], [Make another transfer].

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
| Cancel held transfer | Transfer result step; `/transfers/:id`. Shown only when `SENT` and `PENDING_REVIEW` | "Cancel this transfer?" with [Yes, cancel the transfer] ("Cancelling…") and [Keep the transfer]. Escape closes it | `POST /transfers/{id}/cancel` (no key) | "The transfer was cancelled. The held amount is back in your available balance." | 409: "This transfer can no longer be cancelled: it has already been decided or has expired." plus a reload; 404: "We could not find this transfer." |
| Self-freeze | Dashboard; shown only when the wallet is ACTIVE | "Freeze your wallet?" with a warning, [Yes, freeze my wallet] ("Freezing…") and [Cancel]. Escape closes it | `POST /wallet/freeze` | "Your wallet is now frozen." (focused); the wallet is reloaded | 404/403: reload; other errors are shown in the panel |

### 6.11 Staff forms

All staff forms follow §6.0. Staff actions send **no** `Idempotency-Key`: repeating a decision returns 409, and repeating a freeze returns 200 and changes nothing. During a 429 the staff buttons stay enabled; there is no countdown.

#### 6.11.1 KYC queue status filter (`/admin/kyc` → `GET /admin/kyc/applications?status=&page=&size=20`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| status | Status | SelectField (Pending review, Approved, Rejected) | enum | always set | — | `PENDING_REVIEW`. An unknown `?status=` value falls back to it silently | Yes | No | Server: any other value gives 400 | — | Always | — | — | query `status` | No |

Changing the status replaces the search parameters and resets to page 1. There is no search, date filter or sort control.

#### 6.11.2 KYC decision (`/admin/kyc/:id` → `POST …/approve`, `POST …/reject {reason}`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| reason | Reason | TextAreaField (3 rows, no `maxLength`) | string, sent as typed | Yes | none | "" (kept on Cancel) | Yes | Quoted in the confirm step | Client, in order: not blank after trim, ≤ 500 UTF-16 units, no CR or LF, no Cc/Cs/Cf, must contain a letter or digit. Server: `@NotBlank @Size(500)` plus the same patterns; the domain normalises (NFC, strip), counts code points (≤ 500), and **rejects a reason that contains the document reference**. That last check runs on the server only | 1–500 | `rejectEdit` stage | "The customer sees this reason, so do not include identity details such as the document reference, name or date of birth." / "Write it on one line, at most 500 characters." | "Enter a reason." / "Reason must have at most 500 characters." / "Reason must be on one line, without line breaks." / "Reason must not contain control characters or invisible formatting characters." / "Reason must contain a letter or a digit." / server: on the field | `reason` | Shown to the customer |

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
| 403 | "Your staff role does not allow this action." The panel stays open; also used when the reviewer decides their own application ([07 X15](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)) |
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
| reason | Reason | TextAreaField (3 rows) | string | Yes | none | "" | Yes | Quoted in the confirm step as "Your reason (staff only)" | Client: NFC, strip, then not blank, no CR/LF, no Cc/Cs/Cf, ≤ 500 **code points**, letter or digit. Server: **no DTO validation**; `TextRules.requireReason` runs **only before the deadline**. After the deadline any reject returns 409 and expires the transfer | 1–500 | `rejectEdit` stage | "Staff only: the customer never sees this text, only a generic category ("Declined after review")." / one-line hint | The same five client messages as §6.11.2 | `reason` | Staff only |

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

#### 6.11.4 Wallet freeze / unfreeze (`/admin/customers` → `POST /admin/customers/{customerId}/freeze` or `/unfreeze` with `{reason}`)

| Field Name | Display Label | Input Component | Data Type | Required | Placeholder | Default Value | Editable | Read Only | Validation | Min/Max | Conditional Visibility | Helper Text | Error Message | API Mapping | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| customerId | Customer ID | TextField `autoComplete=off` | UUID | Yes | none | "" (kept after success) | Yes | Shown in mono in the confirm step | Client: not blank, a UUID pattern (case-insensitive); sent trimmed and lower-cased. Server: `@PathVariable UUID`, otherwise 400 | 36 | Form stage | "The customer ID is a UUID: 32 hexadecimal digits in groups of 8-4-4-4-12." | "Enter the customer ID." / "Customer ID must be a UUID, such as 0a1b2c3d-4e5f-4a6b-8c7d-8e9f00112233." | path | Identifier (component state only) |
| reason | Reason | TextAreaField | string | Yes | none | "" (**cleared after a 200**) | Yes | Quoted in the confirm step | Client: as §6.11.2. Server: `@NotBlank @Size(500)`, no Cc/Cs/Cf, letter or digit; the service repeats these checks and stores the reason as typed | 1–500 | Form stage | "Staff only: the reason is kept in the audit log. The email to the customer never includes it." | As §6.11.2 | `reason` | Staff only, audited |

**Actions:**
- [Freeze wallet] (primary) and [Unfreeze wallet] (secondary), both `type="button"`. **Enter does nothing.**
- The confirm panel ("Freeze this wallet?" / "Unfreeze this wallet?") replaces the form. It includes the repeat note "If the wallet is already frozen, nothing changes and no email is sent."

**Result.** A status message is shown, for example "Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent."

**Errors:**
- 404: "We could not find a wallet for this customer ID. Check the ID and try again." The form is shown again.
- 400 on a field: shown on that field.

The screen cannot read the current wallet status: "This screen cannot show the wallet's current status. Each action reports the status after it." (GAP, needs backend.)

## 7. Interaction and event specification

Form submits are covered in §6. This section covers the other interactive elements. Status: IMPLEMENTED.

### 7.1 Global

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback | Loading |
| --- | --- | --- | --- | --- | --- | --- |
| Skip link | focus, then Enter | — | Jumps to `#main-content` | — | — | — |
| Nav links | click | Items are filtered by role; none are shown while the session is restoring | `NavLink` to the route | — | Active style | — |
| Sign out | click | Disabled while signing out; a ref guard blocks a second click | Refreshes the token if needed, calls logout, retries once on 401, and clears local state in every case | `POST /auth/logout` (with `X-Requested-With`) | Goes to `/login`. If logout was not confirmed, `/login` shows an alert | "Signing out…" |
| Session restore | page load | — | One silent refresh, under a Web Lock | `POST /auth/refresh` | Guarded pages show "Checking your session…" | status text |
| Session ended | token store event | — | `onSessionEnded` | — | `/login` with "Your session has ended. Please sign in again." | — |

### 7.2 Data screens: dashboard, lists, details, KYC, staff queues and details

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback |
| --- | --- | --- | --- | --- | --- |
| Page mount | load | role passes the guard | `useLoad(fetcher)` | the screen's GET calls (§5) | Loading text, then data, or `LoadErrorNotice` with [Try again] |
| Refresh | click | Available only once loaded; disabled while refreshing | `reload()` | same | "Refreshing…". On failure `RefreshFailed` ("The {what} could not be refreshed. {message} Reference: …") and the old data stays on screen |
| Window focus | `focus` event | only once loaded | Refetch, no polling (D7). **Not wired on Profile** | same | same as Refresh |
| Try again | click | first load failed | `retry()` | same | loading text |
| Pager Previous / Next | click | Previous is disabled on page 1; Next is disabled on the last page; the pager is hidden when there is only one page | Writes `?page=` to the URL and focuses the list heading | GET with `page-1` | "Page N of M" |
| Go to the first page | click | an empty page beyond page 1 | `onPage(1)` | GET page 0 | — |
| Row links (Details, Review) | click | the row has an id | navigation | — | sr-only context, e.g. "of transfer {reference}" |
| KYC queue status select | change | — | Replaces the search params; resets to page 1 | `GET …&status=` | Heading "{Status}, page 1" |
| Back links ("Back to …") | click | — | `Link`. The queue filter and page are **not** kept | — | — |
| Deposit / Withdraw / Transfer (dashboard) | click | wallet `ACTIVE` | `Link` | — | When the wallet is not active, an amber explanation is shown instead |
| `/admin` | route entry | staff guard passes | `<Navigate replace>` to the first allowed screen | — | — |

### 7.3 Multi-step money flows

| Element | Event | Preconditions / disabled | Behaviour | API | Feedback |
| --- | --- | --- | --- | --- | --- |
| Review (deposit, withdraw, transfer) | submit | wallet ACTIVE | Client check, then open the confirm step and choose the Idempotency-Key | — | Errors on the fields |
| Confirm | click | Disabled when busy, during a countdown, or after `WALLET_FROZEN` | POST with the key | §6.8 / §6.9 | Result or ErrorNotice |
| Edit | click | not busy | Back to the form; values are kept | — | The form heading takes focus |
| Change recipient | click | details or confirm step | Back to the recipient step; the number is kept | — | — |
| Make another … | click | result step | Clears the inputs | — | — |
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
| Continue (reject) | submit | `rejectEdit` stage | Client check of the reason | — | Error on the field |
| Confirm (Yes, …) | click | not busy | `run(...)` | POST approve or reject | A focused status notice, and the detail is replaced by the response |
| Change the reason / Cancel / Escape | click / key | not busy | Back to the previous stage, or close; focus returns to the opening button | — | — |
| Freeze wallet / Unfreeze wallet | click | form stage | Validates both fields, then opens the confirm panel | — | Errors on the fields |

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
| Dashboard and money pages | `GET /wallet`, `GET /wallet/limits` | — | balances, walletNumber, status, tier, createdAt; all nine limit values | WALLET_NOT_FOUND / KYC_REQUIRED |
| Self-freeze | `POST /wallet/freeze` | — | status | WALLET_NOT_FOUND |
| Deposit / withdraw | `POST /wallet/deposits`, `/withdrawals` (Idempotency-Key) | amount, currency, reference (deposit only) | amount, reference, status, ledgerStatus (not `id` or `walletNumber`) | full list in §6.8 |
| Transfer | `GET /wallets/lookup`; `POST /transfers` (Idempotency-Key); `GET /transfers/{id}` | walletNumber; receiverWalletNumber, amount, currency, description | maskedName, maskedWalletNumber; the full Transfer | NOT_FOUND, SELF_TRANSFER, RISK_BLOCKED, WALLET_FROZEN, KYC_REQUIRED, 429, plus the money codes |
| Transfers / detail / cancel | `GET /transfers`, `GET /transfers/{id}`, `POST /transfers/{id}/cancel` | page, size | Transfer fields (never the description) | 404/400 (not found), INVALID_TRANSFER_STATE |
| History | `GET /transactions` | page, size | reference, type, amount, currency, postedAt, ledgerStatus | — |
| KYC queue / detail / decisions | `GET /admin/kyc/applications`, `GET …/{id}`, `POST …/approve`, `POST …/reject` | status, page, size; reason | §5 S19/S20 (not shown: `createdAt` in the list, `page.totalElements`) | INVALID_KYC_STATE, VALIDATION_ERROR (reason), FORBIDDEN, NOT_FOUND |
| Transfer queue / detail / decisions | `GET /admin/transfer-reviews`, `GET …/{transferId}`, `POST …/approve`, `POST …/reject` | page, size; reason | §5 S21/S22 | INVALID_TRANSFER_STATE, 403, VALIDATION_ERROR (reason), NOT_FOUND |
| Wallet freeze | `POST /admin/customers/{customerId}/freeze`, `/unfreeze` | customerId (path), reason | status | 404, VALIDATION_ERROR (reason or customerId), FORBIDDEN |
| Platform status | `GET /actuator/health` | — | status | shows the raw `errorCode` |

**Coverage:**
- **Never called by the UI** (checked by Grep, IMPLEMENTED): `GET /api/v1/wallet/balance`, `GET /api/v1/wallet/status` and `GET /api/v1/transfers/{id}/status`. `GET /wallet` and `GET /transfers/{id}` return the same data. The UI calls the other 37 of the 40 operations.
- **Called by the UI but not in `openapi.json`:** only `GET /actuator/health`, which is expected for actuator endpoints.

## 9. Validation and error presentation

| Rule | As built |
| --- | --- |
| Where checks run | The browser checks **format only**. Money minimums, limits and balance are always decided by the server; limits are shown on screen but not enforced (D8) |
| Order of messages | Client field errors appear on submit, and focus moves to the first invalid field. Server errors then appear in a focused `ErrorNotice` with a Reference |
| Server field errors | Only one is returned (the first `FieldError`). It is placed on the field in Profile, KYC and the staff forms, and only in the top notice elsewhere |
| Identical not-found | A 404 and a 400 for a malformed id both show the same "We could not find …" text |
| Never echoed | Only `VALIDATION_ERROR` uses server text. Every other code shows a fixed text; unknown codes show "Something went wrong. Please try again." |
| Limits | Displayed in a table on the dashboard and as a per-operation list on the money pages, together with the Bangkok-day note |

Client and server rules differ in these places (details in [07](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)):
- phone format;
- email `@Email`;
- the country ISO list;
- the KYC name and reference character rules;
- the KYC reason must not contain the document reference;
- the staff-reason length unit (UTF-16 units vs code points).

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
- Tables have sr-only captions. Chips carry their meaning in text. Money signs ("+"/"−") are written out.
- Escape closes the freeze, cancel and staff panels, and focus returns to the opening button.

**Missing** (GAP, all frontend-only):
- `RefreshFailed` is not a live region.
- The KYC submit and money confirm panels ignore Escape.

## Recommendations

Every item here is PROPOSED. None replaces an as-built decision without the owner's approval.

| # | Observation (location) | Recommendation | Benefit | Needs backend? |
| --- | --- | --- | --- | --- |
| R1 | Phone checked for presence only (`RegisterPage.tsx:47`) | Client check `^\+[0-9]{8,15}$`, with the error on the field | Saves a round trip | No |
| R2 | Country is free text (`ProfilePage.tsx:196-206`) | Native `<select>` of ISO countries; `format/country.ts` already exists | No invalid codes | No |
| R3 | Profile stays editable when locked | Disable it when the KYC status is PENDING_REVIEW or APPROVED, or a legal name is set; a server lock flag later | No wasted edits | Optional |
| R4 | Auth and money forms show server field errors only at the top | Use `validationErrorField` everywhere. For a refused note or description, return to the form step with the field marked and keep the key | Error appears next to its cause | No |
| R5 | Change password clears the current password on every error (`ChangePasswordPage.tsx:60`) | Clear it only on 401 | Less retyping | No |
| R6 | Staff reasons use a multi-line textarea, but line breaks are refused | Single-line input, or convert newlines, plus a live "N / 500" counter | Input type matches the rule | No |
| R7 | Staff buttons stay enabled during a 429 | Reuse `useCountdown`, as the money pages do | No hammering | No |
| R8 | KYC 403 text names the staff role only, and the panel stays open | Close the panel and use text that covers both causes; a distinct error code needs a doc 06 entry | Accurate wording | Optional |
| R9 | No queue counts on the staff screens; `page.totalElements` is ignored | Show "12 pending" and the totals | Visible backlog | No |
| R10 | Transfer decision buttons sit above the evidence (`TransferReviewPage.tsx:165-176`) | Move them below the evidence, or add a summary next to them | Decisions based on the evidence | No |
| R11 | Irreversible confirm buttons use the primary blue | Add a danger button variant for reject and freeze | Destructive intent is clearer | No |
| R12 | ADMIN cannot see a wallet's status or find a customer | A status-only read endpoint and a customer search | Ends the freeze dead end (J6) | **Yes** (done in PR 12) |
| R13 | Remaining daily limit is not shown | Show used and remaining amounts next to "Per day" | Explains `DAILY_LIMIT_EXCEEDED` before it happens | **Yes** |
| R14 | No route title or route focus handling | Set `document.title` per route and focus the h1 on navigation | Accessibility | No — **done in B2** (2026-12-14) |
| R15 | No mobile navigation; 10 items wrap | Disclosure "Menu" below `sm` | Shorter header | No — **done in B2** as a drawer below `lg` (2026-12-14) |
| R16 | "Gateway" wording and raw error codes in the health panel (`HealthStatus.tsx:21-22,50-52`) | Rename to "Service status", show plain text, show it only when signed out | Accurate, no technical codes | No |
| R17 | Money columns are aligned differently across tables | Right-align them and use `tabular-nums` | Easier scanning | No |
| R18 | The available balance has the same visual weight as a heading | Make it the dominant element | Dashboard hierarchy | No |
| R19 | No copy action for the wallet number or IDs | A Copy button with a "Copied" status message | Easier hand-off | No |
| R20 | No unsaved-changes guard | Warn before leaving a form with unsent input | No lost input | No |
| R21 | The approve confirm repeats no key facts | Repeat the name and level (KYC), or the amount, reference and parties (transfer) | Fewer decisions on the wrong record | No |
| R22 | `RISK_BLOCKED` gives a bare refusal | Add a "See it in your transfers" link and a support hint, without a reason | A clear next step | No |
| R23 | The risk score has no scale | Show it as "62 / 100" | Easier to read | No |

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):
- **Client vs server:** X1–X15.
- **UI gaps:** U1–U13, marked "needs backend" where the fix needs a server change.
- **UX open questions:** Q-UX1 to Q-UX9.
