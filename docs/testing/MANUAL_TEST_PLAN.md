# Manual test plan: Digital Wallet portfolio MVP

| Item | Value |
| --- | --- |
| Document | Manual test plan |
| Version | 1.1 (Draft) |
| Baseline | `main` at `3d1d1cb` (PR 19 merged 2026-12-28), Flyway V1–V15, 50 API operations on 47 paths. Version 1.0 (2026-12-27) was written at `f48ed40` (PR 15); 1.1 adds the cases for PRs 16–19 |
| Date | 2026-12-28 |
| Related | [MANUAL_TEST_CASES.md](MANUAL_TEST_CASES.md) · [TEST_DATA.md](TEST_DATA.md) · [BUG_REPORT_TEMPLATE.md](BUG_REPORT_TEMPLATE.md) · [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md) |
| Sources | the code (`frontend/src`, `backend/src/main`, migrations, `application.yaml`), `documentations/02`, `05`, `06`, `docs/design-specifications/06-ui-ux-and-form-design-specification.md` |

## 1. Purpose

This plan describes how to test the as-built MVP by hand: in the browser, through the API with `curl`, and with read-only database queries. It complements the automated suites (about 2,000 backend unit tests, 1,600 Testcontainers integration tests and 1,800 frontend tests). Those prove the rules in isolation. The manual run checks that the assembled stack behaves as a user, a compliance officer and an administrator expect, across roles and over time.

The application is a portfolio demo. **No real money is processed**: deposits and withdrawals are simulated, and the "bank" is the label "Simulated bank (demo)".

## 2. Scope

### 2.1 In scope (verified in the code before writing the cases)

| # | Feature area | Screens (route) | Case prefix |
| --- | --- | --- | --- |
| 1 | Registration and email verification | Create account (`/register`), Verify your account (`/verify`) | TC-AUTH |
| 2 | Sign in, sign out, sessions, lockout, idle sign-out | Sign in (`/login`), shells | TC-SES |
| 3 | Forgot password, reset, password history | Forgot password (`/forgot-password`), Reset password (`/reset-password`) | TC-PWD |
| 4 | Change password | Change password (`/settings/password`) | TC-PWD |
| 5 | Customer profile | Profile (`/profile`) | TC-PRF |
| 6 | KYC application; compliance approval and rejection | KYC verification (`/kyc`), KYC reviews (`/admin/kyc`), KYC review (`/admin/kyc/:id`) | TC-KYC |
| 7 | Wallet creation, status, limits, overview | Overview (`/`), My Wallet (`/wallet`) | TC-WAL |
| 8 | Deposit | Deposit (`/deposit`) | TC-DEP |
| 9 | Withdrawal | Withdrawal (`/withdraw`) | TC-WDR |
| 10 | Customer-to-customer transfer | Transfer (`/transfer`), Transfers (`/transfers`), Transfer details (`/transfers/:id`) | TC-TRF |
| 11 | Transfer review and decision | Transfer reviews (`/admin/transfer-reviews`), Transfer review (`/admin/transfer-reviews/:transferId`) | TC-REV |
| 12 | Risk scoring and blocked transfers | Transfer, Transfers, staff screens | TC-RSK |
| 13 | Compliance investigations | Investigations (`/admin/investigations`), Investigation (`/admin/investigations/:investigationId`) | TC-INV |
| 14 | Admin customer search and wallet management | Wallet management (`/admin/customers`) | TC-ADM |
| 15 | Freeze and unfreeze (staff and the customer's own freeze) | Wallet management, My Wallet | TC-FRZ |
| 16 | Audit log and role-based visibility | Audit log (`/admin/audit-log`) | TC-AUD |
| 17 | Idempotency and duplicate prevention | money POSTs | TC-IDM |
| 18 | Validation and error handling | all forms, API | TC-VAL |
| 19 | Role-based access control | all routes, API | TC-RBAC |
| 20 | UI/UX, responsive layout, keyboard | all | TC-UX |
| 21 | Transaction history and movement detail (PR 15); filters by type and day, monthly totals (PR 17) | Transactions (`/transactions`), Overview (`/`) | TC-TXN |
| 22 | Staff dashboard, with the ADMIN figures (PR 18) | Dashboard (`/admin`) | TC-STF |
| 23 | Data consistency (ledger, balances, outbox) | database, backend log | TC-DATA |
| 24 | API contract document: servers, cookie attributes, the CSRF header, the 413 answer (PR 19) | OpenAPI document, API | TC-ENV, TC-SES, TC-VAL |

Areas 21–23 are not in the original brief; they were found in the code and are included. Area 24 and the PR 17 and PR 18 parts of areas 21 and 22 were added in version 1.1.

### 2.2 Out of scope

- Features the MVP does not have (doc 06): cards, payments/QR/merchants, bill payment, a real bank integration, Kafka, Redis, an API gateway, multi-instance rate limiting.
- Load and performance testing, penetration testing, and the OWASP dependency scan (`./mvnw -Psecurity verify`), which CI covers.
- Browsers other than the ones listed in §4.1, and screen-reader certification. Keyboard and focus behaviour is in scope; full WCAG audits are not.
- Automated suites: they are run by `./mvnw verify` and `npm test`, not by this plan.

## 3. Test approach

| Kind | Where it runs | Marked as |
| --- | --- | --- |
| Browser test | the web app at `http://localhost:5173`, with Mailpit at `http://127.0.0.1:8025` for the emails | **Execution: Browser** |
| API-only test | `curl` against `http://localhost:5173/api/v1` | **Execution: API** |
| Database verification | `psql` inside the `postgres` container, read-only | **Execution: DB** |
| Log check | `docker compose logs backend` | **Execution: Log** |

Scenario kinds covered: happy path, negative, boundary, business rule, state transition, cross-role, data consistency, duplicate submission, error and recovery, and UI/UX.

Priorities:
- **P0**: money integrity, authentication and access control. A failure blocks a release.
- **P1**: main business flows, validation and error handling.
- **P2**: secondary behaviour, wording, layout, and the time-dependent checks.

Statuses: **Not Tested**, **Pass**, **Fail**, **Blocked**. Record the actual result for every case, even a pass, in one sentence. Raise a bug with [BUG_REPORT_TEMPLATE.md](BUG_REPORT_TEMPLATE.md) for every Fail, and put its ID in the case's Notes/Bug ID.

## 4. Environment setup

### 4.1 Prerequisites

- Docker Desktop (or Docker Engine) with Compose v2, running.
- Git Bash or another POSIX shell (Windows: the scripts are `bash` scripts).
- One desktop browser (current Chrome, Edge or Firefox) with a **private/incognito window** available. The private window holds a second session, for example the compliance officer while the customer is signed in.
- `curl` for the API cases.
- Free local ports 5173, 8080, 5432 (or set `POSTGRES_HOST_PORT`), 1025 and 8025.

### 4.2 First start

From the repository root:

```bash
cp .env.example .env
```

Edit `.env`. Do not share or commit it.

1. Replace `change-me` for `POSTGRES_SUPERUSER_PASSWORD`, `WALLET_OWNER_PASSWORD` and `WALLET_APP_PASSWORD` with your own local values.
2. Run `bash scripts/generate-dev-secrets.sh` and paste the four printed lines over the `JWT_PRIVATE_KEY`, `JWT_KID`, `OTP_HMAC_SECRET` and `REFRESH_TOKEN_PEPPER` placeholders. The backend refuses to start without them.
3. Uncomment and set the staff accounts: `STAFF_ADMIN_EMAIL`, `STAFF_ADMIN_PASSWORD`, `STAFF_COMPLIANCE_EMAIL` and `STAFF_COMPLIANCE_PASSWORD`. Use the emails and passwords in [TEST_DATA.md §2.1](TEST_DATA.md#21-staff-accounts-created-at-start-up-from-env), or your own values (passwords of 12–128 characters), and record them in your execution copy.
4. Keep `SPRING_PROFILES_ACTIVE=local`. It enables the OpenAPI document.

Start the stack and wait until every service is healthy:

```bash
docker compose up -d --build --wait     # or: bash scripts/dev-up.sh
docker compose ps                       # postgres, backend, frontend and mailpit are "healthy" or "running"
```

Stop it at the end of a session with `bash scripts/dev-down.sh`. The data is kept. **Do not** use `--purge` during a run: it deletes the database. Only use it to start a fresh run, and only after the run's results are recorded.

### 4.3 Addresses

| Service | Address | Note |
| --- | --- | --- |
| Web app | **`http://localhost:5173`** | Use `localhost`, not `127.0.0.1`: the refresh and sign-out endpoints accept only the configured origin `http://localhost:5173`. See PI-01 |
| Mailpit (all emails, including the 6-digit codes) | `http://127.0.0.1:8025` | |
| Backend API (direct) | `http://127.0.0.1:8080/api/v1` | the web app proxies `/api` to it |
| OpenAPI document | `http://127.0.0.1:8080/v3/api-docs` | local profile only |
| Health | `http://localhost:5173/actuator/health` | shown on Home as "Service status" |
| PostgreSQL | `127.0.0.1:5432` (or `POSTGRES_HOST_PORT`) | use `docker compose exec postgres psql -U wallet -d wallet` |

### 4.4 Accounts and roles

| Key | Role | Created by | Used for |
| --- | --- | --- | --- |
| ADMIN | ADMIN | start-up from `.env` | Dashboard (Administration), Wallet management, Audit log (ADMIN actions) |
| COMPLIANCE | COMPLIANCE_OFFICER | start-up from `.env` | Dashboard (Reviews), KYC reviews, Transfer reviews, Investigations, Audit log (compliance actions) |
| CUST-A … CUST-E | CUSTOMER | registered in phase 1 | see [TEST_DATA.md §2.2](TEST_DATA.md#22-customer-accounts-created-during-the-tests) |

There is no self-registration for staff and no role-change screen. A staff account never has a wallet, a profile or KYC.

### 4.5 Data preparation

- Start from an empty database (a fresh volume) so that the counts, the queues and the risk frequency rule are predictable. If the database already holds data, the staff queues and dashboard counts in the cases are "at least" figures.
- Do phases 3–6 on **one Bangkok calendar day** (Asia/Bangkok, UTC+7). The daily limits reset at midnight Bangkok time.
- Do phases 4–6 **within 24 hours of the KYC approvals**. The risk rule "New sender wallet" weighs 20 for a wallet younger than 24 hours, and the scores in [TEST_DATA.md §3](TEST_DATA.md#3-money-plan-for-the-reusable-scenario) assume it.
- Keep a running copy of [TEST_DATA.md](TEST_DATA.md) with the wallet numbers, the transfer references (T1–T5, H-B1–H-B4) and the current passwords.
- Use one normal window for the customer and one private window for staff. Signing in as another user in the same window replaces the session.

## 5. Execution order and dependencies

The cases run in this order. A later phase depends on the state an earlier one leaves behind; a case's **Preconditions** say exactly what it needs.

| Phase | Area | Cases | Needs | Leaves behind |
| --- | --- | --- | --- | --- |
| 0 | Environment and smoke | TC-ENV-001 … 003 | §4 done | healthy stack, staff accounts |
| 1 | Registration, verification, sign-in, sessions | TC-AUTH-001 … 012, TC-SES-001 … 010, TC-SES-012, TC-SES-013, then TC-SES-014 at least 60 s later | phase 0 | CUST-A, B, C, D verified (D locked); CUST-E unverified |
| 2 | Password reset and change | TC-PWD-001 … 004, TC-PWD-006 … 009 | CUST-B, CUST-D | CUST-D unlocked; CUST-B on `BenQa-Pass-0003` |
| 3 | Profile and KYC | TC-PRF-001 … 005, TC-KYC-001 … 015 | phase 1 | A (Basic), B (Verified) and C (Basic) wallets; D rejected, then Pending review |
| 4 | Wallet, deposit, withdrawal | TC-WAL-001 … 005, TC-DEP-001 … 010, TC-WDR-001 … 006 | phase 3 | A 150,000.00; C 500.00 |
| 5 | Transfers and risk | TC-TRF-001 … 009, TC-TRF-012, then TC-RSK-001 … 006 | phase 4, **one 10-minute window for T1–T5** | T3 held, T4 cancelled, T5 refused, one open investigation |
| 6 | Reviews, follow-up transfers, investigations, dashboard | TC-REV-001 … 004, TC-TRF-010, TC-TRF-011, TC-REV-005 … 008, TC-INV-001 … 005, TC-STF-001 … 004 | phase 5 | T3 completed; H-B3 rejected (wallet unavailable); H-B4 rejected (declined); investigation closed |
| 7 | Admin search, freeze, unfreeze | TC-ADM-001 … 007, TC-FRZ-001 … 008 | phase 6 (TC-FRZ-001 runs inside TC-REV-007) | C active again |
| 8 | Transaction history and audit logs | TC-TXN-001 … 009, TC-AUD-001 … 008 | phases 4–7 | — |
| 9 | Access control, validation, idempotency, data consistency | TC-RBAC-001 … 009, TC-VAL-001 … 011, TC-IDM-001 … 007, TC-DATA-001 … 009 | phases 4–8 | — |
| 10 | UI/UX and the time-dependent checks | TC-UX-001 … 010, TC-WAL-006, then TC-AUTH-013, TC-SES-011, TC-PWD-005, TC-REV-009, TC-REV-010 | any | — |

Cross-phase dependencies to watch:
- TC-REV-007 needs ADMIN to freeze CUST-C (TC-FRZ-001) **between** holding H-B3 and approving it, and to unfreeze C afterwards (TC-FRZ-005).
- TC-RSK-001 … 005 must all fall within 10 minutes of T1. Do the lookup and validation cases (TC-TRF-001 … 009, TC-TRF-012) **before** T1: they create no risk assessment, so they do not affect the count.
- TC-SES-010 locks CUST-D; run TC-PWD-001 straight after it, as the first case of phase 2.
- TC-TRF-010 must start at least 10 minutes after T5.
- TC-ADM-003 needs CUST-E unverified, and TC-ADM-004 needs CUST-D without a wallet.
- TC-AUD-003 uses the `ACCESS_DENIED` rows from TC-RBAC-004.
- TC-STF-002 and TC-STF-003 must run before phase 7, on the same Bangkok day as phases 4–6: their expected figures count that day's movements and CUST-C's frozen wallet.
- The long-running checks need a transfer left held for 24 hours. TC-REV-009 explains how to prepare one at the end of a day so that it expires overnight.

## 6. Entry and exit criteria

**Entry:**
- The stack starts healthy from §4 on the baseline commit (or the commit under test, recorded in the summary).
- `./mvnw verify` and the frontend checks pass in CI for that commit.

**Exit:**
- Every P0 case has been executed and passes.
- Every P1 case has been executed; each failure has a bug with a severity and an owner decision.
- P2 cases are executed or explicitly marked Blocked with a reason (for example the 24-hour checks).
- [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md) is filled in.

## 7. Roles and responsibilities

| Role | Responsibility |
| --- | --- |
| Tester | runs the cases in order, records actual results, raises bugs, fills in the summary |
| Owner | decides on the potential issues (§9), the bug priorities and whether the release can go ahead |

## 8. Risks to the test run

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Opening the app at `127.0.0.1:5173` | sessions do not survive a reload and sign-out is refused (expected from the origin check) | always use `localhost:5173`, or opt in through `APP_CORS_ALLOWED_ORIGINS` (README "Addresses"); TC-SES-007 checks the default on purpose |
| The 10-minute risk window runs out | T3/T5 get other scores | do validation first; send T1–T5 without pauses; if late, wait 10 minutes and restart from T1 |
| A day boundary at midnight Bangkok time | daily-limit boundaries move | do phases 4–6 on one Bangkok day |
| Wallets older than 24 hours | lower risk scores | see the table in [TEST_DATA.md §3.1](TEST_DATA.md#31-cust-a-tier-basic-all-on-one-bangkok-day) |
| Auth rate limit (10 per minute per IP) | sign-in refused with a wait for a minute | run TC-SES-013 last in phase 1; wait 60 s after it |
| Rate-limit counters are in memory | restarting the backend resets them | do not restart the backend in the middle of a rate-limit case |
| Shared machine IP for every account | auth rate limit is shared across accounts | pace the sign-ins |

## 9. Potential issues found while preparing the plan

These came out of reading the code and docs. They are recorded for the owner to decide on, not as confirmed bugs. Each has a case that checks it.

| ID | Observation | Evidence | Checked by |
| --- | --- | --- | --- |
| PI-01 | **Resolved 2026-12-27 (PR 16, doc 08 §4Q):** the README now gives `http://localhost:5173` and explains the opt-in `APP_CORS_ALLOWED_ORIGINS` in `.env`; the default allow-list is unchanged. Originally: the README lists the web app as `http://127.0.0.1:5173` and says "Use `127.0.0.1` if `localhost` reaches another server". But `POST /auth/refresh` and `POST /auth/logout` are refused unless `Origin` is in `app.cors.allowed-origins`, which defaults to `http://localhost:5173`. Expected effect at `127.0.0.1`: a reload signs the user out, and Sign out shows "Sign-out could not be confirmed, so you may still be signed in on this browser." | `README.md` (Addresses table); `CookieEndpointCsrfFilter.java:47-57`; `application.yaml` `app.cors.allowed-origins`; `compose.yaml` `APP_CORS_ALLOWED_ORIGINS: http://localhost:5173`; `scripts/smoke/smoke.mjs` sends `Origin: http://localhost:5173` explicitly | TC-SES-007 |
| PI-02 | **Resolved 2026-12-27 (PR 16):** step 7 now describes Wallet management. Originally: README demo walk-through step 7 is out of date. It says "open Wallet freeze, and freeze a wallet by customer id … Customer ids appear on the compliance KYC detail page". Since PR 12 the screen is **Wallet management** and finds a customer by exact email or wallet number. | `README.md` step 7; `router.tsx` (`/admin/customers`, title "Wallet management") | TC-ADM-001 |
| PI-03 | On Wallet management, the client email check is a subset of the server's `@Email` rule. Some values pass the client and get a server `400` on the field (design spec 06 discrepancy D3). The register form only checks for an `@`. | spec 06 §6.11.4; `searchEmail.ts` | TC-ADM-005 |
| PI-04 | `SELF_TRANSFER` (`409`) cannot be reached in the UI: the lookup returns the same `404` for the caller's own wallet. It can only be reached through the API. | spec 06 §6.9; `TransferPage.tsx` | TC-TRF-003, TC-VAL-009 |
| PI-05 | Held-transfer expiry (24 h), the staff reminder (12 h), the idle sign-out (29–30 min), the OTP expiry (5 min) and the reset-token expiry (15 min) cannot be shortened without changing configuration, which this plan does not do. They are P2 and time-dependent. | `application.yaml` | TC-REV-009, TC-REV-010, TC-SES-011, TC-AUTH-013, TC-PWD-005 |
| PI-06 | Since PR 15 the deposit note is returned to its owner in the movement detail. This narrows the PR 4b W1 decision ("never returned"), and the owner's confirmation is still open. The transfer description is still never returned. | doc 06 MVP-ADR-11 amendment; `MoneyMovementDetailResponse` | TC-TXN-002 |
| PI-07 | A customer can freeze their own wallet, but only staff can unfreeze it; the confirmation says so ("You cannot unfreeze it yourself; only our staff can …"). The customer gets no email for their own freeze, because the email is sent only when staff act. There is no written confirmation of a self-freeze. This is by design, but worth confirming with the owner. | `WalletStatusService.java` (`actorType == STAFF`); `WalletDashboard.tsx` `FREEZE_WARNING` | TC-FRZ-007 |
| PI-08 | **Resolved 2026-12-27 (PR 17, doc 08 §4R):** the Overview reads exact server totals (`GET /transactions/monthly-totals`), so no figure is "at least" or "Not covered". Originally: the Overview's "This month" and Activity chart read at most the latest 100 history items; older months show "Not covered". With a long run of test data the figures can be partial. This is by design (B6-Q3/Q4). | spec 06 S02 | TC-WAL-006 |
| PI-09 | A staff decision that crosses roles cannot be tested with the bootstrap accounts. This covers a reviewer who is a party to the transfer, and a compliance officer deciding their own KYC. Staff accounts are never customers, so the `403` paths are covered by the automated tests only. | spec 06 §6.11.2–§6.11.3 | — (not executable manually) |
| PI-10 | On the ADMIN Dashboard, "Rejected by staff" counts every transfer that ended `REJECTED` that day, including one a compliance officer **approved** that was rejected instead because a wallet was frozen or closed (category `WALLET_UNAVAILABLE`, as H-B3 in TC-REV-007). The label can overstate staff rejections. Found while writing the PR 18 cases; for the owner to decide whether the label or the count should change. | `TransferDashboardRepository.endedWithoutPosting`; `frontend/src/pages/admin/dashboardText.ts` (`NOT_COMPLETED_LABELS`) | TC-STF-003 |

## 10. Deliverables

| File | Content |
| --- | --- |
| [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) | this plan |
| [MANUAL_TEST_CASES.md](MANUAL_TEST_CASES.md) | the cases in execution order, and the coverage summary at the end |
| [TEST_DATA.md](TEST_DATA.md) | accounts, configured values, the money plan, validation inputs, API and DB helpers |
| [BUG_REPORT_TEMPLATE.md](BUG_REPORT_TEMPLATE.md) | the bug report form |
| [TEST_EXECUTION_SUMMARY.md](TEST_EXECUTION_SUMMARY.md) | the run summary to fill in |
