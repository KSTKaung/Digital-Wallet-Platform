# 04 — Algorithmic Logic and Control Flow

| Field | Value |
| --- | --- |
| Document | 04 — Algorithmic Logic and Control Flow |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`) |
| Date | 2026-12-22 |
| Changes since 0.1 | Request body limit (§0.4, PR 8); connection-level lock and statement timeouts (§0.2, PR 8); email outbox retention purge (§12.1, PR 9); investigation list, detail and close (§15, PR 10); staff audit-log read (§16, PR 11); ADMIN customer search and status read, with their purge (§17, PR 12); scheduled jobs (§13) and state machines (§14.5, §14.6) updated |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [05 Security](05-error-handling-and-security-constraints.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

All evidence comes from the code and migrations unless stated otherwise. Configuration keys refer to `backend/src/main/resources/application.yaml`. Limits and weights are always given by their key, never as a bare value. Status labels are explained in the [README](README.md#status-labels). Endpoint contracts are in [03](03-api-interface-specification.md) and table definitions in [02](02-database-schema-design.md).

## 0. Cross-cutting mechanisms

### 0.1 Request pipeline

Every request passes through these stages. Status: IMPLEMENTED unless noted.

1. **Servlet filters before security,** in this order:
   1. `CorrelationIdFilter` (`@Order(HIGHEST_PRECEDENCE)`) sets the correlation id.
   2. `InternalPathBlockingFilter` (`HIGHEST_PRECEDENCE + 1`) answers any `/internal/**` path with `404` (MVP-ADR-04).
   3. `RequestBodyLimitFilter` (`HIGHEST_PRECEDENCE + 2`) refuses a body over `app.http.max-request-body` with `413 PAYLOAD_TOO_LARGE` (§0.4, MVP-ADR-26).
   - That these run before the Spring Security chain is INFERRED from Spring Boot's default order for the security filter; MVP-ADR-26 states the same order ("before security, rate limiting and MVC").
2. **Rate limits inside the security chain** (`SecurityConfig.java:202-242`), all in memory and per instance (MVP-ADR-06):
   - the `auth` limiter on `/api/v1/auth/**`, keyed by IP (`app.rate-limit.auth-requests-per-minute-per-ip`);
   - after bearer authentication, the `user` limiter on every other path except health (`other-requests-per-minute-per-user`) and the `money` limiter on the three money POSTs (`money-requests-per-minute-per-customer`); `max-tracked-keys` bounds memory.
   - The wallet-lookup limits (MVP-ADR-20), the OTP counters (MVP-ADR-23) and the ADMIN customer-search limit (MVP-ADR-29, §17) are stored in PostgreSQL and enforced inside the services.
3. **JWT authentication.**
   - Tokens are RS256 with a `kid` (`AccessTokenIssuer`).
   - On every request, `SessionService#isActive` checks the `sid` session: it must exist, not be revoked, belong to the subject, and its user must be `ACTIVE`.
   - An idle session (`app.auth.session.idle-timeout`) is revoked with `IDLE_TIMEOUT`.
   - `last_seen_at` is written at most once per `app.auth.session.last-seen-write-interval`.
4. **Two role checks.** Route rules in `SecurityConfig`, then `@PreAuthorize` on the controller ([05 §5.6.3](05-error-handling-and-security-constraints.md#563-path-authorisation-rules)).
5. **Input validation.**
   - Bean validation runs first (`400 VALIDATION_ERROR`).
   - On money POSTs, `IdempotencyKeyHeader#parse` then requires a canonical UUID v4.
   - That body-before-key order is INFERRED from Spring argument resolution.
6. **Error handling.** `GlobalExceptionHandler` turns errors into responses. Anything unmapped becomes `500 SYSTEM_ERROR`.

### 0.2 Transaction primitives

| Primitive | Behaviour | Evidence |
| --- | --- | --- |
| D14 timeouts | The first statement is `set_config('lock_timeout'/'statement_timeout', …, true)`, using `app.database.lock-timeout` and `app.database.statement-timeout`. A timeout becomes `500 SYSTEM_ERROR` and is never stored for an idempotency key | `common/database/TransactionTimeouts#apply` |
| D14 enforced | `WalletTransferService#lock` refuses to run unless `TransactionTimeouts#applied()` | `WalletTransferService.java:196-200` |
| Connection defaults (PR 8) | Every connection of the application's Hikari pool starts with `lock_timeout = app.database.lock-timeout` (2 s) and `statement_timeout = app.database.statement-timeout` (10 s), passed as pgjdbc's `options` startup parameter. So **every** transaction and autocommit statement is bounded, including KYC, auth, outbox, investigations, the audit read and the purge jobs. `SET LOCAL` (row above) stays the per-transaction setting and returns to these defaults at transaction end. The application does not start unless a pooled connection reports both values. Flyway's own connection is not affected | `common/database/DatabaseTimeoutConfiguration.java:45-108`; `application.yaml:100-110` |
| Audit row in the transaction | `AuditService#record` uses `MANDATORY`. `#recordIndependently` uses `REQUIRES_NEW` | `AuditService.java:30-40` |
| Outbox row in the transaction | `NotificationOutbox#enqueue` / `#enqueueOnce` use `MANDATORY` | `NotificationOutbox.java:45-80` |
| Direct auth emails | `EmailDispatcher#sendAfterCommit` sends from an `afterCommit` hook on a virtual-thread executor. A failure is audited as `EMAIL_SEND_FAILED`. Used only for OTP, lockout and existing-account notices (MVP-ADR-25) | `EmailDispatcher.java:52-104` |
| Ledger posting | `LedgerPostingService#post*` uses `MANDATORY`. The V2 entry trigger locks the customer account `FOR SHARE` and refuses a non-`ACTIVE` account. A deferred trigger checks the balance at commit | `V2:117-216` |

### 0.3 Global lock order

Every money flow takes locks in this order. Status: IMPLEMENTED (DOCUMENTED in doc 07 §8 and MVP-ADR-24).

1. The idempotency row (`IdempotencyEngine#claim`). For review actions, the transfer row instead (`TransferRepository#lockSentBy`, `#lockHeldForReview`, `#lockForUpdate`).
2. The wallets. Both are locked `FOR UPDATE ORDER BY id` in one statement (`WalletRepository.java:118-124`); a single-wallet flow uses `#findByCustomerForUpdate`.
3. The `wallet.daily_limit_usage` row, `FOR UPDATE`.
4. Customer ledger accounts: `FOR SHARE` from the entry trigger, or `FOR UPDATE` for a status change.

`risk.sender_risk_state` is **not** part of this chain. The risk assessment upserts and locks it in its **own committed transaction**, before the money transaction starts (`RiskAssessmentRepository.java:44-52`). No money transaction ever holds it.

These locks are taken outside the money chain, each in a transaction that takes no money lock. Status: IMPLEMENTED.

| Lock | Taken by | Order inside its transaction | Evidence |
| --- | --- | --- | --- |
| `pg_advisory_xact_lock` on the lookup user key, then the IP key | wallet lookup and transfer recipient resolution (§3) | D14 → user key → IP key | `LookupAttemptRepository.java:45-55` |
| `pg_advisory_xact_lock(hashtextextended('admin.customer-search:' + adminId, 0))` | ADMIN customer search (§17) | D14 → advisory lock → count → insert | `CustomerSearchAttemptRepository.java:40-45` |
| Row lock on `risk.investigations` | the conditional `UPDATE` of an investigation close (§15) | the single statement | `InvestigationRepository.java:159-171` |
| `FOR UPDATE SKIP LOCKED` on final outbox rows | the outbox retention purge (§12.1) | the single `DELETE` | `NotificationRepository.java:229-244` |

### 0.4 Request body limit

`RequestBodyLimitFilter#doFilterInternal` (`RequestBodyLimitFilter.java:75-94`). Status: IMPLEMENTED (MVP-ADR-26, PR 8).

**Objective.** Refuse any request body larger than `app.http.max-request-body` (1 MiB), on every path, before anything parses it. The answer depends only on the size, so it reveals nothing about the path or the credentials: an unauthenticated oversized request gets `413`, not `401`.

**Startup check.** The limit must be positive and below 2 GiB, else the context fails (`RequestBodyLimitFilter.java:63-73`).

**Steps.**
1. Read the declared `Content-Length`. Over the limit: refuse without reading the body.
2. Unknown length (chunked or not declared): read at most limit + 1 bytes into a buffer that grows by doubling (`#readAtMost`); more than the limit read: refuse; otherwise pass on a wrapper that serves the buffered bytes (`BufferedBodyRequest`).
3. Declared length within the limit (equal included): pass the request on unchanged.
4. A refusal logs `REQUEST_BODY_TOO_LARGE` at WARN with the declared length only (or `unknown`), never the body; writes `413 PAYLOAD_TOO_LARGE` with the standard error body and the current correlation id; writes no audit row.

nginx applies the same limit (`client_max_body_size 1m`) and answers with the same JSON shape (DOCUMENTED, MVP-ADR-26; not re-verified in this area).

```mermaid
flowchart TD
  R["request"] --> C["CorrelationIdFilter sets the correlation id"]
  C --> I{"path under /internal?"}
  I -- yes --> N404["404 NOT_FOUND"]
  I -- no --> D{"declared Content-Length"}
  D -- "over the limit" --> X["log REQUEST_BODY_TOO_LARGE, 413 PAYLOAD_TOO_LARGE"]
  D -- "unknown" --> B["read at most limit plus 1 bytes"]
  B --> B2{"more than the limit read?"}
  B2 -- yes --> X
  B2 -- no --> W["wrap the request with the buffered body"]
  D -- "within the limit" --> S["Spring Security chain: rate limits, CSRF, CORS, JWT, roles"]
  W --> S
  S --> M["MVC: binding, validation, controller"]
```

## 1. Idempotency engine

**Objective.** A money movement runs at most once per `(customer, operation, key)`. A repeat with the same body replays the stored outcome. A repeat with a different body is `409 IDEMPOTENCY_KEY_REUSED`.

**Inputs.**
- An `IdempotencyRequest`: customer, operation, key, and the request hash (SHA-256 of the canonical request).
- A supplier that performs the movement.

**Stores.**
- `wallet.idempotency_records` and `transfer.idempotency_records` ([02 §5.5](02-database-schema-design.md#55-walletidempotency_records)).
- Records live for `app.wallet.idempotency.ttl` / `app.transfer.idempotency.ttl`. The TTL is validated to be between 1 s and 30 days.

**Stored rejections.**
- Wallet: `INSUFFICIENT_BALANCE`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `WALLET_FROZEN`.
- Transfer: the same four plus `RISK_BLOCKED`.
- Any other code is refused by `STORABLE_REJECTIONS`.

**Steps** (`IdempotencyEngine#execute`, lines 185-204; IMPLEMENTED):
1. Refuse to run inside an existing transaction.
2. **Transaction A** (READ COMMITTED):
   1. Apply the D14 timeouts.
   2. `INSERT … ON CONFLICT DO NOTHING`, else `SELECT … FOR UPDATE`. If the row vanished in between, retry up to `MAX_CLAIM_ATTEMPTS` times.
   3. A locked row that no longer counts (expired by the app clock, or holding no outcome) is replaced.
   4. Same hash: replay. Different hash: `KeyReused`.
3. For a new key, run the movement:

   | Movement result | What happens |
   | --- | --- |
   | Success | `store.complete`, then commit |
   | Rejection with a stored code | Transaction A rolls back with its claim; continue at step 4 |
   | Any other exception | Roll back, rethrow, store nothing |

4. **Transaction B**, only after a stored rejection:
   1. Apply the D14 timeouts.
   2. Claim the key with the rejection as its outcome. If a concurrent request already won, return that request's outcome.
   3. Otherwise run `onRefusalStored` (which writes the audit row), commit, and throw the rejection.
5. Outcomes are turned into results or exceptions only **after commit**.

`replayIfCompleted` (lines 219-235) is an unlocked early read. Transfers use it before the pre-check and the risk assessment.

```mermaid
flowchart TD
  S["execute(request, movement)"] --> T{"inside a transaction?"}
  T -- yes --> E1["IllegalStateException"]
  T -- no --> A["Tx A: D14 timeouts"]
  A --> I["INSERT ON CONFLICT DO NOTHING"]
  I -- inserted --> M["run movement"]
  I -- conflict --> L["SELECT FOR UPDATE"]
  L -- "row gone (purge)" --> I
  L --> C{"row counts? (not expired, has outcome)"}
  C -- no --> R["replace row"] --> M
  C -- yes --> H{"same request hash?"}
  H -- no --> K["409 IDEMPOTENCY_KEY_REUSED"]
  H -- yes --> P["replay stored success or stored rejection"]
  M -- success --> CM["store.complete, commit, return 201 body"]
  M -- "stored rejection code" --> RB["rollback Tx A"]
  M -- "other exception" --> X["rollback, rethrow, nothing stored"]
  RB --> B["Tx B: D14, claim with rejection"]
  B -- "earlier outcome exists" --> P
  B -- "claimed" --> AU["onRefusalStored (audit FAILURE row), commit"] --> RJ["throw rejection"]
```

**Guard after expiry (Q14).** Once a record has expired or been purged, the business row with the same `(customer, key)` acts as the guard. Status: IMPLEMENTED.
- **Deposits and withdrawals** (`MoneyMovementService#stored` 244-255): customer, operation, wallet, amount and currency must all match.
- **Transfers** (`TransferService#answerBound`): sender, sender wallet, recipient wallet, amount and currency must match. The description is not compared.

## 2. Deposit and withdrawal

**Endpoints.**
- `POST /api/v1/wallet/deposits` → `MoneyMovementService#deposit`.
- `POST /api/v1/wallet/withdrawals` → `MoneyMovementService#withdraw`.
- Both: role `CUSTOMER`, `Idempotency-Key` required, counted toward the money rate limit.

**Preconditions.** The caller is the JWT subject and has a wallet, which exists only after KYC approval.

**Validation order** (`MoneyMovementService#move` 179-209):

| Order | Check | Outcome on failure |
| --- | --- | --- |
| 1 | Body and key | `400` |
| 2 | Amount: too large, more than 2 decimals, or not positive | `400 INVALID_AMOUNT`. Never rounded |
| 3 | Currency is not THB | `400 CURRENCY_MISMATCH` |
| 4 | Caller has no wallet | `403 KYC_REQUIRED`, **before the key is used** |

**Fingerprint.** `RequestFingerprint.builder(operation, customerId, money)`. Deposits also include the field `reference` (the client note).

**Money transaction** (`MoneyMovementService#stored`, 235-322; IMPLEMENTED):

| # | Step | Detail and possible outcomes |
| --- | --- | --- |
| 1 | Idempotency claim | The engine claims the key (§1) |
| 2 | Q14 guard | An existing deposit or withdrawal for `(customer, key)` is compared, then replayed |
| 3 | Lock wallet | `WalletRepository#findByCustomerForUpdate`. `FROZEN` → `409 WALLET_FROZEN` (stored) |
| 4 | Lock usage | `DailyLimitUsageRepository#lockOrCreate(wallet, op, BusinessDay.today(clock))`, using the Asia/Bangkok day from `app.business-zone` |
| 5 | Limit check | `LimitPolicy#check` with `app.limits.{deposit\|withdrawal}.minimum`, `.maximum-per-transaction` and `.daily`. Boundaries are inclusive; the daily total counts `used + reserved + amount`.<br>• Below the minimum → `400 INVALID_AMOUNT` (not stored, key not consumed)<br>• `409 SINGLE_LIMIT_EXCEEDED`<br>• `409 DAILY_LIMIT_EXCEEDED` |
| 6 | Apply to wallet | `Wallet#credit` or `#debit`. A debit beyond the balance → `409 INSUFFICIENT_BALANCE`, with no overdraft. `CLOSED` → `WalletClosedException` → `500` |
| 7 | Write balances | `updateAvailableBalance`, then `updateUsed`, each with a version check |
| 8 | Post to ledger | Reference `DEP-`/`WDR-` plus 32 hex characters.<br>• Deposit: DR `SYS-CASH-CLEARING` / CR customer<br>• Withdrawal: the reverse |
| 9 | Business row | Inserted as `COMPLETED` with `POSTED` |
| 10 | Audit | `DEPOSIT` / `WITHDRAWAL` `SUCCESS`, with the old and new balance and the ledger id |
| 11 | Outbox | `DEPOSIT_COMPLETED` / `WITHDRAWAL_COMPLETED`, with amount, currency and reference only |
| 12 | Commit | The `201` response leaves only after commit |

**Failure paths.**
- **Stored refusal:** a FAILURE audit row is written in Transaction B (wallet id, amount, currency, error code; never the note).
- **Validation, KYC, below-minimum, timeout or 500:** nothing is stored and no audit row is written.
- **No outbox row** is written on a refusal, a replay or a rollback.

```mermaid
sequenceDiagram
  participant C as Client
  participant W as WalletController
  participant M as MoneyMovementService
  participant E as IdempotencyEngine
  participant DB as PostgreSQL
  C->>W: POST /wallet/deposits with Idempotency-Key
  W->>M: deposit(customer, key, amount, currency, note, ip)
  M->>M: amount and currency checks
  M->>DB: findByCustomer (no wallet gives 403 KYC_REQUIRED)
  M->>E: execute(request, movement)
  E->>DB: BEGIN, set_config timeouts
  E->>DB: INSERT idempotency row ON CONFLICT, else SELECT FOR UPDATE
  E->>M: movement()
  M->>DB: find deposit by customer and key (Q14)
  M->>DB: SELECT wallet FOR UPDATE
  M->>DB: daily_limit_usage INSERT ON CONFLICT then SELECT FOR UPDATE
  M->>M: LimitPolicy.check, Wallet.credit
  M->>DB: UPDATE wallet with version check, UPDATE usage with version check
  M->>DB: INSERT financial_transaction and 2 entries (trigger FOR SHARE on account)
  M->>DB: INSERT deposit, INSERT audit row, INSERT outbox row
  E->>DB: UPDATE idempotency row with 201 body, COMMIT (deferred balance check)
  E-->>W: result
  W-->>C: 201 ledgerStatus POSTED
```

**Concurrency.**
- Two requests with the same key: the second waits on the primary key or the row lock, then replays.
- Different keys on the same wallet: they serialise on the wallet lock, then the usage lock.
- A concurrent freeze takes the wallet lock first, so it also serialises.

## 3. Wallet lookup by wallet number

**Endpoint.** `GET /api/v1/wallets/lookup` → `WalletLookupService#lookup`.

**Steps** (IMPLEMENTED, `WalletLookupService.java:132-267`):
1. **Format check.** The number must be 11 ASCII digits, else `400`. Not counted toward the limit.
2. **Caller wallet.** None → `403 KYC_REQUIRED`. `FROZEN` → `409 WALLET_FROZEN`. `CLOSED` → `500`. None of these is counted.
3. **Transaction:**
   1. Apply the D14 timeouts.
   2. Take `pg_advisory_xact_lock` on the user key, then on the IP key (IPv6 keyed per /64).
   3. Count the attempts inside `app.wallet.lookup.window`, using `statement_timestamp()`.
   4. If the count is at or above `per-user` or `per-ip`: return `429` with `Retry-After`, recording nothing.
   5. Insert the attempt. Found and not-found both count.
   6. Resolve the recipient:
      - a wrong Luhn check digit is a miss, with no wallet query;
      - otherwise call `findByWalletNumber`, which keeps only an `ACTIVE` wallet that is not the caller's own.
   7. Read the masked legal name through `RecipientNames`. A missing name is a miss.
   8. Audit `WALLET_LOOKUP`: `SUCCESS` with the wallet id, or `FAILURE` with `NOT_FOUND`.
4. **After commit.** Return the identical `404`, or `200` with the masked name and masked number.

**Transfer variant** (`#resolveTransferRecipient`): the same transaction and limits, with these differences.
- The limit applies to every resolution.
- Only a not-found recipient is counted and audited.
- The caller's own `ACTIVE` wallet → `409 SELF_TRANSFER` (not counted).
- A frozen sender is not refused here; the pre-check handles it.

## 4. P2P transfer: `POST /api/v1/transfers`

`TransferController#create` → `TransferService#create` (171-208). Role `CUSTOMER`. `Idempotency-Key` is required, and the request counts toward the money rate limit.

### 4.1 Check order

Status: IMPLEMENTED (DOCUMENTED in MVP-ADR-24 Q3).

1. **Body validation.** `receiverWalletNumber` must be 11 digits. `amount` and `currency` are required. `description` is at most 140 code points and must contain no control or format characters.
2. **Key, amount and currency.** The key header is parsed, then `INVALID_AMOUNT`, then `CURRENCY_MISMATCH`.
3. **KYC, then recipient.** No wallet → `403 KYC_REQUIRED`. Then the recipient is resolved (§3): `429`, the identical `404`, or `409 SELF_TRANSFER`.
4. **Early replay, then the Q14 lookup.** `findBySenderAndKey` checks for an existing transfer with this key.
5. **Unlocked pre-check, outside any transaction** (`WalletTransferService#precheck`, `Propagation.NEVER`):
   - checks: frozen sender, minimum, single limit, daily limit (`used + reserved`), balance;
   - keys: `app.limits.transfer.minimum`, `.maximum-per-transaction`, `.daily.basic`, `.daily.verified`;
   - a storable refusal is stored with its FAILURE audit row.
6. **Risk assessment** (§5), in its own transaction. Any `Throwable` here writes an independent FAILURE audit row and returns `500 SYSTEM_ERROR`. No transfer row, no hold and nothing stored.
7. **Money transaction through the engine**, or the stored `BLOCK` (§4.2).

### 4.2 Four outcomes

Status: IMPLEMENTED (`TransferService#run` 211-271, `#move` 352-383).

| Decision | Under the locks | Row written | Audit | Outbox | HTTP |
| --- | --- | --- | --- | --- | --- |
| `ALLOW`, `MONITOR` | `WalletTransferService#complete`: recipient must be `ACTIVE` (else the identical 404, not stored); rules re-checked; sender debited; recipient credited; `used += amount`; `postTransfer` (DR sender / CR recipient) | `COMPLETED`, `POSTED` | `TRANSFER` SUCCESS | `TRANSFER_SENT`, `TRANSFER_RECEIVED` | `201` |
| `MANUAL_REVIEW` | `WalletTransferService#hold`: same re-checks; sender available → reserved; `reserved += amount`; no ledger posting | `PENDING_REVIEW`; `review_expires_at = now() + app.transfer.review.duration` | `TRANSFER` SUCCESS | `TRANSFER_HELD` (sender only) | `201` |
| `BLOCK` | none: no lock and no balance change | `BLOCKED`, written in Transaction B | `TRANSFER` FAILURE `RISK_BLOCKED` | none | `403 RISK_BLOCKED` (stored) |
| Refused under the locks | the engine stores the refusal | none | FAILURE | none | 409 / 400 |

**Q14 inside the engine.** `requireUnboundKey` runs first in every engine transaction. If a transfer with this key committed in the meantime, `KeyBoundToTransfer` rolls back and the request is answered from that transfer.

**Lock order inside the money transaction:**
1. the transfer idempotency row;
2. both wallets, in ascending id order;
3. the sender's `TRANSFER` usage row;
4. the ledger accounts, `FOR SHARE`.

The locked wallets must belong to the JWT subject and to the resolved recipient, otherwise `IllegalStateException` is thrown.

**Orphan assessments** (DOCUMENTED, Q4). A committed assessment remains when its money transaction is refused. It still counts toward the frequency rule.

```mermaid
sequenceDiagram
  participant C as Client
  participant T as TransferService
  participant L as WalletLookupService
  participant I as TransferIdempotency
  participant WT as WalletTransferService
  participant R as RiskAssessmentService
  participant DB as PostgreSQL
  C->>T: create(command)
  T->>T: amount and currency checks
  T->>L: resolveTransferRecipient (KYC, limits, 404, SELF_TRANSFER)
  T->>I: replayIfCompleted (unlocked)
  T->>DB: findBySenderAndKey (Q14)
  T->>WT: precheck (no transaction, no locks)
  T->>DB: completedTransferExists(sender, recipient)
  T->>R: assess (own transaction, commits)
  alt BLOCK
    T->>I: refuse RISK_BLOCKED, Tx B inserts BLOCKED row and audit
    T-->>C: 403 RISK_BLOCKED
  else ALLOW, MONITOR or MANUAL_REVIEW
    T->>I: execute(move)
    I->>DB: BEGIN, timeouts, idempotency row
    T->>WT: lock(senderWallet, recipientWallet) ORDER BY id FOR UPDATE
    alt ALLOW or MONITOR
      T->>WT: complete (usage lock, balances, postTransfer)
      T->>DB: INSERT COMPLETED, audit, outbox SENT and RECEIVED
    else MANUAL_REVIEW
      T->>WT: hold (usage reserved, sender reserved)
      T->>DB: INSERT PENDING_REVIEW, audit, outbox HELD
    end
    I->>DB: store 201 body, COMMIT
    T-->>C: 201 TransferResponse
  end
```

## 5. Risk scoring: `RiskAssessmentService#assess`

The assessment runs in its own `TransactionTemplate` pinned to `READ_COMMITTED`, and refuses to run inside another transaction (`RiskAssessmentService.java:146-175`).

**Steps** (`#assessInTransaction` 177-214; IMPLEMENTED):
1. Apply the D14 timeouts.
2. `lockSender`: `INSERT … ON CONFLICT DO UPDATE SET updated_at = now()` on `risk.sender_risk_state`.
3. `countInWindow`: the sender's assessments since `now() - app.risk.frequency.window`.
4. Gather the facts:
   - the amount;
   - the count plus 1;
   - whether a completed transfer to this recipient already exists;
   - the sender wallet's age, from DB `now()`.
5. `RiskPolicy#evaluate`:
   - each rule takes its highest matching band, from `app.risk.amount.bands`, `app.risk.frequency.bands`, `app.risk.new-recipient.weight` and `app.risk.new-sender-wallet.bands`;
   - the score is the sum, capped at 100;
   - the decision comes from `app.risk.thresholds.{monitor,manual-review,block}`.
6. Insert the assessment, the rule hits and, for a `BLOCK`, an `OPEN` investigation.
7. Audit `RISK_DECISION`. The row never contains the amount, score, rules or weights.
8. Commit. Any `RuntimeException` becomes `ApiException(SYSTEM_ERROR)`.

**Startup validation.** Weights are between 1 and 100. Bands are ascending. The thresholds must satisfy `1 <= monitor < manual-review < block <= 100`.

```mermaid
flowchart TD
  F["facts: amount, count plus 1, knownRecipient, walletAge"] --> A{"amount at least a band min-amount?"}
  A -- yes --> A1["TRANSFER_AMOUNT: highest matching weight"]
  A -- no --> Q
  A1 --> Q{"count at least a band min-count?"}
  Q -- yes --> Q1["TRANSFER_FREQUENCY: highest matching weight"]
  Q -- no --> N
  Q1 --> N{"completed transfer to recipient exists?"}
  N -- no --> N1["NEW_RECIPIENT weight"]
  N -- yes --> W
  N1 --> W{"wallet age below a younger-than band?"}
  W -- yes --> W1["NEW_SENDER_WALLET: highest matching weight"]
  W -- no --> S
  W1 --> S["score = min(sum, 100)"]
  S --> D{"score at least thresholds.block?"}
  D -- yes --> B["BLOCK: open investigation, 403 RISK_BLOCKED, BLOCKED row"]
  D -- no --> D2{"score at least thresholds.manual-review?"}
  D2 -- yes --> MR["MANUAL_REVIEW: hold, PENDING_REVIEW"]
  D2 -- no --> D3{"score at least thresholds.monitor?"}
  D3 -- yes --> MO["MONITOR: complete transfer"]
  D3 -- no --> AL["ALLOW: complete transfer"]
```

**Accepted residual** (DOCUMENTED). At the edge of the frequency window, an assessment can be missed for at most the time the sender-lock wait takes (`RiskAssessmentRepository.java:16-24`).

## 6. Held transfers: `HeldTransferDecider#decide` (171-232)

**Preconditions, set by each caller.** The caller:
1. runs its own transaction at `READ_COMMITTED`;
2. applies the D14 timeouts first;
3. locks the transfer row in a separate statement;
4. checks that the row is `PENDING_REVIEW`, otherwise returns `409 INVALID_TRANSFER_STATE` and writes nothing.

**Steps** (IMPLEMENTED):
1. Lock both wallets through `WalletTransferService#lock`. The locked sender must match the transfer.
2. Read `TransferRepository#databaseNow` (`statement_timestamp()`) **after** the wallet locks.
3. If `now >= review_expires_at`, the transfer expires, whatever action was requested:
   - release the hold on the stored `limit_date`;
   - set status `EXPIRED`;
   - write the review row (cases 5, 6, 7) and the audit row;
   - write `TRANSFER_EXPIRED` to the outbox.
4. Otherwise, act on the request:

   | Request | Steps | Review case |
   | --- | --- | --- |
   | `CUSTOMER_CANCEL` | release; set `CANCELLED` | 4 |
   | `STAFF_REJECT` | validate the reason first (`RiskReviewOutcome#staffRejection`, at most 500 characters; failure → `400`); release; set `REJECTED` with `REVIEW_DECLINED` | 2 |
   | `STAFF_APPROVE`, both wallets `ACTIVE` | `captureClaimed`: sender reserved −, recipient available +, usage reserved → used, `postTransfer`; set `COMPLETED` / `POSTED` | 1 |
   | `STAFF_APPROVE`, a wallet not `ACTIVE` | release; set `REJECTED` with `WALLET_UNAVAILABLE` and a system reason | 3 |

5. `updateDecision`, with a version check. If the V4 guard raises `restrict_violation`, the result is `409 INVALID_TRANSFER_STATE` and everything rolls back.
6. `RiskReviewService#record`. A duplicate violates `uq_risk_reviews_transfer` and throws `ReviewAlreadyRecordedException`; `HeldTransferDecider` answers it as `409 INVALID_TRANSFER_STATE` and logs `TRANSFER_REVIEW_ALREADY_RECORDED`, and the transaction rolls back (PR 14, doc 06 MVP-ADR-19 amendment of 2026-12-26; [05 §5.5.5](05-error-handling-and-security-constraints.md#555-database-errors)).
7. Write the `TRANSFER_REVIEW` audit row and the outbox rows (`TransferEmails#statusChanged`).

**Release and capture invariants.** On both the wallet and that day's usage row, the reserved amount must cover the transfer amount, otherwise `IllegalStateException` is thrown.

### 6.1 Customer cancel

`TransferCancellationService#cancel` (93-124):
1. Apply the D14 timeouts.
2. Lock with `lockSentBy(id, caller)`. A transfer the caller did not send gets the identical `404`.
3. If the transfer is not pending: `409`.
4. Run the decider.

A cancel after the deadline **commits the expiry** and then answers `409`. No `Idempotency-Key` is used.

### 6.2 Staff approve and reject

`TransferReviewDecisionService#decide` (115-144):
1. Apply the D14 timeouts.
2. Lock with `lockHeldForReview` (`held_at IS NOT NULL`), else the identical `404`.
3. If the reviewer is a party to the transfer: `403`.
4. If the transfer is not pending: `409`.
5. Run the decider.

A late action commits the expiry and then answers `409`. The response detail is read after commit.

```mermaid
sequenceDiagram
  participant O as Officer
  participant D as TransferReviewDecisionService
  participant H as HeldTransferDecider
  participant WT as WalletTransferService
  participant DB as PostgreSQL
  O->>D: approve(reviewer, transferId)
  D->>DB: BEGIN READ COMMITTED, set_config timeouts
  D->>DB: SELECT transfer WHERE held_at IS NOT NULL FOR UPDATE
  D->>D: party check (403), status check (409)
  D->>H: decide(row, STAFF_APPROVE)
  H->>WT: lock both wallets ORDER BY id FOR UPDATE
  H->>DB: SELECT statement_timestamp()
  alt deadline reached
    H->>WT: release on stored limit_date
    H->>DB: UPDATE EXPIRED, review case 6, audit, outbox EXPIRED
    D->>DB: COMMIT
    D-->>O: 409 INVALID_TRANSFER_STATE
  else before deadline
    H->>WT: approve (capture and postTransfer, or release if a wallet is unavailable)
    H->>DB: UPDATE COMPLETED or REJECTED (V4 guard), review row, audit, outbox
    D->>DB: COMMIT
    D-->>O: 200 detail read after commit
  end
```

### 6.3 Expiry job

`TransferExpiryService#expireDue` (107-184):
1. Runs every `app.transfer.expiry.interval`, if enabled.
2. Reads candidates in keyset pages with `findDueForExpiry`: `PENDING_REVIEW` with `review_expires_at <= statement_timestamp()`. This uses the partial index.
3. Each candidate gets its own transaction:
   1. apply the D14 timeouts;
   2. `lockForUpdate(id, SKIP_LOCKED)`;
   3. skip the row if it was taken or is no longer pending;
   4. otherwise run the decider with `EXPIRY_JOB` (case 5).
4. The run stops at `app.transfer.expiry.max-per-run`. A failure is logged as `TRANSFER_EXPIRY_FAILED` and retried on the next run.

### 6.4 Review reminder job

`TransferReviewReminderService#remindDue` (136-291):
1. Runs every `app.transfer.review-reminder.interval`.
2. Each page is read in one read-only transaction with D14:
   - candidates held for at least `app.transfer.review.reminder-after` and still before their deadline;
   - the active compliance officers;
   - the reminders already recorded.
3. If there is no active officer: log `TRANSFER_REVIEW_REMINDER_NO_OFFICER` and stop.
4. Each transfer gets its own transaction. It calls `enqueueOnce` with the deterministic id `ReviewReminderEventIds#of(transfer, officer)` and kind `TRANSFER_REVIEW_EXPIRING`.
5. The run stops at `app.transfer.review-reminder.max-per-run`.

The job takes no money locks. Officers are processed in ascending id order; this is INFERRED, not verified ([07](07-traceability-and-open-questions.md#unresolved-decisions)).

## 7. Reconciliation

`ReconciliationService#reconcile` (130-192). It runs on `app.reconciliation.initial-delay` and `.interval`, inside one read-only `REPEATABLE READ` transaction that starts with D14 and takes no row locks. Status: IMPLEMENTED.

| # | Check (in memory, `Reconciler#compare`) | Mismatch kinds |
| --- | --- | --- |
| 1 | available + reserved = Σ CREDIT − Σ DEBIT on the wallet's customer account | `WALLET_BALANCE_DIFFERS`, `WALLET_WITHOUT_LEDGER_ACCOUNT`, `LEDGER_ACCOUNT_WITHOUT_WALLET`, `DUPLICATE_CUSTOMER_ACCOUNT` |
| 2 | Each completed movement has exactly one posting of its type, amount and template accounts | `MOVEMENT_NOT_POSTED`, `MOVEMENT_POSTED_AS_OTHER_TYPE`, `POSTING_AMOUNT_DIFFERS`, `POSTING_ACCOUNTS_DIFFER`, `POSTING_WITHOUT_MOVEMENT` |
| 3 | A wallet's reserved balance = Σ of its `PENDING_REVIEW` holds | `RESERVED_BALANCE_DIFFERS`, `HOLD_OF_UNKNOWN_WALLET` |
| 4 | Usage `reserved` = Σ holds on `(wallet, TRANSFER, limit_date)` | `RESERVED_USAGE_DIFFERS` |
| 5 | Each review row agrees with its transfer's outcome and category | `DECIDED_WITHOUT_REVIEW`, `REVIEW_WITHOUT_DECIDED_TRANSFER`, `REVIEW_DISAGREES_WITH_TRANSFER`, `REVIEW_ASSESSMENT_DIFFERS`, `DUPLICATE_REVIEW` |
| Σ | Each transaction has at least 2 entries and is balanced; the whole ledger balances | `TRANSACTION_UNBALANCED`, `LEDGER_TOTAL_UNBALANCED` |

**Output.**
- Each mismatch is logged at ERROR as `RECONCILIATION_MISMATCH`, with ids only.
- A summary is logged at INFO.
- A run that fails is logged as `RECONCILIATION_FAILED`, with the exception class and SQLState.
- Nothing is ever repaired.

## 8. Transaction history

`GET /api/v1/transactions` calls `TransactionHistoryService#list`, which calls `LedgerHistoryService#customerHistory`, then finds each item's `movementId` by reference with one query per kind on the page: `MoneyMovementQueryService#depositIds` and `#withdrawalIds` on the caller's wallet, `TransferQueryService#visibleIds` for transfers the caller may see. A reference with no record gets `null` and a WARN log (PR 15, P15-Q5). The reads run one after the other without a shared snapshot; a posting and its record commit together, so a posted reference always has its record. Status: IMPLEMENTED.

**Filters and monthly totals (PR 17, doc 08 §4R).** `TransactionHistoryService` checks the days (four-digit years, `from` ≤ `to`) and turns them into the half-open Bangkok range `[from 00:00, to + 1 day 00:00)` (`app.business-zone`); `LedgerHistoryService` turns the types into `transaction_type:entry_type` pairs (`AccountMovement#transactionType`, `#entryType`) and runs the count and the page on the same criteria in one `REPEATABLE READ` snapshot. The monthly totals compute the window from the injected clock in the business zone (`YearMonth.now`), read one grouped sum per month, type, side and currency, map each group through `AccountMovement#of` (fail closed), add credits to money in and debits to money out with `Money#plus`, and fill months without entries with `0.00`. Before KYC approval no ledger read is made. Status: IMPLEMENTED.

**Admin dashboard (PR 18, doc 08 §4S, MVP-ADR-30).** `AdminDashboardService#read` takes the clock's instant, its Asia/Bangkok day and the half-open range `[day 00:00, next day 00:00)` there, then opens one read-only `REPEATABLE READ` transaction whose first statement applies the D14 timeouts (the same snapshot pattern as the reconciliation). Inside it each module counts its own schema through its `*DashboardReads` service (`MANDATORY`): customer accounts and wallets per status, the day's ledger postings per type (count and Σ of their `DEBIT` entries; a type or currency outside the MVP fails the read), transfers decided `REJECTED`, `EXPIRED` or `CANCELLED` in the day, transfers refused by a risk block in the day (`BLOCKED` rows by `created_at`), pending KYC, held transfers, open investigations and failed emails. The last reconciliation run comes from memory (`LastReconciliation`, set by `ReconciliationService` at the end of every run, completed or not). No lock, no audit row.

1. **Validate paging.** `page` must be at least 0 and `size` between 1 and `MAX_PAGE_SIZE` (100). Anything else is `400`.
2. **No wallet.** Return `200` with an empty page.
3. **Read.** One read-only `REPEATABLE READ` transaction finds the account id, counts the entries and reads the page, newest first. It takes no locks and no D14 timeouts.
4. **Map entries.** Each entry becomes an `AccountMovement` of type `DEPOSIT`, `WITHDRAWAL`, `TRANSFER_IN` or `TRANSFER_OUT`. Any other combination is a `500`.

Held, rejected, cancelled, expired and blocked transfers have no ledger entries. They are listed only by `GET /transfers`, under `TransferRepository.VISIBLE_TO_CALLER`.

## 9. Freeze and unfreeze

**Entry points.**

| Caller | Endpoint | Service | Notes |
| --- | --- | --- | --- |
| Customer | `POST /api/v1/wallet/freeze` | `WalletStatusService#freezeOwn` | No wallet → `404 WALLET_NOT_FOUND`. No email is sent |
| Admin (`ADMIN`) | `POST /api/v1/admin/customers/{customerId}/freeze` / `unfreeze` | `#freezeByStaff` / `#unfreezeByStaff` | A reason is required. Unknown customer or no wallet → identical `404` |

**How an ADMIN reaches it** (PR 12). The ADMIN finds the customer through `POST /api/v1/admin/customers/search` and reads the status again after a change through `GET /api/v1/admin/customers/{customerId}/wallet` (§17). The freeze and unfreeze endpoints and `WalletStatusService` are unchanged (MVP-ADR-29 B-Q6). Status: IMPLEMENTED.

**Steps** (`#change` 126-159). Status: IMPLEMENTED.
1. Apply the D14 timeouts.
2. Lock the wallet `FOR UPDATE`.
3. If the wallet is already in the target state, return the current state and write nothing.
4. Call `Wallet#freeze` (`ACTIVE` → `FROZEN`) or `#unfreeze` (`FROZEN` → `ACTIVE`). A `CLOSED` wallet is a `500`.
5. Run `updateStatus` with the version check.
6. Lock the ledger account `FOR UPDATE` and update it to match.
7. Write the audit row, `WALLET_FREEZE` or `WALLET_UNFREEZE`. A staff row includes the reason.
8. For staff only, write an outbox row, `WALLET_FROZEN` or `WALLET_UNFROZEN`.

**Effect on other flows.** A frozen wallet refuses deposits, withdrawals and outgoing transfers (`WALLET_FROZEN`). It answers `404` when someone tries to pay it. A hold on it can still be released.

## 10. KYC and wallet creation

### 10.1 Customer side

`KycApplicationService`, `@Transactional`. Status: IMPLEMENTED.

**Create** (`POST /api/v1/kyc/applications`):
1. Validate the input.
2. `customers.insertIfAbsent`.
3. `insertDraftIfNoneActive`. The partial unique index means a racing second create gets `409 KYC_ALREADY_ACTIVE`.
4. Audit `KYC_APPLICATION_CREATE`.

**Edit** (`PUT …/{id}`):
1. `findOwnedForUpdate`. An application owned by someone else gets the identical `404`.
2. The domain rule allows edits only while `DRAFT`, else `409 INVALID_KYC_STATE`.
3. Save the draft and audit `KYC_APPLICATION_UPDATE`.

**Submit** (`POST …/{id}/submit`, `READ_COMMITTED`):
1. Lock the application `FOR UPDATE`.
2. Apply the domain `submit` rule.
3. Lock the profile `FOR NO KEY UPDATE`. A missing DOB or country is `400`.
4. `applications.submit`. The V8 guard copies the DOB and country onto the application.
5. Audit `KYC_APPLICATION_SUBMIT`.

**Status** (`GET /api/v1/kyc/status`): returns the active application, else the latest rejected one, else `NONE`, together with `walletCreated`.

**Profile update** (`CustomerProfileService#updateProfile`, `READ_COMMITTED`): changing the DOB or country while an application is `PENDING_REVIEW` or `APPROVED` is `409 INVALID_KYC_STATE`. The V8 guard is the database backstop.

### 10.2 Staff review

`KycReviewService`, role `COMPLIANCE_OFFICER`. Status: IMPLEMENTED.

**Approve** (`READ_COMMITTED`, 118-151):
1. `findSubmittedForUpdate`. A draft or a missing application gets the identical `404`.
2. A reviewer acting on their own application gets `403`.
3. The domain `approve` rule must pass, else `409`.
4. Lock the profile `FOR NO KEY UPDATE`. If a legal name is already set, `409`.
5. `applications.approve`, conditional on the application still being `PENDING_REVIEW`.
6. `customers.setLegalName`. The V8 guard accepts only the name from the application approved at `now()`.
7. Audit `KYC_APPLICATION_APPROVE`.
8. Open the wallet: `WalletModuleCustomerWallets#open` calls `WalletService#openForApprovedKyc` (`MANDATORY`).
   - The tier comes from `Tier.forKycLevel` (BASIC → BASIC, FULL → VERIFIED).
   - The wallet number is 11 random digits from `SecureRandom`. The insert is retried up to `app.wallet.wallet-number-attempts` times.
   - It calls `LedgerAccountService#openCustomerAccount` and audits `WALLET_CREATE`.
   - A violation of `uq_wallets_customer` becomes `409 INVALID_KYC_STATE`.
9. Write the outbox row `KYC_APPROVED`.
10. At commit, a deferred trigger checks that the legal name was copied.

**Reject:**
1. The same lock and checks as approve.
2. Validate the reason. It must not contain the document reference, else `400`.
3. `applications.reject`.
4. Audit `KYC_APPLICATION_REJECT`, recording the states only, not the reason text.
5. Write the outbox row `KYC_REJECTED`.

**Lock order:** application, then profile.

**Timeouts.** KYC transactions do not run `SET LOCAL` (`TransactionTimeouts#apply` is not called in `user.application`). Since PR 8 they inherit the connection defaults `app.database.lock-timeout` and `app.database.statement-timeout` (§0.2). A timeout becomes `500 SYSTEM_ERROR` and the transaction rolls back. Status: IMPLEMENTED.

## 11. Authentication workflows

### 11.1 Registration

`POST /api/v1/auth/register` calls `RegistrationService#register`. Status: IMPLEMENTED.

1. Canonicalise the email (at most 254 characters). Check the password length against `app.auth.password.min-length` and `max-length`.
2. Hash the password with Argon2id **outside** any transaction (`app.auth.argon2.*`, with concurrency bounded by `max-concurrent-hashes`).
3. In the transaction `registerLocked`, take locks in this order: the phone advisory lock, then the identifier lock, then the user row, then the challenge. Then handle one of three cases:

   | Case | Action | Audit |
   | --- | --- | --- |
   | New account | Insert the user (`PENDING_VERIFICATION`, role `CUSTOMER`) and the credentials; `OtpService#issue(REGISTRATION)` | `REGISTER` SUCCESS |
   | Email or phone already used by an existing account | `notifyOwner` (throttled by `app.auth.owner-notice-interval`, sent after commit) | `REGISTER` DENIED `ALREADY_REGISTERED` |
   | Account still pending | `replacePending`: new phone and password, cancel the live OTP, issue a new one | `PENDING_REPLACED` |

4. Always return `201 {email, status}`, whichever case applied.

### 11.2 OTP issue and verify

`OtpService`, `MANDATORY`. Status: IMPLEMENTED.

**Issue:**
1. Take the identifier lock.
2. Read the history and run `OtpPolicy#decide`. It checks, in order:
   - `USED_UP_BLOCK`: `used-up-cap` within `used-up-window`;
   - `COOLDOWN`: `resend-cooldown`;
   - `HOURLY_CAP`: `max-resends-per-hour`.
3. If allowed: cancel the live code, insert the HMAC of a new `digits`-digit code valid for `ttl`, and email it after commit.
4. Audit `OTP_ISSUE`.

**Verify** (`POST /auth/verify-otp`):
1. Check the password before any transaction. An unknown account runs a dummy verify so timing is the same.
2. In the transaction:
   1. `OtpService#check` takes the identifier lock, then `latestForUpdate`.
   2. Refuse a challenge that is consumed, cancelled, used up or expired.
   3. A correct code with the correct password consumes the challenge. Otherwise record a wrong attempt; at `max-attempts` the challenge is marked used up.
   4. `activatePending` (`PENDING_VERIFICATION` → `ACTIVE`).
3. The attempt counts commit before a failure is reported. Every failure returns the same `400 INVALID_OTP`. The real reason goes into an independent `OTP_VERIFY` audit row.
4. Other purposes:
   - `PASSWORD_RESET` goes to `PasswordService#verifyResetCode`.
   - `LOGIN` is refused.

**Resend** always returns `202`. It sends a code only to a pending account.

```mermaid
sequenceDiagram
  participant U as User
  participant A as AuthController
  participant R as RegistrationService
  participant O as OtpService
  participant DB as PostgreSQL
  U->>A: POST /auth/register
  A->>R: register (Argon2id hash outside transaction)
  R->>DB: BEGIN, phone lock, identifier lock
  R->>DB: INSERT user PENDING_VERIFICATION and credentials
  R->>O: issue(REGISTRATION)
  O->>DB: history, policy decide, cancel live, INSERT challenge, audit OTP_ISSUE
  R->>DB: audit REGISTER, COMMIT
  R-->>U: email with code after commit
  A-->>U: 201 status PENDING
  U->>A: POST /auth/verify-otp with code and password
  A->>R: verify (password check before transaction)
  R->>DB: BEGIN, identifier lock, latest challenge FOR UPDATE
  R->>DB: consume challenge, UPDATE user ACTIVE, audit, COMMIT
  A-->>U: 200, or 400 INVALID_OTP after the attempt count commits
```

### 11.3 Login and lockout

`LoginService#login` (80-137). Status: IMPLEMENTED.

1. Canonicalise the email. A password longer than the maximum is replaced by `""`.
2. **Unknown account:** run a dummy verify, then increment the counter keyed by the identifier hash.
3. **Locked account:** run a dummy verify, audit `LOCKED`, return `401`.
4. **Wrong password, or account not `ACTIVE`:** `credentials.recordFailure`. At `app.auth.lockout.max-failed-attempts` it sets `locked_until = now + app.auth.lockout.duration`, audits `LOGIN_LOCKOUT`, and emails the owner of an `ACTIVE` account.
5. **Success,** in one transaction:
   1. `resetFailures(id, passwordHash)`. If a concurrent lock or password change happened, return `401`.
   2. `SessionService#open` creates the session and a refresh token. The token is 32 random bytes; only its HMAC is stored, with the TTL from `app.auth.token.refresh-ttl`.
   3. Audit `LOGIN`.
6. **After commit,** issue the RS256 access token with `kid`, roles and `sid`. Return `200 {accessToken, expiresIn}` and set the refresh cookie.

Every failure returns the identical `401`.

### 11.4 Refresh rotation and reuse detection

`SessionService#refresh` / `#rotate` (142-255). Status: IMPLEMENTED.

1. `POST /auth/refresh` passes through the CSRF filter. Without `X-Requested-With` and an allowed `Origin` it gets `403`. A missing cookie is `401`.
2. In the transaction, look up the session id from the token hash, then lock the session row, then the token row.
3. Refuse, in this order. Each refusal is audited and returns `401` after commit:
   - unknown token;
   - revoked token;
   - **already-used token: reuse.** The session (`TOKEN_REUSE`) and all its tokens are revoked;
   - expired token;
   - revoked session;
   - idle session (revoked with `IDLE_TIMEOUT`);
   - user not `ACTIVE`.
4. On success:
   - `markUsed` the old token;
   - touch the session;
   - issue a new token with expiry = min(now + `refresh-ttl`, the old token's expiry), so the family has an absolute cap;
   - audit `TOKEN_REFRESH`.
5. There is no grace period. If the same token is sent twice concurrently, the second request counts as reuse.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as SessionService
  participant DB as PostgreSQL
  C->>S: POST /auth/refresh with cookie and X-Requested-With
  S->>DB: BEGIN, find session id by token hash
  S->>DB: SELECT session FOR UPDATE, SELECT token FOR UPDATE
  alt token already used
    S->>DB: revoke session TOKEN_REUSE, revoke all tokens, audit
    S-->>C: 401 after commit
  else valid
    S->>DB: mark used, touch session, INSERT new token hash, audit
    S-->>C: 200 new access token, rotated cookie
  end
```

### 11.5 Logout

`POST /auth/logout` needs the bearer token and the CSRF headers. In one transaction it revokes the session (`LOGOUT`) and all its tokens and writes an audit row. It returns `204` and clears the cookie. Status: IMPLEMENTED.

### 11.6 Password change and reset

`PasswordService`. Status: IMPLEMENTED.

**Change** (`POST /auth/change-password`):
1. Verify the current password. A wrong one returns `401` and does **not** count toward the lockout.
2. Check the policy and the history (`history-depth`), then hash the new password.
3. In one transaction:
   - cancel any live `PASSWORD_RESET` OTP;
   - invalidate unused reset tokens;
   - `replace`: a conditional update of the password, then write the history, prune it, delete the unknown-identifier counter, and `revokeAllForUser(PASSWORD_CHANGE)`.
4. A concurrent change returns `401`. Success returns `200` and clears the cookie.

**Forgot** (`POST /auth/forgot-password`): always returns `202`. Only an `ACTIVE` account receives a code.

**Verify reset code:** `otps.check(PASSWORD_RESET)`. For an `ACTIVE` account it returns a reset token valid for `app.auth.token.reset-ttl`.

**Reset** (`POST /auth/reset-password`):
1. No usable token → `400 INVALID_RESET_TOKEN`.
2. A policy failure → `400`, and the token stays usable.
3. Otherwise, in one transaction: `consume` the token and `replace(PASSWORD_RESET)`, which revokes every session.

## 12. Email outbox dispatch

`OutboxDispatcher#dispatchDue` (122-243) runs every `app.notification.outbox.poll-interval`. Delivery is at least once. Status: IMPLEMENTED.

1. **Expire stale claims.** `failExpiredLastClaims` marks a `PENDING` row as `FAILED` (`LeaseExpired`) when its attempts are at the cap and its lease has ended.
2. **Process up to `batch-size` rows.** For each row:

   | Phase | Transaction | What happens |
   | --- | --- | --- |
   | Claim | short | `attempts = attempts + 1` and `next_attempt_at = now + lease` on the oldest due row, using `FOR UPDATE SKIP LOCKED` |
   | Deliver | none | Unknown kind or unreadable values: the row is failed. `RecipientAddresses#lookup(userId, address-lookup-timeout)`: a recipient who is not `ACTIVE` → `FAILED` at once; no address found → retry. Otherwise render `OutboxTemplates` in `app.business-zone` and send by SMTP |
   | Record | short, fenced by `attempts = claim` | `SENT`; or `FAILED` at `max-attempts`; or retry at `now + backoff[claim]`. A result from an older claim is ignored |

3. **Startup check** (`OutboxLeaseCheck`). The lease must be longer than the SMTP timeouts plus `address-lookup-timeout` plus `lease-safety-margin`.

### 12.1 Outbox retention purge

`OutboxPurgeSchedule` calls `OutboxPurgeService#purgeExpired` (`OutboxPurgeService.java:36-53`). Status: IMPLEMENTED (MVP-ADR-27, PR 9).

**Schedule.** Runs only if `app.notification.outbox.retention.enabled`; initial and fixed delay are `app.notification.outbox.retention.interval` (1 h).

**Startup checks.**
- `retention.period` (30 d) is whole seconds and at least `OutboxRetentionProperties.MINIMUM_PERIOD`, the floor of the V13 trigger; a lower value needs a migration.
- `interval` is positive and `batch-size` (500) at least 1.
- `app.transfer.review.duration` is shorter than the retention period, so a `TRANSFER_REVIEW_EXPIRING` row outlives its review and the reminder's de-duplication still holds (`ReviewReminderRetentionCheck`).

**Steps.**
1. `DELETE FROM notification.notifications WHERE event_id IN (SELECT event_id … WHERE status IN ('SENT','FAILED') AND updated_at < now() - :period ORDER BY updated_at, event_id LIMIT :batch FOR UPDATE SKIP LOCKED)` (`NotificationRepository.java:229-244`).
2. Repeat while a batch deletes exactly `batch-size` rows.
3. Log the total at INFO (table and count only). Any `RuntimeException` is logged with the table and exception class at WARN; the next run retries.

**Transaction boundary.** The service is not `@Transactional`, so each `DELETE` is its own short transaction (INFERRED; MVP-ADR-27 states "one short transaction per batch"), bounded by the connection `statement_timeout` (§0.2).

**Database guard.** The V13 `BEFORE DELETE` row trigger refuses deleting any row that is not `SENT`/`FAILED` with `updated_at` more than 720 hours before `now()` (`restrict_violation`; one protected row fails the statement), and a `BEFORE TRUNCATE` trigger refuses truncation (`V13:27-59`). Purge and trigger both use the database's `now()`.

**Concurrency.** `PENDING` rows are never selected; V9's guard freezes a row once final, so `updated_at` is the time it became final (MVP-ADR-27 R-Q2). `SKIP LOCKED` lets two instances purge at once. **Audit:** none (owner, R-Q3).

```mermaid
flowchart TD
  S["purgeExpired"] --> D["DELETE up to batch-size final rows older than period, SKIP LOCKED"]
  D --> T{"V13 trigger: every row final for more than 720 hours?"}
  T -- no --> F["restrict_violation, statement fails, WARN with exception class"]
  T -- yes --> C{"deleted equals batch-size?"}
  C -- yes --> D
  C -- no --> L["INFO with total count"]
```

## 13. Scheduled jobs

All jobs use fixed delays on a shared scheduler (`app.scheduling.pool-size`). Status: IMPLEMENTED.

| Job | Class → service | Keys | Work | Safe with multiple instances because |
| --- | --- | --- | --- | --- |
| Reconciliation | `ReconciliationSchedule` → `ReconciliationService#reconcile` | `app.reconciliation.*` | §7 | it only reads |
| Email outbox | `OutboxSchedule` → `OutboxDispatcher#dispatchDue` | `app.notification.outbox.*` | §12 | `SKIP LOCKED` plus fencing |
| Transfer expiry | `TransferExpirySchedule` → `TransferExpiryService#expireDue` | `app.transfer.expiry.*` | §6.3 | `SKIP LOCKED`, the V4 guard, the unique review row |
| Review reminder | `TransferReviewReminderSchedule` → `TransferReviewReminderService#remindDue` | `app.transfer.review-reminder.*` | §6.4 | deterministic event ids |
| Transfer idempotency purge | `TransferIdempotencyPurgeSchedule` | `app.transfer.idempotency.purge.*` | deletes expired rows in batches | `SKIP LOCKED` |
| Wallet idempotency purge | `IdempotencyPurgeSchedule` | `app.wallet.idempotency.purge.*` | same | `SKIP LOCKED` |
| Lookup purge | `LookupPurgeSchedule` → `LookupPurgeService#purgeExpired` | `app.wallet.lookup.purge.*`; retention = `app.wallet.lookup.window` | deletes old attempts | no row locks needed |
| Auth purge | `AuthPurgeSchedule` → `AuthPurgeService#purgeExpired` | `app.auth.purge.*` | one statement per table ([02 §16](02-database-schema-design.md#16-data-lifecycle-retention-and-purge-jobs)) | each step fails on its own |
| Outbox retention purge (PR 9) | `OutboxPurgeSchedule` → `OutboxPurgeService#purgeExpired` | `app.notification.outbox.retention.*` (`enabled`, `period`, `interval`, `batch-size`) | §12.1: deletes `SENT`/`FAILED` rows final for longer than `period`, in batches | `FOR UPDATE SKIP LOCKED`; V13 trigger floor |
| Customer search attempt purge (PR 12) | `CustomerSearchPurgeSchedule` → `CustomerSearchPurgeService#purgeExpired` | `app.admin.customer-search.purge.*` (`enabled`, `interval`, `batch-size`); retention = `app.admin.customer-search.window` | §17.4: deletes attempts older than the window, in batches | no row-lock clause (V15 revokes `UPDATE`); a concurrent run at most waits for rows already deleted (INFERRED) |

## 14. State machines

### 14.1 User status

Defined by the enum `auth/domain/UserStatus.java:4-9` and the SQL constraint `V7:54-55` (`ck_users_status`). The delete trigger is at `V7:70-85`.

```mermaid
stateDiagram-v2
  [*] --> PENDING_VERIFICATION : register
  PENDING_VERIFICATION --> PENDING_VERIFICATION : re-register replaces pending
  PENDING_VERIFICATION --> ACTIVE : verify-otp activatePending
  PENDING_VERIFICATION --> [*] : auth purge after pending-account-ttl
  ACTIVE --> FROZEN : no code path (GAP)
  ACTIVE --> SUSPENDED : no code path (GAP)
```

The initial status of bootstrapped staff accounts is INFERRED to be ACTIVE; it was not verified ([07](07-traceability-and-open-questions.md#unresolved-decisions)).

### 14.2 KYC application

Defined by the enum `user/domain/KycStatus.java:4-8`, the SQL constraint `V8:155-156`, and the guard `V8:228-283`. At most one application per customer is active (`V8:179-180`).

```mermaid
stateDiagram-v2
  [*] --> DRAFT : create
  DRAFT --> DRAFT : edit
  DRAFT --> PENDING_REVIEW : submit (DOB and country copied)
  PENDING_REVIEW --> APPROVED : approve (legal name copied, wallet opened)
  PENDING_REVIEW --> REJECTED : reject with reason
  APPROVED --> [*]
  REJECTED --> [*] : final, customer may create a new DRAFT
```

### 14.3 Wallet and its ledger account

Defined by the enum `wallet/domain/WalletStatus.java:4-8`, the SQL constraint `V3:27`, and the guard `V3:51-76`. The ledger account mirrors the wallet status (`V2:24`, guard `V2:256-271`).

```mermaid
stateDiagram-v2
  [*] --> ACTIVE : KYC approval openForApprovedKyc
  ACTIVE --> FROZEN : freezeOwn or ADMIN freezeByStaff
  FROZEN --> ACTIVE : ADMIN unfreezeByStaff
  ACTIVE --> CLOSED : unreachable in MVP
  FROZEN --> CLOSED : unreachable in MVP
  CLOSED --> [*]
```

### 14.4 Transfer

Defined by the enum `transfer/domain/TransferStatus.java:7-16`, the SQL constraints `V4:41-61`, the guard `V4:106-156`, and the category constraints `V11:36-37`.

```mermaid
stateDiagram-v2
  [*] --> COMPLETED : ALLOW or MONITOR, ledger POSTED
  [*] --> PENDING_REVIEW : MANUAL_REVIEW, hold
  [*] --> BLOCKED : BLOCK, no balance change
  PENDING_REVIEW --> COMPLETED : staff approve before deadline, capture and post
  PENDING_REVIEW --> REJECTED : staff reject REVIEW_DECLINED, or approve finds wallet unavailable WALLET_UNAVAILABLE
  PENDING_REVIEW --> CANCELLED : sender cancel before deadline
  PENDING_REVIEW --> EXPIRED : job or any late action at or after review_expires_at
  COMPLETED --> [*]
  BLOCKED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
  EXPIRED --> [*]
```

### 14.5 Risk review and investigation

**Sources.**
- Risk decision: the enum `RiskDecision` (`ALLOW`, `MONITOR`, `MANUAL_REVIEW`, `BLOCK`), the SQL constraint `V5:33-34`, and append-only triggers. The decision logic is the flowchart in §5.
- Review rows: `ReviewAction` and `DecisionSource`, the SQL constraint `V5:85-86`, and `V11:56-109`, which restricts review rows to the seven cases in `ck_risk_reviews_outcome`.
- Investigations: `V5:149-224`. The close path is `InvestigationService#close` (§15). The update guard makes `CLOSED` final, keeps `id`, `assessment_id` and `opened_at` immutable and stamps `closed_at = statement_timestamp()` (`V5:198-224`); `ck_investigations_closed` and `ck_investigations_closed_by_outcome` require `closed_at`, `closed_by` and `outcome` exactly when `CLOSED` (`V5:165-169`). `DELETE` and `TRUNCATE` are revoked (`V5:173`).

```mermaid
stateDiagram-v2
  state "Held transfer review" as R {
    [*] --> AwaitingReview
    AwaitingReview --> APPROVE_STAFF : case 1
    AwaitingReview --> REJECT_STAFF : case 2
    AwaitingReview --> REJECT_SYSTEM : case 3 wallet unavailable
    AwaitingReview --> CANCEL_CUSTOMER : case 4
    AwaitingReview --> EXPIRE_SYSTEM : cases 5, 6, 7 REVIEW_DEADLINE_PASSED
  }
  state "Investigation" as I {
    [*] --> OPEN : BLOCK assessment
    OPEN --> CLOSED : compliance officer close with outcome
    CLOSED --> CLOSED : second close refused 409 INVALID_INVESTIGATION_STATE
    CLOSED --> [*]
  }
```

### 14.6 Notification outbox row

Defined by the SQL constraint `V9:44` and the guard `V9:83-109`. The allowed kinds are listed in `V11:17-25`. Deletion is limited by the V13 triggers (`V13:27-59`, §12.1).

```mermaid
stateDiagram-v2
  [*] --> PENDING : enqueue in business transaction
  PENDING --> PENDING : claim attempts plus 1 and lease, or retry after backoff
  PENDING --> SENT : SMTP accepted
  PENDING --> FAILED : max-attempts reached, RecipientNotActive, or LeaseExpired
  SENT --> [*] : purged once final for longer than retention.period
  FAILED --> [*] : purged once final for longer than retention.period
```

### 14.7 Session, refresh token and OTP challenge

Defined by `V7:174-186` (sessions), `V7:198-212` (refresh tokens) and `V7:225-254` (OTP challenges).

```mermaid
stateDiagram-v2
  state "Session" as S {
    [*] --> Active : login
    Active --> Revoked : LOGOUT, PASSWORD_CHANGE, PASSWORD_RESET, TOKEN_REUSE or IDLE_TIMEOUT
    Active --> Purged : ended and idle past timeout
    Revoked --> Purged : auth purge
  }
  state "Refresh token" as T {
    [*] --> Issued : login or rotation
    Issued --> Used : rotation
    Used --> FamilyRevoked : presented again (reuse)
    Issued --> Revoked : logout or session revoked
    Issued --> Expired : past expires_at
    Expired --> [*] : auth purge
  }
  state "OTP challenge" as O {
    [*] --> Live : issue
    Live --> Consumed : right code
    Live --> Cancelled : resend, re-register or password change
    Live --> UsedUp : max-attempts wrong
    Live --> TimedOut : past expires_at, still live in the index
  }
```

### 14.8 Idempotency record

Defined by `V3:215-229`, `V4:161-172`, `V10` and `V11:115-127`.

```mermaid
stateDiagram-v2
  [*] --> Claimed : insert in money transaction, no outcome
  Claimed --> CompletedSuccess : store 2xx body, commit
  Claimed --> [*] : rollback (other failure)
  [*] --> StoredRejection : rejection transaction
  CompletedSuccess --> Replaced : expired, new request under lock
  StoredRejection --> Replaced : expired, new request under lock
  CompletedSuccess --> [*] : purge after ttl
  StoredRejection --> [*] : purge after ttl
```

## 15. Investigations: list, detail and close

Endpoints `GET /api/v1/admin/investigations`, `GET …/{investigationId}`, `POST …/{investigationId}/close`: `InvestigationController` → `admin.application.InvestigationReviewService` → `risk.application.InvestigationService`. Role `COMPLIANCE_OFFICER` by the route rule and `@PreAuthorize`. Status: IMPLEMENTED (MVP-ADR-24 Q13, PR 10).

### 15.1 List and detail

- **List** (`InvestigationService#list`, `InvestigationService.java:82-101`), one `@Transactional(readOnly = true, isolation = REPEATABLE_READ)`:
  1. Validate: `status` is `OPEN` or `CLOSED` if given, `page >= 0`, `size` 1–100; else `400` naming the parameter.
  2. Count, then read the page ordered by `opened_at DESC, id` with `LIMIT/OFFSET`, in the same snapshot, so `totalElements` matches the items.
- **Detail** (`InvestigationReviewService#get`):
  1. `InvestigationService#get` (read-only `REPEATABLE READ`): the investigation joined with its assessment, plus the rule hits; a missing id is the generic `404`.
  2. Then, outside that transaction, `TransferReferences#find` (id, reference and status, or `null` for an orphan assessment) and `CustomerLegalNames#of` (the sender's legal name).
  - These reads are not one snapshot: a close that commits between them can make one response slightly behind; the next read is current (`InvestigationReviewService.java:22-27`). DOCUMENTED, accepted.
- List and detail reads write no audit row.

### 15.2 Close

**Input:** `{outcome}`, staff-only text; no Bean Validation on the body and no `Idempotency-Key`.

**Steps** (`InvestigationService#close`, `InvestigationService.java:144-156`; one `@Transactional` with the PostgreSQL default `READ COMMITTED`, INFERRED because the isolation is not pinned):

| # | Step | Outcome |
| --- | --- | --- |
| 1 | `TextRules#requireReason("outcome", …, 500)`: not null; NFC and stripped; not blank; no control or format characters; at most 500 code points; a letter or digit | `400 VALIDATION_ERROR` naming `outcome`, checked before any database access, so an invalid outcome on a closed or missing investigation is still `400` |
| 2 | `UPDATE risk.investigations SET status='CLOSED', closed_by=:officer, outcome=:outcome WHERE id=:id AND status='OPEN'`; the V5 guard stamps `closed_at` | 1 row: continue |
| 3 | 0 rows: `SELECT EXISTS(…)` | exists: `409 INVALID_INVESTIGATION_STATE`; missing: generic `404` |
| 4 | Audit `INVESTIGATION_CLOSE`, STAFF, resource `INVESTIGATION`, `oldValue {status: OPEN}`, `newValue {status: CLOSED}`, never the outcome text (`RiskAudit.java:36-44`) | same transaction |
| 5 | Commit; `InvestigationReviewService#close` reads the detail as committed (§15.1) | `200` with the detail |

**Failure.** A refused close (`400`, `404`, `409`) writes nothing and no audit row (MVP-ADR-24 I-Q6). A lock or statement timeout (connection defaults, §0.2) becomes `500 SYSTEM_ERROR` with a rollback (INFERRED). No outbox row, no email.

**Concurrency.** Two concurrent closes serialise on the row lock of the `UPDATE`; under `READ COMMITTED` the second re-evaluates `status = 'OPEN'` after the first commits, changes 0 rows and gets `409`. Exactly one succeeds (`InvestigationFlowIT#ofTwoConcurrentClosesExactlyOneSucceeds`). No money lock; the transfer is not touched.

```mermaid
sequenceDiagram
  participant O as Officer
  participant C as InvestigationController
  participant A as InvestigationReviewService
  participant S as InvestigationService
  participant DB as PostgreSQL
  O->>C: POST /admin/investigations/id/close with outcome
  C->>A: close(officer, id, outcome, ip)
  A->>S: close
  S->>S: TextRules.requireReason (400 on failure, nothing read)
  S->>DB: BEGIN
  S->>DB: UPDATE investigation SET CLOSED WHERE status OPEN
  alt one row updated
    S->>DB: INSERT audit INVESTIGATION_CLOSE, COMMIT
    A->>S: get(id) read-only REPEATABLE READ
    A->>DB: transfer reference, sender legal name
    C-->>O: 200 detail as committed
  else no row updated
    S->>DB: SELECT EXISTS investigation
    S->>DB: ROLLBACK
    C-->>O: 409 if it exists, else identical 404
  end
```

## 16. Staff audit-log read

`GET /api/v1/admin/audit-logs`: `AuditLogController#list` → `AuditLogReadService#search` (`AuditLogReadService.java:109-140`). Roles `ADMIN` and `COMPLIANCE_OFFICER`. Status: IMPLEMENTED (MVP-ADR-28, PR 11).

**Category** (controller, before the service; `AuditLogController.java:117-131`): `ROLE_ADMIN` only → `AuditCategory.ADMIN`; `ROLE_COMPLIANCE_OFFICER` only → `AuditCategory.COMPLIANCE_OFFICER`; both or neither → `AccessDeniedException`, so `403 FORBIDDEN` with the throttled `ACCESS_DENIED` audit. The action lists are fixed in `AuditCategory.java`.

**Validation order** (each failure `400 VALIDATION_ERROR` naming the field; nothing read or written):

| Order | Check |
| --- | --- |
| 1 | `from` present |
| 2 | `from` is `ISO_OFFSET_DATE_TIME`, year 1–9999 |
| 3 | `to` the same; absent → the application clock's now |
| 4 | `from` not after `to` |
| 5 | `to − from` ≤ 31 × 24 h |
| 6 | `action`, if given, in the caller's category |
| 7 | `resource` matches `[A-Z_]{1,60}` |
| 8 | `resourceId`, then `actorId`, canonical UUIDs |
| 9 | `result` in `SUCCESS`, `FAILURE`, `DENIED` |
| 10 | `page >= 0`, then `size` 1–100 |

**Transaction** (`@Transactional(isolation = REPEATABLE_READ)`, read-write because it writes the audit row):
1. `AuditLogRepository#count`: `action IN (:categoryActions) AND occurred_at >= :from AND occurred_at < :to`, plus each given filter; all values bound parameters.
2. Offset at or past the total: skip the page query (still audited). Otherwise `#search`, `ORDER BY occurred_at DESC, id DESC LIMIT/OFFSET`, the nine read columns only; never `client_ip`, `device`, `old_value`, `new_value`.
3. Map: `resourceId` shown only if it is a UUID, or an email kind on `EMAIL` rows; otherwise `null`.
4. Audit `AUDIT_LOG_READ` (STAFF, resource `AUDIT_LOG`, SUCCESS) with every filter key in `newValue` (absent ones `null`), written after the queries in the same snapshot, so a read never lists itself.
5. Commit; `200` with the page.

**Consistency.** Count and page share one snapshot. Between requests, newly committed rows can shift offset pages (documented open item, doc 08a). No locks; statements bounded by the connection defaults. `AUDIT_LOG_READ` is in the ADMIN category only (INFERRED from `AuditCategory`, matching MVP-ADR-28).

```mermaid
flowchart TD
  Q["GET /admin/audit-logs"] --> R{"exactly one staff role?"}
  R -- no --> F403["403 FORBIDDEN, throttled ACCESS_DENIED audit"]
  R -- yes --> V{"filters, range, page and size valid?"}
  V -- no --> B400["400 VALIDATION_ERROR naming the field, nothing written"]
  V -- yes --> T["BEGIN REPEATABLE READ"]
  T --> CNT["count within category and range"]
  CNT --> P{"offset at or past total?"}
  P -- yes --> E["empty items"]
  P -- no --> PG["page query, nine columns, newest first"]
  E --> AU["INSERT AUDIT_LOG_READ with every filter"]
  PG --> AU
  AU --> CM["COMMIT, 200 page"]
```

## 17. ADMIN customer search and status read

`CustomerSearchController` → `CustomerSearchService`. Role `ADMIN`: the route rule admits only ADMIN to `/api/v1/admin/customers/**` before any body is read, and `@PreAuthorize` is the second layer. Status: IMPLEMENTED (MVP-ADR-29, PR 12).

### 17.1 Search: `POST /api/v1/admin/customers/search`

**Input.** `{email, walletNumber}`, both nullable, no Bean Validation, so the service validates **after** counting. No `Idempotency-Key`. `toString()` omits both terms. Before the service: the body limit (§0.4), the in-memory `user` limiter (INFERRED), JSON binding (a malformed body is `400` and **not** counted, INFERRED).

**Configuration** (`CustomerSearchProperties`, checked at startup): `app.admin.customer-search.limit` (10), `window` (1 min, whole seconds), `purge.{enabled, interval, batch-size}`.

**Steps** (one `TransactionTemplate` transaction, default `READ COMMITTED`, INFERRED):

| # | Step | Detail and outcome |
| --- | --- | --- |
| 1 | D14 | `timeouts.apply()` first; bounds the advisory-lock wait |
| 2 | Advisory lock | `pg_advisory_xact_lock(hashtextextended('admin.customer-search:' + adminId, 0))` in its own statement; serialises one admin's searches until commit |
| 3 | Window count | attempts with `attempted_at > statement_timestamp() − window`, and `wait = ceil(min(attempted_at) + window − statement_timestamp())` s; times read after the lock wait (MVP-ADR-20 Y1) |
| 4 | Limit | `count >= limit`: WARN without the admin id; `Limited(wait)`; **nothing inserted or audited** |
| 5 | Record attempt | `INSERT … (admin_id)`; the V15 trigger stamps `attempted_at`. Every request reaching this step counts, a `400` included (B-Q5) |
| 6 | Classify | null or blank = absent; both → `BOTH`, neither → `NONE`, else `EMAIL` (stripped) or `WALLET_NUMBER` (as given) |
| 7 | Validate | `NONE`/`BOTH`: "exactly one"; `EMAIL`: `@Email @Size(254)`, no Cc/Cs (the registration rules); `WALLET_NUMBER`: 11 ASCII digits. Failure: audit `CUSTOMER_SEARCH` FAILURE `{by, outcome: INVALID}`, then `Invalid` |
| 8 | Resolve | `EMAIL`: `AccountDirectory#findByEmail` (canonical form). `WALLET_NUMBER`: `WalletDirectory#findByNumber` (wrong check digit → empty **without a wallet query**; any wallet status found), then the account by `customerId` |
| 9 | Summary | not a customer, `PENDING_VERIFICATION` or no contact → empty; else masked email, masked legal name (null before KYC approval), account status, KYC status and wallet `{maskedWalletNumber, status, tier, createdAt}` or `null` |
| 10 | Audit | `CUSTOMER_SEARCH`, STAFF, resource `CUSTOMER`: `SUCCESS` with the customer id and `{by, outcome: FOUND}`, or `FAILURE` `{by, outcome: NOT_FOUND}`; never the term |
| 11 | Commit | the outcome becomes a response or exception **only after commit**, so the attempt and its audit row persist whatever the answer |

| Outcome | HTTP | Counted | Audited |
| --- | --- | --- | --- |
| `Found` | `200` summary | yes | `SUCCESS FOUND` |
| `NotFound` (unknown, wrong check digit, staff, pending verification, no contact) | identical `404 NOT_FOUND` | yes | `FAILURE NOT_FOUND` |
| `Invalid` | `400 VALIDATION_ERROR` naming the field | yes | `FAILURE INVALID` |
| `Limited` | `429 RATE_LIMITED` with `Retry-After` | no | no |

**Concurrency.** The per-admin advisory lock makes count and insert one step, so concurrent searches by one admin never exceed the limit (`CustomerSearchIT#concurrentSearchesByOneAdminNeverExceedTheLimit`); different admins do not block each other; no money or row lock. **Logging:** no search term is logged (`CustomerSearchIT#noLogLineHoldsASearchTerm`).

```mermaid
sequenceDiagram
  participant A as Admin
  participant C as CustomerSearchController
  participant S as CustomerSearchService
  participant DB as PostgreSQL
  A->>C: POST /admin/customers/search with email or walletNumber
  C->>S: search(admin, email, walletNumber, ip)
  S->>DB: BEGIN, set_config timeouts
  S->>DB: pg_advisory_xact_lock(admin key)
  S->>DB: count attempts in window and Retry-After
  alt count at or above limit
    S->>DB: COMMIT, nothing recorded
    C-->>A: 429 RATE_LIMITED with Retry-After
  else under the limit
    S->>DB: INSERT attempt
    alt invalid input
      S->>DB: INSERT audit CUSTOMER_SEARCH FAILURE INVALID, COMMIT
      C-->>A: 400 VALIDATION_ERROR naming the field
    else valid input
      S->>DB: find account by email, or wallet by number then account
      S->>DB: masked summary reads
      S->>DB: INSERT audit CUSTOMER_SEARCH FOUND or NOT_FOUND, COMMIT
      C-->>A: 200 summary, or identical 404
    end
  end
```

### 17.2 Status read: `GET /api/v1/admin/customers/{customerId}/wallet`

`CustomerSearchService#walletRead` (`CustomerSearchService.java:139-152`), one transaction: the account and summary with the §17.1 step 9 rules; audit `CUSTOMER_WALLET_READ` (`by = CUSTOMER_ID`, `FOUND` or `NOT_FOUND`); commit; `200` or the identical `404`. **Not** counted, no advisory lock and no `SET LOCAL` (connection defaults apply). Used to read the status again after a freeze or unfreeze (§9).

### 17.3 Visibility rules

| Account | Search result |
| --- | --- |
| Customer, `ACTIVE` | found |
| Customer, `FROZEN` or `SUSPENDED` (no writer in the MVP, §14.1) | found, with the real status |
| Customer, `PENDING_VERIFICATION` | identical `404` |
| Staff account | identical `404` |
| Wallet `FROZEN` or `CLOSED`, searched by number | found, with the wallet's real status |

### 17.4 Attempt purge

`CustomerSearchPurgeService#purgeExpired`: retention = the window; repeated `DELETE … WHERE id IN (SELECT id … WHERE attempted_at < statement_timestamp() − retention ORDER BY attempted_at LIMIT :batch)` while a batch is full; no `FOR UPDATE` (V15 revokes `UPDATE`; nothing else locks an attempt); a failure is logged by exception class only; no audit row (the `CUSTOMER_SEARCH` rows are the lasting record).

## Recommendations

- **PROPOSED R-D1.** Pin the isolation of `CustomerSearchService`'s `TransactionTemplate` and of `InvestigationService#close` to `READ_COMMITTED`, as `KycReviewService#approve` does; the close's concurrency argument and the search's count-then-insert rely on that default.
- **PROPOSED R-D2.** Measure `AuditLogRepository#count` over a full 31-day range at production-like volume against `app.database.statement-timeout`; a timeout is a `500` for the staff screen.
- **PROPOSED R-D3.** Complete the `application.yaml:104-105` comment so it lists every `SET LOCAL` user: also the staff review decision, the review reminder, reconciliation and the customer search.

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):

| Kind | Items |
| --- | --- |
| Discrepancies | The `WalletRepository` Javadoc says the database sets `version`. Lookup and transfer resolution treat a frozen caller differently (intentional). MVP-ADR-29 "Audit" describes `BOTH`/`NONE` as the `by` of a counted `400`, but the code also writes `EMAIL`/`WALLET_NUMBER` with `INVALID` for a malformed value. The `application.yaml:104-105` comment lists fewer `SET LOCAL` users than the code. Resolved in PR 13: the MVP-ADR-24 "Expiry" bullet now covers a late customer cancel |
| Gaps | No writer for user `FROZEN`/`SUSPENDED`. A `CLOSED` wallet gives `500`. Accepted residuals: frequency-window skew, review-window start, offset page shift in the audit read (doc 08a), an investigation detail that can lag a concurrent close. Resolved since 0.1: investigation close (§15) |
| Open questions | Ordering of reminder officers. Initial status of staff bootstrap accounts. The V10 checks were not re-read. Audit-read `count` cost against the statement timeout at scale. Whether `READ COMMITTED` is intended for the customer search and the investigation close (R-D1). Resolved since 0.1: timeouts on KYC, auth and outbox transactions (connection defaults, §0.2) |
