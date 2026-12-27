# 01 — Overview and Scope

| Field | Value |
| --- | --- |
| Document | 01 — Overview and Scope |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`); working tree includes the PR 13 documentation edits |
| Date | 2026-12-22 |
| Status | Draft (as-built specification) |
| Changes since 0.1 | PR 8 (body limit, lock timeouts, JPA removal; MVP-ADR-26), UI-B1, UI-B2, PR 9 (outbox retention, V13; MVP-ADR-27), PR 10 (investigations), PR 11 (audit-log read, V14; MVP-ADR-28), PR 12 (ADMIN customer search, V15; MVP-ADR-29). Previous version archived in [revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/01-overview-and-scope.md) |
| Related documents | [README](README.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

Status labels are defined in the [README](README.md#status-labels). Detailed flows, schema, endpoint contracts and security controls appear only in documents 02–05; this document links to them.

## 1. Purpose, baseline and evidence

| Item | Value |
| --- | --- |
| System | Digital Wallet Platform, a portfolio MVP |
| Baseline | `main` at `d7d904a`. PR 1 to PR 12 and UI-B1/UI-B2 are merged. The tag `v1.0.0-mvp` was created on 2026-12-09 on `9d5c775`. PR 13 (this documentation refresh) is in progress on `chore/docs-refresh` (doc 08 §1, rows 7, 8–13 and UI-B1…B10) |
| Decision register | `documentations/06. PortfolioMvpDecisions.md` (MVP-ADR-01…29; version 0.5). Where it conflicts with docs 01–05, doc 06 governs |
| Long-term target | Docs 01–05 describe 8 microservices, Kafka, a gateway, mTLS and more. **None of it is implemented** unless this document says so |
| Money | **No real money is processed.** Deposits and withdrawals are simulated. No bank, card or biller is connected (MVP-ADR-13; `README.md:5`) |

## 2. Business objectives and product requirements

### 2.1 Business goals

| # | Goal (doc 05 §1.2) | How the MVP meets it | Status |
| --- | --- | --- | --- |
| G1 | Reduce cash dependency through digital payments | Simulated deposits and withdrawals, booked against the `SYS-CASH-CLEARING` account (MVP-ADR-13) | IMPLEMENTED (`WalletController#deposit`, `#withdraw`) |
| G2 | Send and receive money instantly | P2P transfers by wallet number. Each completes in one transaction, or is held for manual review when its risk score requires it (MVP-ADR-03, -20, -24) | IMPLEMENTED (`TransferController#create`) |
| G3 | Secure online payments, including bills and mobile top-up | **Out of scope** (MVP-ADR-12) | not in MVP |
| G4 | Extend to future banking products on the same core | Module boundaries are enforced by ArchUnit, so modules can be extracted later (MVP-ADR-01) | IMPLEMENTED (architecture rules only) |

The vision of a "secure, scalable, enterprise-grade digital wallet" (doc 05 §1.1) is DOCUMENTED as the long-term target. The MVP aims at "correctness over operational scale" (MVP-ADR-01).

### 2.2 Success metrics

Every KPI in doc 05 §1.3 is a **target-product** metric (registration > 98 %, API < 200 ms, availability 99.99 %, 500,000+ MAU, ledger lag p99 < 30 s). **None is measured in the MVP.** There is no metrics exporter and no load test. Ledger lag does not apply because posting is synchronous (MVP-ADR-03). Whether any of these KPIs applies to the MVP is an OPEN QUESTION ([07 OQ-03](07-traceability-and-open-questions.md#unresolved-decisions)).

### 2.3 Product summary (as built)

1. A customer registers and verifies the account with an emailed OTP.
2. The customer signs in, sets date of birth and country, and submits a minimal KYC application (level, document type and reference, legal name).
3. When a `COMPLIANCE_OFFICER` approves the application, a THB wallet is created in the same transaction.
4. The customer can then:
   - deposit and withdraw simulated funds;
   - look up a recipient by exact 11-digit wallet number;
   - transfer money.
5. Each transfer gets a risk score from 0 to 100 and one of four decisions:
   - `ALLOW`;
   - `MONITOR`;
   - `MANUAL_REVIEW`: the transfer is held for up to the configured review duration;
   - `BLOCK`.
6. Compliance officers review held transfers, and list, read and close the investigations that a `BLOCK` opens.
7. An `ADMIN` finds a customer by exact email or exact 11-digit wallet number, sees a masked summary, and freezes or unfreezes the wallet with a reason.
8. Both staff roles read the audit log, each only its own category of actions.

The supporting features are a read-only ledger-based history, an hourly reconciliation, an email outbox (final rows purged after 30 days), an append-only audit trail with a staff read API, and a 1 MiB request-body limit on every path (doc 06 §1; MVP-ADR-10, -11, -20, -24, -25, -26, -27, -28).

## 3. Architecture overview

### 3.1 Architectural style

| Aspect | As built | Evidence | Status |
| --- | --- | --- | --- |
| Deployable | One Spring Boot application (a modular monolith) on port 8080 | `backend/pom.xml:7-18`; MVP-ADR-01 | IMPLEMENTED |
| Root package | `com.portfolio.wallet` | `ArchitectureRules.MODULES` (`ArchitectureRules.java:27-38`) | IMPLEMENTED |
| Modules | `auth`, `user`, `wallet`, `transfer`, `ledger`, `risk`, `transaction`, `notification`, `audit`, `admin`, plus the shared `common` | `ArchitectureRules.java:27-38` | IMPLEMENTED |
| Layers per module | `web` → `application` → `domain` ← `persistence`, created only where needed | `ArchitectureRules#layers`; MVP-ADR-09 | IMPLEMENTED |
| Persistence | Spring `JdbcClient` repositories (30 `*Repository` classes in `*/persistence`; PR 12 added `admin.persistence.CustomerSearchAttemptRepository`). **No JPA:** `spring-boot-starter-data-jpa` was replaced by `spring-boot-starter-jdbc` in PR 8. There is no `@Entity`, `jakarta.persistence` or `spring.jpa` in `src/main`. `jakarta.persistence-api` is test-scope only, for the ArchUnit self-test | `backend/pom.xml:68-72, 125-131`; Grep; MVP-ADR-07, -10 amendment | IMPLEMENTED |
| Database | One PostgreSQL database, one schema per module (`auth`, `usr`, `wallet`, `transfer`, `ledger`, `risk`, `audit`, `notification`, and since V15 `admin`), one Flyway stream (V1–V15), no cross-schema FKs | `V1:7-14`; `V15__admin_customer_search_attempts.sql:10-22`; MVP-ADR-02 (doc 06:31) | IMPLEMENTED ([02](02-database-schema-design.md)) |
| Inter-module calls | In process, and only through another module's `application` package. No internal network APIs; `/internal/**` returns 404 | `ArchitectureRules#moduleInternalsArePrivate`; `InternalPathBlockingFilter`; MVP-ADR-04 | IMPLEMENTED |
| Gateway functions | Inside the application: Spring Security OAuth2 resource server plus application filters (correlation id, 1 MiB request-body limit before security, CORS, CSRF on cookie endpoints, rate limits) | `SecurityConfig#securityFilterChain`; MVP-ADR-05 | IMPLEMENTED ([05 §5.6](05-error-handling-and-security-constraints.md#56-security-architecture)) |
| Threads | Virtual threads enabled. `spring.task.execution.mode: force` keeps Boot's virtual-thread task executor. One scheduler with 2 threads runs every `@Scheduled` job | `application.yaml:9-17, 118-120` | IMPLEMENTED |
| Client | One React SPA served by nginx on port 5173. It reaches `/api` on the same origin through a proxy | `frontend/nginx.conf:51-63`; MVP-ADR-14 | IMPLEMENTED ([06](06-ui-ux-and-form-design-specification.md)) |

### 3.2 Module catalogue

| Module | Responsibility | Own schema | Web entry points | Target service (MVP-ADR-01) |
| --- | --- | --- | --- | --- |
| `auth` | Registration, OTP, login, refresh rotation, sessions, logout, password change and reset, lockout, staff bootstrap, auth purge; the account lookup that the ADMIN search uses (`AccountDirectory`) | `auth` | `AuthController` (9 operations) | Identity |
| `user` | Customer profile, minimal KYC, the KYC review service (creates the wallet on approval); the masked customer summary (`CustomerSummaries`) and legal names for investigations (`CustomerLegalNames`) | `usr` | `CustomerController` (2), `KycController` (5) | Customer & KYC |
| `wallet` | Wallets, balances, limits and daily usage, deposits, withdrawals, freeze, wallet-number lookup, the wallet side of transfers, idempotency for deposits and withdrawals; the wallet summary for the ADMIN search (`WalletDirectory`) | `wallet` | `WalletController` (7), `WalletLookupController` (1) | Wallet |
| `transfer` | P2P transfers, holds, cancel, the expiry and reminder jobs, review decisions, transfer idempotency; transfer references for the investigation detail (`TransferReferences`) | `transfer` | `TransferController` (5) | Transfer |
| `risk` | Risk assessments, rule hits, reviews, per-sender risk state; investigations opened on `BLOCK`, then listed, read and closed (`InvestigationService`) | `risk` | none | Risk & Notification |
| `ledger` | Double-entry accounts, financial transactions, entries; history and reconciliation reads | `ledger` | none | Ledger |
| `transaction` | Read-only, ledger-based customer history | none (reads through `wallet.application` and `ledger.application`) | `TransactionController` (1) | (unified history, MVP-ADR-11) |
| `notification` | Email outbox, dispatcher, direct sending; retention purge of `SENT`/`FAILED` rows older than the period (`OutboxPurgeService`, `OutboxPurgeSchedule`) | `notification` | none | Risk & Notification |
| `audit` | Append-only audit rows; the category-filtered staff read (`AuditLogReadService`, `AuditCategory`), indexed by V14 | `audit` | none | Admin & Operations |
| `admin` | Staff KYC and transfer review endpoints, investigations, the audit-log read, the ADMIN customer search with its PostgreSQL rate limit and purge job, admin freeze and unfreeze, the reconciliation job | `admin` (V15: `customer_search_attempts`) | `KycReviewController` (4), `TransferReviewController` (4), `InvestigationController` (3), `AuditLogController` (1), `CustomerSearchController` (2), `CustomerWalletController` (2) | Admin & Operations |
| `common` | Error model, security config and filters, request-body limit, money, idempotency engine, fingerprints, text rules, DB timeouts (connection defaults plus `SET LOCAL`), scheduling, clock, correlation id | none | `ApiErrorController` (`/error`, hidden from OpenAPI) | — |

Operation count: 50 operations on 47 paths (46 on 43 at the baseline; PR 15 added `getDeposit` and `getWithdrawal`, PR 17 `getMonthlyTransactionTotals`, PR 18 `getAdminDashboard`), the same in the controllers and in `openapi/openapi.json` ([03 API inventory](03-api-interface-specification.md#2-api-inventory)).

### 3.3 Component diagram and module dependencies

The dependency edges come from the `import com.portfolio.wallet.<module>…` statements in `backend/src/main/java`. Every cross-module import targets an `application` package. `common` imports no module. `ledger` and `audit` import no other module. Status: IMPLEMENTED.

```mermaid
flowchart LR
  Browser["Browser - React SPA"]
  Nginx["nginx :5173 - static SPA and /api proxy"]
  SMTP["SMTP server - Mailpit locally"]
  DB[("PostgreSQL wallet - one schema per module")]

  subgraph App["Spring Boot application :8080"]
    Common["common - filters, CORS, CSRF, rate limits, errors, money, idempotency"]
    auth["auth"]
    user["user"]
    wallet["wallet"]
    transfer["transfer"]
    risk["risk"]
    ledger["ledger"]
    transaction["transaction"]
    notification["notification"]
    audit["audit"]
    admin["admin"]
  end

  Browser -->|"HTTP same-origin"| Nginx
  Nginx -->|"proxy /api and /actuator/health"| Common
  Common --> auth
  Common --> user
  Common --> wallet
  Common --> transfer
  Common --> transaction
  Common --> admin

  auth --> audit
  auth --> notification
  user --> auth
  user --> wallet
  user --> notification
  user --> audit
  wallet --> ledger
  wallet --> notification
  wallet --> audit
  transfer --> wallet
  transfer --> risk
  transfer --> notification
  transfer --> audit
  risk --> audit
  transaction --> wallet
  transaction --> ledger
  notification --> audit
  admin --> user
  admin --> wallet
  admin --> transfer
  admin --> risk
  admin --> ledger
  admin --> audit
  admin --> auth

  App -->|"JDBC as wallet_app, Flyway as wallet_owner"| DB
  notification -->|"SMTP after commit"| SMTP
```

The arrows out of `common` show request routing (filters and the DispatcherServlet), not code dependencies. `common` depends on no module (`ArchitectureRules#commonDependsOnNoModule`).

| From → To | Representative evidence | Kind |
| --- | --- | --- |
| auth → audit | `AuthAudit`, `LoginService`, `OtpService`, `PasswordService`, `RegistrationService`, `SessionService`, `StaffBootstrapRunner` | call |
| auth → notification | `AuthEmails`, `LoginService`, `OtpService`, `RegistrationService`. `AuthRecipientAddresses` implements `RecipientAddresses` and `AuthComplianceOfficerRecipients` implements `ComplianceOfficerRecipients` | call; port implementation (MVP-ADR-25) |
| user → auth | `CustomerProfileService` (`ContactDetails`, `UserContacts`), `CustomerSummaries` (`UserContacts`) | call |
| user → wallet | `WalletModuleCustomerWallets` (`WalletService`). `ProfileRecipientNames` implements `wallet.application.RecipientNames` | call; port implementation |
| user → notification, audit | `KycReviewService`, `UserAudit` | call |
| wallet → ledger | `MoneyMovementService`, `WalletService`, `WalletStatusService`, `WalletTransferService` | call |
| wallet → notification, audit | `MoneyMovementService`, `WalletStatusService`, `WalletAudit`, `WalletLookupService` | call |
| transfer → wallet, risk | `TransferService`, `HeldTransferDecider`, `TransferCancellationService`, `TransferQueryService`, `UnavailableWallets` | call |
| transfer → notification, audit | `TransferEmails`, `TransferReviewReminderService`, `TransferAudit` | call |
| risk → audit | `RiskAssessmentService`, `RiskAudit` | call |
| transaction → wallet, ledger | `TransactionHistoryService` | call |
| notification → audit | `EmailDispatcher` | call |
| admin → user, wallet, transfer, risk, ledger | `KycReviewController`, `CustomerWalletController`, `TransferReviewController`, `TransferReviewService`, `InvestigationReviewService`, `CustomerSearchService`, `Reconciler`, `ReconciliationService` | call |
| admin → audit | `AuditLogController`, `AuditLogResponse` (read); `CustomerSearchService` (writes `CUSTOMER_SEARCH`, `CUSTOMER_WALLET_READ`) | call (PR 11, PR 12) |
| admin → auth | `CustomerSearchService` (`AccountDirectory`, `AccountView`) | call (PR 12) |

The graph has no cycles, which `ArchitectureRules#noCyclesBetweenModules` enforces. `auth`, `audit` and `notification` do not import `admin`, so the new edges admin → audit and admin → auth form no cycle. The documented money-core direction "admin → user → wallet → ledger" holds.

### 3.4 Dependency rules enforced by ArchUnit

Source: `backend/src/test/java/com/portfolio/wallet/architecture/ArchitectureRules.java`. `ArchitectureRulesSelfTest` proves that these rules catch violations.

| Rule | What it enforces | Status |
| --- | --- | --- |
| `layers` | `web` is accessed by no layer. `application` is accessed only by `web` and `application`. `persistence` is accessed only by `application` | IMPLEMENTED |
| `domainIsIndependent` | `..domain..` never depends on `web`, `application`, `persistence`, Spring Web or Servlet | IMPLEMENTED |
| `financialDomainIsFrameworkFree` | `wallet`, `transfer`, `ledger` and `risk` domains, plus `common.money`, `common.fingerprint` and `common.text`, depend on no JPA, Hibernate or Spring. The rule must match at least one class, so it cannot pass vacuously | IMPLEMENTED |
| `moduleInternalsArePrivate` | No class outside module M uses `M.web`, `M.domain` or `M.persistence` | IMPLEMENTED |
| `onlyAdminDependsOnUser` | Only `admin` depends on `user` | IMPLEMENTED |
| `moneyCoreDependsDownwardOnly` | `wallet` does not use user, admin, auth or transfer. `ledger` does not use wallet, transfer, user, admin, auth or risk. `risk` does not use transfer, wallet, admin, auth or user | IMPLEMENTED |
| `applicationApisHidePersistence` | No public `application` method takes or returns a `persistence` type | IMPLEMENTED |
| `transactionReadsOnlyWalletLedgerAndTransfer` | `transaction` depends only on `common`, `wallet.application`, `ledger.application`, `transfer.application` and itself (widened by PR 15, MVP-ADR-11 amendment of 2026-12-27) | IMPLEMENTED |
| `noCyclesBetweenModules` / `commonDependsOnNoModule` | As named | IMPLEMENTED |
| `controllersDoNotReturnEntities` | Controller methods return no `@Entity` type. It passes trivially, because there are no entities. Since PR 8, `jakarta.persistence-api` is on the test classpath only (`backend/pom.xml:125-131`) | IMPLEMENTED (vacuous) |
| `RecipientNamesArchitectureTest` | Only `user.application` implements `RecipientNames`; `wallet` never depends on `user` | IMPLEMENTED |
| No field injection, no standard streams, no `java.util.logging` | `ArchitectureTest#noFieldInjection`, `#noJavaUtilLogging`, `#noStandardStreams` | IMPLEMENTED (`ArchitectureTest.java:102-116`) |

## 4. Technology stack

### 4.1 Backend

| Component | Version | Evidence | Status |
| --- | --- | --- | --- |
| Java | 21 (`eclipse-temurin:21.0.12.1_1`, JDK to build, JRE to run) | `backend/pom.xml:21`; `backend/Dockerfile:5,21` | IMPLEMENTED |
| Spring Boot (parent BOM) | 4.1.2 | `backend/pom.xml:7-12` | IMPLEMENTED |
| Starters | webmvc, validation, security, security-oauth2-resource-server, mail, actuator, **jdbc** (JdbcClient only; data-jpa removed in PR 8), flyway | `backend/pom.xml:38-76` | IMPLEMENTED |
| PostgreSQL JDBC driver, Flyway PostgreSQL | versions managed by Boot | `backend/pom.xml:77-85` | IMPLEMENTED |
| Bouncy Castle `bcprov-jdk18on` (for Argon2id) | 1.86 | `backend/pom.xml:28, 59-63` | IMPLEMENTED |
| springdoc-openapi `starter-webmvc-api` (no Swagger UI) | 3.2.0 | `backend/pom.xml:23, 86-92`; MVP-ADR-15 | IMPLEMENTED |
| Jackson | 3.x (`tools.jackson.databind`) | `InternalPathBlockingFilter.java:16` | INFERRED |
| Maven | 3.10.0 through wrapper 3.3.4 (SHA-256 pinned) | `backend/.mvn/wrapper/maven-wrapper.properties` | IMPLEMENTED |
| Test libraries | JUnit, Mockito, Spring test (webmvc-test, security-test), Testcontainers PostgreSQL (versions managed by Boot), `jakarta.persistence-api` (annotations only, test scope), ArchUnit 1.5.1 | `backend/pom.xml:94-137` | IMPLEMENTED |
| JaCoCo | 0.8.16, line-coverage gate ≥ 0.80 on `*.domain`, `common.money`, `common.idempotency`, `common.fingerprint`, `common.text`, `common.database` and the 10 application packages | `backend/pom.xml:160-229` | IMPLEMENTED |
| Spotless (google-java-format) | 3.10.4 | `backend/pom.xml:257-273` | IMPLEMENTED |
| OWASP Dependency-Check (`-Psecurity`) | 12.2.2, fails the build at CVSS ≥ 7 | `backend/pom.xml:279-305` | IMPLEMENTED |

### 4.2 Frontend

| Component | Version | Evidence | Status |
| --- | --- | --- | --- |
| Node | `engines >=22.12`; `.nvmrc` = 24; build image `node:24-alpine3.24` | `frontend/package.json:6-8`; `frontend/Dockerfile:5` | IMPLEMENTED |
| React / React DOM | 19.3.1 | `frontend/package.json` | IMPLEMENTED |
| React Router | 7.18.5 | `frontend/package.json` | IMPLEMENTED |
| TypeScript / Vite / `@vitejs/plugin-react` | 6.0.3 / 8.3.7 / 6.1.2 | `frontend/package.json` | IMPLEMENTED |
| Tailwind CSS (+ `@tailwindcss/vite`) | 4.3.3 | `frontend/package.json` | IMPLEMENTED |
| Vitest, coverage-v8, jsdom | 5.0.5, 5.0.5, 30.1.3 | `frontend/package.json` | IMPLEMENTED |
| Testing Library: react, dom, jest-dom, user-event | 16.3.3, 10.4.2, 7.0.1, 14.6.8 | `frontend/package.json` | IMPLEMENTED |
| ESLint, typescript-eslint, Prettier | 10.13.0, 8.72.1, 3.9.10 | `frontend/package.json` | IMPLEMENTED |
| ESLint plugins, globals, `@eslint/js`, React types | react-hooks 7.1.1, react-refresh 0.5.7, globals 17.13.0, `@eslint/js` 10.0.1, `@types/react`/`@types/react-dom` 19.3.0 | `frontend/package.json` | IMPLEMENTED |
| openapi-typescript (generates types from `openapi/openapi.json`) | 7.13.0 | `frontend/package.json`; MVP-ADR-15 | IMPLEMENTED |
| nginx serving image | `nginxinc/nginx-unprivileged:1.31.7-alpine` | `frontend/Dockerfile:12` | IMPLEMENTED |
| UI building blocks (UI-B1 design system, UI-B2 shells) | in-repo components (`src/components/*`: Button, Card, Dialog, Field, Notice, Toast, StatusChip, …) and shells (`src/shell/AppShell.tsx`, `NavList.tsx`, `MobileNavDrawer.tsx`, `PublicLayout.tsx`); no third-party UI kit | `frontend/src/components`, `frontend/src/shell`; doc 08 §1 | IMPLEMENTED (design detail in [06](06-ui-ux-and-form-design-specification.md)) |

### 4.3 Infrastructure and CI

| Component | Version / content | Evidence | Status |
| --- | --- | --- | --- |
| PostgreSQL | `postgres:18.6-alpine` | `compose.yaml:10` | IMPLEMENTED |
| Mailpit (SMTP sink and web UI) | `axllent/mailpit:v1.32.0` | `compose.yaml:102` | IMPLEMENTED |
| GitHub Actions | `backend.yml`, `frontend.yml`, `compose.yml` (config, image build, smoke test), `security.yml` (Gitleaks, Dependency-Check, npm audit), `pr-title.yml` | `.github/workflows/*` | IMPLEMENTED |
| Pinning | Gitleaks `v8.30.1` pinned by digest; actions pinned by commit SHA | `security.yml:32` | IMPLEMENTED |

## 5. Deployment view (local Docker Compose)

Compose is a **local demo setup, not a deployment recipe** (`README.md:58`; doc 06 §4). The MVP has no staging or production environment. The production topology in doc 04 §3.2 is DOCUMENTED as target only.

```mermaid
flowchart LR
  Dev["Developer browser on 127.0.0.1"]
  subgraph Net["Compose network 172.30.0.0/24"]
    FE["frontend - nginx-unprivileged :5173 - fixed IP 172.30.0.250"]
    BE["backend - JRE 21, user app :8080"]
    PG[("postgres 18.6 :5432 - volume pgdata")]
    MP["mailpit :1025 SMTP, :8025 UI"]
  end
  Dev -->|"localhost:5173, bound to 127.0.0.1"| FE
  Dev -->|"127.0.0.1:8080"| BE
  Dev -->|"127.0.0.1:8025"| MP
  Dev -->|"127.0.0.1:POSTGRES_HOST_PORT"| PG
  FE -->|"/api, /actuator/health"| BE
  BE -->|"wallet_app runtime, wallet_owner for Flyway"| PG
  BE -->|"SMTP mailpit:1025"| MP
```

| Service | Image / build | Host port (127.0.0.1 only) | Role and key settings | Health check | Evidence |
| --- | --- | --- | --- | --- | --- |
| `postgres` | `postgres:18.6-alpine` | `${POSTGRES_HOST_PORT:-5432}` | Database `wallet`. The init script `infra/postgres/init/01-create-roles.sh` creates `wallet_owner` and `wallet_app` on the first start of an empty volume. Data in volume `pgdata` | `pg_isready` | `compose.yaml:9-35` |
| `backend` | `./backend` (multi-stage build, non-root user `app`, `MaxRAMPercentage=75`) | 8080 | Profile `${SPRING_PROFILES_ACTIVE:-local}`. Datasource user `wallet_app`; Flyway user `wallet_owner`. Four required secrets come from `.env`. `MAIL_HOST=mailpit`. `TRUSTED_PROXIES=172\.30\.0\.250`. Optional `STAFF_*` bootstrap accounts | GET `/actuator/health` expects `"status":"UP"` | `compose.yaml:37-81` |
| `frontend` | `./frontend` (Node 24 build, served by nginx) | 5173 | Serves the SPA. Proxies `/api/` and `/actuator/health`. Returns 404 for `/internal/`. Sets security headers. Refuses bodies over 1 MiB with the API's JSON `413 PAYLOAD_TOO_LARGE` body, using nginx's `$request_id` as the correlation id. Logs paths without query strings | `wget /` | `compose.yaml:83-99`; `frontend/nginx.conf:12-19, 32-47, 83-90` |
| `mailpit` | `axllent/mailpit:v1.32.0` | 1025, 8025 | Catches all outgoing mail | none | `compose.yaml:101-105` |

Database roles: the bootstrap superuser `wallet` is used only inside the container. `wallet_owner` runs Flyway. `wallet_app` is the runtime role: DML only, it owns no objects, and it has only SELECT and INSERT on append-only tables. Grants are detailed in [02 §1.1](02-database-schema-design.md#11-database-roles).

Profiles:
- The default profile turns OpenAPI off.
- The `local` profile turns `/v3/api-docs` on and supplies default DB URLs and role names, never passwords (`application-local.yaml:6-15`).
- nginx does not proxy `/v3/api-docs`.
- The Vite dev server also proxies `/api` and `/actuator/health` (`frontend/vite.config.ts:9-21`).

## 6. System and trust boundaries

| Boundary | Control at the boundary | Status |
| --- | --- | --- |
| B1 Browser ↔ nginx | CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, `client_max_body_size 1m`. Plain HTTP locally | IMPLEMENTED; HTTPS is a GAP for any deployment |
| B2 nginx ↔ backend | nginx overwrites `X-Forwarded-For`. Tomcat trusts it only from `TRUSTED_PROXIES` | IMPLEMENTED |
| B3 Direct client ↔ backend :8080 | 1 MiB body limit before security (`413` regardless of path or credentials), RS256 bearer JWT, URL role table, `@PreAuthorize`, rate limits (in memory; PostgreSQL for lookup, OTP and the ADMIN search), CSRF filter on cookie endpoints, identical 401 | IMPLEMENTED ([05](05-error-handling-and-security-constraints.md)) |
| B4 Backend ↔ PostgreSQL | Two roles, parameterised `JdbcClient`, append-only triggers, the outbox delete guard (V13), `lock_timeout` and `statement_timeout` as connection defaults, `logServerErrorDetail=false` | IMPLEMENTED ([02](02-database-schema-design.md)) |
| B5 Backend ↔ SMTP | 5 s connect, read and write timeouts. Business mail is sent only after commit, through the outbox (MVP-ADR-25) | IMPLEMENTED |
| B6 Module ↔ module | In-process `application` calls only (ArchUnit); no `/internal/**` routes | IMPLEMENTED |
| B7 Staff ↔ customer | One role per account (`ck_users_role`); staff paths gated by role; staff see customers only as masked summaries (search) and audit rows only of their own category, without `client_ip`, `old_value` or `new_value` | IMPLEMENTED |

**Outside the system boundary (no integration exists):** banks, card gateways, billers, KYC and face-verification providers, SMS and push providers, Kafka, Redis, an API gateway, a registry or config server, KMS or a secret manager, a WAF, and central logging or metrics.

## 7. User roles and permissions

### 7.1 Roles

| Role | Who | How the account is created | Status |
| --- | --- | --- | --- |
| `CUSTOMER` | end user | self-registration with OTP verification | IMPLEMENTED |
| `COMPLIANCE_OFFICER` | staff: KYC decisions, transfer reviews, investigations, audit-log read (compliance category) | `StaffBootstrapRunner` at startup, from `STAFF_COMPLIANCE_EMAIL` / `STAFF_COMPLIANCE_PASSWORD`. There are no staff-management endpoints | IMPLEMENTED |
| `ADMIN` | staff: customer search, wallet freeze and unfreeze, audit-log read (admin category) | same runner, from `STAFF_ADMIN_*` | IMPLEMENTED |
| System | scheduled jobs | no account | IMPLEMENTED |

- **One role per account.** `auth.users.role` has `CHECK (role IN ('CUSTOMER','ADMIN','COMPLIANCE_OFFICER'))` (`V7:44,56`). Staff accounts never also hold `CUSTOMER` (MVP-ADR-12).
- **Account statuses.** `PENDING_VERIFICATION`, `ACTIVE`, `FROZEN` and `SUSPENDED` exist, but only `ACTIVE` can sign in. **No code path sets `FROZEN` or `SUSPENDED`** ([07](07-traceability-and-open-questions.md#missing-implementation)).
- **Target roles not in the MVP.** `SUPPORT_AGENT`, `FINANCE_OFFICER`, `RISK_OFFICER`, `AUDITOR`, `SUPER_ADMIN`, `OPERATIONS_MANAGER` and `MERCHANT` (doc 03 §3; MVP-ADR-12).

### 7.2 Authorisation layers

1. **URL role table.** Applied before the request body is read (`SecurityConfig.java:243-268`). A role rule applies only to paths that have a handler (`RoutedAuthorization`).
2. **`@PreAuthorize` on each controller class.**
   - `CUSTOMER`: `CustomerController`, `KycController`, `WalletController`, `WalletLookupController`, `TransferController`, `TransactionController`.
   - `COMPLIANCE_OFFICER`: `KycReviewController`, `TransferReviewController`, `InvestigationController`.
   - `ADMIN`: `CustomerWalletController`, `CustomerSearchController`.
   - `ADMIN` or `COMPLIANCE_OFFICER`: `AuditLogController` (`hasAnyRole`). The controller also refuses a token that holds both staff roles (`AccessDeniedException`), and the service limits each role to its `AuditCategory`.
   - `AuthController` has no class-level annotation; the URL table alone governs it.
3. **Ownership in services.** A request for another customer's resource gets the same `404` as a missing one ([05 §5.7 row 10](05-error-handling-and-security-constraints.md#57-security-control-table)).
4. **SPA guards are UI only** ([06](06-ui-ux-and-form-design-specification.md)).

### 7.3 Access matrix (URL layer)

| Path group | Anonymous | CUSTOMER | COMPLIANCE_OFFICER | ADMIN |
| --- | --- | --- | --- | --- |
| `POST /api/v1/auth/{register,login,refresh,verify-otp,resend-otp,forgot-password,reset-password}` | allowed | allowed | allowed | allowed |
| `/api/v1/auth/logout`, `/change-password` | 401 | allowed | allowed | allowed |
| `/api/v1/{customers,kyc,wallet,wallets,transfers,transactions}/**` and any other `/api/v1/**` with a handler | 401 | allowed | 403 | 403 |
| `/api/v1/admin/kyc/**`, `/api/v1/admin/transfer-reviews/**`, `/api/v1/admin/investigations/**` | 401 | 403 | allowed | 403 |
| `/api/v1/admin/audit-logs/**` | 401 | 403 | allowed | allowed |
| `/api/v1/admin/customers/**` (search, wallet summary, freeze, unfreeze) | 401 | 403 | 403 | allowed |
| other `/api/v1/admin/**` with a handler | 401 | 403 | 403 | 403 |
| `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/error` | allowed | allowed | allowed | allowed |
| `/v3/api-docs/**` | `local` profile only; nginx does not proxy it | same | same | same |
| `/internal/**` | 404 | 404 | 404 | 404 |

A 403 cell applies only to a path that has a handler. A path without one returns 404.

## 8. Functional requirements

The FR IDs below were assigned by this specification; doc 05 uses its own feature IDs (F-AUTH, F-KYC, …). Endpoint contracts are in [03](03-api-interface-specification.md) and flows in [04](04-algorithmic-logic-and-control-flow.md).

| FR ID | Requirement (MVP form) | Source | Module | Implementation | Status |
| --- | --- | --- | --- | --- | --- |
| FR-AUTH-01 | Register with email, E.164 phone and password. The response is always the same `201 {email, status}` | doc 05 F-AUTH; MVP-ADR-23 | auth | `AuthController#register` | IMPLEMENTED |
| FR-AUTH-02 | Verify a 6-digit OTP. `REGISTRATION` also needs the password; `PASSWORD_RESET` returns a reset token. Every failure is `400 INVALID_OTP` | MVP-ADR-23 | auth | `AuthController#verifyOtp` | IMPLEMENTED |
| FR-AUTH-03 | Resend an OTP, with a cooldown and an hourly cap. Always `202` | MVP-ADR-23 | auth | `AuthController#resendOtp` | IMPLEMENTED |
| FR-AUTH-04 | Login returns the access token in the body and the refresh token in an `HttpOnly` cookie. Every failure gets the identical 401. Lockout after the configured number of failures | MVP-ADR-14, -23 | auth | `AuthController#login` | IMPLEMENTED |
| FR-AUTH-05 | Refresh rotation with reuse detection. Needs `X-Requested-With` and an allowed `Origin` | MVP-ADR-14 | auth | `AuthController#refresh` | IMPLEMENTED |
| FR-AUTH-06 | Logout revokes the session and clears the cookie | MVP-ADR-14 | auth | `AuthController#logout` | IMPLEMENTED |
| FR-AUTH-07 | Change password: checks the current password, the policy and the last-N history | `app.auth.password.*` | auth | `AuthController#changePassword` | IMPLEMENTED |
| FR-AUTH-08 | Forgot password (always `202`) and reset with a single-use, time-limited token. A bad token is `400 INVALID_RESET_TOKEN` | MVP-ADR-12, -19, -23 | auth | `#forgotPassword`, `#resetPassword` | IMPLEMENTED |
| FR-AUTH-09 | Session idle timeout, absolute cap, and revocation on logout, password change, reset and non-`ACTIVE` user | MVP-ADR-23 | auth | `SessionService`, `SessionValidator` | IMPLEMENTED |
| FR-AUTH-10 | Staff accounts are created at startup from environment variables | MVP-ADR-23 | auth | `StaffBootstrapRunner` | IMPLEMENTED |
| FR-PROF-01 | View own profile, with email and phone masked | MVP-ADR-10 | user | `CustomerController#profile` | IMPLEMENTED |
| FR-PROF-02 | Update `dateOfBirth` and `countryCode`. Both lock once KYC is submitted | MVP-ADR-10 | user | `CustomerController#update` | IMPLEMENTED |
| FR-KYC-01 | Create a KYC draft: level, document type and reference, legal name. One active application per customer | MVP-ADR-10 | user | `KycController#create` | IMPLEMENTED |
| FR-KYC-02 | Edit a `DRAFT` (owner only) | MVP-ADR-10 | user | `KycController#edit` | IMPLEMENTED |
| FR-KYC-03 | Read own application, with the document reference masked | MVP-ADR-10 | user | `KycController#get` | IMPLEMENTED |
| FR-KYC-04 | Submit, which moves the application to `PENDING_REVIEW`. Needs DOB and country in the profile | MVP-ADR-10 | user | `KycController#submit` | IMPLEMENTED |
| FR-KYC-05 | KYC status, including `applicationId` and `walletCreated` | MVP-ADR-10 | user | `KycController#status` | IMPLEMENTED |
| FR-KYC-06 | Compliance queue, detail, approve (creates the wallet in the same transaction) and reject with a reason | MVP-ADR-10 | admin → user → wallet | `KycReviewController` | IMPLEMENTED |
| FR-WAL-01 | A wallet exists only after KYC approval. Before that, wallet reads give `404 WALLET_NOT_FOUND` and money endpoints give `403 KYC_REQUIRED` | MVP-ADR-10 | wallet | `WalletController#wallet` | IMPLEMENTED |
| FR-WAL-02 | Balance (available and reserved), status, and tier limits from configuration | MVP-ADR-18 | wallet | `#balance`, `#status`, `#limits` | IMPLEMENTED |
| FR-WAL-03 | Simulated deposit: idempotent; minimum, single and daily limits; THB only; at most 2 decimals | MVP-ADR-06, -13, -18, -21, -22 | wallet → ledger | `#deposit` | IMPLEMENTED |
| FR-WAL-04 | Simulated withdrawal: the same rules, plus no overdraft | same | wallet → ledger | `#withdraw` | IMPLEMENTED |
| FR-WAL-05 | Customer self-freeze. There is no customer unfreeze | MVP-ADR-10 | wallet | `#freeze` | IMPLEMENTED |
| FR-WAL-06 | Admin freeze and unfreeze by customer id (found through FR-ADM-01), with a reason. The customer is emailed through the outbox when the status actually changes | MVP-ADR-10, -25, -29 | admin → wallet | `CustomerWalletController` | IMPLEMENTED |
| FR-LKP-01 | Look up a recipient by exact 11-digit wallet number; returns the masked name and number. Rate-limited in PostgreSQL and audited | MVP-ADR-20 | wallet | `WalletLookupController#lookup` | IMPLEMENTED |
| FR-TRF-01 | P2P transfer: idempotent, with a fixed check order, a risk assessment and four outcomes | MVP-ADR-20, -24 | transfer → risk, wallet → ledger | `TransferController#create` | IMPLEMENTED |
| FR-TRF-02 | List own transfers. The sender sees every status; the receiver sees only `COMPLETED` | MVP-ADR-24 | transfer | `#list` | IMPLEMENTED |
| FR-TRF-03 | Transfer detail and status, with the same visibility rule | MVP-ADR-24 | transfer | `#get`, `#status` | IMPLEMENTED |
| FR-TRF-04 | Cancel a `PENDING_REVIEW` transfer before its deadline | MVP-ADR-24 | transfer | `#cancel` | IMPLEMENTED |
| FR-RISK-01 | Score 0–100 from configured rules and thresholds. Fails closed | MVP-ADR-24 | risk | `RiskAssessmentService` | IMPLEMENTED |
| FR-RISK-02 | `BLOCK` opens an investigation | MVP-ADR-24 | risk | `RiskAssessmentService`, `risk.investigations` | IMPLEMENTED |
| FR-INV-01 | List investigations: optional `status` `OPEN`/`CLOSED`, newest `openedAt` first then id, page size 1–100 (default 20) | MVP-ADR-24 Q13 amendment | admin → risk | `InvestigationController#list` | IMPLEMENTED |
| FR-INV-02 | Investigation detail: assessment, the transfer's id, reference and status when a transfer row exists, and the sender's legal name; no recipient, no wallet number | MVP-ADR-24 Q13 amendment | admin → risk, transfer, user | `InvestigationController#get` | IMPLEMENTED |
| FR-INV-03 | Close an `OPEN` investigation with a required outcome (at most 500 characters), audited as `INVESTIGATION_CLOSE` without the text; not `OPEN` → `409 INVALID_INVESTIGATION_STATE`; no `Idempotency-Key` | MVP-ADR-19 amendment, -24 Q13 | admin → risk | `InvestigationController#close` | IMPLEMENTED |
| FR-REV-01 | Transfer review queue (soonest deadline first) and detail | MVP-ADR-24 | admin | `TransferReviewController#queue`, `#get` | IMPLEMENTED |
| FR-REV-02 | Approve or reject a held transfer. A reviewer who is a party to the transfer gets 403 | MVP-ADR-24 | admin → transfer | `#approve`, `#reject` | IMPLEMENTED |
| FR-REV-03 | Expiry after `app.transfer.review.duration`; reminder after `reminder-after` | MVP-ADR-24 | transfer | `TransferExpirySchedule`, `TransferReviewReminderSchedule` | IMPLEMENTED |
| FR-HIST-01 | Ledger-based history of completed movements, own account only, page size 1–100 | MVP-ADR-11 | transaction | `TransactionController#list` | IMPLEMENTED |
| FR-NOTIF-01 | Business emails written to the outbox inside the business transaction and sent after commit, with retries | MVP-ADR-25 | notification | `OutboxSchedule`, `EmailKind` | IMPLEMENTED |
| FR-NOTIF-03 | `SENT`/`FAILED` outbox rows are deleted once final for longer than `app.notification.outbox.retention.period`; `PENDING` rows never; a V13 trigger refuses any other delete and TRUNCATE | MVP-ADR-27 | notification | `OutboxPurgeService`, `OutboxPurgeSchedule` | IMPLEMENTED |
| FR-PLAT-01 | Request bodies over `app.http.max-request-body` are refused with `413 PAYLOAD_TOO_LARGE` before security, on every path; nginx enforces the same limit | MVP-ADR-26 | common | `RequestBodyLimitFilter`; `nginx.conf:41-47` | IMPLEMENTED |
| FR-NOTIF-02 | Auth emails (OTP, lock notice, existing-account notice) are sent directly | MVP-ADR-25 | auth → notification | `EmailDispatcher` | IMPLEMENTED |
| FR-AUD-01 | Append-only audit of security and money events | doc 03 §7 | audit | `audit.audit_logs` | IMPLEMENTED |
| FR-AUD-02 | Staff audit-log read: `from` required, `to` optional, half-open range of at most 31 days, filters `action` (caller's category only), `resource`, `resourceId`, `actorId`, `result`; page size 1–100; nine returned fields; each read audited as `AUDIT_LOG_READ` | MVP-ADR-28 | admin → audit | `AuditLogController#list` | IMPLEMENTED |
| FR-ADM-01 | ADMIN customer search by exact email or 11-digit wallet number (exactly one); masked summary; identical 404; limit from `app.admin.customer-search.limit` per `window` in PostgreSQL; audited as `CUSTOMER_SEARCH` without the term | MVP-ADR-29 | admin → auth, user, wallet, audit | `CustomerSearchController#searchCustomer` | IMPLEMENTED |
| FR-ADM-02 | Re-read a customer's summary and wallet status by customer id, not counted by the search limit; audited as `CUSTOMER_WALLET_READ` | MVP-ADR-29 | admin | `CustomerSearchController#getCustomerWalletSummary` | IMPLEMENTED |
| FR-REC-01 | Hourly read-only reconciliation that logs `RECONCILIATION_MISMATCH` and `RECONCILIATION_FAILED` | MVP-ADR-03 | admin | `ReconciliationSchedule` | IMPLEMENTED |

## 9. Non-functional requirements

### 9.1 Security (summary)

The full control table is in [05 §5.7](05-error-handling-and-security-constraints.md#57-security-control-table). In short:
- **Authentication:** stateless RS256 JWT with a `kid` check.
- **Session:** refresh rotation in an `HttpOnly; Secure; SameSite=Strict` cookie; a session check on every request.
- **Passwords:** hashed with Argon2id.
- **Startup secrets:** the application refuses to start without its required secrets.
- **Access control:** two-layer RBAC and ownership checks that return an identical 404.
- **Browser and traffic controls:** a 1 MiB request-body limit, a CORS allow-list, a CSRF filter on the cookie endpoints, and rate limits (in memory, plus PostgreSQL for the wallet lookup, the OTP counters and the ADMIN customer search).
- **Logging:** structured JSON logs with no values in them.
- **Missing:** HSTS and Permissions-Policy (an accepted GAP).

### 9.2 Performance, timeouts and capacity

| NFR | Value and source | Status |
| --- | --- | --- |
| DB lock and statement timeouts | `app.database.lock-timeout` (2 s) and `statement-timeout` (10 s). Since PR 8 they are the defaults of every application connection (Hikari `options` startup parameter; Flyway not affected), and set again with `SET LOCAL` at the start of money, risk, lookup, freeze/unfreeze, cancel and expiry transactions | IMPLEMENTED (`application.yaml:100-110`; `DatabaseTimeoutConfiguration.java:20-21, 97-102`) |
| SMTP timeouts | 5,000 ms each for connect, read and write | IMPLEMENTED (`application.yaml:52-54`) |
| Outbox | `address-lookup-timeout` 5 s; `lease` 5 m; `lease-safety-margin` 30 s; retention `period` 30 d, `interval` 1 h, `batch-size` 500 | IMPLEMENTED (`application.yaml:151-184`) |
| Scheduler | `app.scheduling.pool-size` 2; `await-termination` 30 s | IMPLEMENTED |
| Per-run bounds | expiry and reminder `max-per-run` 500; outbox `batch-size` 50; purges (auth by interval; wallet and transfer idempotency, lookup attempts, customer-search attempts, outbox retention) `batch-size` 500 | IMPLEMENTED (`application.yaml:141-146, 181-184, 194-212, 250-256`) |
| Argon2 concurrency | `app.auth.argon2.max-concurrent-hashes` 4 | IMPLEMENTED |
| ADMIN customer search limit | `app.admin.customer-search.limit` 10 per `window` 1 m, per ADMIN, sliding window in PostgreSQL under an advisory lock per admin | IMPLEMENTED (`application.yaml:134-146`; `V15:25-58`; MVP-ADR-29) |
| Connection pool | Hikari defaults (not configured) | INFERRED |
| Maximum request body size | `app.http.max-request-body` = 1 MB (1 MiB) on every path; nginx `client_max_body_size 1m` | IMPLEMENTED (`application.yaml:95-99`; `nginx.conf:41`; MVP-ADR-26; doc 07 D32 decided 2026-11-28) |
| Latency, throughput and availability targets | doc 04 §1; doc 05 §1.3 | DOCUMENTED target only; no load test |
| Known scale limits | Transfers that touch one wallet are serialised. Reconciliation reads everything in one snapshot | DOCUMENTED (accepted; MVP-ADR-03, -08) |

### 9.3 Reliability and data integrity

| NFR | As built | Status |
| --- | --- | --- |
| Atomic money movement | One DB transaction with a fixed lock order and a `version` check. `ledgerStatus = POSTED` is returned only after commit ([04](04-algorithmic-logic-and-control-flow.md)) | IMPLEMENTED |
| Idempotency | `Idempotency-Key` (UUID v4) on the 3 money POSTs; records kept for 24 h per module | IMPLEMENTED |
| Append-only records | Ledger, deposits, withdrawals, risk rows and audit rows are protected by triggers and grants ([02 §2](02-database-schema-design.md#2-common-mechanics)) | IMPLEMENTED |
| Email delivery | At least once; 5 attempts with backoff, a lease and a fencing token; final rows purged after 30 days (MVP-ADR-27) | IMPLEMENTED |
| Reconciliation | Hourly, read-only, in a REPEATABLE READ snapshot | IMPLEMENTED |
| Multi-instance safety | The outbox, outbox-retention, expiry, reminder and reconciliation jobs are safe with several instances, as are the PostgreSQL-backed limits (lookup, OTP, ADMIN search). **The in-memory rate limiter and the access-denied audit cap are not** | DOCUMENTED (accepted; MVP-ADR-06, -27, -29) |
| Health probes | Only `health` and `info` are exposed, with details `never`; liveness and readiness are on | IMPLEMENTED |
| Backup, RPO, RTO | Not in the MVP | DOCUMENTED (out of scope) |

### 9.4 Observability

| NFR | As built | Status |
| --- | --- | --- |
| Logs | Logstash-format JSON on the console, with MDC `correlationId` | IMPLEMENTED |
| Correlation id | `X-Correlation-Id`, echoed back or generated ([05 §5.1.2](05-error-handling-and-security-constraints.md#512-correlation-id)) | IMPLEMENTED |
| Alert keys (log lines) | `RECONCILIATION_MISMATCH`, `RECONCILIATION_FAILED`, `TRANSFER_EXPIRY_FAILED`, `TRANSFER_REVIEW_REMINDER_FAILED`, `TRANSFER_REVIEW_REMINDER_NO_OFFICER`; WARN `REQUEST_BODY_TOO_LARGE` (declared length only) | IMPLEMENTED; nothing routes these as alerts |
| Metrics, tracing, dashboards | Absent. Actuator exposes `health` and `info` only | GAP compared with doc 04 §6. No MVP-ADR excludes it explicitly |

### 9.5 Quality gates (CI)

| Gate | Rule | Status |
| --- | --- | --- |
| Backend | `./mvnw -B verify`: Spotless, unit tests, ArchUnit, Testcontainers integration tests, JaCoCo ≥ 80 % lines on the domain and application packages | IMPLEMENTED |
| API contract | `OpenApiContractIT` checks the generated document against `openapi/openapi.json` | IMPLEMENTED (`backend/src/test/java/com/portfolio/wallet/common/web/OpenApiContractIT.java:53, 59, 102`) |
| Frontend | API-type drift check, lint, typecheck, format, coverage (80 % on `src/api/**` and `src/auth/**`), build | IMPLEMENTED |
| Compose | Config check, image builds, smoke test through nginx (not yet a required check) | IMPLEMENTED |
| Security | Gitleaks, OWASP Dependency-Check (fails at CVSS ≥ 7), npm audit gate | IMPLEMENTED |
| PR title | Conventional Commits (commitlint) | IMPLEMENTED |
| SAST, image scanning, SBOM | none | GAP (accepted 2026-11-25) |

### 9.6 Maintainability

Every limit, threshold, timeout and interval comes from configuration and is validated at startup (MVP-ADR-18, -24). The business zone is `app.business-zone: Asia/Bangkok`, with an injectable `Clock` (MVP-ADR-22). Status: IMPLEMENTED.

## 10. Main use cases and workflows

Detailed sequences and state machines are in [04](04-algorithmic-logic-and-control-flow.md).

| UC | Actor | Endpoints | Outcome |
| --- | --- | --- | --- |
| UC-01 Register and verify | Prospect | `POST /auth/register` → `POST /auth/verify-otp` (`REGISTRATION`); `resend-otp` | account `ACTIVE` |
| UC-02 Sign in and keep the session | Any user | `POST /auth/login`, `/auth/refresh`, `/auth/logout` | session with rotating refresh token |
| UC-03 Change or reset password | User | `change-password`; `forgot-password` → `verify-otp` (`PASSWORD_RESET`) → `reset-password` | new password; sessions revoked |
| UC-04 Complete profile and KYC | Customer | `PUT /customers/me` → `POST /kyc/applications` → `PUT …/{id}` → `POST …/{id}/submit` | `PENDING_REVIEW` |
| UC-05 Decide KYC | Compliance officer | `/admin/kyc/applications…` | `APPROVED` and a new wallet, or `REJECTED`; email through the outbox |
| UC-06 Deposit or withdraw | Customer | `POST /wallet/deposits`, `/wallet/withdrawals` with `Idempotency-Key` | ledger posted; email |
| UC-07 Look up a recipient | Customer | `GET /wallets/lookup` | masked name, or identical 404 / 429 |
| UC-08 Transfer | Customer | `POST /transfers` with `Idempotency-Key` | `COMPLETED`, `PENDING_REVIEW` or `403 RISK_BLOCKED` |
| UC-09 Cancel a held transfer | Sender | `POST /transfers/{id}/cancel` | `CANCELLED`; hold released |
| UC-10 Review a held transfer | Compliance officer | `/admin/transfer-reviews…` | `COMPLETED`, `REJECTED` or `EXPIRED` |
| UC-11 Freeze and unfreeze | Customer (freeze only), Admin | `POST /wallet/freeze`; `POST /admin/customers/search` → `/admin/customers/{customerId}/freeze` or `/unfreeze` → `GET /admin/customers/{customerId}/wallet` | wallet and ledger account status change |
| UC-14 Handle an investigation | Compliance officer | `GET /admin/investigations`, `GET /admin/investigations/{investigationId}`, `POST …/close` | `CLOSED` with an audited outcome, or `409 INVALID_INVESTIGATION_STATE` |
| UC-15 Read the audit log | Admin, Compliance officer | `GET /admin/audit-logs?from=…` | page of the caller's category; `AUDIT_LOG_READ` row |
| UC-16 Find a customer | Admin | `POST /admin/customers/search` | masked summary, identical 404 or 429 |
| UC-12 View transfers and history | Customer | `GET /transfers…`, `GET /transactions` | paged views |
| UC-13 Background jobs | System | 10 `@Scheduled` jobs ([04](04-algorithmic-logic-and-control-flow.md)) | expiry, reminders, email, outbox retention, reconciliation, purges |

**Scheduled jobs.** Status: IMPLEMENTED. Each job can be switched off with its `enabled` property.

| Job | Class | Interval key |
| --- | --- | --- |
| Email outbox dispatch | `notification.application.OutboxSchedule` | `app.notification.outbox.poll-interval` (10 s) |
| Transfer expiry | `transfer.application.TransferExpirySchedule` | `app.transfer.expiry.interval` (1 m) |
| Review reminder | `transfer.application.TransferReviewReminderSchedule` | `app.transfer.review-reminder.interval` (1 m) |
| Reconciliation | `admin.application.ReconciliationSchedule` | `app.reconciliation.interval` (1 h), initial delay `app.reconciliation.initial-delay` (5 m) |
| Auth purge | `auth.application.AuthPurgeSchedule` | `app.auth.purge.interval` (1 h) |
| Wallet idempotency purge | `wallet.application.IdempotencyPurgeSchedule` | `app.wallet.idempotency.purge.interval` (1 h) |
| Lookup-attempt purge | `wallet.application.LookupPurgeSchedule` | `app.wallet.lookup.purge.interval` (1 h) |
| Transfer idempotency purge | `transfer.application.TransferIdempotencyPurgeSchedule` | `app.transfer.idempotency.purge.interval` (1 h) |
| Outbox retention purge | `notification.application.OutboxPurgeSchedule` | `app.notification.outbox.retention.interval` (1 h) |
| Customer-search attempt purge | `admin.application.CustomerSearchPurgeSchedule` | `app.admin.customer-search.purge.interval` (1 h) |

```mermaid
flowchart TD
  A["Register"] --> B["Verify emailed OTP with password"]
  B --> C["Sign in"]
  C --> D["Set date of birth and country"]
  D --> E["Create and submit KYC application"]
  E --> F{"Compliance decision"}
  F -->|"Reject with reason"| E
  F -->|"Approve"| G["Wallet created in the same transaction"]
  G --> H["Deposit or withdraw - simulated"]
  G --> I["Look up recipient by wallet number"]
  I --> J["Submit transfer with Idempotency-Key"]
  J --> K{"Risk decision"}
  K -->|"ALLOW or MONITOR"| L["COMPLETED - ledger posted"]
  K -->|"MANUAL_REVIEW"| M["PENDING_REVIEW - amount held"]
  K -->|"BLOCK"| N["403 RISK_BLOCKED - investigation opened"]
  M -->|"Compliance approves"| L
  M -->|"Reject, cancel or expiry"| O["Hold released - no ledger entries"]
  N --> P["Compliance officer closes the investigation with an outcome"]
```

## 11. Scope

### 11.1 In scope

| Area | Included | Source |
| --- | --- | --- |
| Identity | Registration with OTP, login, refresh cookie, logout, change and reset password, lockout, sessions, staff bootstrap | MVP-ADR-12, -14, -23 |
| Profile and KYC | Minimal profile; minimal KYC with no upload and no face check; compliance decision | MVP-ADR-10 |
| Wallet | One THB wallet per customer after approval; tiers `BASIC` and `VERIFIED`; limits; self-freeze; admin freeze and unfreeze after an exact-match customer search | MVP-ADR-10, -18, -21, -29 |
| Money | Simulated deposits and withdrawals; P2P transfers; idempotency; double-entry ledger; reconciliation | MVP-ADR-03, -06, -08, -13 |
| Risk | Scoring, 4 bands, manual review, expiry, reminder; investigations opened, listed, read and closed | MVP-ADR-24 (Q13 amendment) |
| History | `GET /transactions` (from the ledger); `GET /transfers` | MVP-ADR-11 |
| Notifications | Email only: business mail through the outbox (30-day retention of final rows), auth mail sent directly | MVP-ADR-25, -27 |
| Audit | Append-only audit rows; staff read by category | MVP-ADR-02, -28 |
| Client | React SPA with customer screens and staff screens (`/admin`: staff console, KYC reviews, transfer reviews, investigations, wallet management, audit log), on the UI-B1 design system and UI-B2 shells | doc 08 §4D, §4H; doc 05 §7.2 |
| Tooling | Docker Compose; GitHub Actions with free tools | MVP-ADR-17 |
| Platform hardening | 1 MiB body limit; lock and statement timeouts on every connection; JPA removed | MVP-ADR-26; doc 08 §4F/§4G |

### 11.2 Out of scope

| Item | Decision |
| --- | --- |
| Merchant and QR payments, refunds, cards, bills and top-up, beneficiaries, MFA, devices, SMS and push, settlement | Backlog (MVP-ADR-12) |
| Document upload, face verification, identity verification | out (MVP-ADR-10) |
| Real bank, card or biller connection; real money | out; needs its own ADR (MVP-ADR-13) |
| Kafka or a general event outbox, Redis, API gateway, Eureka or Config Server, mTLS, Kubernetes | out (CLAUDE.md; MVP-ADR-04, -05, -06, -17) |
| Premium tier, limit changes, manual adjustments, maker-checker | not needed in the MVP (MVP-ADR-12) |
| Account-level suspend and login freeze | out (MVP-ADR-10 "Freeze") |
| Customer directory, partial or fuzzy customer search, `GET /customers` listing | out: exact match only (MVP-ADR-29) |
| `AUDITOR` role; audit-log export; audit write or delete via API | out (MVP-ADR-28: ADMIN and COMPLIANCE_OFFICER only, GET only) |
| Staff management screens or endpoints | out: staff created at startup from environment variables (MVP-ADR-23; doc 05 §7.2) |
| KYC correction workflow; duplicate-document detection | future, open (MVP-ADR-10 P5, P6) |
| Step-up auth, field-level encryption, breached-password check, ledger hash checksums, KMS, JWKS rotation, WAF, HSTS, Permissions-Policy, SAST, image scanning, SBOM | documented gaps (doc 06 §4) |
| Degraded mode, `PENDING_POST`, `FAILED_POST` | not applicable (MVP-ADR-03) |
| `GET /transactions/{id}` | not in the MVP (MVP-ADR-11); each history item opens its record's own read by `movementId` instead (PR 15) |

## 12. Integration points

| Integration | Direction | Protocol and config | Purpose | Status |
| --- | --- | --- | --- | --- |
| SMTP (Mailpit locally) | outbound | `spring.mail.*` from `MAIL_*`; 5 s timeouts; sender `app.mail.from` | auth emails sent directly; business emails through the outbox (13 kinds) | IMPLEMENTED |
| PostgreSQL | outbound | JDBC `DB_URL`; runtime `DB_USERNAME`/`DB_PASSWORD`; Flyway `FLYWAY_USERNAME`/`FLYWAY_PASSWORD` | system of record | IMPLEMENTED |
| Browser SPA | inbound | same-origin `/api/v1/**` through nginx or the Vite proxy | the only client | IMPLEMENTED |
| Health probe | inbound | public `GET /actuator/health` (no details) | Compose health check, smoke test | IMPLEMENTED |
| OpenAPI | inbound | `/v3/api-docs` in the `local` profile only; committed copy in `openapi/openapi.json` | contract and frontend types | IMPLEMENTED |
| NVD API | outbound, CI only | optional `NVD_API_KEY` | Dependency-Check data | IMPLEMENTED |

## 13. Assumptions and constraints

| # | Constraint | Source |
| --- | --- | --- |
| C1 | Free and open-source tools only | doc 06 §1; MVP-ADR-17 |
| C2 | One deployable, one database, one schema per module, one Flyway stream, no cross-schema FKs or joins | MVP-ADR-01, -02 |
| C3 | THB only. `NUMERIC(19,2)` / `BigDecimal` with scale 2. More than 2 decimals is rejected, never rounded | MVP-ADR-21 |
| C4 | Daily limits per Asia/Bangkok calendar day; timestamps stored in UTC | MVP-ADR-22 |
| C5 | All limits, weights, thresholds, timeouts and intervals come from configuration | MVP-ADR-18, -24 |
| C6 | No money is processed; deposits and withdrawals are simulated | MVP-ADR-13 |
| C7 | A single backend instance is assumed for the in-memory rate limiter and the access-denied audit cap. The wallet-lookup, OTP and ADMIN-search limits are in PostgreSQL | MVP-ADR-06, -20, -23, -29 |
| C8 | Secrets only from environment variables. The backend container also holds the Flyway owner password | MVP-ADR-02, -23 |
| C9 | A new error code needs a doc 06 entry. ArchUnit rules may not be weakened | MVP-ADR-19; CLAUDE.md |
| C10 | Merged migrations are never edited | CLAUDE.md |

| # | Assumption | Status |
| --- | --- | --- |
| A1 | KYC is a review workflow, not identity verification | DOCUMENTED (MVP-ADR-10) |
| A2 | Accounts are never deleted, except unverified ones purged after `app.auth.pending-account-ttl`. Outbox rows are deleted 30 days after they became final (MVP-ADR-27) | DOCUMENTED |
| A3 | A role never changes after the account is created | DOCUMENTED (MVP-ADR-24) |
| A4 | Browsers treat `http://localhost` as a secure context, so `Secure` cookies work locally | DOCUMENTED (MVP-ADR-14) |
| A5 | Compose runs on a developer machine, with ports bound to 127.0.0.1 | IMPLEMENTED |

## 14. Implemented vs planned features

| Feature | MVP status | Plan / target |
| --- | --- | --- |
| Registration, OTP, login, refresh, logout, password change and reset, lockout | IMPLEMENTED | breached-password check (target) |
| MFA, step-up auth, devices | not implemented | Backlog |
| Profile; minimal KYC and compliance review | IMPLEMENTED | document upload and face verification (target) |
| Wallet after approval; balance, status, limits | IMPLEMENTED | Premium tier is not offered |
| Simulated deposit and withdrawal | IMPLEMENTED | real bank or card needs an ADR |
| Self-freeze; admin freeze and unfreeze; ADMIN customer search (exact email or wallet number) | IMPLEMENTED (PR 12) | suspend and maker-checker (target); customer directory (target) |
| Wallet-number lookup | IMPLEMENTED | — |
| P2P transfer with risk outcomes, cancel, expiry, reminder; staff review | IMPLEMENTED | beneficiaries (Backlog) |
| Investigations: open on `BLOCK`, list, read, close | IMPLEMENTED (PR 10) | case management, assignment (target) |
| Ledger-based history | IMPLEMENTED, with filters by type and Bangkok day and monthly totals (PR 17) | `GET /transactions/{id}`, a status filter, search, statements (Backlog) |
| Reconciliation | IMPLEMENTED | alert routing (target) |
| Email outbox and direct auth mail; 30-day retention | IMPLEMENTED (retention in PR 9) | SMS and push (Backlog) |
| Audit trail with staff read API and screen | IMPLEMENTED (PR 11) | `AUDITOR` role, export, 7-year retention (target) |
| Staff dashboard | IMPLEMENTED | the compliance queue counts (UI-B9) and the ADMIN figures of `GET /admin/dashboard` (PR 18, MVP-ADR-30) |
| RBAC management, fraud alerts | not implemented | Backlog / target |
| Customer and staff SPA screens; design system (UI-B1) and app shells (UI-B2) | IMPLEMENTED ([06](06-ui-ux-and-form-design-specification.md)) | UI-B3…B10: every form redesigned, customer and admin dashboards (roadmap accepted 2026-12-14) |
| OpenAPI contract committed and drift-checked | IMPLEMENTED | Swagger UI after the DOMPurify fix (MVP-ADR-15) |
| HTTPS, HSTS, Permissions-Policy | not implemented locally | required for any deployment |
| Distributed rate limiting; metrics and tracing | not implemented | before multiple instances; target |
| Release tag `v1.0.0-mvp` | created 2026-12-09 on `9d5c775` | — |
| Request-body limit; lock and statement timeouts on every connection; JPA removed | IMPLEMENTED (PR 8) | edge limit at WAF or load balancer (doc 06 §4) |

## Recommendations

All items in this section are PROPOSED. Each needs an owner decision before work starts.

- **P-01:** (Resolved in PR 8: `spring-boot-starter-jdbc` replaces data-jpa, `backend/pom.xml:68-72`.) Consider whether `controllersDoNotReturnEntities`, now vacuous, should stay as a guard or be retired by an ADR.
- **P-02:** Add a doc 06 entry that says which doc 04 §6 observability items (metrics, tracing) are in or out of the MVP.
- **P-03:** (Resolved by MVP-ADR-28.) Update the OpenAPI tag description "Staff: KYC decisions, transfer reviews, wallet freeze" (`AuditLogController.java:39`, `CustomerSearchController.java:32`, `InvestigationController.java:46`) to mention investigations, the audit log and customer search. This is a contract change and needs `openapi.json` to be regenerated.
- **P-04:** The doc 06 header is now version 0.5 through PR 13. CLAUDE.md line "MVP-ADR-01…19" is still out of date and should say 01…29.
- **P-05:** (Resolved: doc 02 §2.3 states it. The doc 06 §4 "Rate limiting" row now also names the ADMIN customer search, PR 13.) No further action.
- **P-06:** Update `common/scheduling/package-info.java:2-5`, which lists the scheduled jobs but omits the outbox retention purge and the customer-search purge.

Every Discrepancy, Gap and Open question found for this document is consolidated in [07](07-traceability-and-open-questions.md).
