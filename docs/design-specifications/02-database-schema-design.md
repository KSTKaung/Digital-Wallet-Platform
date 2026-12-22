# 02 — Database Schema Design

| Field | Value |
| --- | --- |
| Document | 02 — Database Schema Design |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`; working tree has documentation-only edits) |
| Date | 2026-12-22 |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

This document covers all nine module schemas (`admin` since V15) and the `flyway` history schema. Status labels are explained in the [README](README.md#status-labels).

## 0. Conventions and evidence keys

| Key | File |
| --- | --- |
| `V1` … `V15` | `backend/src/main/resources/db/migration/V1__common_create_schemas_and_grants.sql` … `V15__admin_customer_search_attempts.sql` (cited as `V2:33-48` = file:lines) |
| `roles.sh` | `infra/postgres/init/01-create-roles.sh` |
| `app.yaml` | `backend/src/main/resources/application.yaml` |
| `*Repository` | `backend/src/main/java/com/portfolio/wallet/<module>/persistence/<Name>.java` |

How to read the column tables:

| Column | Meaning |
| --- | --- |
| NULL | `N` = NOT NULL, `Y` = nullable |
| Default | The declared SQL default. When a BEFORE trigger overwrites the value, the note says "trigger". |
| PK / FK / UQ | The name of the constraint |
| CHECK / note | The named check constraints. A PostgreSQL `CHECK` passes when its expression is NULL, so a check on a nullable column restricts only non-null values. |

## 1. Database overview

| Item | Value | Status / evidence |
| --- | --- | --- |
| Engine | PostgreSQL `18.6-alpine` | IMPLEMENTED `compose.yaml:10` |
| Databases | one | IMPLEMENTED MVP-ADR-02 |
| Module schemas | `auth`, `usr`, `wallet`, `transfer`, `ledger`, `risk`, `audit`, `notification` (V1), and `admin` (V15, customer search attempts only). The `transaction` module has no schema | IMPLEMENTED `V1:7-14`, `V15:10`; MVP-ADR-02, MVP-ADR-29 |
| Flyway history | schema `flyway` (`spring.flyway.default-schema`) | IMPLEMENTED `app.yaml:39` |
| Migration stream | one stream, `classpath:db/migration`, V1–V15 | IMPLEMENTED `app.yaml:30` |
| Persistence | `JdbcClient` repositories, no JPA entities | IMPLEMENTED; MVP-ADR-10 amendment |
| Cross-schema foreign keys | none; cross-module links are logical uuid references (§12) | IMPLEMENTED; MVP-ADR-02 |
| Isolation | READ COMMITTED by default (also the ADMIN customer search, a plain `TransactionTemplate`). Set explicitly on KYC profile, submit and approve and on the risk assessment. Reconciliation, the investigation list and the investigation detail run read-only REPEATABLE READ. The staff audit read runs REPEATABLE READ read-write, because it inserts its own `AUDIT_LOG_READ` row | IMPLEMENTED (`KycReviewService#approve`; `RiskAssessmentService`; `InvestigationService#list`, `#get` lines 82, 106; `AuditLogReadService#search` lines 109, 138; `CustomerSearchService` constructor line 112) |
| Lock and statement timeouts | **Connection defaults:** every application connection starts with `lock_timeout` = `app.database.lock-timeout` (2 s) and `statement_timeout` = `app.database.statement-timeout` (10 s), passed as the pgjdbc `options` startup parameter of the Hikari pool; startup fails unless a pooled connection carries both. Flyway's own DataSource is not affected. **Per transaction (D14):** the same values are set again with `set_config(…, true)` (= `SET LOCAL`) as the first statement of the deposit/withdrawal and transfer idempotency engines, the risk assessment, the wallet lookup, freeze/unfreeze, transfer cancel, the staff review decision, each expiry, the review reminder, reconciliation and the ADMIN customer search | IMPLEMENTED `app.yaml:108-110`; `DatabaseTimeoutConfiguration#applyTo`, `#requireDefaults` (`common/database/DatabaseTimeoutConfiguration.java:76-108`); `TransactionTimeouts#apply` (`TransactionTimeouts.java:59-73`); `WalletTransferService#lock` refuses to run without them (`WalletTransferService.java:197`); doc 07 D14, D34 (superseded by connection defaults, PR 8); doc 06 §4 row "Atomic money movement" |

### 1.1 Database roles

| Role | Purpose | Attributes | Status / evidence |
| --- | --- | --- | --- |
| `wallet_owner` | Runs Flyway and owns every schema, table and function | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`; `CONNECT, CREATE` on the database | IMPLEMENTED `roles.sh:29-35`; `V1:2` |
| `wallet_app` | Runtime role (the `${app_role}` placeholder). DML only, owns nothing, so it cannot `ALTER TABLE … DISABLE TRIGGER` | same attributes; `CONNECT` only | IMPLEMENTED `roles.sh:31-37`; `app.yaml:47` |

**Schema privileges** (IMPLEMENTED unless noted):
- `wallet_app` has `USAGE` on the nine module schemas (`V1:16`; `admin` by `V15:16`) and no grant on `flyway` (INFERRED).
- **Default table privileges.** `SELECT, INSERT, UPDATE, DELETE` and never `TRUNCATE`. Sequences get `USAGE, SELECT` (`V1:21-25`). V1's `ALTER DEFAULT PRIVILEGES … IN SCHEMA` names only its eight schemas, so V15 repeats both statements for `admin` (`V15:18-22`). Each migration then narrows these per table (§4–§11A).
- **Functions.** New functions are not executable by `PUBLIC` (`V1:27-30`). Every trigger function pins `SET search_path = pg_catalog, pg_temp`.

### 1.2 Migration history, including later changes to earlier objects

| Version | Creates | Changes earlier objects |
| --- | --- | --- |
| V1 | 8 schemas, default privileges | — |
| V2 | `ledger.*` (3 tables), 2 seed accounts | — |
| V3 | `wallet.*` (6 tables) | — |
| V4 | `transfer.*` (2 tables) | — |
| V5 | `risk.*` (5 tables) | — |
| V6 | `audit.audit_logs` | — |
| V7 | `auth.*` (9 tables) | — |
| V8 | `usr.*` (2 tables) | — |
| V9 | `notification.notifications` | — |
| **V10** | — | Replaces `wallet.set_attempted_at()`, which now stamps `statement_timestamp()` (V3 object). Adds 4 CHECKs on `wallet.idempotency_records` (`V10:10-38`) |
| **V11** | — | Re-adds `ck_notifications_kind` as a superset (V9). Adds `ck_transfers_rejection_reason_category` and `uq_transfers_risk_assessment` (V4). Adds 3 columns and 8 CHECKs on `risk.risk_reviews` (V5). Adds 4 CHECKs on `transfer.idempotency_records` (`V11:17-127`) |
| **V12** | — | Adds `ck_risk_rule_hits_rule_code` (V5) (`V12:19-22`) |
| **V13** | — | Outbox retention (MVP-ADR-27): delete-guard and TRUNCATE triggers, index `ix_notifications_final_updated`, DELETE granted on `notification.notifications` (V9) |
| **V14** | — | Staff audit read (MVP-ADR-28): indexes `ix_audit_logs_occurred (occurred_at, id)` and `ix_audit_logs_action_occurred (action, occurred_at)` on `audit.audit_logs` (V6) |
| **V15** | schema `admin` with its own `USAGE` and default privileges; `admin.customer_search_attempts`, 2 indexes, trigger function `admin.set_attempted_at()` and its trigger (MVP-ADR-29) | — (`V15:1-2`: V1–V14 unchanged) |

V10–V15 leave the earlier migration files unchanged. The ALTERs of V10–V12 ran under an `ACCESS EXCLUSIVE` lock on tables that were empty or small at the time (owner decision AA1). The plain `CREATE INDEX` of V13 and V14 takes a `SHARE` lock for the build, which holds back inserts; this was accepted because the tables are small and migrations run before traffic (`V13:20-24`, `V14:4`). The tables below show the **effective** definition after V15. Additions from later versions are marked "(V10)" to "(V15)".

## 2. Common mechanics

| Mechanism | How it works | Applies to | Status |
| --- | --- | --- | --- |
| Database-set timestamps | A BEFORE INSERT/UPDATE trigger overwrites the column with `now()` or `statement_timestamp()`. Application values are ignored | ledger rows and accounts, wallets, deposits, withdrawals, transfers (`created_at`, `updated_at`, `held_at`, `decided_at`), risk, lookup attempts, customer search attempts (`statement_timestamp()`, `V15:46-58`), audit, `auth` `created_at`/`updated_at`, usr, notification | IMPLEMENTED |
| Insert and purge, never updated | `UPDATE` and `TRUNCATE` revoked; `DELETE` kept for the purge job. No TRUNCATE trigger: the revoked privilege is the only guard. The time is stamped by the database; the table is read as a sliding window under an advisory lock | `wallet.lookup_attempts` (`V3:249`), `admin.customer_search_attempts` (`V15:40`) | IMPLEMENTED |
| Application-clock columns | Written from the application `Clock`, so policies and fixed-clock tests share one clock | auth `sent_at`, `expires_at`, `locked_until`, `last_seen_at`, `used_at`, `revoked_at`, …; idempotency `created_at`/`expires_at`; notification `next_attempt_at` | IMPLEMENTED `V7:11-14`; `V9:13-19` |
| Append-only | A BEFORE UPDATE OR DELETE row trigger and a BEFORE TRUNCATE statement trigger raise `restrict_violation` (23001). `wallet_app` also has `UPDATE, DELETE, TRUNCATE` revoked | `ledger.financial_transactions`, `ledger.ledger_entries`, `wallet.deposits`, `wallet.withdrawals`, `risk.risk_assessments`, `risk.risk_rule_hits`, `risk.risk_reviews`, `audit.audit_logs` | IMPLEMENTED |
| Never deleted, but updatable | `DELETE, TRUNCATE` revoked. An update-guard trigger protects identity columns and final states | `wallet.wallets`, `wallet.daily_limit_usage`, `transfer.transfers`, `ledger.ledger_accounts`, `risk.investigations`, `risk.sender_risk_state`, `usr.*`, and `auth.users` except while `PENDING_VERIFICATION` | IMPLEMENTED |
| Purged once final (V13) | `DELETE` granted, `TRUNCATE` revoked. A BEFORE DELETE row trigger refuses any row that is not `SENT`/`FAILED` with `updated_at` more than 720 hours (30 days) ago; a BEFORE TRUNCATE trigger refuses TRUNCATE. The update guard of V9 still applies | `notification.notifications` (MVP-ADR-27) | IMPLEMENTED |
| Column-level UPDATE grants | `REVOKE UPDATE` on the table, then `GRANT UPDATE (cols)` | ledger accounts, auth (7 tables), usr (2), notification | IMPLEMENTED |
| Error surfacing | Guard failures raise 23001; balance checks raise 23514. `logServerErrorDetail=false` keeps row values out of logs | all tables | IMPLEMENTED `app.yaml:24-27` |

## 3. Table inventory

| # | Table | Module | Lifecycle | Purge job | Sensitivity (doc 03 §5.1) |
| - | ----- | ------ | --------- | --------- | ------------------------- |
| 1 | `ledger.ledger_accounts` | ledger | never deleted; only `status` changes | none | Confidential |
| 2 | `ledger.financial_transactions` | ledger | append-only | none | Confidential |
| 3 | `ledger.ledger_entries` | ledger | append-only | none | Confidential |
| 4 | `wallet.wallets` | wallet | never deleted | none | Confidential |
| 5 | `wallet.deposits` | wallet | append-only | none | Confidential |
| 6 | `wallet.withdrawals` | wallet | append-only | none | Confidential |
| 7 | `wallet.daily_limit_usage` | wallet | never deleted | none (Z6) | Confidential |
| 8 | `wallet.idempotency_records` | wallet | purged | hourly | Confidential (INFERRED) |
| 9 | `wallet.lookup_attempts` | wallet | insert and purge; never updated | hourly | Confidential (INFERRED) |
| 10 | `transfer.transfers` | transfer | never deleted; has final states | none | Confidential |
| 11 | `transfer.idempotency_records` | transfer | purged | hourly | Confidential (INFERRED) |
| 12 | `risk.sender_risk_state` | risk | never deleted | none | Internal |
| 13 | `risk.risk_assessments` | risk | append-only | none | Internal (staff-only) |
| 14 | `risk.risk_rule_hits` | risk | append-only | none | Internal (staff-only) |
| 15 | `risk.risk_reviews` | risk | append-only | none | Internal (staff-only) |
| 16 | `risk.investigations` | risk | never deleted; `CLOSED` is final | none | Internal (staff-only) |
| 17 | `audit.audit_logs` | audit | append-only | none | Internal |
| 18 | `auth.users` | auth | only `PENDING_VERIFICATION` rows are purged | hourly | Confidential |
| 19 | `auth.credentials` | auth | deleted with the user (cascade) | via users | **Restricted** |
| 20 | `auth.password_history` | auth | pruned to depth; cascade | via users | **Restricted** |
| 21 | `auth.owner_notices` | auth | cascade | via users | Internal (INFERRED) |
| 22 | `auth.login_failure_counters` | auth | purged | hourly | Internal (INFERRED) |
| 23 | `auth.sessions` | auth | purged once ended | hourly | Confidential (INFERRED) |
| 24 | `auth.refresh_tokens` | auth | purged once expired | hourly | **Restricted** |
| 25 | `auth.otp_challenges` | auth | purged outside every limit window | hourly | **Restricted** |
| 26 | `auth.password_reset_tokens` | auth | purged once expired | hourly | **Restricted** |
| 27 | `usr.customers` | user | never deleted | none | Confidential |
| 28 | `usr.kyc_applications` | user | never deleted; has final states | none | **Restricted** (KYC content) and Confidential |
| 29 | `notification.notifications` | notification | has final states; `SENT`/`FAILED` purged once final for longer than `app.notification.outbox.retention.period` (30 d; the V13 trigger floor is 720 h) | hourly (`OutboxPurgeSchedule`; D29, MVP-ADR-27) | Confidential (INFERRED) |
| 30 | `admin.customer_search_attempts` | admin | insert and purge; never updated | hourly (`CustomerSearchPurgeSchedule`) | Internal (INFERRED: staff user id and a time only; no search term is stored, `V15:7`) |

Doc 03 §5.1 requires Restricted data to be encrypted at rest at field or object level. The MVP does not do this ([07](07-traceability-and-open-questions.md#missing-implementation)).

## 4. Schema `ledger` (module `ledger`)

This is a double-entry ledger in THB only. Balances are not stored here: a customer account's balance is Σ CREDIT − Σ DEBIT (`V2:2-3`, `V2:70-71`).

### 4.1 `ledger.ledger_accounts`

One account per wallet (type `CUSTOMER`), plus the seeded system accounts. Status: IMPLEMENTED (`V2:6-30`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_ledger_accounts` | — | — | — |
| code | varchar | 50 | Y | — | — | — | `uq_ledger_accounts_code` | `ck_ledger_accounts_system_code`: non-null exactly when the type is not `CUSTOMER` |
| account_type | varchar | 20 | N | — | — | — | — | `ck_ledger_accounts_account_type` IN (`CUSTOMER`,`SYSTEM`,`SUSPENSE`) |
| owner_reference | uuid | — | Y | — | — | logical → `wallet.wallets.id` | partial `uq_ledger_accounts_customer_owner` (WHERE `CUSTOMER`) | `ck_ledger_accounts_customer_owner`: non-null exactly for `CUSTOMER` |
| currency | char | 3 | N | — | — | — | — | `ck_ledger_accounts_currency` = `THB` |
| status | varchar | 20 | N | `'ACTIVE'` | — | — | — | `ck_ledger_accounts_status` IN (`ACTIVE`,`FROZEN`,`CLOSED`) |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger |

- **Triggers:**
  - `trg_ledger_accounts_created_at` (BEFORE INSERT, `ledger.set_created_at()`);
  - `trg_ledger_accounts_update_guard` (BEFORE UPDATE, `ledger.guard_account_update()`): `CLOSED` is final.
- **Grants to `wallet_app`:** `SELECT, INSERT, UPDATE (status)`. `UPDATE` on the table, `DELETE` and `TRUNCATE` are revoked (`V2:252-253`). The identity columns therefore cannot be changed, by privilege.
- **Seed rows:** `SYS-CASH-CLEARING` (`SYSTEM`) and `SYS-SUSPENSE` (`SUSPENSE`), both THB. System accounts have no `>= 0` rule: `SYS-CASH-CLEARING` goes negative as customers deposit (`V2:273-277`). No posting template uses `SYS-SUSPENSE` (INFERRED).
- **Writers:**
  - `LedgerAccountRepository#insertCustomerAccount`, on KYC approval;
  - `#updateStatus`, for freeze and unfreeze, conditional on the expected old status;
  - `#findCustomerAccountForUpdate`, run after the wallet lock.

### 4.2 `ledger.financial_transactions`

The header of one balanced posting. Status: IMPLEMENTED (`V2:33-48`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_financial_transactions` | — | — | — |
| transaction_reference | varchar | 100 | N | — | — | logical → deposits, withdrawals and transfers `.reference` | `uq_financial_transactions_reference` | — |
| transaction_type | varchar | 20 | N | — | — | — | — | `ck_financial_transactions_type` IN (`DEPOSIT`,`WITHDRAWAL`,`TRANSFER`) |
| currency | char | 3 | N | — | — | — | — | `= 'THB'` |
| correlation_id | varchar | 64 | Y | — | — | — | — | — |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger |
| created_xid | xid8 | — | N | — | — | — | — | trigger: `pg_current_xact_id()` |

| Trigger | Timing | Function | Enforces |
| --- | --- | --- | --- |
| `trg_financial_transactions_insert_stamp` | BEFORE INSERT | `ledger.stamp_financial_transaction()` | Sets `created_at` and `created_xid`, overwriting any client values |
| `trg_financial_transactions_balanced` | AFTER INSERT, **constraint trigger, DEFERRABLE INITIALLY DEFERRED** | `ledger.check_transaction_balanced()` | At COMMIT: at least 2 entries and Σ DEBIT = Σ CREDIT, otherwise `check_violation` |
| `trg_financial_transactions_append_only` / `_no_truncate` | BEFORE UPDATE OR DELETE / BEFORE TRUNCATE | `ledger.reject_modification()` | append-only |

**Grants to `wallet_app`:** `SELECT, INSERT`. **Writer:** `LedgerPostingRepository#insertTransaction`.

### 4.3 `ledger.ledger_entries`

The debit and credit lines of a posting. Status: IMPLEMENTED (`V2:51-72`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_ledger_entries` | — | — | — |
| transaction_id | uuid | — | N | — | — | `fk_ledger_entries_transaction` → `financial_transactions(id)` | — | — |
| account_id | uuid | — | N | — | — | `fk_ledger_entries_account` → `ledger_accounts(id)` | — | — |
| entry_type | varchar | 10 | N | — | — | — | — | IN (`DEBIT`,`CREDIT`) |
| amount | numeric | 19,2 | N | — | — | — | — | `ck_ledger_entries_amount` > 0 |
| currency | char | 3 | N | — | — | — | — | `= 'THB'` |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger |

**Indexes:**
- `ix_ledger_entries_transaction (transaction_id)`;
- `ix_ledger_entries_account_created (account_id, created_at, id)`, which serves history, the account FK and derived balances.

| Trigger | Timing | Function | Enforces |
| --- | --- | --- | --- |
| `trg_ledger_entries_insert_guard` | BEFORE INSERT | `ledger.check_entry_insert()` | 1. The header must belong to the current top-level transaction (`created_xid = pg_current_xact_id()` and `created_at = now()`).<br>2. A `CUSTOMER` account is read `FOR SHARE`, so the insert serialises with a freeze.<br>3. The account must be `ACTIVE`.<br>4. Sets `created_at`. (`V2:117-164`) |
| `trg_ledger_entries_balanced` | AFTER INSERT, deferred constraint trigger | `ledger.check_transaction_balanced()` | Balance check at commit |
| `trg_ledger_entries_append_only` / `_no_truncate` | BEFORE UPDATE OR DELETE / TRUNCATE | `ledger.reject_modification()` | append-only |

System and suspense accounts are **not** locked by the entry trigger, which avoids a hotspot on `SYS-CASH-CLEARING`.
- **Grants:** `SELECT, INSERT`.
- **Writer:** `LedgerPostingRepository#insertEntry`.
- **Readers:** `LedgerHistoryRepository`, `LedgerReconciliationRepository`.

### 4.4 ER diagram: `ledger`

```mermaid
erDiagram
  ledger_accounts ||--o{ ledger_entries : "account_id"
  financial_transactions ||--|{ ledger_entries : "transaction_id (at least 2 at commit)"
  ledger_accounts {
    uuid id PK
    varchar code UK "system and suspense only"
    varchar account_type "CUSTOMER SYSTEM SUSPENSE"
    uuid owner_reference UK "logical ref wallet.wallets.id, CUSTOMER only"
    char currency "THB"
    varchar status "ACTIVE FROZEN CLOSED"
    timestamptz created_at
  }
  financial_transactions {
    uuid id PK
    varchar transaction_reference UK "business record reference"
    varchar transaction_type "DEPOSIT WITHDRAWAL TRANSFER"
    char currency
    varchar correlation_id
    timestamptz created_at
    xid8 created_xid
  }
  ledger_entries {
    uuid id PK
    uuid transaction_id FK
    uuid account_id FK
    varchar entry_type "DEBIT CREDIT"
    numeric amount "19,2 greater than 0"
    char currency
    timestamptz created_at
  }
```

**Posting templates** (IMPLEMENTED, `LedgerPostingRepository`; checked by reconciliation):

| Movement | DEBIT | CREDIT |
| --- | --- | --- |
| Deposit | `SYS-CASH-CLEARING` | the wallet's `CUSTOMER` account |
| Withdrawal | the wallet's `CUSTOMER` account | `SYS-CASH-CLEARING` |
| Transfer (on `COMPLETED`) | the sender's `CUSTOMER` account | the receiver's `CUSTOMER` account |

## 5. Schema `wallet` (module `wallet`)

### 5.1 `wallet.wallets`

A customer's wallet and its balance snapshot. It is created only when KYC is approved. Status: IMPLEMENTED (`V3:5-76`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_wallets` | — | `uq_wallets_id_customer (id, customer_id)` | immutable |
| wallet_number | char | 11 | N | — | — | — | `uq_wallets_wallet_number` | `^[0-9]{11}$` (10 random digits plus a Luhn digit); immutable |
| customer_id | uuid | — | N | — | — | logical → `usr.customers.user_id` = `auth.users.id` | `uq_wallets_customer` | immutable |
| tier | varchar | 20 | N | — | — | — | — | IN (`BASIC`,`VERIFIED`) |
| status | varchar | 20 | N | `'ACTIVE'` | — | — | — | IN (`ACTIVE`,`FROZEN`,`CLOSED`); `CLOSED` is final |
| currency | char | 3 | N | — | — | — | — | `= 'THB'`; immutable |
| available_balance | numeric | 19,2 | N | `0` | — | — | — | `>= 0`, the last overdraft guard |
| reserved_balance | numeric | 19,2 | N | `0` | — | — | — | `>= 0`, holds `PENDING_REVIEW` amounts |
| version | bigint | — | N | `0` | — | — | — | optimistic check, incremented by repository SQL |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger; immutable |
| updated_at | timestamptz | — | N | `now()` | — | — | — | trigger |

- **Triggers:**
  - `trg_wallets_insert_stamp`;
  - `trg_wallets_update_guard`: `id`, `wallet_number`, `customer_id`, `currency` and `created_at` cannot change and `CLOSED` is final. Balances can still change so that a hold can be released.
- **Grants to `wallet_app`:** `SELECT, INSERT, UPDATE`. `DELETE` and `TRUNCATE` are revoked.
- **Writers:**
  - `WalletRepository#insertIfNumberFree`;
  - `#updateBalances`, `#updateAvailableBalance` and `#updateStatus`, each with `WHERE version = :expected`.
- **Lock methods:** `#findByCustomerForUpdate`, `#lockBothForUpdate`.

### 5.2 `wallet.deposits` and 5.3 `wallet.withdrawals`

Completed simulated movements. Both are synchronous, so the status is always `COMPLETED` and the ledger status always `POSTED`. Status: IMPLEMENTED (`V3:79-138`; doc 07 D10).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_deposits` / `pk_withdrawals` | — | — | — |
| wallet_id | uuid | — | N | — | — | `fk_*_wallet (wallet_id, customer_id)` → `wallets(id, customer_id)` | — | the record's customer must own the wallet |
| customer_id | uuid | — | N | — | — | (part of the composite FK) | `uq_*_customer_idempotency_key (customer_id, idempotency_key)` | — |
| amount | numeric | 19,2 | N | — | — | — | — | > 0 |
| currency | char | 3 | N | — | — | — | — | `= 'THB'` |
| status | varchar | 20 | N | — | — | — | — | IN (`COMPLETED`) |
| idempotency_key | uuid | — | N | — | — | — | (part of the composite UQ) | — |
| reference | varchar | 40 | N | — | — | — | `uq_*_reference` | generated by the server; also used as the ledger `transaction_reference` |
| client_reference | varchar | 100 | Y | — | — | — | — | **deposits only**: the client's note |
| limit_date | date | — | N | — | — | — | — | Asia/Bangkok business day |
| ledger_status | varchar | 20 | N | `'POSTED'` | — | — | — | `= 'POSTED'` |
| correlation_id | varchar | 64 | Y | — | — | — | — | — |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger |

- **Indexes:** `ix_*_wallet_created`, `ix_*_customer_created`. No query currently uses them ([§20.2](#202-flags-queries-without-a-fully-supporting-index-and-scaling-limits)).
- **Triggers:** `created_at` stamp, append-only, no-truncate.
- **Grants:** `SELECT, INSERT`.
- **Writer:** `MoneyMovementRepository#insert`.
- **Readers:** `#findByCustomerAndKey` (the key guard used after the idempotency record has expired) and reconciliation.

### 5.4 `wallet.daily_limit_usage`

Usage per wallet, operation and Asia/Bangkok day. `used` holds completed movements; `reserved` holds amounts in `PENDING_REVIEW`. The limits themselves come from `app.limits.*`. Status: IMPLEMENTED (`V3:192-212`).

| Column | Type | Len/prec | NULL | Default | PK | FK | CHECK |
| --- | --- | --- | --- | --- | --- | --- | --- |
| wallet_id | uuid | — | N | — | `pk_daily_limit_usage (wallet_id, operation, limit_date)` | `fk_daily_limit_usage_wallet` → `wallets(id)` | — |
| operation | varchar | 20 | N | — | (PK) | — | IN (`TRANSFER`,`DEPOSIT`,`WITHDRAWAL`) |
| limit_date | date | — | N | — | (PK) | — | business day |
| used | numeric | 19,2 | N | `0` | — | — | `>= 0` |
| reserved | numeric | 19,2 | N | `0` | — | — | `>= 0` |
| version | bigint | — | N | `0` | — | — | optimistic check |

- **Triggers and audit columns:** none.
- **Grants:** `SELECT, INSERT, UPDATE`. `DELETE` and `TRUNCATE` are revoked.
- **Writers:**
  - `DailyLimitUsageRepository#lockOrCreate` (`INSERT … ON CONFLICT DO NOTHING`, then `SELECT … FOR UPDATE`);
  - `#lockExisting`;
  - `#updateUsed` and `#updateUsedAndReserved`, both version-checked.
- **Clean-up:** none (Z6).

### 5.5 `wallet.idempotency_records`

`Idempotency-Key` records for deposits and withdrawals. This table implements the shared `IdempotencyStore` port. Status: IMPLEMENTED (`V3:215-232`, `V10:26-38`).

| Column | Type | Len/prec | NULL | Default | PK | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- |
| customer_id | uuid | — | N | — | `pk_wallet_idempotency_records (customer_id, operation, idempotency_key)` | logical → `auth.users.id` |
| operation | varchar | 20 | N | — | (PK) | IN (`DEPOSIT`,`WITHDRAWAL`) |
| idempotency_key | uuid | — | N | — | (PK) | the application requires UUID v4 |
| request_hash | varchar | 64 | N | — | — | (V10) `^[0-9a-f]{64}$` |
| response_status | smallint | — | Y | — | — | (V10) 200–599; (V10) `_outcome`: null exactly when the body is null |
| response_body | jsonb | — | Y | — | — | the success body, or `{"errorCode","message"}` |
| created_at | timestamptz | — | N | `now()` | — | written from the application clock |
| expires_at | timestamptz | — | N | — | — | (V10) must be later than `created_at`; TTL `app.wallet.idempotency.ttl` (24 h) |

- **Index:** `ix_wallet_idempotency_records_expires (expires_at)`.
- **Grants:** `SELECT, INSERT, UPDATE, DELETE`.
- **Statements:**
  - `insertIfAbsent`;
  - `findForUpdate`;
  - `find`;
  - `replace`;
  - `complete` (`WHERE response_status IS NULL`);
  - `deleteExpired` (`FOR UPDATE SKIP LOCKED`, `LIMIT`).

### 5.6 `wallet.lookup_attempts`

The sliding window for wallet-number lookups, per user and per client IP (MVP-ADR-20). Status: IMPLEMENTED (`V3:235-264`, `V10:10-18`).

| Column | Type | NULL | Default | PK | Note |
| --- | --- | --- | --- | --- | --- |
| id | bigint | N | `GENERATED ALWAYS AS IDENTITY` | `pk_lookup_attempts` | — |
| user_id | uuid | N | — | — | logical → `auth.users.id` |
| client_ip | inet | N | — | — | — |
| attempted_at | timestamptz | N | `now()` | — | trigger: **`statement_timestamp()`** since V10, so the time recorded is after any advisory-lock wait |

- **Indexes:** `(user_id, attempted_at)`, `(client_ip, attempted_at)`, `(attempted_at)`.
- **Grants:** `SELECT, INSERT, DELETE`. `UPDATE` and `TRUNCATE` are revoked.
- **Concurrency:** `LookupAttemptRepository#lockKeys` takes `pg_advisory_xact_lock` on the user key, then on the IP key.
- **Limits:** `app.wallet.lookup.per-user`, `per-ip`, `window`.

### 5.7 ER diagram: `wallet`

```mermaid
erDiagram
  wallets ||--o{ deposits : "wallet_id, customer_id"
  wallets ||--o{ withdrawals : "wallet_id, customer_id"
  wallets ||--o{ daily_limit_usage : "wallet_id"
  wallets {
    uuid id PK
    char wallet_number UK
    uuid customer_id UK "logical ref usr.customers.user_id"
    varchar tier "BASIC VERIFIED"
    varchar status "ACTIVE FROZEN CLOSED"
    char currency
    numeric available_balance "19,2 at least 0"
    numeric reserved_balance "19,2 at least 0"
    bigint version
    timestamptz created_at
    timestamptz updated_at
  }
  deposits {
    uuid id PK
    uuid wallet_id FK
    uuid customer_id FK
    numeric amount
    char currency
    varchar status "COMPLETED"
    uuid idempotency_key UK "unique with customer_id"
    varchar reference UK
    varchar client_reference
    date limit_date
    varchar ledger_status "POSTED"
    varchar correlation_id
    timestamptz created_at
  }
  withdrawals {
    uuid id PK
    uuid wallet_id FK
    uuid customer_id FK
    numeric amount
    char currency
    varchar status "COMPLETED"
    uuid idempotency_key UK "unique with customer_id"
    varchar reference UK
    date limit_date
    varchar ledger_status "POSTED"
    varchar correlation_id
    timestamptz created_at
  }
  daily_limit_usage {
    uuid wallet_id PK, FK
    varchar operation PK "TRANSFER DEPOSIT WITHDRAWAL"
    date limit_date PK
    numeric used
    numeric reserved
    bigint version
  }
  idempotency_records {
    uuid customer_id PK "logical ref auth.users.id"
    varchar operation PK "DEPOSIT WITHDRAWAL"
    uuid idempotency_key PK
    varchar request_hash
    smallint response_status
    jsonb response_body
    timestamptz created_at
    timestamptz expires_at
  }
  lookup_attempts {
    bigint id PK
    uuid user_id "logical ref auth.users.id"
    inet client_ip
    timestamptz attempted_at
  }
```

## 6. Schema `transfer` (module `transfer`)

### 6.1 `transfer.transfers`

P2P transfers, in every risk outcome and every review outcome. Status: IMPLEMENTED (`V4:4-158`, `V11:30-40`).

| Column | Type | Len/prec | NULL | Default | PK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_transfers` | — | generated by the application before the risk assessment |
| reference | varchar | 40 | N | — | — | `uq_transfers_reference` | also used as the ledger `transaction_reference` |
| sender_customer_id | uuid | — | N | — | — | `uq_transfers_sender_idempotency_key (sender_customer_id, idempotency_key)` | `ck_transfers_not_self_customer` |
| receiver_customer_id | uuid | — | N | — | — | — | logical → `auth.users.id` |
| sender_wallet_id / receiver_wallet_id | uuid | — | N | — | — | — | logical → `wallet.wallets.id`; `ck_transfers_not_self_wallet` |
| amount | numeric | 19,2 | N | — | — | — | > 0 |
| currency | char | 3 | N | — | — | — | `= 'THB'` |
| description | varchar | 140 | Y | — | — | — | the customer's note; never logged |
| status | varchar | 20 | N | — | — | — | IN (`COMPLETED`,`PENDING_REVIEW`,`REJECTED`,`CANCELLED`,`EXPIRED`,`BLOCKED`) |
| idempotency_key | uuid | — | N | — | — | (composite UQ) | — |
| limit_date | date | — | N | — | — | — | business day of submission; capture and release use it |
| risk_assessment_id | uuid | — | N | — | — | (V11) `uq_transfers_risk_assessment` | logical → `risk.risk_assessments.id` |
| held_at | timestamptz | — | Y | — | — | — | trigger sets `now()` only for `PENDING_REVIEW` |
| review_expires_at | timestamptz | — | Y | — | — | — | `now() + make_interval(secs => app.transfer.review.duration)`, computed in the INSERT |
| decided_at | timestamptz | — | Y | — | — | — | trigger: `NULL` on insert; `statement_timestamp()` when the row leaves review |
| rejection_reason_category | varchar | 40 | Y | — | — | — | non-null exactly when `REJECTED`; (V11) IN (`REVIEW_DECLINED`,`WALLET_UNAVAILABLE`) |
| ledger_status | varchar | 20 | Y | — | — | — | `= 'POSTED'`; non-null exactly when `COMPLETED` |
| correlation_id | varchar | 64 | Y | — | — | — | immutable |
| version | bigint | — | N | `0` | — | — | optimistic check |
| created_at / updated_at | timestamptz | — | N | `now()` | — | — | trigger |

**Multi-column checks:**

| Check | Rule |
| --- | --- |
| `ck_transfers_pending_review_hold` | `PENDING_REVIEW` requires `held_at` and `review_expires_at` |
| `ck_transfers_review_window` | `review_expires_at` must be later than `held_at` |
| `ck_transfers_pending_review_undecided` | `PENDING_REVIEW` must have no decision columns set |
| `ck_transfers_left_review_decided` | `REJECTED`, `CANCELLED` and `EXPIRED` require `decided_at`, so they cannot be inserted directly |

**Indexes:**

| Index | Columns | Predicate | Serves |
| --- | --- | --- | --- |
| `ix_transfers_sender_created` | `sender_customer_id, created_at` | — | customer list |
| `ix_transfers_receiver_created` | `receiver_customer_id, created_at` | — | customer list |
| `ix_transfers_completed_sender_receiver` | `sender_customer_id, receiver_customer_id` | `status = 'COMPLETED'` | new-recipient rule |
| `ix_transfers_review_expires` | `review_expires_at` | `status = 'PENDING_REVIEW'` | expiry, reminder, queue |

**Triggers:**

| Trigger | Timing | Enforces |
| --- | --- | --- |
| `trg_transfers_insert_stamp` | BEFORE INSERT | Sets `created_at` and `updated_at`; sets `held_at` only for `PENDING_REVIEW`; sets `decided_at := NULL` |
| `trg_transfers_update_guard` | BEFORE UPDATE | Only a `PENDING_REVIEW` row can change, and only to `PENDING_REVIEW`, `COMPLETED`, `REJECTED`, `CANCELLED` or `EXPIRED`. `COMPLETED`, `REJECTED` and `CANCELLED` are refused once `statement_timestamp() >= review_expires_at`; `EXPIRED` is refused before that. Every non-decision column is immutable. Sets `decided_at` and `updated_at` (`V4:106-156`) |

The guard reads `statement_timestamp()`, so the row lock has to be taken by an **earlier** statement. `TransferRepository#lockForUpdate`, `#lockSentBy` and `#lockHeldForReview` do this.
- **Grants to `wallet_app`:** `SELECT, INSERT, UPDATE`. `DELETE` and `TRUNCATE` are revoked.
- **Visibility rule:** the sender sees every status; the receiver sees `COMPLETED` only (`TransferRepository.VISIBLE_TO_CALLER`).

### 6.2 `transfer.idempotency_records`

The same structure as §5.5, with operation IN (`TRANSFER`) and V11 checks. TTL `app.transfer.idempotency.ttl` (24 h). Stored refusals are `INSUFFICIENT_BALANCE`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `WALLET_FROZEN` and `RISK_BLOCKED`. Status: IMPLEMENTED (`V4:161-174`, `V11:115-127`).

### 6.3 ER diagram: `transfer`

```mermaid
erDiagram
  transfers {
    uuid id PK
    varchar reference UK
    uuid sender_customer_id UK "with idempotency_key, logical ref auth.users.id"
    uuid receiver_customer_id "logical ref auth.users.id"
    uuid sender_wallet_id "logical ref wallet.wallets.id"
    uuid receiver_wallet_id "logical ref wallet.wallets.id"
    numeric amount
    char currency
    varchar description
    varchar status
    uuid idempotency_key
    date limit_date
    uuid risk_assessment_id UK "logical ref risk.risk_assessments.id"
    timestamptz held_at
    timestamptz review_expires_at
    timestamptz decided_at
    varchar rejection_reason_category
    varchar ledger_status
    varchar correlation_id
    bigint version
    timestamptz created_at
    timestamptz updated_at
  }
  idempotency_records {
    uuid customer_id PK "logical ref auth.users.id"
    varchar operation PK "TRANSFER"
    uuid idempotency_key PK
    varchar request_hash
    smallint response_status
    jsonb response_body
    timestamptz created_at
    timestamptz expires_at
  }
```

`transfer` has no foreign keys. A transfer is linked to its idempotency record by `(sender_customer_id, idempotency_key)` = `(customer_id, idempotency_key)`, which is a logical reference. The status machine enforced by the database is drawn in [04 §14.4](04-algorithmic-logic-and-control-flow.md#144-transfer).

## 7. Schema `risk` (module `risk`)

Risk data is Internal and visible to staff only (`V5:1-2`).

### 7.1 `risk.sender_risk_state`

One lock row per sender. It serialises a sender's assessments so the frequency rule cannot be bypassed by concurrent requests.

| Column | Type | NULL | Default | PK | Note |
| --- | --- | --- | --- | --- | --- |
| customer_id | uuid | N | — | `pk_sender_risk_state` | logical → `auth.users.id` |
| updated_at | timestamptz | N | `now()` | — | set by the upsert |

- **Grants:** `SELECT, INSERT, UPDATE`. `DELETE` and `TRUNCATE` are revoked.
- **Writer:** `RiskAssessmentRepository#lockSender`, which runs `INSERT … ON CONFLICT (customer_id) DO UPDATE SET updated_at = now()` and holds the lock until commit (lines 44-52).
- **Status:** IMPLEMENTED (`V5:6-13`).

### 7.2 `risk.risk_assessments`

One score and decision for each attempted transfer. It is written in its own transaction, before the money transaction. Status: IMPLEMENTED (`V5:15-54`).

| Column | Type | Len/prec | NULL | Default | PK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_risk_assessments` | `uq_risk_assessments_id_transfer (id, transfer_id)` | — |
| transfer_id | uuid | — | N | — | — | `uq_risk_assessments_transfer` | logical → `transfer.transfers.id`; the transfer row may never exist |
| customer_id | uuid | — | N | — | — | — | logical → `auth.users.id` |
| amount | numeric | 19,2 | N | — | — | — | > 0 |
| currency | char | 3 | N | — | — | — | `= 'THB'` |
| score | smallint | — | N | — | — | — | 0–100 |
| decision | varchar | 20 | N | — | — | — | IN (`ALLOW`,`MONITOR`,`MANUAL_REVIEW`,`BLOCK`) |
| assessed_at | timestamptz | — | N | `now()` | — | — | trigger |

- **Index:** `ix_risk_assessments_customer_assessed (customer_id, assessed_at)`, used by the frequency rule.
- **Triggers:** `assessed_at` stamp, append-only, no-truncate.
- **Grants:** `SELECT, INSERT`.

### 7.3 `risk.risk_rule_hits`

| Column | Type | NULL | PK | FK | CHECK |
| --- | --- | --- | --- | --- | --- |
| assessment_id | uuid | N | `pk_risk_rule_hits (assessment_id, rule_code)` | → `risk_assessments(id)` | — |
| rule_code | varchar(40) | N | (PK) | — | (V12) IN (`TRANSFER_AMOUNT`,`TRANSFER_FREQUENCY`,`NEW_RECIPIENT`,`NEW_SENDER_WALLET`) |
| weight | smallint | N | — | — | 1–100 |

- **Triggers:** append-only, no-truncate.
- **Grants:** `SELECT, INSERT`.
- **Status:** IMPLEMENTED (`V5:56-65`, `V12:19-22`).

### 7.4 `risk.risk_reviews`

The single outcome of a held transfer leaving review. Status: IMPLEMENTED (`V5:68-127`, `V11:56-109`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_risk_reviews` | — | — | — |
| transfer_id | uuid | — | N | — | — | part of `fk_risk_reviews_assessment` | `uq_risk_reviews_transfer` | a held transfer leaves review exactly once |
| assessment_id | uuid | — | N | — | — | `fk_risk_reviews_assessment (assessment_id, transfer_id)` → `risk_assessments(id, transfer_id)` | — | — |
| action | varchar | 20 | N | — | — | — | — | IN (`APPROVE`,`REJECT`,`CANCEL`,`EXPIRE`); the actual outcome |
| actor_user_id | uuid | — | Y | — | — | logical → `auth.users.id` | — | `ck_risk_reviews_actor`: required unless the action is `EXPIRE` |
| reason_category | varchar | 40 | Y | — | — | — | — | (V11) IN (`STAFF_REJECTION`) |
| reason | varchar | 500 | Y | — | — | — | — | the reviewer's text, staff-only; (V11) must not be blank |
| created_at | timestamptz | — | N | `now()` | — | — | — | trigger |
| decided_by | varchar | 10 | N | — | — | — | — | (V11) IN (`STAFF`,`CUSTOMER`,`SYSTEM`) |
| requested_action | varchar | 20 | Y | — | — | — | — | (V11) IN (`APPROVE`,`REJECT`,`CANCEL`) |
| system_reason | varchar | 40 | Y | — | — | — | — | (V11) IN (`SENDER_WALLET_FROZEN`,`SENDER_WALLET_CLOSED`,`RECIPIENT_WALLET_FROZEN`,`RECIPIENT_WALLET_CLOSED`,`REVIEW_DEADLINE_PASSED`) |

**V11 cross-column rules:**

| Check | Rule |
| --- | --- |
| `ck_risk_reviews_staff_rejection` | `reason_category` and `reason` are non-null exactly for a staff `REJECT` |
| `ck_risk_reviews_system_decision` | `system_reason` is non-null exactly when `decided_by = 'SYSTEM'` |
| `ck_risk_reviews_outcome` | exactly seven cases are allowed (listed below) |

The seven outcome cases:
1. staff approve;
2. staff reject;
3. system reject after an approval found a frozen or closed wallet;
4. customer cancel;
5. expiry by the job;
6. a late staff approve or reject that expired instead (`REVIEW_DEADLINE_PASSED`);
7. a late customer cancel that expired instead (`REVIEW_DEADLINE_PASSED`).

- **Indexes:** `uq_risk_reviews_transfer`; `ix_risk_reviews_assessment`, which supports the FK.
- **Triggers:** `created_at` stamp, append-only, no-truncate.
- **Grants:** `SELECT, INSERT`.
- **Writer:** `RiskReviewRepository#insert`, called from `HeldTransferDecider#record`.

### 7.5 `risk.investigations`

A case opened by a risk `BLOCK`. Status: IMPLEMENTED (`V5:149-224`).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_investigations` | — | — | immutable |
| assessment_id | uuid | — | N | — | — | → `risk_assessments(id)` | `uq_investigations_assessment` | immutable |
| status | varchar | 20 | N | `'OPEN'` | — | — | — | IN (`OPEN`,`CLOSED`); always inserted as `OPEN` |
| opened_at | timestamptz | — | N | `now()` | — | — | — | trigger; immutable |
| closed_at | timestamptz | — | Y | — | — | — | — | trigger: `statement_timestamp()` |
| closed_by | uuid | — | Y | — | — | logical → `auth.users.id` | — | — |
| outcome | varchar | 500 | Y | — | — | — | — | — |

- **Checks:**
  - `ck_investigations_closed`: an `OPEN` row has all closing fields null;
  - `ck_investigations_closed_by_outcome`: a `CLOSED` row has all three set.
- **Triggers:** an insert guard (the row must be `OPEN`) and an update guard (`CLOSED` is final, identity columns cannot change).
- **Grants:** `SELECT, INSERT, UPDATE`.
- **Writers:** `RiskAssessmentRepository#openInvestigation` opens one on a `BLOCK`. `InvestigationRepository#close` closes an `OPEN` one with one conditional statement (`UPDATE … SET status = 'CLOSED', closed_by, outcome WHERE id = :id AND status = 'OPEN'`; the trigger sets `closed_at`); a concurrent close waits for the row lock, re-checks and changes nothing (`InvestigationRepository.java:159-171`; PR 10, MVP-ADR-24 Q13 amendment).
- **Readers:** `InvestigationRepository#count`, `#page` (optional `status` filter, `ORDER BY opened_at DESC, id`, `LIMIT/OFFSET`), `#find` and `#exists`, each joining `risk.risk_assessments` in the same schema. No index beyond `pk_investigations` and `uq_investigations_assessment` (`V5:158-159`), so the list is a scan and sort ([§20.2](#202-flags-queries-without-a-fully-supporting-index-and-scaling-limits) P8).

### 7.6 ER diagram: `risk`

```mermaid
erDiagram
  risk_assessments ||--o{ risk_rule_hits : "assessment_id (at most 4 codes)"
  risk_assessments ||--o| risk_reviews : "assessment_id, transfer_id"
  risk_assessments ||--o| investigations : "assessment_id"
  sender_risk_state {
    uuid customer_id PK "logical ref auth.users.id"
    timestamptz updated_at
  }
  risk_assessments {
    uuid id PK
    uuid transfer_id UK "logical ref transfer.transfers.id"
    uuid customer_id "logical ref auth.users.id"
    numeric amount
    char currency
    smallint score "0 to 100"
    varchar decision "ALLOW MONITOR MANUAL_REVIEW BLOCK"
    timestamptz assessed_at
  }
  risk_rule_hits {
    uuid assessment_id PK, FK
    varchar rule_code PK
    smallint weight "1 to 100"
  }
  risk_reviews {
    uuid id PK
    uuid transfer_id UK, FK
    uuid assessment_id FK
    varchar action
    varchar decided_by
    varchar requested_action
    uuid actor_user_id "logical ref auth.users.id"
    varchar reason_category
    varchar reason
    varchar system_reason
    timestamptz created_at
  }
  investigations {
    uuid id PK
    uuid assessment_id UK, FK
    varchar status "OPEN CLOSED"
    timestamptz opened_at
    timestamptz closed_at
    uuid closed_by "logical ref auth.users.id"
    varchar outcome
  }
```

## 8. Schema `auth` (module `auth`)

Secrets are stored only as hashes: Argon2id for passwords, HMAC-SHA256 hex digests for OTPs and tokens. No account is seeded. The trigger functions `auth.set_created_at()` and `auth.set_updated_at()` are shared (`V7:2-34`). Status: IMPLEMENTED.

### 8.1 `auth.users`

Login identities for customers and staff (`V7:37-93`).

| Column | Type | Len | NULL | Default | PK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | `pk_users` | — | also the customer id in `usr`, `wallet`, `transfer` and the other modules |
| email | varchar | 254 | N | — | — | `uq_users_email` | `ck_users_email`: lower case and `LIKE '_%@_%'` |
| phone_number | varchar | 16 | Y | — | — | `uq_users_phone_number` | `^\+[0-9]{8,15}$`; `ck_users_customer_phone` makes it required for `CUSTOMER` |
| status | varchar | 20 | N | `'PENDING_VERIFICATION'` | — | — | IN (`PENDING_VERIFICATION`,`ACTIVE`,`FROZEN`,`SUSPENDED`) |
| role | varchar | 20 | N | — | — | — | IN (`CUSTOMER`,`ADMIN`,`COMPLIANCE_OFFICER`) |
| created_at / updated_at | timestamptz | — | N | `now()` | — | — | trigger |

- **Index:** `ix_users_pending_created (created_at) WHERE status = 'PENDING_VERIFICATION'`.
- **Triggers:** `created_at` and `updated_at` stamps; `trg_users_delete_pending_only`, which allows deleting an account only while it is `PENDING_VERIFICATION` (`V7:70-85`).
- **Grants to `wallet_app`:** `SELECT, INSERT, DELETE, UPDATE (phone_number, status)`. `email` and `role` cannot be updated.
- **Writers:** `UserRepository#insertCustomerIfAbsent`, `#insertStaffIfAbsent`, `#changePhone`, `#activatePending`, `#deleteExpiredPending`. **No statement writes `FROZEN` or `SUSPENDED`** (INFERRED, from a repository-wide grep).

### 8.2 `auth.credentials`

One row per user: the current password hash and the lockout state (`V7:96-117`).

| Column | Type | NULL | Default | PK / FK | CHECK / note |
| --- | --- | --- | --- | --- | --- |
| user_id | uuid | N | — | `pk_credentials`; `fk_credentials_user` → `users(id)` **ON DELETE CASCADE** | — |
| password_hash | text | N | — | — | `LIKE '$argon2id$%'` |
| failed_login_count | integer | N | `0` | — | `>= 0` |
| locked_until | timestamptz | Y | — | — | application clock |
| password_changed_at | timestamptz | N | — | — | application clock |
| updated_at | timestamptz | N | `now()` | — | trigger |

- **Grants:** `SELECT, INSERT, UPDATE` on the four mutable columns. No `DELETE`; rows go only through the cascade.
- **Lockout:** `app.auth.lockout.max-failed-attempts` and `duration`. The counter is updated atomically in `CredentialRepository#recordFailure`.

### 8.3 `auth.password_history`

Recent password hashes, used by the reuse check (`V7:120-137`).

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK, default `gen_random_uuid()` |
| user_id | uuid | FK → `users(id)` ON DELETE CASCADE |
| password_hash | text | Argon2id prefix |
| created_at | timestamptz | set by trigger |

- **Index:** `(user_id, created_at)`.
- **Grants:** `SELECT, INSERT, DELETE`.
- **Retention:** the application prunes rows beyond `app.auth.password.history-depth`.

### 8.4 `auth.owner_notices`

`user_id` (PK, FK ON DELETE CASCADE) and `last_sent_at` (application clock). This rate-limits the "someone tried to register with your email" notice to one per `app.auth.owner-notice-interval`. Grants: `SELECT, INSERT, UPDATE (last_sent_at)`. The writer is `OwnerNoticeRepository#claim` (`V7:140-149`).

### 8.5 `auth.login_failure_counters`

Failed-login counters for **unknown** emails. Rows are keyed by an HMAC of the email, so no address is stored (`V7:152-171`).

| Column | Type | Constraints |
| --- | --- | --- |
| identifier_hash | varchar(64) | PK, `^[0-9a-f]{64}$` |
| failed_count | integer | `>= 0` |
| locked_until | timestamptz | nullable |
| updated_at | timestamptz | set by trigger |

- **Index:** `(updated_at)`.
- **Grants:** `SELECT, INSERT, DELETE`, and `UPDATE` on `failed_count` and `locked_until`.

### 8.6 `auth.sessions`

| Column | Type | NULL | Note |
| --- | --- | --- | --- |
| id | uuid | N | PK |
| user_id | uuid | N | `fk_sessions_user` → `users(id)` with no action, so a session blocks deleting its user |
| created_at | timestamptz | N | set by trigger |
| last_seen_at | timestamptz | N | application clock; written at most every `app.auth.session.last-seen-write-interval` |
| revoked_at / revoked_reason | timestamptz / varchar(30) | Y | null together; reason IN (`LOGOUT`,`PASSWORD_CHANGE`,`PASSWORD_RESET`,`TOKEN_REUSE`,`IDLE_TIMEOUT`) |

- **Index:** `ix_sessions_user`.
- **Grants:** `SELECT, INSERT, DELETE`, and `UPDATE` on `last_seen_at`, `revoked_at` and `revoked_reason` (`V7:174-195`).

### 8.7 `auth.refresh_tokens`

Refresh-token hashes, computed as HMAC-SHA256 with `REFRESH_TOKEN_PEPPER`. A used token is kept until it expires, so that reuse can be detected (`V7:198-222`).

| Column | Type | NULL | Note |
| --- | --- | --- | --- |
| id | uuid | N | PK |
| session_id | uuid | N | FK → `sessions(id)` ON DELETE CASCADE |
| token_hash | varchar(64) | N | unique; 64 hex characters |
| expires_at | timestamptz | N | `app.auth.token.refresh-ttl` |
| used_at, revoked_at | timestamptz | Y | — |
| created_at | timestamptz | N | set by trigger |

- **Indexes:** unique on `token_hash`; `(session_id)`; `(expires_at)`.
- **Grants:** `SELECT, INSERT, DELETE`, and `UPDATE` on `used_at` and `revoked_at`.

### 8.8 `auth.otp_challenges`

OTP challenges for registration and password reset. Rows are kept after they end, because the rate limits count them (`V7:225-265`).

| Column | Type | NULL | Note |
| --- | --- | --- | --- |
| id | uuid | N | PK |
| identifier_hash | varchar(64) | N | 64 hex characters |
| purpose | varchar(20) | N | IN (`REGISTRATION`,`PASSWORD_RESET`) |
| otp_hash | varchar(64) | N | HMAC with `OTP_HMAC_SECRET` |
| attempts | integer | N | default 0, `>= 0` |
| sent_at / expires_at | timestamptz | N | application clock; `expires_at > sent_at` (`app.auth.otp.ttl`) |
| consumed_at / cancelled_at / used_up_at | timestamptz | Y | `ck_otp_challenges_one_end`: at most one of the three is set |

| Index | Kind | Columns | Predicate |
| --- | --- | --- | --- |
| `uq_otp_challenges_live` | unique | `identifier_hash, purpose` | not ended |
| `ix_otp_challenges_identifier_sent` | normal | `identifier_hash, purpose, sent_at` | — |
| `ix_otp_challenges_identifier_used_up` | partial | `identifier_hash, used_up_at` | — |
| `ix_otp_challenges_sent` | normal | `sent_at` | — |

- **Triggers:** none.
- **Grants:** `SELECT, INSERT, DELETE`, and `UPDATE` on `attempts` and the three end columns.

### 8.9 `auth.password_reset_tokens`

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | PK |
| user_id | uuid | FK → `users(id)`, restricts deletion |
| token_hash | varchar(64) | unique; 64 hex characters |
| expires_at | timestamptz | `app.auth.token.reset-ttl` |
| used_at | timestamptz | nullable |
| created_at | timestamptz | set by trigger |

- **Indexes:** `(user_id)`, `(expires_at)`.
- **Grants:** `SELECT, INSERT, DELETE, UPDATE (used_at)` (`V7:268-290`).

### 8.10 ER diagram: `auth`

```mermaid
erDiagram
  users ||--o| credentials : "user_id, cascade"
  users ||--o{ password_history : "user_id, cascade"
  users ||--o| owner_notices : "user_id, cascade"
  users ||--o{ sessions : "user_id, restrict"
  sessions ||--o{ refresh_tokens : "session_id, cascade"
  users ||--o{ password_reset_tokens : "user_id, restrict"
  users {
    uuid id PK
    varchar email UK
    varchar phone_number UK
    varchar status
    varchar role
    timestamptz created_at
    timestamptz updated_at
  }
  credentials {
    uuid user_id PK, FK
    text password_hash
    integer failed_login_count
    timestamptz locked_until
    timestamptz password_changed_at
    timestamptz updated_at
  }
  password_history {
    uuid id PK
    uuid user_id FK
    text password_hash
    timestamptz created_at
  }
  owner_notices {
    uuid user_id PK, FK
    timestamptz last_sent_at
  }
  sessions {
    uuid id PK
    uuid user_id FK
    timestamptz created_at
    timestamptz last_seen_at
    timestamptz revoked_at
    varchar revoked_reason
  }
  refresh_tokens {
    uuid id PK
    uuid session_id FK
    varchar token_hash UK
    timestamptz expires_at
    timestamptz used_at
    timestamptz revoked_at
    timestamptz created_at
  }
  password_reset_tokens {
    uuid id PK
    uuid user_id FK
    varchar token_hash UK
    timestamptz expires_at
    timestamptz used_at
    timestamptz created_at
  }
  login_failure_counters {
    varchar identifier_hash PK "HMAC of email"
    integer failed_count
    timestamptz locked_until
    timestamptz updated_at
  }
  otp_challenges {
    uuid id PK
    varchar identifier_hash "HMAC of identifier"
    varchar purpose
    varchar otp_hash
    integer attempts
    timestamptz sent_at
    timestamptz expires_at
    timestamptz consumed_at
    timestamptz cancelled_at
    timestamptz used_up_at
  }
```

## 9. Schema `usr` (module `user`)

`customer_id` and `user_id` equal the auth user id; this is a logical reference with no FK. KYC here is a review workflow, not identity verification. The document reference and the legal name are stored in plain text (`V8:1-7`). Status: IMPLEMENTED.

### 9.1 `usr.customers`

| Column | Type | Len | NULL | Default | PK | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- |
| user_id | uuid | — | N | — | `pk_customers` | logical → `auth.users.id`; immutable |
| first_name / last_name | varchar | 100 | Y | — | — | `ck_customers_legal_name_pair` (both or neither); not blank; set once, only by an approval |
| date_of_birth | date | — | Y | — | — | locked while an application is `PENDING_REVIEW` or `APPROVED`, or once the legal name is set |
| country_code | char | 2 | Y | — | — | `^[A-Z]{2}$`; locked under the same conditions |
| created_at / updated_at | timestamptz | — | N | `now()` | — | trigger |

- **Triggers:**
  - `trg_customers_insert_stamp`;
  - `trg_customers_update_guard`. It makes `user_id` and `created_at` immutable. The legal name cannot change once set. It can only be set when an `APPROVED` application of this customer with `decided_at = now()` carries the same name. It also enforces the DOB and country lock (`V8:76-119`).
- **Grants:** `SELECT, INSERT (user_id)`, and `UPDATE` on `first_name`, `last_name`, `date_of_birth` and `country_code`. `DELETE` and `TRUNCATE` are revoked.

### 9.2 `usr.kyc_applications`

| Column | Type | Len | NULL | Default | CHECK / note |
| --- | --- | --- | --- | --- | --- |
| id | uuid | — | N | `gen_random_uuid()` | PK; immutable |
| customer_id | uuid | — | N | — | FK → `usr.customers(user_id)`; partial `uq_kyc_applications_active`; immutable |
| verification_level | varchar | 20 | N | — | IN (`BASIC`,`FULL`); can be edited only while `DRAFT` |
| document_type | varchar | 20 | N | — | IN (`ID_CARD`,`PASSPORT`); `DRAFT` only |
| document_reference | varchar | 50 | N | — | **Restricted KYC content**; never logged; always returned masked; not blank |
| first_name / last_name | varchar | 100 | N | — | not blank; `DRAFT` only |
| date_of_birth / country_code | date / char(2) | — | Y | — | snapshot copied from the profile by the submit trigger; null exactly while `DRAFT` |
| status | varchar | 20 | N | `'DRAFT'` | IN (`DRAFT`,`PENDING_REVIEW`,`APPROVED`,`REJECTED`) |
| submitted_at / decided_at | timestamptz | — | Y | — | set by trigger |
| reviewer_id | uuid | — | Y | — | logical → `auth.users.id`; must differ from `customer_id` |
| rejection_reason | varchar | 500 | Y | — | non-null exactly when `REJECTED`; not blank |
| created_at / updated_at | timestamptz | — | N | `now()` | trigger |

**Indexes:**

| Index | Kind | Columns | Predicate | Serves |
| --- | --- | --- | --- | --- |
| `uq_kyc_applications_active` | unique | `customer_id` | `status IN ('DRAFT','PENDING_REVIEW','APPROVED')` | one active application per customer; also the `ON CONFLICT` target |
| `ix_kyc_applications_status_submitted` | normal | `status, submitted_at, id` | `status <> 'DRAFT'` | staff queue |
| `ix_kyc_applications_customer_created` | normal | `customer_id, created_at` | — | `KycApplicationRepository#findCurrent` (the customer's current KYC status), also through the ADMIN customer summary (`CustomerSummaries`; INFERRED from the query shape) |

**Triggers:**

| Trigger | Timing | Enforces |
| --- | --- | --- |
| `trg_kyc_applications_insert_stamp` | BEFORE INSERT | The row must be `DRAFT`. Sets the submit, decision and snapshot columns to null |
| `trg_kyc_applications_update_guard` | BEFORE UPDATE | Allowed moves: `DRAFT` → `DRAFT` or `PENDING_REVIEW`, and `PENDING_REVIEW` → `APPROVED` or `REJECTED`; the last two are final. Content can change only while `DRAFT`. On submit it reads the profile `FOR SHARE`, requires DOB and country, and copies both (`V8:228-287`) |
| `trg_kyc_applications_approved_legal_name` | AFTER UPDATE, deferred constraint trigger | At commit, the approved name must be on the profile (`V8:300-321`) |

**Grants:** `SELECT, INSERT`, and `UPDATE` on the content columns plus `status`, `reviewer_id` and `rejection_reason`. `DELETE` and `TRUNCATE` are revoked.

### 9.3 ER diagram: `usr`

```mermaid
erDiagram
  customers ||--o{ kyc_applications : "customer_id (at most 1 active)"
  customers {
    uuid user_id PK "logical ref auth.users.id"
    varchar first_name
    varchar last_name
    date date_of_birth
    char country_code
    timestamptz created_at
    timestamptz updated_at
  }
  kyc_applications {
    uuid id PK
    uuid customer_id FK
    varchar verification_level "BASIC FULL"
    varchar document_type "ID_CARD PASSPORT"
    varchar document_reference "Restricted"
    varchar first_name
    varchar last_name
    date date_of_birth "snapshot at submit"
    char country_code "snapshot at submit"
    varchar status
    timestamptz submitted_at
    timestamptz decided_at
    uuid reviewer_id "logical ref auth.users.id"
    varchar rejection_reason
    timestamptz created_at
    timestamptz updated_at
  }
```

The KYC status machine is drawn in [04 §14.2](04-algorithmic-logic-and-control-flow.md#142-kyc-application).

## 10. Schema `audit` (module `audit`)

### 10.1 `audit.audit_logs`

The append-only audit trail (doc 03 §7.2). Status: IMPLEMENTED (`V6:4-63`).

| Column | Type | Len | NULL | Note |
| --- | --- | --- | --- | --- |
| id | bigint | — | N | identity PK |
| occurred_at | timestamptz | — | N | set by trigger |
| actor_id | uuid | — | Y | logical → `auth.users.id`; null for anonymous or system actions |
| actor_type | varchar | 20 | N | IN (`CUSTOMER`,`STAFF`,`SYSTEM`,`ANONYMOUS`) |
| action / resource | varchar | 60 | N | — |
| resource_id | varchar | 64 | Y | — |
| result | varchar | 20 | N | IN (`SUCCESS`,`FAILURE`,`DENIED`) |
| client_ip | inet | — | Y | — |
| device | varchar | 200 | Y | **never written** in the MVP |
| correlation_id | varchar | 64 | Y | — |
| old_value / new_value | jsonb | — | Y | never contains hashes, tokens, OTPs or KYC content |

- **Indexes:** `ix_audit_logs_actor_occurred (actor_id, occurred_at)` and `ix_audit_logs_resource (resource, resource_id)` (`V6:26-27`); `ix_audit_logs_occurred (occurred_at, id)` and `ix_audit_logs_action_occurred (action, occurred_at)` (`V14:7-8`, MVP-ADR-28). The staff read always filters `action IN (:categoryActions) AND occurred_at >= :from AND occurred_at < :to` (at most 31 days) and orders by `occurred_at DESC, id DESC`, which the V14 indexes serve (`AuditLogRepository.java:84-131`). The V6 indexes can serve the optional `actorId` and `resource`/`resourceId` filters (INFERRED; planner choice not verified).
- **Triggers:** `occurred_at` stamp, append-only, no-truncate.
- **Grants:** `SELECT, INSERT`.
- **Writer:** only `AuditLogRepository#insert`.
- **Reader:** `AuditLogRepository#count` and `#search` for the staff audit read (PR 11, MVP-ADR-28): always limited to the caller's category, only the nine listed columns, never `client_ip`, `device`, `old_value` or `new_value`. Offset paging; a page past the end is not queried. The read and its own `AUDIT_LOG_READ` insert run in one REPEATABLE READ transaction (`AuditLogReadService.java:109-140`).

```mermaid
erDiagram
  audit_logs {
    bigint id PK
    timestamptz occurred_at
    uuid actor_id "logical ref auth.users.id"
    varchar actor_type
    varchar action
    varchar resource
    varchar resource_id
    varchar result
    inet client_ip
    varchar device
    varchar correlation_id
    jsonb old_value
    jsonb new_value
  }
```

## 11. Schema `notification` (module `notification`)

### 11.1 `notification.notifications`

The email outbox for business notifications (MVP-ADR-25). A row is written inside the business transaction and the email is sent after commit. The row holds the recipient's user id, never an address. OTP, registration and reset emails are sent directly and are not stored here. Status: IMPLEMENTED (`V9:21-117`, `V11:17-25`).

| Column | Type | Len | NULL | Default | Note |
| --- | --- | --- | --- | --- | --- |
| event_id | uuid | — | N | — | PK; deterministic for reminders |
| user_id | uuid | — | N | — | logical → `auth.users.id`; immutable |
| kind | varchar | 40 | N | — | (V11) IN (`KYC_APPROVED`,`KYC_REJECTED`,`WALLET_FROZEN`,`WALLET_UNFROZEN`,`DEPOSIT_COMPLETED`,`WITHDRAWAL_COMPLETED`,`TRANSFER_SENT`,`TRANSFER_RECEIVED`,`TRANSFER_HELD`,`TRANSFER_REJECTED`,`TRANSFER_CANCELLED`,`TRANSFER_EXPIRED`,`TRANSFER_REVIEW_EXPIRING`) |
| payload | jsonb | — | N | `'{}'` | must be a JSON object; holds template values only |
| status | varchar | 20 | N | `'PENDING'` | IN (`PENDING`,`SENT`,`FAILED`); `SENT` and `FAILED` are final |
| attempts | integer | — | N | `0` | `>= 0`; never decreases; capped by `app.notification.outbox.max-attempts` |
| next_attempt_at | timestamptz | — | N | `now()` | application clock (lease and backoff) |
| last_failure | varchar | 100 | Y | — | exception class name only |
| occurred_at / sent_at / updated_at | timestamptz | — | — | — | set by trigger; `sent_at` is non-null exactly when `SENT` |

- **Indexes:** `ix_notifications_pending_due (next_attempt_at, event_id) WHERE status = 'PENDING'`; `ix_notifications_final_updated (updated_at, event_id) WHERE status IN ('SENT', 'FAILED')` (V13), for the retention purge.
- **Triggers:**
  - insert stamp: the row must be `PENDING` with 0 attempts;
  - update guard: identity columns are immutable, only `PENDING` rows can change, and attempts never decrease;
  - delete guard (V13): only a `SENT` or `FAILED` row final for more than 720 hours can be deleted;
  - no TRUNCATE (V13).
- **Grants:** `SELECT, INSERT`, `UPDATE` on `status`, `attempts`, `next_attempt_at` and `last_failure` (`V9:115-117`), and `DELETE` (V13) within the delete trigger's limit (`V13:68`). `TRUNCATE` is revoked (V9) and refused by a trigger (V13).
- **Statements:**
  - `insert`;
  - `insertIfAbsent`;
  - `claimNextDue` (`FOR UPDATE SKIP LOCKED`, with `attempts + 1` as the fencing token);
  - `markSent`, `scheduleRetry` and `markFailed`, each conditional on the claim;
  - `failExpiredLastClaims`;
  - `deleteFinalOlderThan` (V13 purge): `DELETE … WHERE event_id IN (SELECT … WHERE status IN ('SENT','FAILED') AND updated_at < now() − :retention ORDER BY updated_at, event_id LIMIT :batch FOR UPDATE SKIP LOCKED)`, on the database clock that the trigger also uses (`NotificationRepository.java:229-244`).

```mermaid
erDiagram
  notifications {
    uuid event_id PK
    uuid user_id "logical ref auth.users.id"
    varchar kind
    jsonb payload
    varchar status "PENDING SENT FAILED"
    integer attempts
    timestamptz next_attempt_at
    varchar last_failure
    timestamptz occurred_at
    timestamptz sent_at
    timestamptz updated_at
  }
```

## 11A. Schema `admin` (module `admin`)

Created by V15 for the ADMIN customer search limit only (MVP-ADR-29). The rest of the `admin` module (KYC and transfer review, investigations, audit read, freeze/unfreeze, reconciliation) has no tables; it works through the other modules' `application` services. Status: IMPLEMENTED (`V15:10-22`).

### 11A.1 `admin.customer_search_attempts`

One row per counted ADMIN customer search: a sliding window of `app.admin.customer-search.limit` (10) searches per `app.admin.customer-search.window` (1 min) per ADMIN, stored in PostgreSQL so it holds across restarts and instances. Built like `wallet.lookup_attempts` (§5.6). The search terms (email, wallet number) are never stored. Status: IMPLEMENTED (`V15:25-58`; `app.yaml:137-146`; MVP-ADR-29 F9, B-Q5, B-Q8).

| Column | Type | Len/prec | NULL | Default | PK | FK | UQ | CHECK / note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| id | bigint | — | N | `GENERATED ALWAYS AS IDENTITY` | `pk_customer_search_attempts` | — | — | — |
| admin_id | uuid | — | N | — | — | logical → `auth.users.id` (the authenticated ADMIN, JWT subject) | — | no CHECK; the role is enforced by the endpoint, not the table |
| attempted_at | timestamptz | — | N | `statement_timestamp()` | — | — | — | set by trigger to `statement_timestamp()` |

- **Indexes:** `ix_customer_search_attempts_admin_attempted (admin_id, attempted_at)` for the window count and `Retry-After` (`V15:33-34`); `ix_customer_search_attempts_attempted (attempted_at)` for the purge (`V15:36-37`).
- **Trigger:** `trg_customer_search_attempts_attempted_at` (BEFORE INSERT, `admin.set_attempted_at()`, `search_path` pinned) sets `attempted_at := statement_timestamp()`, so an attempt cannot be backdated out of the window (`V15:46-58`). No TRUNCATE trigger.
- **Grants to `wallet_app`:** `SELECT, INSERT, DELETE`; `UPDATE` and `TRUNCATE` revoked (`V15:18-19`, `V15:40`). The identity sequence gets `USAGE, SELECT` (`V15:21-22`).
- **Owner:** `wallet_owner` owns the schema, the table and the function (`V15:9-10`).
- **Audit:** the lasting record of each counted search is its `CUSTOMER_SEARCH` audit row (§10.1), which holds neither the email nor the wallet number (`CustomerSearchService#entry`, `#invalidEntry`).
- **Statements** (`admin/persistence/CustomerSearchAttemptRepository.java`):
  - `lock` (lines 40-45): `pg_advisory_xact_lock(hashtextextended('admin.customer-search:' || adminId, 0))`;
  - `count` (lines 47-58): `count(*)` and `ceil(min(attempted_at) + window − statement_timestamp())` for `admin_id = :admin AND attempted_at > statement_timestamp() − window`;
  - `insert` (lines 61-65): `admin_id` only, the database sets the time;
  - `deleteOlderThan` (lines 72-84): `DELETE … WHERE id IN (SELECT id … WHERE attempted_at < statement_timestamp() − :retention ORDER BY attempted_at LIMIT :limit)`, without `FOR UPDATE`, which needs the revoked `UPDATE` privilege; nothing else locks an attempt.
- **Clock:** every time in these statements is `statement_timestamp()`, never `now()`. The advisory lock is taken by an earlier statement and may wait, so the count, `Retry-After` and the insert all see the time after the wait (MVP-ADR-20 Y1).
- **Counting rule:** the attempt is inserted after the count and before input validation, so a counted `400` writes a row; a `429` writes nothing (`CustomerSearchService#attempt`, lines 154-178).

### 11A.2 ER diagram: `admin`

```mermaid
erDiagram
  customer_search_attempts {
    bigint id PK
    uuid admin_id "logical ref auth.users.id, ADMIN"
    timestamptz attempted_at "trigger statement_timestamp"
  }
```

No foreign keys and no relationships inside the schema.

## 12. Cross-module logical references (no FK, by design)

| From | To | Cardinality | Kept consistent by |
| --- | --- | --- | --- |
| `ledger.ledger_accounts.owner_reference` | `wallet.wallets.id` | 1 : 1 (partial UQ) | the KYC-approval transaction; reconciliation check 1 |
| `ledger.financial_transactions.transaction_reference` | `reference` on deposits, withdrawals and transfers | 1 : 1 for completed records | the same money transaction; reconciliation check 2 |
| `wallet.wallets.customer_id` | `usr.customers.user_id` = `auth.users.id` | 1 : 0..1 | KYC approval |
| `wallet.idempotency_records.customer_id`, `wallet.lookup_attempts.user_id` | `auth.users.id` | n : 1 | the JWT subject (INFERRED) |
| `transfer.transfers.*_customer_id` / `*_wallet_id` | `auth.users.id` / `wallet.wallets.id` | n : 1 | a check under the wallet locks (`TransferService#move` 357-360) |
| `transfer.transfers.risk_assessment_id` | `risk.risk_assessments.id` | 1 : 1 (UQ on both sides) | reconciliation check 5 |
| `risk.risk_assessments.transfer_id` | `transfer.transfers.id` | 1 : 0..1 (orphans possible, not flagged, Q4) | — |
| `risk.risk_reviews.transfer_id` | `transfer.transfers.id` | 0..1 per held transfer | the same decision transaction |
| `usr.customers.user_id` | `auth.users.id` | 1 : 0..1 | `CustomerRepository#insertIfAbsent` |
| `usr.kyc_applications.reviewer_id`, `audit.audit_logs.actor_id`, `risk.*.actor_user_id`, `closed_by`, `notification.notifications.user_id` | `auth.users.id` | n : 1 | the application; the outbox checks the user is `ACTIVE` at send time |
| `admin.customer_search_attempts.admin_id` | `auth.users.id` (role `ADMIN`) | n : 1 | the JWT subject of an ADMIN-only endpoint (INFERRED from `CustomerSearchService#search`); no check in the table |

## 13. Cardinalities summary

| Relationship | Cardinality | Enforced by |
| --- | --- | --- |
| `financial_transactions` → `ledger_entries` | 1 : ≥ 2 | deferred trigger |
| `wallets` → `deposits` / `withdrawals` | 1 : 0..n | composite FK |
| `wallets` → `daily_limit_usage` | 1 : 0..3 per day | PK plus the operation check |
| `risk_assessments` → `risk_rule_hits` / `risk_reviews` / `investigations` | 1 : 0..4 / 0..1 / 0..1 | PK and V12; UQ; UQ |
| `users` → `credentials`, `owner_notices` | 1 : 0..1 | PK = FK |
| `users` → `sessions`, `password_history`, `password_reset_tokens` | 1 : 0..n | FK |
| `sessions` → `refresh_tokens` | 1 : 0..n | FK (cascade) |
| `otp_challenges` per (identifier, purpose) | 0..1 live | partial UQ |
| `customers` → `kyc_applications` | 1 : 0..n, at most 1 active | partial UQ |

## 14. Transaction boundaries

The full step lists are in [04](04-algorithmic-logic-and-control-flow.md). "D14" means the lock and statement timeouts are applied as the first statement.

| Flow | Transactions | Tables written, in order |
| --- | --- | --- |
| Deposit / withdrawal | One money transaction. A storable refusal is recorded in its own transaction, with an audit row | D14 → idempotency claim → `wallets` (FOR UPDATE, version update) → `daily_limit_usage` → ledger header and 2 entries → `deposits` / `withdrawals` → `audit_logs` → `notifications` → idempotency complete → COMMIT (deferred balance check) |
| Transfer create | **Tx 1, risk:** D14 → `sender_risk_state` upsert lock → `risk_assessments` → `risk_rule_hits` → (BLOCK) `investigations` → `audit_logs`. **Tx 2, money:** D14 → `transfer.idempotency_records` → both `wallets` FOR UPDATE → `daily_limit_usage` → updates → (COMPLETED) ledger → `transfers` → `audit_logs` → `notifications` | as listed |
| Cancel, staff approve or reject, expiry | One transaction per transfer, no idempotency row | D14 → `transfers` FOR UPDATE → both wallets → `daily_limit_usage` (on the stored `limit_date`) → updates → (approve) ledger → `transfers` → `risk_reviews` → `audit_logs` → `notifications` |
| KYC approve | One transaction at READ COMMITTED | `kyc_applications` FOR UPDATE → `customers` FOR NO KEY UPDATE → `APPROVED` → legal name → audit → `wallets` → `ledger_accounts` → audit → `notifications` → COMMIT (deferred legal-name check) |
| Freeze / unfreeze | One transaction | D14 → `wallets` FOR UPDATE → status → `ledger_accounts` FOR UPDATE and status → audit → (staff only) `notifications` |
| Reconciliation | One read-only REPEATABLE READ transaction | reads only |
| ADMIN customer search | One READ COMMITTED transaction (`TransactionTemplate`); the answer or exception is produced only after commit, so the attempt and its audit row stay whatever the answer (`CustomerSearchService.java:125-178`) | D14 → advisory lock `admin.customer-search:<adminId>` (own statement) → window count → (over the limit: nothing written, commit, then `429`) → `admin.customer_search_attempts` INSERT → (invalid input: `CUSTOMER_SEARCH` FAILURE/INVALID audit row) or reads of `auth.users`, `wallet.wallets`, `usr.customers`, `usr.kyc_applications` without locks → `CUSTOMER_SEARCH` audit row → COMMIT |
| ADMIN customer wallet read | One READ COMMITTED transaction; no attempt row, no D14 call (connection defaults apply) | reads `auth.users`, `usr.*`, `wallet.wallets` → `CUSTOMER_WALLET_READ` audit row (`CustomerSearchService.java:139-152`) |
| Investigation close | One READ COMMITTED transaction; no D14 call (connection defaults apply) | conditional `UPDATE risk.investigations … WHERE status = 'OPEN'` (row lock) → on 0 rows an `EXISTS` read decides between `INVALID_INVESTIGATION_STATE` and `404` → audit row (`InvestigationService.java:144-156`) |
| Investigation list / detail | One read-only REPEATABLE READ transaction | `risk.investigations` joined to `risk.risk_assessments`, plus `risk_rule_hits` for the detail (`InvestigationService.java:82-131`) |
| Staff audit read | One REPEATABLE READ transaction (read-write) | `count` → `search` (skipped past the end) → `AUDIT_LOG_READ` insert (`AuditLogReadService.java:109-140`) |
| Purges | One statement per step (auth). For the batched jobs each DELETE is its own short transaction: the purge services are not `@Transactional` (`OutboxPurgeService` Javadoc; `CustomerSearchPurgeService`) | §16 |
| Outbox | Short transactions for each claim and each result | `notifications` |

## 15. Referential integrity

- **Within a schema:** declared FKs. `ON DELETE CASCADE` exists only from `auth.users` to `credentials`, `password_history` and `owner_notices`, and from `auth.sessions` to `refresh_tokens`.
- **Ownership through composite FKs:**
  - deposits and withdrawals reference `(wallet_id, customer_id)`;
  - risk reviews reference `(assessment_id, transfer_id)`.
- **Purge interaction:** the `auth.users` purge skips accounts that have a session or a reset token, because those FKs restrict deletion.
- **Across schemas:** there are no FKs. Integrity comes from three things:
  - writes in a single transaction;
  - checks made while the locks are held;
  - the hourly reconciliation, which logs `RECONCILIATION_MISMATCH` and repairs nothing.

## 16. Data lifecycle, retention and purge jobs

| Job | Schedule key | Table | Deletes | Batch / locking |
| --- | --- | --- | --- | --- |
| `AuthPurgeSchedule` → `AuthPurgeService#purgeExpired` | `app.auth.purge.interval` (1 h) | `auth.login_failure_counters` | not updated within `app.auth.lockout.unknown-identifier-retention`, and not locked | one unbounded statement |
| (same) | (same) | `auth.users` (cascades to credentials, history, notices) | `PENDING_VERIFICATION` older than `app.auth.pending-account-ttl`, with no session and no reset token | `FOR UPDATE OF u SKIP LOCKED` |
| (same) | (same) | `auth.otp_challenges` | outside every limit window (`OtpPolicy#retainedSince`) | one statement |
| (same) | (same) | `auth.refresh_tokens`, `auth.password_reset_tokens` | `expires_at <= now` | one statement each |
| (same) | (same) | `auth.sessions` (cascades to tokens) | revoked, or idle past `app.auth.session.idle-timeout`, and with no unexpired token | one statement |
| `IdempotencyPurgeSchedule` | `app.wallet.idempotency.purge.interval`, `batch-size` (500) | `wallet.idempotency_records` | `expires_at <= now` | batches with `FOR UPDATE SKIP LOCKED` |
| `TransferIdempotencyPurgeSchedule` | `app.transfer.idempotency.purge.*` | `transfer.idempotency_records` | same rule | same |
| `LookupPurgeSchedule` | `app.wallet.lookup.purge.*` | `wallet.lookup_attempts` | older than `app.wallet.lookup.window` | batches |
| `OutboxPurgeSchedule` → `OutboxPurgeService#purgeExpired` | `app.notification.outbox.retention.*`: `enabled`, `interval` (1 h), `period` (30 d; at least 30 d and whole seconds, checked at startup), `batch-size` (500) | `notification.notifications` | `SENT`/`FAILED` with `updated_at < now() − period`; `PENDING` never; the V13 trigger refuses anything else | batches with `FOR UPDATE SKIP LOCKED` until a batch comes back short; the log holds the count only; no audit row |
| `CustomerSearchPurgeSchedule` → `CustomerSearchPurgeService#purgeExpired` | `app.admin.customer-search.purge.*`: `enabled`, `interval` (1 h), `batch-size` (500); cut-off `app.admin.customer-search.window` (1 min) | `admin.customer_search_attempts` | `attempted_at < statement_timestamp() − window` | batches without a row-lock clause until short; a failure is logged by exception class only |
| Application (on password change) | — | `auth.password_history` | rows beyond `history-depth` | per user |

**Kept, with no purge in the MVP:**
- **Financial and risk records:** the ledger, deposits, withdrawals, transfers, wallets, accounts, usage, every risk table, and KYC. The 7-year retention is a deployment concern (doc 03 §5.2, §8).
- *(`notification.notifications` is no longer kept for good: it is purged by `OutboxPurgeSchedule` above. A `TRANSFER_REVIEW_EXPIRING` row outlives its review, because startup requires `app.transfer.review.duration` (24 h) to be shorter than the retention period (`ReviewReminderRetentionCheck`; doc 07 D29; MVP-ADR-27). The V13 trigger measures 720 hours, not `'30 days'`, so it agrees with the purge in every time zone (`V13:10-14`).)*
- **`audit.audit_logs`:** append-only; 7 years in the target.

## 17. Normalisation notes

The schema is 3NF except for the deliberate copies below, each of which has a guard. This is INFERRED from the table definitions. Enumerations are `varchar` plus `CHECK`, not lookup tables, so a new value needs a migration.

| Copy | Source | Why | Guard |
| --- | --- | --- | --- |
| `wallets.available_balance` and `reserved_balance` | the ledger | fast reads, plus the `>= 0` guard | reconciliation check 1 |
| `daily_limit_usage.used` and `reserved` | sums of movements and holds | limit checks under lock | reconciliation check 4 |
| `customer_id` on deposits and withdrawals | `wallets` | scopes the idempotency key | composite FK |
| party ids on `transfers` | wallets | visibility queries without cross-schema joins | lock-time check |
| `risk_assessments.amount` / `currency` | the request | evidence | not reconciled (INFERRED) |
| DOB and country on `kyc_applications` | `usr.customers` at submit | the reviewer decides on a snapshot | submit trigger |
| `currency` on every money row | THB constant | MVP-ADR-21 | `= 'THB'` checks |

## 18. Concurrency

### 18.1 Lock order

The same order applies to every money flow (details in [04 §0.3](04-algorithmic-logic-and-control-flow.md#03-global-lock-order)):
0. D14 timeouts.
1. The idempotency row (money POSTs), or the transfer row (cancel, review, expiry) in a statement of its own.
2. The wallets: one wallet `FOR UPDATE`, or both in **one** statement `ORDER BY id FOR UPDATE`.
3. The `daily_limit_usage` row.
4. Customer ledger accounts `FOR SHARE`, taken inside the entry trigger.
5. Inserts, which are not locked.

Two exceptions:
- **Freeze** locks the wallet, then the ledger account `FOR UPDATE`.
- **The risk assessment** locks only `risk.sender_risk_state`, in its own earlier transaction, and never while holding money locks.

### 18.2 Optimistic `version` columns

`wallet.wallets`, `wallet.daily_limit_usage` and `transfer.transfers` use `WHERE version = :expected` with `version = version + 1`. Under a row lock a mismatch can only mean a code path skipped the lock, so the code throws `IllegalStateException` (500) and does not retry.

### 18.3 Other locking patterns

| Pattern | Where | Purpose |
| --- | --- | --- |
| `FOR UPDATE SKIP LOCKED` | idempotency purges, the expiry job, the outbox claim, the outbox retention purge, the pending-user purge | never wait on live work; safe across instances |
| Advisory transaction locks | the lookup user then IP keys; `phone:<number>`; the OTP identifier; `admin.customer-search:<adminId>` (`hashtextextended(key, 0)`, `CustomerSearchAttemptRepository.java:40-45`) | serialise count-then-insert sequences. The customer search takes only this lock and no row locks, so it is outside the money lock order |
| Purge without a row-lock clause | `wallet.lookup_attempts`, `admin.customer_search_attempts` | `FOR UPDATE` needs the `UPDATE` privilege, which these tables revoke; nothing else locks their rows |
| `FOR NO KEY UPDATE` | `auth.users` by email, `auth.sessions` (rotation), `usr.customers` | do not block child FK `KEY SHARE` locks |
| `FOR KEY SHARE` | the owner of a phone number | keep the owner from being purged |
| `FOR SHARE` inside a trigger | KYC submit reads the profile | serialise with profile updates |
| `statement_timestamp()` | transfer deadline guard, lookup windows | time measured after lock waits |
| Deferred constraint triggers | ledger balance; KYC legal name | check at COMMIT |

## 19. Idempotency and duplicate-prevention constraints

| Constraint | Prevents |
| --- | --- |
| `pk_wallet_idempotency_records`, `pk_transfer_idempotency_records` | Concurrent duplicate money requests |
| `uq_deposits_customer_idempotency_key`, `uq_withdrawals_customer_idempotency_key`, `uq_transfers_sender_idempotency_key` | A second posting after the idempotency record has expired |
| V10 / V11 checks on the idempotency tables | Half-written outcomes, bad statuses, bad hashes, non-positive TTLs |
| `uq_financial_transactions_reference`, `uq_*_reference` | Posting one business record twice |
| `uq_wallets_customer`, `uq_ledger_accounts_customer_owner` | Two wallets or two accounts for one customer |
| `uq_risk_assessments_transfer` with `uq_transfers_risk_assessment` | One assessment authorising two transfers |
| `uq_risk_reviews_transfer`, `uq_investigations_assessment` | Two review outcomes; two investigations |
| `uq_kyc_applications_active`, `uq_otp_challenges_live` | Two active applications; two live OTPs |
| `pk_notifications` with deterministic reminder ids | Duplicate reminder emails |

## 20. Performance

### 20.1 Supported queries

Every lock, lookup and purge path is served by an index:
- wallet and usage locks: PK and UQs;
- the history page: `ix_ledger_entries_account_created`, scanned backwards;
- the new-recipient rule: partial `ix_transfers_completed_sender_receiver`;
- expiry, reminder and the staff queue: partial `ix_transfers_review_expires`;
- the frequency rule: `ix_risk_assessments_customer_assessed`;
- the KYC queue: partial `ix_kyc_applications_status_submitted`;
- OTP, refresh-token and reset-token lookups and purges: their indexes;
- the outbox claim: partial `ix_notifications_pending_due`;
- the outbox retention purge: partial `ix_notifications_final_updated` (V13);
- the staff audit read: `ix_audit_logs_action_occurred` and `ix_audit_logs_occurred` (V14);
- the ADMIN customer search: `uq_users_email`, `uq_wallets_wallet_number`, `uq_wallets_customer`, `pk_customers`, `ix_kyc_applications_customer_created`; the window count uses `ix_customer_search_attempts_admin_attempted` and the purge `ix_customer_search_attempts_attempted` (V15).

Status: IMPLEMENTED.

### 20.2 Flags: queries without a fully supporting index, and scaling limits

| # | Query | Observation | Status |
| - | ----- | ----------- | ------ |
| P1 | `SessionRepository#deleteEnded` | No index on `revoked_at` or `last_seen_at`, so each run is a sequential scan. The delete is unbounded | IMPLEMENTED; impact INFERRED |
| P2 | `AuthPurgeService` steps | Single unbatched DELETEs | IMPLEMENTED |
| P3 | `UserRepository#findActiveIdsByRole` | No index on `role`; the reminder run does a full scan | IMPLEMENTED (acknowledged in Javadoc) |
| P4 | `TransferRepository#pageVisible` / `#countVisible` | An OR across the sender and receiver indexes, plus a sort; offset paging | INFERRED |
| P5 | Offset pagination (history, transfers, staff queues, investigations, audit read) | Cost grows with the page number. The audit read can also shift between pages when rows commit late (documented open item, `AuditLogRepository.java:71-77`) | IMPLEMENTED |
| P6 | Reconciliation reads | Hourly full scans, bounded by the statement timeout | DOCUMENTED (accepted) |
| P7 | Indexes that nothing reads: deposits and withdrawals `*_created`, `ix_risk_reviews_assessment` (it supports the FK). Since PR 11 the audit indexes are read: V14's by every audit query, V6's possibly by the optional actor and resource filters | Write overhead with no matching query | INFERRED |
| P8 | `InvestigationRepository#page` / `#count` | No index on `risk.investigations (status, opened_at)`, so a list is a scan, join and sort; the table grows by one row per `BLOCK` | IMPLEMENTED; impact INFERRED |
| P9 | `AuditLogRepository#count` per page | Each page request repeats a `count(*)` over a range of up to 31 days | IMPLEMENTED; impact INFERRED |

## Recommendations

All items are PROPOSED. Migration items need a new Flyway version and the owner's approval first.

1. **Session purge (P1, P2).** Add partial indexes on `last_seen_at` and `revoked_at`, and batch the auth purges.
2. **Key immutability.** Add guards to `daily_limit_usage`, `sender_risk_state` and both idempotency tables, or switch them to column-level UPDATE grants. Today their key columns are updatable by `wallet_app`.
3. **Keyset pagination (P5).** Page ledger history and transfer lists on `(created_at, id)` once volumes grow.
4. **Unused indexes (P7).** The audit read path is settled (V14). Decide on the deposit and withdrawal `*_created` indexes once a read of those tables is planned.
5. **Investigation list index (P8).** If `BLOCK` volume grows, add `(status, opened_at DESC, id)` (or a partial index on `OPEN`) in a new migration.
6. **TRUNCATE triggers on the attempt tables.** `wallet.lookup_attempts` and `admin.customer_search_attempts` rely only on the revoked privilege; a statement trigger as in V13 would be consistent with the other tables (low priority: only the owner or a superuser could truncate).

The former item 5 (role-level `lock_timeout`, D34) is superseded: PR 8 set connection-level defaults on the application pool (§1; doc 07 D34).

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):

| Kind | Items |
| --- | --- |
| Discrepancies | JPA wording in MVP-ADR-07; stale V1 comment; `version` described as database-set; stale V9 comment that outbox rows are kept for good (acknowledged in `V13:2-3`). Resolved in PR 13: the risk "band" wording in doc 06 |
| Gaps | no field encryption; 7-year retention not implemented; no ledger hash checksums; `device` never written; no migration lock timeout; `CLOSED` and `FROZEN`/`SUSPENDED` states unreachable; no reversal table |
| Open questions | migration safety (plain `CREATE INDEX` accepted for small tables in V13 and V14, but no general rule); index thresholds for P8 and P9; 7-year retention design; unused indexes; duplicate document references; KYC correction workflow; minimum age. Resolved since v0.1: outbox retention (MVP-ADR-27, V13); role-level timeout (D34 superseded by connection defaults, PR 8) |
