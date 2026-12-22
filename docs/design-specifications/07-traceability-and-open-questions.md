# 07 — Traceability and Open Questions

| Field | Value |
| --- | --- |
| Document | 07 — Traceability and Open Questions |
| Version | 0.1 |
| Baseline commit | `27dca4b33c94e3d94926be08c066f3a4f1540789` (`main`) |
| Date | 2026-11-27 |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01](01-overview-and-scope.md) · [02](02-database-schema-design.md) · [03](03-api-interface-specification.md) · [04](04-algorithmic-logic-and-control-flow.md) · [05](05-error-handling-and-security-constraints.md) · [06](06-ui-ux-and-form-design-specification.md) |

This document collects every Discrepancy, Gap and Open question reported by the eight analysis passes (architecture areas A–E, UI/UX 3a–3c), together with the main-session reconciliation (Step 4). Each item keeps its sources so it can be traced back. Nothing listed here was fixed in code. Status labels are explained in the [README](README.md#status-labels).

## Traceability matrix

How to read the columns:
- **FR** IDs are defined in [01 §8](01-overview-and-scope.md#8-functional-requirements).
- **Tables** refer to [02](02-database-schema-design.md).
- **API** gives the operation number from the [03 inventory](03-api-interface-specification.md#api-inventory).
- **Logic** refers to [04](04-algorithmic-logic-and-control-flow.md).
- **Screen** gives the screen id from [06 §3](06-ui-ux-and-form-design-specification.md#3-screen-inventory).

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
| FR-WAL-01/02 Wallet reads | `wallet.wallets` | #17–#20 | — | S02 | IMPLEMENTED (#18 and #19 unused by the UI) |
| FR-WAL-03 Deposit | `wallets`, `daily_limit_usage`, `idempotency_records`, `deposits`, ledger tables, `audit_logs`, `notifications` | #22 | §1, §2 | S12 / §6.8 | IMPLEMENTED |
| FR-WAL-04 Withdrawal | as deposit, using `withdrawals` | #23 | §1, §2 | S13 / §6.8 | IMPLEMENTED |
| FR-WAL-05 Self-freeze | `wallets`, `ledger_accounts`, `audit_logs` | #21 | §9 | S02 / §6.10 | IMPLEMENTED |
| FR-WAL-06 Admin freeze and unfreeze | as above, plus `notifications` | #31, #32 | §9 | S23 / §6.11.4 | IMPLEMENTED (no status read; GAP) |
| FR-LKP-01 Lookup | `lookup_attempts`, `wallets`, `audit_logs` | #24 | §3 | S14 / §6.9 | IMPLEMENTED |
| FR-TRF-01 Transfer | `transfers`, `transfer.idempotency_records`, risk tables, wallet and ledger tables | #25 | §4, §5 | S14 / §6.9 | IMPLEMENTED |
| FR-TRF-02/03 Transfer reads | `transfers` | #26–#28 | §8 | S15, S16 | IMPLEMENTED (#28 unused by the UI) |
| FR-TRF-04 Cancel | `transfers`, `risk_reviews`, `wallets`, `daily_limit_usage` | #29 | §6.1 | S14, S16 / §6.10 | IMPLEMENTED |
| FR-RISK-01/02 Risk scoring and investigation | `sender_risk_state`, `risk_assessments`, `risk_rule_hits`, `investigations` | (inside #25) | §5 | S22 (risk section) | IMPLEMENTED (investigations are opened, and listed, read and closed by a `COMPLIANCE_OFFICER` since PR 10) |
| FR-REV-01/02 Transfer review | `transfers`, `risk_reviews`, wallet and ledger tables | #37–#40 | §6.2 | S21, S22 / §6.11.3 | IMPLEMENTED |
| FR-REV-03 Expiry and reminder | `transfers`, `notifications` | — | §6.3, §6.4 | — | IMPLEMENTED |
| FR-HIST-01 History | `ledger.ledger_entries`, `ledger_accounts` | #30 | §8 | S17 | IMPLEMENTED |
| FR-NOTIF-01/02 Email | `notification.notifications` | — | §12 | — | IMPLEMENTED |
| FR-AUD-01 Audit | `audit.audit_logs` | — | 05 §5.7 row 19 | — | IMPLEMENTED; staff read path since PR 11 (MVP-ADR-28) |
| FR-REC-01 Reconciliation | read-only, all money tables | — | §7 | — | IMPLEMENTED |

## Missing implementation

These are GAPs: functionality that a document or an ADR requires or targets, but that is missing or incomplete in the code.

| # | Gap | Required by | Code state | Needs backend? |
| --- | --- | --- | --- | --- |
| G-01 | Investigation list and close | doc 05 F-RISK; MVP-ADR-24 Q13 (documented gap) | **Closed (PR 10):** `GET /api/v1/admin/investigations`, `GET …/{id}`, `POST …/{id}/close`, COMPLIANCE_OFFICER only, with a staff screen (MVP-ADR-24 Q13 amendment) | Yes |
| G-02 | Staff audit-log read API | doc 02 §2.7 `GET /admin/audit-logs`; MVP-ADR-03 Z5 ("read by staff only") | **Closed (PR 11):** `GET /api/v1/admin/audit-logs` for ADMIN and COMPLIANCE_OFFICER, each limited to its category, with a read-only staff screen (MVP-ADR-28) | Yes |
| G-03 | No writer for user `FROZEN`/`SUSPENDED`. A wallet freeze does not end sessions | MVP-ADR-23 ("freeze takes effect at once") | `UserStatus.java:7-8`; the only status update is `activatePending`. **Wording resolved (PR 12):** MVP-ADR-23 amendment: suspension is not in the MVP, a wallet freeze does not end sessions, rules recorded for later | Yes |
| G-04 | Maximum request body size | MVP-ADR-06 T4; doc 07 D32 | Not configured | Config |
| G-05 | HSTS, Permissions-Policy, HTTPS; no backend CSP | doc 06 §4 (accepted) | `nginx.conf:30-33` | Deployment |
| G-06 | SAST, image scanning, SBOM | doc 06 §4; doc 04 §4.1 (accepted) | `.github/workflows/*` | CI |
| G-07 | Field-level encryption of Restricted data; MFA, step-up auth, breached-password check; ledger hash checksums; JWT rotation (JWKS/KMS) | doc 03 §2.2, §4.2, §5.1; MVP-ADR-12, -23 (accepted) | Not implemented | Yes |
| G-08 | Distributed rate limiter; unauthenticated non-auth paths are not limited (INFERRED) | MVP-ADR-06 | `RateLimiter` is in memory; `RateLimitFilter.java:66` | Yes |
| G-09 | D14 timeouts missing on KYC decisions, auth, purges and outbox; no migration `lock_timeout` | doc 07 D33, D34 | `application.yaml:99-105` lists the money, risk, lookup, freeze, cancel and expiry paths only | Yes |
| G-10 | No retention or purge for the outbox; no clean-up of `daily_limit_usage`; no 7-year retention mechanism | doc 07 D29; doc 03 §7.2, §8; Z6 | No jobs | Yes |
| G-11 | Owner-role deletes are blocked only by REVOKE (no delete trigger) on never-deleted tables | MVP-ADR-02 | `V3:211-212`, `V4:158`, `V5:13,173` | Migration |
| G-12 | `audit.audit_logs.device` is never written | doc 03 §7.2 | `AuditLogRepository` INSERT column list | Yes |
| G-13 | A `CLOSED` wallet returns `500` on money paths; the state is unreachable | doc 07 D21, Z8 (accepted) | `WalletTransferService.java:407-408` | Yes |
| G-14 | No reversal or correction table ("corrections by reversal") | doc 07 D17 | Not implemented | Yes |
| G-15 | No explicit mapping for 406 or some binding exceptions (they return 500). `ReviewAlreadyRecordedException` is unmapped | MVP-ADR-19 (generic errors) | `GlobalExceptionHandler` | Yes |
| G-16 | Metrics, tracing, dashboards; no load test | doc 04 §4.2, §6 | Actuator exposes `health,info` only | Yes |
| G-17 | Staff customer search; wallet-status read for ADMIN; staff dashboard | doc 05 §7 F-ADMIN; doc 08 §4D D5 (backlog) | **Closed (PR 12) for search and the wallet-status read:** `POST /api/v1/admin/customers/search`, `GET …/{customerId}/wallet` (MVP-ADR-29). Staff dashboard still not built | Yes |
| G-18 | Remaining daily allowance is not shown to the customer | — (UX) | `WalletLimitsResponse` holds configured limits only | Yes |
| G-19 | No filters or search on History and Transfers | doc 05 §2.3 (backlog) | Only `page` and `size` | Yes |
| U1 | No per-route `document.title` | accessibility | **Closed** 2026-12-14 by UI-B2 (`routes/RouteFocus.tsx`) | No |
| U2 | No focus move or announcement on route change | accessibility | **Closed** 2026-12-14 by UI-B2: focus moves to the new page's heading | No |
| U3 | Anonymous Home has no welcome text or call to action | UX | `HomePage.tsx:13-20` | No |
| U5 | No mobile navigation pattern; only one breakpoint | UX | **Closed** 2026-12-14 by UI-B2: navigation drawer below `lg` | No |
| U6 | No unsaved-changes guard on any form | UX | none | No |
| U7 | Signed-in users are not redirected away from `/register`, `/verify` and the reset pages | UX | `router.tsx:41-45` | No |
| U8 | Profile has no Refresh button or focus refetch, unlike the other data screens (D7) | doc 08 §4D D7 | `ProfilePage.tsx:53-63` | No |
| U9 | Not explained in the UI: KYC level "Full" gives tier "Verified" | MVP-ADR-18 | `kycText.ts`, `walletText.ts` | No |
| U10 | No in-app notice when a KYC decision or a held transfer is decided; email only | UX | D7 rules out polling | Optional |
| U11 | No visible required-field indicator; no placeholders | UX | Grep | No |
| U12 | No idle-session warning, although doc 05 §4 states a 30 min session expiry | doc 05 §4 | none | No |
| U13 | No copy action for the wallet number or IDs | UX | `WalletDashboard.tsx:112-113` | No |

U4 (the "Gateway" wording) is listed as X12 below.

## Documentation gaps and discrepancies

These are places where a document disagrees with the code, or with another document. The code was not changed.

| # | Discrepancy | Source A | Source B |
| --- | --- | --- | --- |
| D-01 | MVP-ADR-07 describes JPA entities and mappers, but the code uses JdbcClient only. `spring-boot-starter-data-jpa` and `ddl-auto: validate` are still configured. The MVP-ADR-07 test note is also stale. The ArchUnit rule `controllersDoNotReturnEntities` passes only because there are no entities | doc 06:173 | `backend/pom.xml:70`; `application.yaml:28-31`; doc 06:229 (MVP-ADR-10 amendment); `ArchitectureRules.java:79-101, 253-260` |
| D-02 | The doc 06 header says "Version 0.4 — PR 5a", but the document contains PR 7 content. The doc 07 header says 2026-10-30, but it has amendments up to 2026-11-14 | doc 06:6-7; doc 07:2-7 | doc 06:650; doc 07:386-391 |
| D-03 | CLAUDE.md says doc 06 holds "MVP-ADR-01…19", but the register runs to MVP-ADR-25. CLAUDE.md's lock order also omits `risk.sender_risk_state`, which is locked by an upsert in a separate, earlier transaction | CLAUDE.md | doc 06; `RiskAssessmentRepository.java:44-52` |
| D-04 | Doc 02 §2.3 says no email is sent for deposits and withdrawals, but the code writes `DEPOSIT_COMPLETED` and `WITHDRAWAL_COMPLETED` outbox rows. Doc 02's deposit table also describes `fundingSource` and a `PENDING` card status | doc 02:159, :186 | `MoneyMovementService:90-93, 317-320`; `DepositRequest.java:36-38`; doc 06:553 |
| D-05 | Doc 02 §1.2 roles (`CUSTOMER, MERCHANT, ADMIN`) and §2.7 ("role `ADMIN`") do not match the code (`CUSTOMER, ADMIN, COMPLIANCE_OFFICER`); doc 06 governs. Doc 05 §7.1 has the same issue | doc 02:26, :287; doc 05:274 | `V7:56`; `SecurityConfig:101-109` |
| D-06 | Doc 02 §1.3 says the gateway generates the correlation id and that it is a uuid. The code generates it in `CorrelationIdFilter` and accepts any `[A-Za-z0-9._-]{1,64}` | doc 02 §1.3 | `CorrelationId.java:17-26` |
| D-07 | Doc 02 §1.7 maps an unbalanced posting to 422, lists `SERVICE_DEGRADED` (also in §1.10), and omits the generic MVP codes. Its §1.8 title still names a gateway and Redis. Doc 02 contradicts itself on 403 vs 404 for ownership | doc 02 §1.7, §1.8, §1.10 | `ErrorCode.java`; MVP-ADR-03, -06, -19 |
| D-08 | Doc 02 §2.1 lists verify-otp purposes `REGISTRATION\|PASSWORD_RESET`, but the code also accepts `LOGIN`, which always fails | doc 02 §2.1 | `VerifyOtpRequest:16` |
| D-09 | Doc 02 §2.6 and §2.7 list endpoints as "core [MVP]" that are neither implemented nor descoped in doc 06: notifications inbox, admin dashboard, customer list, admin transactions, fraud alerts, RBAC, audit logs | doc 02:284-300 | doc 06 MVP-ADR-12:250 |
| D-10 | Doc 05 F-LEDGER (asynchronous posting), F-NOTIF and F-ADMIN still describe the target system and do not point to doc 06 | doc 05:56, :169-175 | MVP-ADR-03, -12 |
| D-11 | The MVP-ADR-23 amendment says freeze takes effect at once through the session check. No code sets a user to FROZEN (G-03). The doc 06 §4 wording "placeholder secrets" is broader than what the code does (format checks only). The superseded reset-token wording (2026-11-02) is not marked as superseded | doc 06 MVP-ADR-19, -23, §4 | `SessionService.java:96-100`; `RequiredSecrets.java:71-97` |
| D-12 | Doc 06 MVP-ADR-24 "Expiry" bullet covers admin actions only. The code also expires the transfer on a late customer cancel (amendment D2) | doc 06 MVP-ADR-24 | `HeldTransferDecider#decide` |
| D-13 | Doc 06:463 says `risk_assessments` stores a "band", but there is no band column (`decision` maps one-to-one to the band) | doc 06:463 | `V5:15-35`; doc 06:76 |
| D-14 | MVP-ADR-01's main module list omits `risk`; only the amendment adds it | doc 06 MVP-ADR-01 | `ArchitectureRules.java:27-38` |
| D-15 | Stale code comments: the V1 header says auth/usr/notification "stay empty until PR 3/4" (this is a merged migration and must not be edited). The `WalletRepository` Javadoc says the database sets `version`. The `ReviewAlreadyRecordedException` Javadoc says "the caller maps it" | `V1:5`; `WalletRepository.java:13-16`; `ReviewAlreadyRecordedException.java:8-9` | `WalletRepository.java:139,181,199`; no caller found by grep |
| D-16 | Doc 08 §4D says there is a shared "confirm dialog" component, but there is none. Acceptance criterion AC 4 says "Complete KYC first", but the built text is "Complete KYC to continue." | doc 08:511, :521 | `KycDecision.tsx:33-34` and others; `KycRequiredNotice.tsx:5` |
| D-17 | Doc 08 lists the route `/admin/transfer-reviews/:id`, but the code uses `:transferId` (cosmetic) | doc 08:513 | `router.tsx:78` |
| D-18 | The discovery summary counted 22 routes. The router has 21 screen routes plus 2 catch-all routes | Step 1 discovery | `router.tsx:34-91` |
| D-19 | OpenAPI under-describes the contract: no patterns where a field has two `@Pattern`s (transfer description, deposit reference, reason fields); no `@LegalNamePart`; `minLength: 0` on `@NotBlank` fields; no enums or `walletNumber` pattern; `X-Correlation-Id`, `Set-Cookie` and the CSRF headers are not declared; no `servers` block. The reject-transfer body is marked required although the server accepts it as optional (intentional) | `openapi/openapi.json:56-74, 115-134, 200-209, 574-595, 996-1006, 4842-4849` | the DTO records ([03 §5](03-api-interface-specification.md#5-cross-check-against-openapiopenapijson-and-doc-02)) |

## Frontend/backend inconsistencies and technical risks

### Client vs server (X)

| # | Item | Frontend | Backend | Impact |
| --- | --- | --- | --- | --- |
| X1 | Server field errors | Shows one error. Auth and money forms put it in the top notice only | Returns only the first `FieldError`, in no guaranteed order (`GlobalExceptionHandler.java:72-76`) | With several invalid fields, which one is reported is unpredictable (INFERRED) |
| X2 | Email format on register and forgot-password | Checks for an `@` only (`validation.ts:21-29`) | `@Email` (`RegisterRequest.java:12-18`) | A malformed address is caught only by the server |
| X3 | Phone format | Checks presence only (`RegisterPage.tsx:47`) | `\+[0-9]{8,15}` (`PhoneNumber.java:7`) | Error appears late, in the top notice |
| X4 | Email on login and verify | Requires an `@` | No `@Email` | Client is stricter; harmless |
| X5 | OTP shape and verify password | Exactly 6 digits; password required | `@Size(64)`; password optional (a missing one fails as `INVALID_OTP`) | Intended. But the `INVALID_OTP` text mentions only the code, although a wrong password also triggers it |
| X6 | Country code | Any `[A-Z]{2}` | Must also be on the ISO list (`CustomerProfileRules.java:33-38`) | "XX" fails only on the server. The field is labelled "Country code" but errors say "Country" |
| X7 | KYC text rules | Required and length only | No Cc/Cs/Cf characters; names must contain a letter; the reason must not contain the document reference | Caught only by the server (inline where the field is mapped) |
| X8 | Transfer `SYSTEM_ERROR` from risk evaluation | Treated as an unknown outcome ("could not confirm") | Nothing moved, and the error is not stored, so a retry runs a fresh evaluation | Cautious but misleading wording |
| X9 | Wallet frozen after a focus refetch | Deposit/withdraw confirm stays enabled | Returns `409 WALLET_FROZEN` | One wasted request (Transfer hides its steps; MoneyMovementPage does not) |
| X10 | Escape key | Closes freeze, cancel and staff panels | — | KYC submit and money confirm panels ignore it |
| X11 | Length counting | KYC names and KYC/freeze reasons count UTF-16 units | Domain rules count code points | The client can be stricter for characters outside the BMP |
| X12 | Health panel | "Gateway is up/unreachable"; shows the raw `errorCode` to every user (`HealthStatus.tsx:21-22,50-52`) | The MVP has no gateway | Wrong terminology; technical codes shown to customers |
| X13 | Hard-coded policy values | The client hard-codes "last 5 passwords", the 12/128 password lengths and "at most 24 hours" | The server reads them from configuration (`application.yaml:191-192, 322-325`) | They will drift if the configuration changes |
| X14 | Dead error-code mappings | The client maps `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `ACCOUNT_LOCKED`, `VERIFICATION_ATTEMPTS_EXCEEDED`, `SERVICE_DEGRADED` | Never thrown ([05 §5.4](05-error-handling-and-security-constraints.md#54-error-code-catalogue)) | Harmless |
| X15 | KYC 403 | "Your staff role does not allow this action."; the panel stays open | The same 403 is also returned when a reviewer tries to decide their own application (`KycReviewService.java:196`) | Inaccurate wording and a pointless retry. The transfer flow closes its panel on 403 |
| X16 | Staff reasons | 3-row textarea, which invites line breaks | Line breaks are refused (client and server) | The input type invites input that is then rejected |
| X17 | Late transfer reject | The client requires a valid reason | After the deadline the server expires the transfer whatever the body says | The officer must type a reason just to trigger the expiry |
| X18 | Approve 409 on KYC when a legal name is already set | Shows "another officer has already decided" and reloads | The application can still be `PENDING_REVIEW` (`KycReviewService.java:130-138`) | Approve may reappear (INFERRED rare) |
| X19 | Unused endpoints | The UI never calls `GET /wallet/balance`, `/wallet/status` or `/transfers/{id}/status` | Implemented | Informational; covered by other calls |

### Technical risks

| # | Risk | Source |
| --- | --- | --- |
| R-01 | The business day comes from the application `Clock`, but timestamps come from the database clock. Near Bangkok midnight, clock skew could put usage on a different day from its timestamps (INFERRED) | `BusinessDay.java:33`; `V2:157` |
| R-02 | The in-memory limiter and the access-denied cap are per instance. When the limiter table is full, new clients get 429 | MVP-ADR-06, -23 |
| R-03 | The backend container holds the `wallet_owner` password because Flyway runs at startup | MVP-ADR-02 |
| R-04 | Compose defaults to the `local` profile, so `/v3/api-docs` is reachable on 127.0.0.1:8080 | `compose.yaml:40` |
| R-05 | Offset pagination and full-scan reconciliation cost more as data grows. `deleteEnded` on sessions has no supporting index. `findActiveIdsByRole` scans all users | [02 §20.2](02-database-schema-design.md#202-flags-queries-without-a-fully-supporting-index-and-scaling-limits) |
| R-06 | Key columns on `daily_limit_usage`, `sender_risk_state` and both idempotency tables can be updated by `wallet_app` (no guard trigger) | [02 Recommendations](02-database-schema-design.md#recommendations) |
| R-07 | Accepted residuals: frequency-window edge skew (bounded by the lock wait); the review window starts at the transaction start time (L4) | `RiskAssessmentRepository.java:16-24`; MVP-ADR-24 |
| R-08 | Accepted residuals: phone squatting; burning a victim's OTP allowance; a shared NAT shares one lookup window | MVP-ADR-20, -23 |

## Recommended improvements

All items are PROPOSED and ranked roughly by value against effort. Each one needs an owner decision. Items that change dependencies, migrations, documented values or doc 06 decisions also need an "ask first" approval (CLAUDE.md).

| # | Improvement | Area | Detail |
| --- | --- | --- | --- |
| 1 | Align the client format checks with the server: E.164 phone, ISO country select, `maxLength=11` on wallet number, letter rule on names | UI | [06 R1–R2](06-ui-ux-and-form-design-specification.md#recommendations) |
| 2 | Put server field errors on the field in every form; return to the form step for money note errors | UI | 06 R4 |
| 3 | Fix the staff UX details: one-line reason with counter, 429 countdown, 403 handling, decision below the evidence, queue counts, danger buttons | UI | 06 R6–R11 |
| 4 | Accessibility: route titles, focus on navigation, Escape on every confirm panel, `RefreshFailed` as a live region | UI | 06 R14 |
| 5 | Make OpenAPI complete: patterns, enums, `minLength`, headers, `servers` | API | [03 Recommendations](03-api-interface-specification.md#recommendations) |
| 6 | Correct stale docs: doc 02 (§1.2, §1.3, §1.7, §1.8, §2.3, §2.6/2.7), doc 05 F-*, doc 06 headers and MVP-ADR-07/-23/-24 wording, CLAUDE.md ADR range and lock order | Docs | D-01 to D-14 |
| 7 | Remove the unused JPA starter, or record why it stays (dependency change: ask first) | Backend | D-01 |
| 8 | Map 406, the binding exceptions and `ReviewAlreadyRecordedException` explicitly (a new code would need a doc 06 entry) | Backend | G-15 |
| 9 | Batch the auth purges and add the session-purge indexes; add key-immutability guards (migrations) | DB | 02 Recommendations |
| 10 | Body-size limit, D14 or role-level timeouts, outbox retention (owner values) | Backend | G-04, G-09, G-10 |
| 11 | ADMIN wallet-status read and customer search; remaining daily limit; investigation list and close; audit read path | Backend + UI | G-01, G-02, G-17, G-18 |
| 12 | HSTS, Permissions-Policy, HTTPS, SAST, image scanning, SBOM, secret manager, separate migration job before any deployment | Ops/Security | [05 §5.7](05-error-handling-and-security-constraints.md#57-security-control-table) |

## Unresolved decisions

These are open questions that the owner must decide. None was resolved in this specification.

| # | Question | Sources |
| --- | --- | --- |
| OQ-01 | What maximum request body size should apply? | MVP-ADR-06 T4; doc 07 D32 |
| OQ-02 | What minimum customer age applies, per country? | MVP-ADR-10 (2026-11-03) |
| OQ-03 | Do any of the doc 04 §1 / doc 05 §1.3 KPIs, or the doc 04 §6 observability items, apply to the MVP? | doc 04, doc 05; MVP-ADR-17 |
| OQ-04 | How do staff read audit rows: database access only, or `GET /admin/audit-logs`? **Answered (PR 11):** through the API and screen (MVP-ADR-28) | doc 02 §2.7; MVP-ADR-03 Z5 |
| OQ-05 | What retention period applies to `notification.notifications`, given the `TRANSFER_REVIEW_EXPIRING` constraint? | MVP-ADR-25; doc 07 D29 |
| OQ-06 | Should there be a migration `lock_timeout`, a role-level timeout default, and D14 timeouts for KYC decisions, auth and the outbox? | doc 07 D33, D34; 04 §10.2 |
| OQ-07 | Should the unused JPA starter and `spring.jpa.*` be removed? | D-01 |
| OQ-08 | When should the smoke job become a required check? When should `v1.0.0-mvp` be tagged? | doc 08 §1, §4E |
| OQ-09 | What is the correction workflow for approved KYC data? Should duplicate document references across customers be detected? | MVP-ADR-10 P5, P6; doc 07 D30, D31 |
| OQ-10 | How and by whom is an account set to FROZEN or SUSPENDED? Should a wallet freeze end the customer's sessions? **Answered (PR 12):** not in the MVP; a wallet freeze keeps sessions; rules for later in the MVP-ADR-23 amendment | G-03; MVP-ADR-23 |
| OQ-11 | Should a 406 get an explicit mapping, and with an existing error code or a new one? | G-15; MVP-ADR-19 |
| OQ-12 | Is `500` acceptable for `ReviewAlreadyRecordedException`, or should it map to `409 INVALID_TRANSFER_STATE`? | D-15 |
| OQ-13 | Should doc 02 §1.7, §1.8, §1.10 and §2.6/2.7 be annotated, or formally descoped, where doc 06 supersedes them? | D-04, D-07, D-09 |
| OQ-14 | Should unauthenticated traffic outside `/auth/**` get a per-IP limit at application level? | G-08 |
| OQ-15 | Should `/actuator/info` and `/v3/api-docs/**` stay in `PUBLIC_PATHS` for every profile? | `SecurityConfig.java:70` |
| OQ-16 | What `CLOSED` wallet semantics apply (error code, idempotency, audit) once the state becomes reachable? | doc 07 D21 |
| OQ-17 | Is the app-clock vs DB-clock business day acceptable near midnight? | R-01; MVP-ADR-22 |
| OQ-18 | Should the PR 3 open risks be re-assessed (phone squatting, full limiter table, 403 audit volume)? | 08a:218-223 |
| OQ-19 | What minimum length and character set should `documentReference` have? | `DocumentReference.java:13-15` |
| OQ-20 | Does a JSON string amount such as `"100.00"` bind to `BigDecimal`? What timestamp precision applies? Should the reset-token format be documented? | 03 Gaps |
| OQ-21 | Should OpenAPI declare enums for the status, tier, type, direction and decision fields? | D-19 |
| OQ-22 | What is the initial status of staff bootstrap accounts (INFERRED ACTIVE)? In what order are reminder officers selected? The V10 checks need re-reading | 04 Open questions |
| Q-UX1 | Should the anonymous Home get a welcome text and call to action? Should the platform-status panel stay visible to signed-in users? | U3, X12 |
| Q-UX2 | Should signed-in users be redirected away from `/register`, `/verify` and the reset pages? | U7 |
| Q-UX3 | Does the 30 min session expiry need an idle warning in the UI? | U12 |
| Q-UX4 | Should the UI explain that level "Full" gives tier "Verified"? | U9 |
| Q-UX5 | Should confirm steps stay inline, or become true modal dialogs? (This would replace an as-built pattern) | D-16 |
| Q-UX6 | Should the three unused endpoints stay unused, or back lighter refreshes? | X19 |
| Q-UX7 | Should the password-history depth, review window and reset TTL be served by the API instead of hard-coded? | X13 |
| Q-UX8 | Should own-application and role refusals be told apart? (A new error code would need a doc 06 entry.) Should there be preset KYC rejection reasons? | X15 |
| Q-UX9 | Should staff see the sender's transfer description (privacy decision; needs backend)? On phones, should tables scroll or stack? Is a theme toggle wanted? | 3a/3c open questions |

## Reconciliation results (Step 4)

Each row was checked in the main session against code read or grepped during this run.

| Check | Result |
| --- | --- |
| Forms vs DTOs | Consistent for field names and requiredness. Rule mismatches are X2–X7, X11, X16, X17 |
| API calls vs endpoints | 37 of 40 operations are called. No UI call lacks an endpoint (`/actuator/health` is outside OpenAPI, as expected). The three unused operations are X19 |
| Field types vs columns | Money is a JSON number in the UI, `BigDecimal` in the DTOs and `NUMERIC(19,2)` in the database, with at most 2 decimals everywhere: consistent. Wallet number: the UI string is 11 digits, the DTO `[0-9]{11}` and the column `char(11)`: consistent |
| Validation | Client rules check format only, by design (D8). Differences are listed under X |
| Roles | UI guards match the `SecurityConfig` path rules and `@PreAuthorize`. `CUSTOMER_ROLES`, `COMPLIANCE_ROLES` and `ADMIN_ROLES` match the server: consistent |
| Workflows | UI step order (form → confirm → POST → result) matches the single-transaction services. Key reuse on an unknown outcome matches the idempotency engine: consistent |
| Errors | Every error code an endpoint can return has a UI text, except the dead mappings (X14) and imprecise wordings (X5, X8, X15, X18) |
| Status values | UI chips cover the wallet (`ACTIVE`, `FROZEN`, `CLOSED`), transfer (6 statuses), KYC (4 plus `NONE`) and ledger (`POSTED`; it also maps `PENDING_POST` and `FAILED_POST`, which are never sent in the MVP) values. They match the domain enums and SQL CHECKs. Unknown values are shown as sent: consistent |
| Actions | Every UI action has a backend capability. Backend capabilities with no UI: the 3 unused GETs (X19) and the jobs (expected). Investigation close (G-01) has an endpoint since PR 10 and audit read (G-02) since PR 11 |
| Spot checks re-run in the main session | All confirmed: phone check (`RegisterPage.tsx:47` vs `PhoneNumber.java:7`); country pattern (`ProfilePage.tsx:36`); 0 placeholders, 0 `md:`/`lg:` classes, 0 `<dialog>`; OpenAPI `description` is `{"type":"string"}`; `ChangePasswordPage.tsx:60` clears the current password; JPA starter at `pom.xml:70` with 0 `@Entity`; no writer for `FROZEN`/`SUSPENDED`; `PUBLIC_PATHS` at `SecurityConfig.java:70`; V1–V12; doc 06 runs to MVP-ADR-25; `sender_risk_state` upsert at `RiskAssessmentRepository.java:47` |
| Answered from the other pass | The 3b question "is a risk-evaluation `SYSTEM_ERROR` stored?" is answered no (2d, 2e). The 3b question "does a refused reset keep the token usable?" is answered yes (2c, `PasswordService:287-306`) |
