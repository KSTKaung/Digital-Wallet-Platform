# 07 — Traceability and Open Questions

| Field | Value |
| --- | --- |
| Document | 07 — Traceability and Open Questions |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`); working tree includes the PR 13 documentation edits (docs 02, 05, 06, 07, 08, 08a); rows updated by UI-B1…B10 are dated in place |
| Date | 2026-12-22 |
| Status | Draft (as-built specification) |
| Previous version | 0.1 at `27dca4b`, archived in [revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/07-traceability-and-open-questions.md) |
| Related documents | [README](README.md) · [01](01-overview-and-scope.md) · [02](02-database-schema-design.md) · [03](03-api-interface-specification.md) · [04](04-algorithmic-logic-and-control-flow.md) · [05](05-error-handling-and-security-constraints.md) · [06](06-ui-ux-and-form-design-specification.md) |

This document collects every Discrepancy, Gap and Open question reported by the eight analysis passes of the 0.2 refresh (architecture areas A–E, UI/UX 3a–3c), together with the main-session reconciliation (Step 4). Items from 0.1 keep their ids; each says whether it is still open or how it was resolved. New items continue the numbering. Nothing listed here was fixed in code. Status labels are explained in the [README](README.md#status-labels).

**Resolved in PR 13 (documentation only):** D-02 and D-04 to D-14 were corrected in docs 02, 05 and 06 on `chore/docs-refresh`; D-20 (the doc 06 §4 rate-limit row) and D-21 (the doc 06 §4 heading) were aligned with accepted ADRs; the doc 02 freeze path now writes `{customerId}`. **Moved to the doc 08 §5 backlog (P-Q5):** D-15 (stale code comments) and D-19 (OpenAPI gaps).

## Traceability matrix

How to read the columns:
- **FR** IDs are defined in [01 §8](01-overview-and-scope.md#8-functional-requirements).
- **Tables** refer to [02](02-database-schema-design.md).
- **API** gives the operation number from the [03 inventory](03-api-interface-specification.md#2-api-inventory).
- **Logic** refers to [04](04-algorithmic-logic-and-control-flow.md).
- **Screen** gives the screen id from [06 §3](06-ui-ux-and-form-design-specification.md#3-screen-inventory) and the form section of 06 §6.

| Requirement | Tables | API | Logic | Screen / form | Status |
| --- | --- | --- | --- | --- | --- |
| FR-AUTH-01 Register | `auth.users`, `credentials`, `otp_challenges` | #1 | §11.1 | S04 / §6.1 | IMPLEMENTED |
| FR-AUTH-02 Verify OTP | `otp_challenges`, `users` | #2 | §11.2 | S05 / §6.2 | IMPLEMENTED |
| FR-AUTH-03 Resend OTP | `otp_challenges` | #3 | §11.2 | S05, S07 / §6.2 | IMPLEMENTED |
| FR-AUTH-04 Login and lockout | `credentials`, `login_failure_counters`, `sessions`, `refresh_tokens` | #7 | §11.3 | S06 / §6.3 | IMPLEMENTED |
| FR-AUTH-05 Refresh rotation | `sessions`, `refresh_tokens` | #8 | §11.4 | J2 (silent) | IMPLEMENTED |
| FR-AUTH-06 Logout | `sessions`, `refresh_tokens` | #9 | §11.5 | Sign out (§7.1) | IMPLEMENTED |
| FR-AUTH-07 Change password | `credentials`, `password_history`, `sessions` | #6 | §11.6 | S09 / §6.5 | IMPLEMENTED |
| FR-AUTH-08 Forgot and reset | `password_reset_tokens`, `otp_challenges` | #4, #5, #2 | §11.6 | S07/S08 / §6.4 | IMPLEMENTED |
| FR-AUTH-09 Session rules | `sessions` | all bearer endpoints | §0.1 | J2 | IMPLEMENTED |
| FR-AUTH-10 Staff bootstrap | `auth.users` | — | 05 §5.7 row 11 | — | IMPLEMENTED |
| FR-PROF-01/02 Profile | `usr.customers` | #10, #11 | §10.1 | S10 / §6.6 | IMPLEMENTED |
| FR-KYC-01–05 KYC customer | `usr.kyc_applications`, `usr.customers` | #12–#16 | §10.1 | S11 / §6.7 | IMPLEMENTED |
| FR-KYC-06 KYC review and wallet creation | `kyc_applications`, `customers`, `wallet.wallets`, `ledger.ledger_accounts`, `notification.notifications` | #33–#36 | §10.2 | S19, S20 / §6.11.1–2 | IMPLEMENTED |
| FR-WAL-01/02 Wallet reads | `wallet.wallets` | #17–#20 | — | S02, S31 | IMPLEMENTED (#18 and #19 unused by the UI) |
| FR-WAL-03 Deposit | `wallets`, `daily_limit_usage`, `idempotency_records`, `deposits`, ledger tables, `audit_logs`, `notifications` | #22 | §1, §2 | S12 / §6.8 | IMPLEMENTED |
| FR-WAL-04 Withdrawal | as deposit, using `withdrawals` | #23 | §1, §2 | S13 / §6.8 | IMPLEMENTED |
| FR-WAL-05 Self-freeze | `wallets`, `ledger_accounts`, `audit_logs` | #21 | §9 | S31 / §6.10 | IMPLEMENTED |
| FR-WAL-06 Admin freeze and unfreeze | as above, plus `notifications` | #31, #32 (customer found with #41, status re-read with #42) | §9, §17 | S23 / §6.11.4 | IMPLEMENTED (the 0.1 status-read GAP is closed by PR 12) |
| FR-LKP-01 Lookup | `lookup_attempts`, `wallets`, `audit_logs` | #24 | §3 | S14 / §6.9 | IMPLEMENTED |
| FR-TRF-01 Transfer | `transfers`, `transfer.idempotency_records`, risk tables, wallet and ledger tables | #25 | §4, §5 | S14 / §6.9 | IMPLEMENTED |
| FR-TRF-02/03 Transfer reads | `transfers` | #26–#28 | §8 | S15, S16 | IMPLEMENTED (#28 unused by the UI) |
| FR-TRF-04 Cancel | `transfers`, `risk_reviews`, `wallets`, `daily_limit_usage` | #29 | §6.1 | S14, S16 / §6.10 | IMPLEMENTED |
| FR-RISK-01/02 Risk scoring; investigation opened on `BLOCK` | `sender_risk_state`, `risk_assessments`, `risk_rule_hits`, `investigations` | (inside #25) | §5 | S22 (risk section) | IMPLEMENTED |
| FR-INV-01 Investigation list | `risk.investigations`, `risk_assessments` | #43 | §15.1 | S28 / §6.11.5 | IMPLEMENTED (PR 10) |
| FR-INV-02 Investigation detail | `investigations`, `risk_assessments`, `risk_rule_hits`; transfer reference and sender legal name read through `transfer` and `user` | #44 | §15.1 | S29 | IMPLEMENTED (PR 10) |
| FR-INV-03 Close an investigation | `investigations`, `audit_logs` | #45 | §15.2 | S29 / §6.11.6 | IMPLEMENTED (PR 10) |
| FR-REV-01/02 Transfer review | `transfers`, `risk_reviews`, wallet and ledger tables | #37–#40 | §6.2 | S21, S22 / §6.11.3 | IMPLEMENTED |
| FR-REV-03 Expiry and reminder | `transfers`, `notifications` | — | §6.3, §6.4 | — | IMPLEMENTED |
| FR-HIST-01 History | `ledger.ledger_entries`, `ledger_accounts`; record ids by reference from `wallet.deposits`, `wallet.withdrawals`, `transfer.transfers` | #30, #23a, #23b, #27 | §8 | S17 (with the detail dialog, UI-B7; record detail and transfer link, PR 15); S02 activity (UI-B6) | IMPLEMENTED |
| FR-NOTIF-01/02 Email | `notification.notifications` | — | §12 | — | IMPLEMENTED |
| FR-NOTIF-03 Outbox retention purge | `notification.notifications` (V13 delete guard) | — | §12.1 | — | IMPLEMENTED (PR 9) |
| FR-AUD-01 Audit | `audit.audit_logs` | — | 05 §5.7 row 19 | — | IMPLEMENTED |
| FR-AUD-02 Staff audit-log read | `audit.audit_logs` (V14 indexes) | #46 | §16 | S30 / §6.11.7 | IMPLEMENTED (PR 11) |
| FR-ADM-01 ADMIN customer search | `admin.customer_search_attempts` (V15), `auth.users`, `usr.customers`, `usr.kyc_applications`, `wallet.wallets`, `audit_logs` | #41 | §17.1, §17.4 | S23 / §6.11.4 | IMPLEMENTED (PR 12) |
| FR-ADM-02 Customer status re-read | as FR-ADM-01, without the attempts table | #42 | §17.2 | S23 | IMPLEMENTED (PR 12) |
| FR-PLAT-01 Request body limit | — | every operation (`413`) | §0.4 | — | IMPLEMENTED (PR 8) |
| FR-REC-01 Reconciliation | read-only, all money tables | — | §7 | — | IMPLEMENTED |

## Missing implementation

These are GAPs: functionality that a document or an ADR requires or targets, but that is missing or incomplete in the code. Rows marked **Closed** stay for traceability.

| # | Gap | Required by | Code state | Needs backend? |
| --- | --- | --- | --- | --- |
| G-01 | Investigation list and close | doc 05 F-RISK; MVP-ADR-24 Q13 | **Closed (PR 10):** #43–#45, COMPLIANCE_OFFICER only, screens S28 and S29 | — |
| G-02 | Staff audit-log read API | doc 02 §2.7; MVP-ADR-03 Z5 | **Closed (PR 11):** #46 for ADMIN and COMPLIANCE_OFFICER, each limited to its category, screen S30 (MVP-ADR-28) | — |
| G-03 | No writer for user `FROZEN`/`SUSPENDED`; a wallet freeze does not end sessions | MVP-ADR-23 | **Accepted:** the MVP-ADR-23 amendment (2026-12-22) states that suspension is not in the MVP and records rules for later. `UserRepository.java:164` is still the only status update | Yes, when built |
| G-04 | Maximum request body size | MVP-ADR-06 T4; doc 07 D32 | **Closed (PR 8):** 1 MiB on every path before security, nginx the same (MVP-ADR-26; [04 §0.4](04-algorithmic-logic-and-control-flow.md#04-request-body-limit)) | — |
| G-05 | HSTS, Permissions-Policy, HTTPS; no backend CSP | doc 06 §4 (accepted) | `nginx.conf:32-35` | Deployment |
| G-06 | SAST, image scanning, SBOM | doc 06 §4; doc 04 §4.1 (accepted) | `.github/workflows/*` | CI |
| G-07 | Field-level encryption of Restricted data; MFA, step-up auth, breached-password check; ledger hash checksums; JWT rotation (JWKS/KMS) | doc 03 §2.2, §4.2, §5.1; MVP-ADR-12, -23 (accepted) | Not implemented | Yes |
| G-08 | Distributed rate limiter; unauthenticated non-auth paths are not limited (INFERRED) | MVP-ADR-06 | `RateLimiter` is in memory; an anonymous key is null (`SecurityConfig.java:308-316`). Since PR 8 their bodies are bounded by the 1 MiB limit | Yes |
| G-09 | Timeouts missing on KYC decisions, auth, purges and outbox; no migration `lock_timeout` | doc 07 D33, D34 | **Mostly closed (PR 8):** `lock_timeout` 2 s and `statement_timeout` 10 s are defaults of every application connection ([04 §0.2](04-algorithmic-logic-and-control-flow.md#02-transaction-primitives)). Still open: Flyway's own connection has no `lock_timeout` | Config |
| G-10 | Outbox retention; clean-up of `daily_limit_usage`; 7-year audit retention | doc 07 D29; doc 03 §7.2, §8; Z6 | **Outbox closed (PR 9):** 30-day purge of final rows (MVP-ADR-27). `daily_limit_usage` clean-up and the 7-year retention mechanism are still missing | Yes |
| G-11 | Owner-role deletes are blocked only by REVOKE (no delete trigger) on never-deleted tables; the attempt tables have no TRUNCATE trigger | MVP-ADR-02 | `V3:211-212`, `V4:158`, `V5:13,173`; `V15` ([02 Recommendations](02-database-schema-design.md#recommendations) item 6) | Migration |
| G-12 | `audit.audit_logs.device` is never written | doc 03 §7.2 | `AuditLogRepository` INSERT column list | Yes |
| G-13 | A `CLOSED` wallet returns `500` on money paths; the state is unreachable | doc 07 D21, Z8 (accepted) | `WalletTransferService.java:407-408` | Yes |
| G-14 | No reversal or correction table ("corrections by reversal") | doc 07 D17 | Not implemented | Yes |
| G-15 | No explicit mapping for 406 or some binding exceptions (they return 500). `ReviewAlreadyRecordedException` is unmapped | MVP-ADR-19 | **Closed (PR 14, 2026-12-26):** Spring's 4xx exceptions keep their status under the `/error` code; every error body is JSON whatever `Accept` says (an error for a non-JSON `Accept` was a `500`); the review race is `409 INVALID_TRANSFER_STATE`; `ConstraintViolationException` stays `500` by decision (MVP-ADR-19 amendment) | No |
| G-16 | Metrics, tracing, dashboards; no load test | doc 04 §4.2, §6 | Actuator exposes `health,info` only | Yes |
| G-17 | Staff customer search; wallet-status read for ADMIN; staff dashboard | doc 05 F-ADMIN; doc 08 §4D D5 | **Closed (PR 12) for the search and the status read** (#41, #42; MVP-ADR-29). **Dashboard partly built (UI-B9, 2026-12-24):** `/admin` shows the pending KYC, held transfer and open investigation totals from the existing queue reads (screen S18). **ADMIN figures built (PR 18, 2026-12-27, MVP-ADR-30):** `GET /admin/dashboard` (#46a) gives customers and wallets per status, today's completed movements, transfers not completed by outcome, risk blocks, work waiting, failed emails and the last reconciliation run (doc 08 §4H.1 G2 closed); merchants and ledger lag are not shown | No |
| G-18 | Remaining daily allowance is not shown to the customer | — (UX) | **Closed (UI-B15, 2026-12-26):** `WalletLimitsResponse` adds today's used, held and remaining amounts and `limitDate` (doc 06 MVP-ADR-18 amendment), shown on My Wallet and the money pages (06 R13) | No |
| G-19 | No filters or search on History and Transfers | doc 05 §2.3 (backlog) | **History closed (PR 17, 2026-12-27):** server-side `type`, `from`, `to` on `GET /transactions` and `GET /transactions/monthly-totals` (MVP-ADR-11 amendment), shown on the Activity tab and the Overview. Still open: search, statements, and filters on Transfers | Yes |
| G-20 | The nginx `413` carries nginx's `$request_id` (not a UUID) as `correlationId` and no `X-Correlation-Id` header (INFERRED) | MVP-ADR-26 (body only) | `nginx.conf:41-47` | No (nginx) |
| G-21 | The service-level `page`/`size` messages of the investigation list and the audit-log read cannot be reached over HTTP: the controller `@Min`/`@Max` answer first with `<param>: invalid value` (INFERRED, cosmetic) | — | `AuditLogController.java:94-95`; `InvestigationController.java:69-71` | No |
| U1 | No per-route `document.title` | accessibility | **Closed** 2026-12-14 by UI-B2 (`routes/RouteFocus.tsx`) | No |
| U2 | No focus move or announcement on route change | accessibility | **Closed** 2026-12-14 by UI-B2 | No |
| U3 | Anonymous Home has no welcome text or call to action | UX | **Closed** 2026-12-26 by UI-B13 (B13-Q2): a welcome card with three factual steps, the simulated-money note, **Create an account** and **Sign in**; the health status stays | No |
| U5 | No mobile navigation pattern | UX | **Closed** 2026-12-14 by UI-B2: navigation drawer below `lg` | No |
| U6 | **Closed in UI-B11:** `UnsavedChangesGuard` on every form with unsent input (06 R20) | UX | none (06 R20) | No |
| U7 | Signed-in users are not redirected away from `/register`, `/verify` and the reset pages | UX | **Closed** 2026-12-22 by UI-B3: `auth/RedirectSignedIn.tsx` (B3-Q4) | No |
| U8 | Profile has no Refresh button or focus refetch, unlike the other data screens (D7) | doc 08 §4D D7 | **Closed** 2026-12-22 by UI-B4 (B4-Q4) | No |
| U9 | Not explained in the UI: KYC level "Full" gives tier "Verified" | MVP-ADR-18 | **Closed** 2026-12-22 by UI-B4: level hint (`kycText.ts` `LEVEL_HINT`, B4-Q6) | No |
| U10 | No in-app notice when a KYC decision or a held transfer is decided; email only | UX | **Partly closed** 2026-12-26 by UI-B13 (B13-Q3): notices for decisions this session saw happen, from memory only (a sent transfer seen held, then approved, rejected or expired; a KYC application seen under review, then approved), and the Overview names the KYC status while there is no wallet. Decisions made between visits still reach the customer by email only; an in-app inbox needs a backend notifications read | Optional |
| U11 | No "* Required field" legend (WCAG 3.3.2); no placeholders | UX | **Closed** 2026-12-24 by UI-B10. `Field` shows an `aria-hidden` `*` on required fields (`Field.tsx:29-38`); legend on the auth forms since UI-B3 (`RequiredLegend.tsx`), Profile and KYC (UI-B4), the money forms (UI-B5), the staff review and Wallet management forms (UI-B8), the Investigation close and Audit log filter forms (UI-B10). No placeholders, by design | No |
| U12 | No idle-session warning, although doc 05 §4 states a 30 min session expiry | doc 05 §4 | **Closed** 2026-12-26 by UI-B13 (B13-Q4, Q5): a warning 24 minutes after the last authenticated request in any tab, then a client sign-out at 29 minutes (never later than the server's 30, MVP-ADR-23) with "You were signed out after 30 minutes without activity." on /login; customers and staff | No |
| U13 | No copy action for the wallet number or IDs | UX | **Partly closed:** the wallet number on My Wallet (UI-B6, B6-Q7), transfer references (UI-B7), the KYC and transfer review IDs (UI-B8, B8-Q4) and the investigation IDs (UI-B10, B10-Q2); the audit-log table still has none (06 R19, doc 08 §5 backlog) | No |
| U14 | `ToastProvider` is mounted but no page calls `useToast` | doc 08 §4H U8 | **Closed** 2026-12-23 by UI-B6: the wallet-number Copy uses it; money results never do | No |
| U15 | The staff 429 countdown exists only on the customer search; other staff forms show the wait in the error notice | 06 R7 | **Closed** 2026-12-25 by UI-B12: every staff action that can get a 429 shows "Wait N s" while `Retry-After` runs | No |
| U16 | Staff list totals are never shown, although the API returns `totalElements` | 06 R9 | **Partly closed** 2026-12-24 by UI-B9: the Dashboard shows the three queue totals; the list pages still do not | No |
| U17 | Wallet management has no Refresh and no focus refetch; the status can go stale until the next search or action (INFERRED deliberate: each read is audited as `CUSTOMER_WALLET_READ`) | — | **Closed** 2026-12-25 by UI-B12 (B12-Q7): a Refresh on the Customer card, one read at a time with the actions, a failure keeps the summary with `RefreshFailed`; still no focus refetch | No |
| U18 | No link from an investigation to a staff transfer view (a blocked transfer was never held, so the review screen would `404`); audit-log rows link to nothing | — (PROPOSED only) | **Partly closed** 2026-12-25 by UI-B12 (B12-Q7): for a compliance officer, audit rows link to the submitted KYC application, the investigation and, on `TRANSFER_REVIEW` rows, the transfer review. The investigation-to-transfer link needs a staff transfer read (backend; doc 08 §5) | No |

U4 (the "Gateway" wording) is listed as X12 below.

## Documentation gaps and discrepancies

These are places where a document disagrees with the code, or with another document. The code was not changed.

| # | Discrepancy | Source A | Source B | Status at 0.2 |
| --- | --- | --- | --- | --- |
| D-01 | MVP-ADR-07 described JPA entities and mappers; the code uses JdbcClient only | doc 06 MVP-ADR-07 | `backend/pom.xml:68-72` | **Resolved (PR 8):** data-jpa replaced by `spring-boot-starter-jdbc`; MVP-ADR-07 amendment (2026-11-28). `controllersDoNotReturnEntities` stays as a vacuous guard (01 P-01) |
| D-02 | Doc 06 and doc 07 headers older than their content | doc 06:6-7; doc 07 header | their amendments | **Resolved (PR 13):** doc 06 "0.5 — through PR 13"; doc 07 "amended in place up to 2026-12-22" |
| D-03 | CLAUDE.md says doc 06 holds "MVP-ADR-01…19"; the register runs to MVP-ADR-29. CLAUDE.md's lock order omits `risk.sender_risk_state` (locked in a separate, earlier transaction) | `CLAUDE.md:9` | doc 06:7; `RiskAssessmentRepository.java:44-52` | **Open** (outside this skill's write scope) |
| D-04 | Doc 02 §2.3: no email for deposits and withdrawals; `fundingSource` and a `PENDING` status | doc 02 §2.3 | `MoneyMovementService`; `DepositRequest.java` | **Resolved (PR 13)** |
| D-05 | Doc 02 §1.2, §2.7 and doc 05 §7.1 roles | doc 02; doc 05 | `V7:56`; `SecurityConfig` | **Resolved (PR 13)** |
| D-06 | Doc 02 §1.3 correlation id from a gateway, UUID only | doc 02 §1.3 | `CorrelationId.java:17-26` | **Resolved (PR 13)** |
| D-07 | Doc 02 §1.7 422 for an unbalanced posting, `SERVICE_DEGRADED`, missing generic codes; §1.8 title; 403 vs 404 | doc 02 §1.7, §1.8, §1.10 | `ErrorCode.java`; MVP-ADR-03, -06, -19 | **Resolved (PR 13)** |
| D-08 | Doc 02 §2.1 verify-otp purposes omit `LOGIN` (which always fails) | doc 02 §2.1 | `VerifyOtpRequest:16` | **Resolved (PR 13)** |
| D-09 | Doc 02 §2.6/§2.7 list unimplemented endpoints as MVP | doc 02 §2.6, §2.7 | doc 06 MVP-ADR-12 | **Resolved (PR 13):** labelled Not Implemented, Planned or Out of Scope; listed in the doc 08 §5 backlog |
| D-10 | Doc 05 F-LEDGER, F-NOTIF, F-ADMIN describe the target system | doc 05 §3.2 | MVP-ADR-03, -12 | **Resolved (PR 13)** |
| D-11 | MVP-ADR-23 freeze wording; "placeholder secrets" in doc 06 §4; superseded reset-token wording | doc 06 MVP-ADR-19, -23, §4 | `SessionService.java:96-100`; `RequiredSecrets.java:71-97` | **Resolved (PR 13)** |
| D-12 | MVP-ADR-24 "Expiry" bullet omits the late customer cancel | doc 06 MVP-ADR-24 | `HeldTransferDecider#decide` | **Resolved (PR 13)** |
| D-13 | Doc 06 says `risk_assessments` stores a "band" | doc 06 | `V5:15-35` | **Resolved (PR 13)** |
| D-14 | MVP-ADR-01 module list omits `risk` | doc 06 MVP-ADR-01 | `ArchitectureRules.java:27-38` | **Resolved (PR 13)** |
| D-15 | Stale code comments: V1 header ("stay empty until PR 3/4"; merged migration, not editable); `WalletRepository` Javadoc says the database sets `version`; `ReviewAlreadyRecordedException` Javadoc says "the caller maps it" (**corrected in PR 14**); V9 says outbox rows are kept for good (acknowledged in `V13:2-3`) | `V1:5`; `WalletRepository.java:13-16`; `ReviewAlreadyRecordedException.java:8-9`; `V9` | `WalletRepository.java:139,181,199`; no caller found | **Open, backlog** (doc 08 §5, P-Q5) |
| D-16 | Doc 08 §4D AC 4 says "Complete KYC first"; the built text is "Complete KYC to continue." (the "confirm dialog" half is resolved: `ConfirmDialog` exists since UI-B1) | doc 08 §4D | `KycRequiredNotice.tsx:5` | **Open** (cosmetic) |
| D-17 | Doc 08 §4D lists `/admin/transfer-reviews/:id`; the code uses `:transferId` | doc 08 §4D | `router.tsx` | **Open** (cosmetic) |
| D-18 | The 0.1 discovery route count | Step 1 (0.1) | `router.tsx` | **Superseded:** the full route table is in [06 §1.3](06-ui-ux-and-form-design-specification.md#13-routes-and-guards) |
| D-19 | OpenAPI under-describes the contract: no pattern where a field has two `@Pattern`s; no `@LegalNamePart`; `minLength: 0` on `@NotBlank`; enums missing on the KYC review `status` filter and on response status fields; no `walletNumber` pattern on lookup; no `format: email` on the search email; `X-Correlation-Id`, `Set-Cookie`, `Location` and the CSRF headers not declared; no `servers` block; duplicated `RATE_LIMITED` lines on three operations | `openapi/openapi.json` | the DTOs ([03 §5.1](03-api-interface-specification.md#51-code-compared-with-openapiopenapijson)) | **Closed** 2026-12-28 by PR 19 (doc 08 §4T): combined and anchored ECMA-262 patterns, `minLength: 1` on `@NotBlank`, the `@LegalNamePart` rule in the description, closed enums on request value sets (the KYC review `status` filter included), known values in the description of response status fields (P19-Q1), the lookup `walletNumber` pattern, `X-Correlation-Id`, `Set-Cookie` and the CSRF headers declared (`Location` already was), `servers` `/`, one line per error code. Not added: `format: email` on the search email, because the server trims surrounding whitespace that a format check would refuse |
| D-20 | Doc 06 §4 "Rate limiting" row named only lookup and OTP as PostgreSQL-backed | doc 06 §4 | MVP-ADR-06 amendment, MVP-ADR-29; V15 | **Resolved (PR 13)** |
| D-21 | Doc 06 §4 heading said "checked in PR 7" above rows that describe PR 8–12; its audit row does not mention `AUDIT_LOG_READ`, `CUSTOMER_SEARCH` or `CUSTOMER_WALLET_READ` | doc 06 §4 | MVP-ADR-28, -29 | **Heading resolved (PR 13); audit row open** |
| D-22 | OpenAPI tag description "Staff: KYC decisions, transfer reviews, wallet freeze" on the three new controllers omits investigations, the audit log and customer search | `AuditLogController.java:39`; `CustomerSearchController.java:32`; `InvestigationController.java:46` | the endpoints | **Closed** 2026-12-28 by PR 19: one `AdminTag` description on every staff controller |
| D-23 | `common/scheduling/package-info.java:2-5` lists 8 jobs; there are 10 (outbox retention and customer-search purge missing) | code comment | `@Scheduled` grep | **Open** (code comment) |
| D-24 | The `application.yaml:104-105` comment lists fewer `SET LOCAL` users than the code (missing: staff review decision, review reminder, reconciliation, customer search) | `application.yaml:104-105` | `TransactionTimeouts#apply` callers | **Open** (04 R-D3) |
| D-25 | MVP-ADR-29 "Audit" gives `BOTH`/`NONE` as the `by` of a counted `400`; the code also writes `EMAIL`/`WALLET_NUMBER` with `INVALID` for a malformed value | doc 06 MVP-ADR-29 | `CustomerSearchService.java:164-173` | **Open** (doc wording) |
| D-26 | MVP-ADR-26 and doc 02 §1.7 say `413` applies "on every path"; `/internal/**` gets its `404` first (filter order +1 before +2; INFERRED) | doc 06 MVP-ADR-26; doc 02 §1.7 | `InternalPathBlockingFilter.java:24`; `RequestBodyLimitFilter.java:53` | **Open** (OQ-27) |
| D-27 | Configuration values written as literals in contract text: "(1 MiB)" in every 413 description and "10 per minute per ADMIN"; doc 02 states the same literal | `OpenApiDocumentation.java:117`; `CustomerSearchController.java:49-52`; doc 02 §2.7 | `app.http.max-request-body`, `app.admin.customer-search.limit` | **Closed** 2026-12-28 by PR 19 (P19-Q3): the contract names `app.http.max-request-body` and `app.admin.customer-search`; docs 02 and 06 keep the values |
| D-28 | OpenAPI lists `413` only on operations with a body; the filter applies to every request | `OpenApiDocumentation.java:112-118` | `RequestBodyLimitFilter.java:36-38` | **Closed** 2026-12-28 by PR 19: `413` on all 50 operations |
| D-29 | Route titles differ from page `h1`s: `/verify` "Verify your email" vs "Verify your account"; `/kyc` "Verification" vs "KYC verification"; `/withdraw` "Withdrawal" vs "Withdraw"; `/transactions` "Transactions" vs "History" | `router.tsx` | the pages | **Partly resolved:** `/verify` now "Verify your account" (UI-B3, B3-Q5), `/kyc` now "KYC verification" (UI-B4, B4-Q5), `/withdraw` heading now "Withdrawal" (UI-B5, B5-Q5); `/transactions` and `/transfers` share the h1 "Transactions" (UI-B7, B7-Q1). The remaining differences are deliberate: the document title names the tab (`/transfers` "Transfers") or the page (`/transfers/:id` "Transfer details", whose h1 is "Transfer receipt" when the transfer is completed). **Closed** 2026-12-23 |
| D-30 | MVP-ADR-29 B-Q6 calls the ADMIN page the "Customers screen"; the UI calls it "Wallet management" | doc 06 MVP-ADR-29 | `staffNav.ts`; `CustomerWalletPage.tsx` | **Open** (naming) |
| D-31 | Stale frontend comments: `InvestigationClose.tsx:17-18` says the browser checks only "not blank and not too long" (it applies every `requireReason` rule); `auth/roles.ts:1-3` lists only kyc, transfer-reviews and customers as staff paths | the comments | `investigationText.ts:61-74`; `router.tsx` | **Open** (code comments) |
| D-32 | Self-corrections of spec 0.1, all fixed in 0.2: `lock_timeout` 5 s (is 2 s); example wallet number `00000000001` (fails Luhn); paging message `page: must be at least 0` (is `page: invalid value`); the §4.6.8 risk example whose rules did not add up to its score; the error-code count "22 thrown, 20 never" (was 24/18; now 26/18 of 44); the §4.2 "Not present" list (modal, toasts, icons, skeleton, drawer and danger button all exist); Brand size, breakpoints, widths and Toast live region | spec 0.1 | the code | **Resolved (0.2)** |
| D-33 | Every single `@Pattern` was published unanchored and in Java syntax (`[0-9]{11}`, `ID_CARD\|PASSPORT`, `(?s)`), so a JSON Schema validator accepted values the server refuses | `openapi/openapi.json` (before PR 19) | `@Pattern` uses `matches()` (whole value) | **Closed** 2026-12-28 by PR 19 (P19-Q2): `ContractPattern` translates and anchors; untranslatable syntax fails the build; `openapi/pattern-examples.json` checked in Java and ECMA-262 |

## Frontend/backend inconsistencies and technical risks

### Client vs server (X)

| # | Item | Frontend | Backend | Impact |
| --- | --- | --- | --- | --- |
| X1 | Server field errors | Shows one error. Auth forms (UI-B3) and money forms (UI-B5) place it on the field | Returns only the first `FieldError`, in no guaranteed order (`GlobalExceptionHandler#handleValidation`) | With several invalid fields, which one is reported is unpredictable (INFERRED) |
| X2 | Email format on register and forgot-password | Checks for an `@` only (`validation.ts:21-29`) | `@Email` (`RegisterRequest.java:12-18`); every auth DTO also rejects Cc/Cs | A malformed address is caught only by the server |
| X3 | Phone format | Checks presence only | `\+[0-9]{8,15}` (`PhoneNumber.java:7`) | Error appears late, in the top notice |
| X4 | Email on login and verify | Requires an `@` | No `@Email` | Client is stricter; harmless |
| X5 | OTP shape and verify password | Exactly 6 digits (`maxLength=6`); password required | `@Size(64)`; password optional (a missing one fails as `INVALID_OTP`) | Intended. The `INVALID_OTP` text mentions only the code |
| X6 | Country code | Any `[A-Z]{2}` | Must also be on the ISO list (`CustomerProfileRules.java:33-38`) | "XX" fails only on the server |
| X7 | KYC text rules | Required and length only | No Cc/Cs/Cf; names must contain a letter | Caught only by the server (inline where the field is mapped) |
| X8 | Transfer `SYSTEM_ERROR` from risk evaluation | Treated as an unknown outcome ("could not confirm") | Nothing moved; not stored, so a retry runs a fresh evaluation | Cautious but misleading wording |
| X9 | Wallet frozen after a focus refetch | All three money pages replace the steps with the frozen notice after a `409` when the reload is frozen (UI-B5, B5-Q4; 06 §7.3) | Returns `409 WALLET_FROZEN` | One wasted request |
| X10 | Escape key | Closes freeze, cancel and staff panels, and every `ConfirmDialog`; on the money review step it goes back to the form (UI-B5, B5-Q1) | — | **Closed** 2026-12-23 (KYC submit moved to `ConfirmDialog` in UI-B4) |
| X11 | Length counting | KYC names and staff reasons count UTF-16 units | Domain rules count code points | The client can be stricter outside the BMP |
| X12 | Health panel | "Gateway is up/unreachable"; shows the raw `errorCode` | The MVP has no gateway | Wrong terminology |
| X13 | Hard-coded policy values | "last 5 passwords", 12/128 password lengths, "at most 24 hours" | Read from configuration | They will drift if the configuration changes |
| X14 | Dead error-code mappings | Maps `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `ACCOUNT_LOCKED`, `VERIFICATION_ATTEMPTS_EXCEEDED`, `SERVICE_DEGRADED` | Never thrown ([05 §5.4](05-error-handling-and-security-constraints.md#54-error-code-catalogue)) | Harmless |
| X15 | KYC 403 | "Your staff role does not allow this action."; the panel stays open | Also returned for a reviewer's own application (`KycReviewService.java:196`) | **Closed** 2026-12-25 by UI-B12 (06 R8): the text names both causes and the panel closes; no new error code |
| X16 | Staff reasons | 3-row textarea | Line breaks refused (client and server) | The input type invites rejected input |
| X17 | Late transfer reject | Client requires a valid reason | After the deadline the server expires the transfer whatever the body | The officer types a reason just to trigger the expiry |
| X18 | Approve 409 on KYC when a legal name is already set | "another officer has already decided" and reload | The application can still be `PENDING_REVIEW` (`KycReviewService.java:130-138`) | Approve may reappear (INFERRED rare) |
| X19 | Unused endpoints | Never calls #18, #19, #28 | Implemented | Informational; the UI calls 45 of 48 operations (PR 15 added two, both called) |
| X20 | Customer-search email | Trimmed, ≤ 254, refused only where `@Email` certainly refuses (`searchEmail.ts`, UI-B11) | `@Email @Size(254)`, no Cc/Cs, checked after the attempt is counted (`CustomerSearchService.java:303-308`) | Resolved in UI-B11 (06 R28): the browser still lets through, and the server may refuse, only what it leaves to the server: a quoted local part, an IP literal, a non-ASCII domain, a character outside the BMP in the local part |
| X21 | Customer-search wallet number | 11 digits only | Also the check digit, answered with the identical `404` without a wallet query | By design (MVP-ADR-29; INFERRED) |
| X22 | Audit-log Apply and Refresh | One read at a time: Apply, Refresh, Try again and the pager wait for the read in flight; a failed Refresh keeps the rows | Each successful read writes an `AUDIT_LOG_READ` row | **Closed** 2026-12-24 by UI-B10 (06 R26, R27): a double click sends one read |
| X23 | Dual staff roles | `AuditLogPage.tsx:94` prefers the ADMIN action list | The controller refuses a token with both roles (`403`) | **Unreachable:** `auth.users.role` holds one role (`ck_users_role`, `V7`) and the token carries `List.of(role)` (`AccessTokenIssuer.java:36`) |

### Technical risks

| # | Risk | Source |
| --- | --- | --- |
| R-01 | The business day comes from the application `Clock`, timestamps from the database clock; near Bangkok midnight, skew could put usage on a different day (INFERRED) | `BusinessDay.java:33`; `V2:157` |
| R-02 | The in-memory limiter and the access-denied cap are per instance. When the limiter table is full, new clients get 429 | MVP-ADR-06, -23 |
| R-03 | The backend container holds the `wallet_owner` password because Flyway runs at startup | MVP-ADR-02 |
| R-04 | Compose defaults to the `local` profile, so `/v3/api-docs` is reachable on 127.0.0.1:8080 | `compose.yaml:40` |
| R-05 | Offset pagination and full-scan reconciliation cost more as data grows. The investigation list (P8) has no supporting index; each audit-log page repeats a range `count(*)` (P9) | [02 §20.2](02-database-schema-design.md#202-flags-queries-without-a-fully-supporting-index-and-scaling-limits) |
| R-06 | Key columns on `daily_limit_usage`, `sender_risk_state` and both idempotency tables can be updated by `wallet_app` | [02 Recommendations](02-database-schema-design.md#recommendations) |
| R-07 | Accepted residuals: frequency-window edge skew; the review window starts at the transaction start time | `RiskAssessmentRepository.java:16-24`; MVP-ADR-24 |
| R-08 | Accepted residuals: phone squatting; burning a victim's OTP allowance; a shared NAT shares one lookup window; a customer-search hit confirms that a customer exists | MVP-ADR-20, -23, -29 |
| R-09 | The connection-level timeouts mean more `500 SYSTEM_ERROR` under contention; a full 31-day audit-log `count` at production volume could reach the 10 s statement timeout (INFERRED) | doc 08 §4F.7; 04 R-D2 |
| R-10 | Audit-log OFFSET pages can shift between requests when new rows commit; an investigation detail can lag a concurrent close by one read | doc 08a (PR 11); `InvestigationReviewService.java:22-27` |

## Recommended improvements

All items are PROPOSED and ranked roughly by value against effort. Each one needs an owner decision. Items that change dependencies, migrations, documented values or doc 06 decisions also need an "ask first" approval (CLAUDE.md).

| # | Improvement | Area | Detail |
| --- | --- | --- | --- |
| 1 | Align the client format checks with the server: E.164 phone, ISO country select, letter rule on names (the customer-search email check done in UI-B11) | UI | [06 R1–R2, R28](06-ui-ux-and-form-design-specification.md#recommendations); X2, X3, X6, X20 |
| 2 | **Done:** server field errors on the field in every form (auth forms in UI-B3, money forms in UI-B5) | UI | 06 R4 |
| 3 | Staff UX: 429 countdown everywhere, 403 handling, queue counts, decisions on `ConfirmDialog` | UI | 06 R6–R10, R24 (R6 done in UI-B11; R11, R26, R27 done or decided in UI-B8 and UI-B10) |
| 4 | Move the customer confirm panels to `ConfirmDialog` if the owner wants one pattern (the PR 10 pages moved onto the B1 tokens in UI-B10) | UI | OQ-31 |
| 5 | **Done (PR 19):** Make OpenAPI complete: patterns, enums, `minLength`, headers, `servers`, the tag description, configuration keys instead of literals (`format: email` left out, D-19) | API | D-19, D-22, D-27, D-28; [03 Recommendations](03-api-interface-specification.md#recommendations) |
| 6 | Correct the remaining stale comments and doc wording | Docs / code comments | D-03, D-15, D-21, D-23–D-25, D-30, D-31 |
| 7 | **Done (PR 14):** 406, the binding exceptions and `ReviewAlreadyRecordedException` mapped, with no new code | Backend | G-15 (closed) |
| 8 | Pin `READ_COMMITTED` on the customer search and the investigation close | Backend | 04 R-D1; OQ-23 |
| 9 | Batch the auth purges and add the session-purge indexes; key-immutability guards; the P8 index when `BLOCK` volume grows | DB | 02 Recommendations |
| 10 | Filters on History and Transfers (the remaining daily allowance was delivered in UI-B15) | Backend + UI | G-19 (G-18 closed) |
| 11 | HSTS, Permissions-Policy, HTTPS, SAST, image scanning, SBOM, secret manager, separate migration job, edge body limit before any deployment | Ops/Security | [05 §5.7](05-error-handling-and-security-constraints.md#57-security-control-table) |

## Unresolved decisions

These are open questions that the owner must decide. Rows marked **Answered** or **Decided** stay for traceability.

| # | Question | Sources |
| --- | --- | --- |
| OQ-01 | What maximum request body size should apply? **Decided:** 1 MiB (MVP-ADR-26, PR 8) | doc 07 D32 |
| OQ-02 | What minimum customer age applies, per country? | MVP-ADR-10 (2026-11-03) |
| OQ-03 | Do any of the doc 04 §1 / doc 05 §1.3 KPIs, or the doc 04 §6 observability items, apply to the MVP? | doc 04, doc 05; MVP-ADR-17 |
| OQ-04 | How do staff read audit rows? **Answered (PR 11):** API and screen (MVP-ADR-28) | doc 02 §2.7; MVP-ADR-03 Z5 |
| OQ-05 | What retention applies to `notification.notifications`? **Decided:** 30 days after a row becomes final (MVP-ADR-27, PR 9) | doc 07 D29 |
| OQ-06 | Timeouts for KYC, auth and the outbox. **Answered (PR 8):** connection defaults. Still open: a `lock_timeout` for Flyway migrations | doc 07 D33, D34; G-09 |
| OQ-07 | Should the unused JPA starter be removed? **Decided (PR 8):** removed | D-01 |
| OQ-08 | When should the smoke job become a required check? (`v1.0.0-mvp` was tagged on 2026-12-09) | doc 08 §1, §4E |
| OQ-09 | What is the correction workflow for approved KYC data? Should duplicate document references across customers be detected? | MVP-ADR-10 P5, P6; doc 07 D30, D31 |
| OQ-10 | How is an account set to FROZEN or SUSPENDED? **Answered (PR 12):** not in the MVP; rules recorded in the MVP-ADR-23 amendment | G-03 |
| OQ-11 | Should a 406 get an explicit mapping, with an existing or a new code? **Answered (PR 14, P14-Q1):** `406` under `VALIDATION_ERROR`, as `/error` answers it | G-15; MVP-ADR-19 |
| OQ-12 | Is `500` acceptable for `ReviewAlreadyRecordedException`, or should it map to `409 INVALID_TRANSFER_STATE`? **Answered (PR 14, P14-Q4):** `409 INVALID_TRANSFER_STATE` | D-15; G-15 |
| OQ-13 | Should doc 02 be annotated or descoped where doc 06 supersedes it? **Answered (PR 13):** labelled in place (P-Q1, P-Q2) | D-04, D-07, D-09 |
| OQ-14 | Should unauthenticated traffic outside `/auth/**` get a per-IP limit at application level? | G-08 |
| OQ-15 | Should `/actuator/info` and `/v3/api-docs/**` stay in `PUBLIC_PATHS` for every profile? | `SecurityConfig.java:70` |
| OQ-16 | What `CLOSED` wallet semantics apply once the state becomes reachable? | doc 07 D21 |
| OQ-17 | Is the app-clock vs DB-clock business day acceptable near midnight? | R-01; MVP-ADR-22 |
| OQ-18 | Should the PR 3 open risks be re-assessed (phone squatting, full limiter table, 403 audit volume)? | doc 08a |
| OQ-19 | What minimum length and character set should `documentReference` have? | `DocumentReference.java:13-15` |
| OQ-20 | Does a JSON string amount bind to `BigDecimal`? What timestamp precision applies? Should the reset-token format be documented? | 03 Open questions |
| OQ-21 | Should OpenAPI declare enums for every status filter and response status field? **Answered** 2026-12-27 (P19-Q1): closed enums for request filters and fields, known values in the description for responses | D-19 |
| OQ-22 | Initial status of staff bootstrap accounts (INFERRED `ACTIVE`); ordering of reminder officers; the V10 checks need re-reading | 04 Open questions |
| OQ-23 | Is the default `READ COMMITTED` intended for the customer search and the investigation close, or should it be pinned? | 04 R-D1 |
| OQ-24 | Is the audit-log `count` cost acceptable against the statement timeout at production volume? | R-09; 04 R-D2; 02 P9 |
| OQ-25 | At what volume should the P8 investigation index (and a P9 mitigation) be added? Is plain `CREATE INDEX` acceptable as a general rule for small tables? | 02 Recommendations |
| OQ-26 | Should OpenAPI descriptions name configuration keys instead of literal values? **Answered** 2026-12-27 (P19-Q3): yes | D-27 |
| OQ-27 | Does MVP-ADR-26 "every path" need to cover `/internal/**`, or should the wording exclude it? | D-26 |
| OQ-28 | Should nginx also send `X-Correlation-Id` on its own 413? | G-20 |
| OQ-29 | Should the route titles be aligned with the page `h1`s and nav labels? **Answered** by UI-B3 to UI-B7 (D-29 closed) | D-29 |
| OQ-30 | Should a customer who opens an unknown `/admin/...` path see "Not available" (current) or "Page not found"? | 06 §1.3 |
| OQ-31 | Should customer confirm panels stay inline, or move to `ConfirmDialog` like the newer staff screens? (Replaces Q-UX5) **KYC submit moved to `ConfirmDialog` in UI-B4 (B4-Q3); the money confirm steps stay on the page (UI-B5, B5-Q1)**; the self-freeze and cancel panels remain inline | 06 §4.2; UI-B3…B10 roadmap |
| OQ-32 | Should closing an investigation hand off to an ADMIN action (for example a freeze)? A compliance officer cannot open `/admin/customers`, and the detail shows no wallet number | 06 §6.11.6; `InvestigationDetailResponse.java:10-14` |
| OQ-33 | Should the doc 06 §4 audit row list the staff-read actions (`AUDIT_LOG_READ`, `CUSTOMER_SEARCH`, `CUSTOMER_WALLET_READ`)? Doc 06 is the decision register, so the owner decides | D-21 |
| Q-UX1 | Should the anonymous Home get a welcome text and call to action? Should the platform-status panel stay visible to signed-in users? | U3, X12 |
| Q-UX2 | Should signed-in users be redirected away from `/register`, `/verify` and the reset pages? **Answered 2026-12-22 (B3-Q4): yes, to their home** | U7 |
| Q-UX3 | Does the 30 min session expiry need an idle warning in the UI? | U12 |
| Q-UX4 | Should the UI explain that level "Full" gives tier "Verified"? **Answered 2026-12-22 (B4-Q6): yes, as hint text without amounts** | U9 |
| Q-UX6 | Should the three unused endpoints stay unused? | X19 |
| Q-UX7 | Should the password-history depth, review window and reset TTL be served by the API instead of hard-coded? | X13 |
| Q-UX8 | Should own-application and role refusals be told apart (a new code needs a doc 06 entry)? Preset KYC rejection reasons? | X15 |
| Q-UX9 | Should staff see the sender's transfer description (privacy; needs backend)? On phones, should tables scroll or stack? Is a theme toggle wanted? | 0.1 UI open questions |
| Q-UX10 | Is it intended that a frozen wallet found at transfer confirm replaces the confirm panel, while deposit and withdrawal keep it? **Answered 2026-12-23 (B5-Q4): no, all three replace it** | X9; 06 §7.3 |

Q-UX5 (inline vs modal confirm) is now OQ-31.

## Reconciliation results (Step 4)

Each row was checked in the main session against code read or grepped during this run (2026-12-22, working tree at `d7d904a` plus the PR 13 documentation edits).

| Check | Result |
| --- | --- |
| Forms vs DTOs | Consistent for field names and requiredness. New forms: customer search `{email, walletNumber}` ↔ `CustomerSearchRequest`; close `{outcome}` ↔ `CloseInvestigationRequest`; audit-log filters ↔ the nine `@RequestParam`s of `AuditLogController#list`. Rule mismatches are X2–X7, X11, X16, X17, X20, X21 |
| API calls vs endpoints | 45 of 48 operations are called (43 of 46 at the baseline; PR 15 added `getDeposit` and `getWithdrawal`); the three unused are X19. Every `frontend/src/api` admin call is typed against an `openapi.json` path (`api/admin.ts`, `investigations.ts`, `auditLogs.ts`). `/actuator/health` is outside OpenAPI, as expected |
| Field types vs columns | Money: JSON number, `BigDecimal`, `NUMERIC(19,2)`, at most 2 decimals: consistent. Wallet number: 11-digit string, `[0-9]{11}`, `char(11)`: consistent. Investigation `score` int 0–100 and `amount` scale 2: consistent |
| Validation | Client rules check format only, by design (D8). Differences are listed under X |
| Roles | UI guards (`COMPLIANCE_ROLES`, `ADMIN_ROLES`, `AUDIT_LOG_ROLES`, `STAFF_ROLES`) match the `SecurityConfig` path rules 4–6 and `@PreAuthorize`. A token carries exactly one role (X23): consistent |
| Workflows | UI step order matches the single-transaction services. The customer search re-reads the status after a freeze or unfreeze (#42); the close re-reads the detail after commit: consistent |
| Errors | Every error code an endpoint can return has a UI text, including `INVALID_INVESTIGATION_STATE`, `RATE_LIMITED` on the search (countdown) and `PAYLOAD_TOO_LARGE` (generic). Exceptions: the dead mappings (X14) and imprecise wordings (X5, X8, X18; X15 closed by UI-B12) |
| Status values | UI chips cover wallet, transfer, KYC, ledger, investigation (`OPEN`, `CLOSED`), account (`ACTIVE`, `FROZEN`, `SUSPENDED`) and audit result (`SUCCESS`, `FAILURE`, `DENIED`) values; they match the domain enums and SQL CHECKs. Unknown values are shown as sent: consistent |
| Actions | Every UI action has a backend capability. Backend capabilities with no UI: the 3 unused GETs (X19) and the jobs (expected) |
| Spot checks re-run in the main session | Filter order `@Order` +0/+1/+2 (`CorrelationIdFilter:26`, `InternalPathBlockingFilter:24`, `RequestBodyLimitFilter:53`); advisory locks (`LookupAttemptRepository.java:45-55`, `CustomerSearchAttemptRepository.java:40-45`); `SKIP LOCKED` on the outbox purge (`NotificationRepository.java:239`); `InvestigationService` list `REPEATABLE_READ` (82) and close without pinned isolation (145); `AuditLogReadService#search` `REPEATABLE_READ` (109); conditional close `UPDATE` (`InvestigationRepository.java:162-170`); single role per account (`V7`, `AccessTokenIssuer.java:36`); `v1.0.0-mvp` tag on `9d5c775`; MVP-ADR-23 suspension amendment (doc 06:462) |
