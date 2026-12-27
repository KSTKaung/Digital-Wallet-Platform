# 03 — API Interface Specification

| Field | Value |
| --- | --- |
| Document | 03 — API Interface Specification |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`); working tree includes the PR 13 documentation edits |
| Date | 2026-12-22 |
| Previous version | 0.1 at `27dca4b`, archived in [revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/03-api-interface-specification.md) |
| Changes in 0.2 | PR 8 `413 PAYLOAD_TOO_LARGE` (MVP-ADR-26); PR 10 investigations (3 operations); PR 11 audit-log read (1); PR 12 customer search and status read (2); path-rule table; refreshed evidence lines; corrected paging error messages, example wallet numbers and the transfer-review risk example |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

**Sources, in order of evidence:**
1. Controllers and DTO records under `backend/src/main/java/com/portfolio/wallet/**/web`, plus the services they call.
2. `SecurityConfig` and `application.yaml`.
3. `openapi/openapi.json`, then doc 06 and doc 02 (v1.2, PR 13 labels and corrections).

Status labels are explained in the [README](README.md#status-labels). Error-code semantics are in [05 §5.4](05-error-handling-and-security-constraints.md#54-error-code-catalogue). Processing logic is in [04](04-algorithmic-logic-and-control-flow.md).

## 1. API conventions

### 1.1 Base path, surfaces and transport

| Item | Value | Status / evidence |
| --- | --- | --- |
| Base path | `/api/v1` | IMPLEMENTED (every `@RequestMapping`) |
| Versioning | URI versioning; a breaking change would go under `/api/v2` | DOCUMENTED doc 02 §1.9 |
| Content type | Request and response bodies are `application/json`. A body in another media type gets `415 UNSUPPORTED_MEDIA_TYPE` (`Unsupported media type`) | IMPLEMENTED `GlobalExceptionHandler:119-122` |
| Public non-API paths | `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/v3/api-docs/**` (only in the `local` profile), `/error` (hidden from OpenAPI). `/internal/**` returns `404` before security | IMPLEMENTED `SecurityConfig:69-71`; `application.yaml:70-79` (actuator exposure), `386-390` (springdoc off by default); `InternalPathBlockingFilter:23-50` |
| Operations | 50 operations on 47 paths in 14 controllers (PR 15 added #23a and #23b, PR 17 #30a, PR 18 #46a), all in `openapi/openapi.json`; `/error` (`ApiErrorController`) is hidden | IMPLEMENTED (`openapi.json` operationIds at lines 1374–6069) |
| Request body size | At most `app.http.max-request-body` (`1MB`, which Spring reads as 1 MiB). A larger body gets `413 PAYLOAD_TOO_LARGE` (`Request body too large`) on every path, before security, rate limiting and MVC. A declared `Content-Length` over the limit is refused unread; a body of unknown length is read up to the limit plus 1 byte. The refusal is logged with the declared size only and is not audited. Exception: `/internal/**` gets its `404` first, because `InternalPathBlockingFilter` (order +1) runs before `RequestBodyLimitFilter` (order +2) | IMPLEMENTED `RequestBodyLimitFilter:52-124`; `application.yaml:95-99`; MVP-ADR-26. The `/internal/**` precedence is INFERRED from the `@Order` values |
| Unknown path or method | Unknown path: the generic `404` when signed in, `401` when anonymous. A path that exists only with another method gets `405 METHOD_NOT_ALLOWED` for a caller whose role passes the path rule, and `403` for any other signed-in role, so a wrong role never learns that the path exists | IMPLEMENTED `RoutedAuthorization:21-32, 48-80`; `GlobalExceptionHandler:141-149` |

### 1.2 Authentication and roles

| Item | Value | Status / evidence |
| --- | --- | --- |
| Header | `Authorization: Bearer <access-token>` | IMPLEMENTED |
| Token | JWT signed with RS256. The `kid` header must match. Claims: `sub` (user id), `roles` (bare names, mapped to `ROLE_*`), `sid` (session id), `iss` = `app.jwt.issuer` | IMPLEMENTED `JwtDecoderConfiguration:22-58` |
| Session check | Every authenticated request checks that its `sid` session is still active | IMPLEMENTED `SessionValidator` |
| Lifetimes | `app.auth.token.access-ttl` (15 m), `refresh-ttl` (7 d), `reset-ttl` (15 m); `app.auth.session.idle-timeout` (30 m) | IMPLEMENTED `application.yaml:371-376` |
| Stale bearer token | Ignored on the 7 public auth POSTs | IMPLEMENTED `SecurityConfig:318-323` |
| Roles | `CUSTOMER`, `ADMIN`, `COMPLIANCE_OFFICER`, one per account (MVP-ADR-12). Path rules: the table below and [05 §5.6.3](05-error-handling-and-security-constraints.md#563-path-authorisation-rules) | IMPLEMENTED |
| Wrong role | `403 FORBIDDEN`, audited (`ACCESS_DENIED`, capped) | IMPLEMENTED |
| 401 body | Always `UNAUTHORIZED` / `Authentication required` | IMPLEMENTED |

**Path rules.** The first rule that matches applies (`SecurityConfig:96-137, 243-268`). Rules 4–9 apply only to a request that maps to an endpoint (`RoutedAuthorization`). Every controller class repeats its rule with `@PreAuthorize`. Status: IMPLEMENTED.

| # | Paths | Allowed |
| --- | --- | --- |
| 1 | `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/v3/api-docs/**`, `/error` | everyone |
| 2 | `POST` to `register`, `login`, `refresh`, `verify-otp`, `resend-otp`, `forgot-password`, `reset-password` under `/api/v1/auth` | everyone |
| 3 | `/api/v1/auth/logout`, `/api/v1/auth/change-password` | any signed-in role |
| 4 | `/api/v1/admin/kyc/**`, `/api/v1/admin/transfer-reviews/**`, `/api/v1/admin/investigations/**` | `COMPLIANCE_OFFICER` |
| 5 | `/api/v1/admin/customers/**` (freeze, unfreeze, search, status read) | `ADMIN` |
| 6 | `/api/v1/admin/audit-logs/**` | `ADMIN` or `COMPLIANCE_OFFICER` |
| 7 | any other `/api/v1/admin/**` | nobody |
| 8 | `/api/v1/customers/**`, `/kyc/**`, `/wallet/**`, `/wallets/**`, `/transfers/**`, `/transactions/**` | `CUSTOMER` |
| 9 | any other `/api/v1/**` | `CUSTOMER` |
| 10 | anything else | any signed-in role |

### 1.3 Cookie endpoints

| Item | Value |
| --- | --- |
| Cookie | `refresh_token`, with `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` and `Max-Age` equal to the remaining session lifetime. Set by `login` and `refresh`; cleared by `logout` and `change-password` |
| In a response body | Never. `TokenResponse` holds only `accessToken` and `expiresIn` |
| CSRF guard | `POST /auth/refresh` and `POST /auth/logout` need a non-blank `X-Requested-With` **and** an `Origin` that is exactly in `app.cors.allowed-origins`. A missing `Origin` is refused. A refusal returns `403` and is audited `CSRF_REFUSED` |
| CORS | Registered for `/api/**` only. Origins from `APP_CORS_ALLOWED_ORIGINS`. Methods: GET, POST, PUT, DELETE, OPTIONS. Allowed headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `X-Correlation-Id`, `X-Requested-With`. Exposed headers: `X-Correlation-Id`, `Retry-After`. `allowCredentials=false`; preflight `maxAge` 3600 s |

Status: IMPLEMENTED (`AuthController:46-47, 234-250`; `CookieEndpointCsrfFilter:45-60`; `SecurityConfig:272-291`).

### 1.4 `Idempotency-Key`

| Item | Value | Status / evidence |
| --- | --- | --- |
| Where | Required only on `POST /wallet/deposits`, `POST /wallet/withdrawals` and `POST /transfers`. Not used by cancel, KYC, freeze or unfreeze, the review decisions, the customer search or the investigation close | IMPLEMENTED `WalletController:128, 159`; `TransferController:122`; `CustomerSearchController:27-29`; `InvestigationController:39-41` |
| Format | Canonical UUID v4, RFC 4122 variant, either case | IMPLEMENTED `IdempotencyKeyHeader:20-41` |
| Missing or invalid | `400 VALIDATION_ERROR`, message `Idempotency-Key: header is required` or `…: must be a UUID v4` | IMPLEMENTED |
| Validation order | A bad body is reported before a bad key | INFERRED (Spring argument resolution) |
| Scope | `(customer, operation, key)`; wallet and transfer use separate tables | IMPLEMENTED |
| Same key and same request hash | The stored outcome is replayed: a success with its original status and body, or a stored rejection with its code. `correlationId` and `timestamp` are current | IMPLEMENTED |
| Same key and different hash | `409 IDEMPOTENCY_KEY_REUSED` | IMPLEMENTED |
| Stored rejections | See [05 §5.5.4](05-error-handling-and-security-constraints.md#554-business-refusals-409--403--400). Nothing else is stored | IMPLEMENTED |
| Retention | 24 h (`app.*.idempotency.ttl`). After expiry the business row still binds the key ([04 §1](04-algorithmic-logic-and-control-flow.md#1-idempotency-engine)) | IMPLEMENTED |
| Request hash | SHA-256 of the canonical request, including the deposit `reference` and the transfer `description` | DOCUMENTED doc 02 §1.4; fields IMPLEMENTED |

### 1.5 `X-Correlation-Id`

An incoming value is accepted when it is 1–64 characters of `[A-Za-z0-9._-]`; anything else is replaced by a UUID. The id is always echoed in the response header, including on 401, 403 and `/error`. It also appears in the error body as `correlationId` and in the log MDC. Status: IMPLEMENTED ([05 §5.1.2](05-error-handling-and-security-constraints.md#512-correlation-id)).

### 1.6 Error body and generic mappings

The body is `{success:false, errorCode, message, correlationId, timestamp}` ([05 §5.1](05-error-handling-and-security-constraints.md#51-error-response-model)). Validation messages name the field (`field: message`, first field error only) and never the rejected value.

**Errors that apply to every operation.** They are listed here once and not repeated per endpoint:

| Error | Applies to |
| --- | --- |
| `429 RATE_LIMITED` (with `Retry-After`) and `500 SYSTEM_ERROR` | every operation |
| `413 PAYLOAD_TOO_LARGE` | every request whose body is over `app.http.max-request-body`, on any path (except `/internal/**`), before authentication. OpenAPI lists it only on operations that take a body |
| `401 UNAUTHORIZED` (`Authentication required`, identical on every path) | endpoints that need a bearer token |
| `403 FORBIDDEN` | endpoints guarded by a role |
| `400 VALIDATION_ERROR` (`Malformed request body`, or `field: message` for the first field error) and `415 UNSUPPORTED_MEDIA_TYPE` | endpoints that take a body |
| `400 VALIDATION_ERROR` (`<param>: invalid value`, `<param>: parameter is required`) | endpoints with query parameters |
| `400 VALIDATION_ERROR` (`<name>: invalid value`; the id is not a UUID) | endpoints with a UUID path id |
| identical `404 NOT_FOUND` (`Resource not found`) | endpoints with a UUID path id, when the id is unknown or belongs to another user |
| `405 METHOD_NOT_ALLOWED` | an existing path called with another method, for a caller whose role passes the path rule (§1.1) |

Status: IMPLEMENTED (`OpenApiDocumentation#customize:86-139`; `GlobalExceptionHandler:53-155`; `RequestBodyLimitFilter:116-124`).

### 1.7 Rate limits

| Scope | Limit (configuration key, default) | Store |
| --- | --- | --- |
| `/api/v1/auth/**` (all methods) | `app.rate-limit.auth-requests-per-minute-per-ip` (10/min per IP; IPv6 /64) | in memory |
| Every other authenticated path (not `/auth/**`, not health) | `app.rate-limit.other-requests-per-minute-per-user` (300/min) | in memory |
| Money POSTs (on top of the above) | `app.rate-limit.money-requests-per-minute-per-customer` (30/min) | in memory |
| Wallet lookup and transfer recipient resolution | `app.wallet.lookup.per-user` (10) and `per-ip` (30) per `window` (1 m), sliding | PostgreSQL |
| OTP resend | `app.auth.otp.resend-cooldown` (60 s), `max-resends-per-hour` (5); still returns `202` when limited | PostgreSQL |
| `POST /api/v1/admin/customers/search` (on top of the per-user limit) | `app.admin.customer-search.limit` (10) per `app.admin.customer-search.window` (1 m), sliding, per ADMIN, under a per-admin advisory lock. Every request that reaches the service counts, a `400` included. A malformed or missing body (refused by the framework) and a `429` are not counted. `GET /admin/customers/{customerId}/wallet` is not counted | PostgreSQL (`admin.customer_search_attempts`, V15) |

A `429` always carries `Retry-After` in whole seconds: from the filter, or from `GlobalExceptionHandler:53-60` for the PostgreSQL windows. Preflight `OPTIONS` requests are never limited. Every staff endpoint counts toward the per-user limit; none counts toward the money limit. The in-memory limiters are correct only for a single instance (MVP-ADR-06). The PostgreSQL windows (MVP-ADR-20, -23, -29) hold across instances. Status: IMPLEMENTED (`SecurityConfig:205-242`).

### 1.8 Pagination

- **Response shape:** `{ "items": [...], "page": { "page": int, "size": int, "totalElements": long, "totalPages": long } }`. `page` counts from 0 (`PageResponse:5-20`).
- **Parameters:** `page` (default 0, `@Min(0)`) and `size` (default 20, `@Min(1) @Max(100)`). A value out of range or not an integer gives `400 VALIDATION_ERROR` with `page: invalid value` or `size: invalid value`. The controller's constraints refuse it before any service runs (`GlobalExceptionHandler:103-117`; `AuditLogControllerWebTest:182-193` checks that the service is not called). The services' own messages, such as `size: must be between 1 and 100` (`InvestigationService:56-57`, `AuditLogReadService:69-70`), therefore cannot be reached over HTTP (INFERRED).
- **Sorting:** fixed for each endpoint. There is no sort parameter.

  | List | Order | Evidence |
  | --- | --- | --- |
  | `GET /transfers` | `created_at DESC, id DESC` | `TransferRepository:469` |
  | `GET /transactions` | entry `created_at DESC, id DESC` | `LedgerHistoryRepository:59` |
  | `GET /admin/kyc/applications` | `submitted_at, id` | `KycApplicationRepository:188` |
  | `GET /admin/transfer-reviews` | `review_expires_at, id` | `TransferRepository:392` |
  | `GET /admin/investigations` | `opened_at DESC, id` (id ascending) | `InvestigationRepository:100` |
  | `GET /admin/audit-logs` | `occurred_at DESC, id DESC` | `AuditLogRepository:88` |
- **Stability:** offset paging, so decisions taken while paging can shift items between pages.

Status: IMPLEMENTED.

### 1.9 Data formats

| Kind | Format | Status |
| --- | --- | --- |
| Ids | UUID strings | IMPLEMENTED |
| Timestamps | `Instant` as ISO-8601 UTC; fractional seconds may appear | IMPLEMENTED (type); format INFERRED (Jackson defaults) |
| Dates | `YYYY-MM-DD` | IMPLEMENTED |
| Money | `BigDecimal` sent as a JSON number. Responses always have scale 2 (`1500.00`). Requests: at most 2 non-zero decimals, so a non-zero third decimal is `400 INVALID_AMOUNT` and is never rounded. The value must fit `NUMERIC(19,2)` | IMPLEMENTED (MVP-ADR-21) |
| Currency | `THB` only; anything else is `400 CURRENCY_MISMATCH`, checked after the amount | IMPLEMENTED |
| Wallet number | 11 ASCII digits ending in a Luhn check digit. Masked as `*******` plus the last 4 digits | IMPLEMENTED (MVP-ADR-20) |
| Server references | `DEP-`, `WDR-` or `TRF-` followed by 32 upper-case hex digits | IMPLEMENTED |
| Masks | Email `c***@example.test`. Phone `***` plus the last 4 digits. Document reference `***` plus the last 4 characters (fully masked when shorter than 8). Name `First L.` | IMPLEMENTED `user.domain.Masking` |
| Unknown JSON fields | Ignored, except `fundingSource` on a deposit | IMPLEMENTED |
| Headers on every response | `Cache-Control: no-store`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` | IMPLEMENTED; `no-store` INFERRED from Spring defaults |

All examples below are synthetic. `12345678903` (the caller's wallet) and `98765432103` (a recipient) pass the Luhn check; their masks are `*******8903` and `*******2103`. The limit numbers and risk weights are the `application.yaml` defaults and are given for illustration only; configuration is the source of truth (MVP-ADR-18, -24).

## 2. API inventory

Idempotent column legend:
- **Key:** requires `Idempotency-Key`, with replay.
- **Safe:** read-only.
- **Repeat-safe:** repeating the call has no further effect.
- **No:** a repeat gets `409`, creates something new, or rotates state.

The error-codes column lists codes specific to the endpoint. The shared codes of §1.6 (401, 403 for the role, 413, 415, 429, 500, path-id 400) are not repeated.

| # | Method | Path | Controller#method (operationId) | Module | Roles | Idempotent | Success | Endpoint error codes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/api/v1/auth/register` | `AuthController#register` (`registerAccount`) | auth | public | No (identical response) | 201 | `VALIDATION_ERROR` |
| 2 | POST | `/api/v1/auth/verify-otp` | `AuthController#verifyOtp` (`verifyOtp`) | auth | public | No | 200 (empty, or `{resetToken}`) | `VALIDATION_ERROR`, `INVALID_OTP` |
| 3 | POST | `/api/v1/auth/resend-otp` | `AuthController#resendOtp` (`resendOtp`) | auth | public | No (always 202) | 202 | `VALIDATION_ERROR` |
| 4 | POST | `/api/v1/auth/forgot-password` | `AuthController#forgotPassword` (`requestPasswordReset`) | auth | public | No (always 202) | 202 | `VALIDATION_ERROR` |
| 5 | POST | `/api/v1/auth/reset-password` | `AuthController#resetPassword` (`resetPassword`) | auth | public | No (single-use token) | 200 | `VALIDATION_ERROR`, `INVALID_RESET_TOKEN` |
| 6 | POST | `/api/v1/auth/change-password` | `AuthController#changePassword` (`changePassword`) | auth | any signed-in | No | 200, cookie cleared | `VALIDATION_ERROR`, `UNAUTHORIZED` (also a wrong current password) |
| 7 | POST | `/api/v1/auth/login` | `AuthController#login` (`loginUser`) | auth | public | No | 200, cookie set | `VALIDATION_ERROR`, `UNAUTHORIZED` |
| 8 | POST | `/api/v1/auth/refresh` | `AuthController#refresh` (`refreshAccessToken`) | auth | public (cookie + CSRF) | No (rotates) | 200, cookie rotated | `UNAUTHORIZED`, `FORBIDDEN` (CSRF) |
| 9 | POST | `/api/v1/auth/logout` | `AuthController#logout` (`logoutUser`) | auth | any signed-in (+ CSRF) | No | 204, cookie cleared | `FORBIDDEN` (CSRF) |
| 10 | GET | `/api/v1/customers/me` | `CustomerController#profile` (`getCustomerProfile`) | user | CUSTOMER | Safe (creates an empty row on first call) | 200 | — |
| 11 | PUT | `/api/v1/customers/me` | `CustomerController#update` (`updateCustomerProfile`) | user | CUSTOMER | Repeat-safe | 200 | `VALIDATION_ERROR`, `INVALID_KYC_STATE` |
| 12 | POST | `/api/v1/kyc/applications` | `KycController#create` (`createKycApplication`) | user | CUSTOMER | No (`409 KYC_ALREADY_ACTIVE`) | 201 + `Location` | `VALIDATION_ERROR`, `KYC_ALREADY_ACTIVE` |
| 13 | PUT | `/api/v1/kyc/applications/{id}` | `KycController#edit` (`updateKycApplication`) | user | CUSTOMER (owner) | Repeat-safe while DRAFT | 200 | `VALIDATION_ERROR`, `NOT_FOUND`, `INVALID_KYC_STATE` |
| 14 | GET | `/api/v1/kyc/applications/{id}` | `KycController#get` (`getKycApplication`) | user | CUSTOMER (owner) | Safe | 200 | `NOT_FOUND` |
| 15 | POST | `/api/v1/kyc/applications/{id}/submit` | `KycController#submit` (`submitKycApplication`) | user | CUSTOMER (owner) | No | 200 | `VALIDATION_ERROR`, `NOT_FOUND`, `INVALID_KYC_STATE` |
| 16 | GET | `/api/v1/kyc/status` | `KycController#status` (`getKycStatus`) | user | CUSTOMER | Safe | 200 | — |
| 17 | GET | `/api/v1/wallet` | `WalletController#wallet` (`getWallet`) | wallet | CUSTOMER | Safe | 200 | `WALLET_NOT_FOUND` |
| 18 | GET | `/api/v1/wallet/balance` | `WalletController#balance` (`getWalletBalance`) | wallet | CUSTOMER | Safe | 200 | `WALLET_NOT_FOUND` |
| 19 | GET | `/api/v1/wallet/status` | `WalletController#status` (`getWalletStatus`) | wallet | CUSTOMER | Safe | 200 | `WALLET_NOT_FOUND` |
| 20 | GET | `/api/v1/wallet/limits` | `WalletController#limits` (`getWalletLimits`) | wallet | CUSTOMER | Safe | 200 | `WALLET_NOT_FOUND` |
| 21 | POST | `/api/v1/wallet/freeze` | `WalletController#freeze` (`freezeWallet`) | wallet | CUSTOMER | Repeat-safe | 200 | `WALLET_NOT_FOUND` |
| 22 | POST | `/api/v1/wallet/deposits` | `WalletController#deposit` (`createDeposit`) | wallet | CUSTOMER | Key | 201 | `VALIDATION_ERROR`, `INVALID_AMOUNT`, `CURRENCY_MISMATCH`, `KYC_REQUIRED`, `IDEMPOTENCY_KEY_REUSED`, `WALLET_FROZEN`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED` |
| 23 | POST | `/api/v1/wallet/withdrawals` | `WalletController#withdraw` (`createWithdrawal`) | wallet | CUSTOMER | Key | 201 | as #22, plus `INSUFFICIENT_BALANCE` |
| 23a | GET | `/api/v1/wallet/deposits/{id}` | `WalletController#depositDetail` (`getDeposit`) | wallet | CUSTOMER (owner) | Safe | 200 | `VALIDATION_ERROR` (path id), `NOT_FOUND` |
| 23b | GET | `/api/v1/wallet/withdrawals/{id}` | `WalletController#withdrawalDetail` (`getWithdrawal`) | wallet | CUSTOMER (owner) | Safe | 200 | `VALIDATION_ERROR` (path id), `NOT_FOUND` |
| 24 | GET | `/api/v1/wallets/lookup` | `WalletLookupController#lookup` (`lookupWallet`) | wallet | CUSTOMER | Safe (counted and audited) | 200 | `VALIDATION_ERROR`, `KYC_REQUIRED`, `WALLET_FROZEN`, `NOT_FOUND`, `RATE_LIMITED` (PostgreSQL window) |
| 25 | POST | `/api/v1/transfers` | `TransferController#create` (`createTransfer`) | transfer | CUSTOMER | Key | 201 | `VALIDATION_ERROR`, `INVALID_AMOUNT`, `CURRENCY_MISMATCH`, `KYC_REQUIRED`, `RATE_LIMITED` (lookup window), `NOT_FOUND`, `SELF_TRANSFER`, `IDEMPOTENCY_KEY_REUSED`, `WALLET_FROZEN`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `INSUFFICIENT_BALANCE`, `RISK_BLOCKED`, `SYSTEM_ERROR` (risk evaluation) |
| 26 | GET | `/api/v1/transfers` | `TransferController#list` (`listTransfers`) | transfer | CUSTOMER | Safe | 200 | `VALIDATION_ERROR` |
| 27 | GET | `/api/v1/transfers/{id}` | `TransferController#get` (`getTransfer`) | transfer | CUSTOMER (party) | Safe | 200 | `NOT_FOUND` |
| 28 | GET | `/api/v1/transfers/{id}/status` | `TransferController#status` (`getTransferStatus`) | transfer | CUSTOMER (party) | Safe | 200 | `NOT_FOUND` |
| 29 | POST | `/api/v1/transfers/{id}/cancel` | `TransferController#cancel` (`cancelTransfer`) | transfer | CUSTOMER (sender) | No | 200 | `NOT_FOUND`, `INVALID_TRANSFER_STATE` |
| 30 | GET | `/api/v1/transactions` | `TransactionController#list` (`listTransactions`) | transaction | CUSTOMER | Safe | 200 | `VALIDATION_ERROR` |
| 30a | GET | `/api/v1/transactions/monthly-totals` | `TransactionController#monthlyTotals` (`getMonthlyTransactionTotals`) | transaction | CUSTOMER | Safe | 200 | `VALIDATION_ERROR` |
| 31 | POST | `/api/v1/admin/customers/{customerId}/freeze` | `CustomerWalletController#freeze` (`freezeCustomerWallet`) | admin | ADMIN | Repeat-safe | 200 | `VALIDATION_ERROR`, `NOT_FOUND` |
| 32 | POST | `/api/v1/admin/customers/{customerId}/unfreeze` | `CustomerWalletController#unfreeze` (`unfreezeCustomerWallet`) | admin | ADMIN | Repeat-safe | 200 | `VALIDATION_ERROR`, `NOT_FOUND` |
| 33 | GET | `/api/v1/admin/kyc/applications` | `KycReviewController#list` (`listKycApplicationsForReview`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `VALIDATION_ERROR` |
| 34 | GET | `/api/v1/admin/kyc/applications/{id}` | `KycReviewController#get` (`getKycApplicationForReview`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `NOT_FOUND` |
| 35 | POST | `/api/v1/admin/kyc/applications/{id}/approve` | `KycReviewController#approve` (`approveKycApplication`) | admin | COMPLIANCE_OFFICER | No | 200 | `FORBIDDEN` (own application), `NOT_FOUND`, `INVALID_KYC_STATE` |
| 36 | POST | `/api/v1/admin/kyc/applications/{id}/reject` | `KycReviewController#reject` (`rejectKycApplication`) | admin | COMPLIANCE_OFFICER | No | 200 | `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `INVALID_KYC_STATE` |
| 37 | GET | `/api/v1/admin/transfer-reviews` | `TransferReviewController#queue` (`listTransferReviews`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `VALIDATION_ERROR` |
| 38 | GET | `/api/v1/admin/transfer-reviews/{transferId}` | `TransferReviewController#get` (`getTransferReview`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `NOT_FOUND` |
| 39 | POST | `/api/v1/admin/transfer-reviews/{transferId}/approve` | `TransferReviewController#approve` (`approveTransferReview`) | admin | COMPLIANCE_OFFICER | No | 200 | `FORBIDDEN` (party), `NOT_FOUND`, `INVALID_TRANSFER_STATE` |
| 40 | POST | `/api/v1/admin/transfer-reviews/{transferId}/reject` | `TransferReviewController#reject` (`rejectTransferReview`) | admin | COMPLIANCE_OFFICER | No | 200 | `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSFER_STATE` |
| 41 | POST | `/api/v1/admin/customers/search` | `CustomerSearchController#searchCustomer` (`searchCustomer`) | admin | ADMIN | Read-only, but each call is counted and audited | 200 | `VALIDATION_ERROR` (counted), `NOT_FOUND`, `RATE_LIMITED` (PostgreSQL window) |
| 42 | GET | `/api/v1/admin/customers/{customerId}/wallet` | `CustomerSearchController#getCustomerWalletSummary` (`getCustomerWalletSummary`) | admin | ADMIN | Safe (audited) | 200 | `NOT_FOUND` |
| 43 | GET | `/api/v1/admin/investigations` | `InvestigationController#list` (`listInvestigations`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `VALIDATION_ERROR` |
| 44 | GET | `/api/v1/admin/investigations/{investigationId}` | `InvestigationController#get` (`getInvestigation`) | admin | COMPLIANCE_OFFICER | Safe | 200 | `NOT_FOUND` |
| 45 | POST | `/api/v1/admin/investigations/{investigationId}/close` | `InvestigationController#close` (`closeInvestigation`) | admin | COMPLIANCE_OFFICER | No (a repeat is `409`, nothing changes) | 200 | `VALIDATION_ERROR`, `NOT_FOUND`, `INVALID_INVESTIGATION_STATE` |
| 46 | GET | `/api/v1/admin/audit-logs` | `AuditLogController#list` (`listAuditLogs`) | admin | ADMIN, COMPLIANCE_OFFICER | Safe (audited) | 200 | `VALIDATION_ERROR`, `FORBIDDEN` (a token with both staff roles) |
| 46a | GET | `/api/v1/admin/dashboard` | `AdminDashboardController#read` (`getAdminDashboard`) | admin | ADMIN | Safe (not audited) | 200 | `FORBIDDEN` (other roles), `UNAUTHORIZED` |

Status: IMPLEMENTED. All 46 operationIds match `openapi/openapi.json`. Operations 18, 19 and 28 are never called by the SPA: `frontend/src/api` names them only in the generated `schema.d.ts` ([06 §8](06-ui-ux-and-form-design-specification.md#8-api-to-ui-mapping)). Operations 41–46 are used by `frontend/src/api/admin.ts:210-241`, `investigations.ts` and `auditLogs.ts`.

## 3. Shared response schemas

Every field is always present in the JSON; a nullable field can be `null` (`OpenApiDocumentation:67-70`). Status: IMPLEMENTED.

**`TokenResponse`:**

| Field | Type | Nullable |
| --- | --- | --- |
| `accessToken` | string (JWT) | no |
| `expiresIn` | int64, seconds | no |

**`KycApplicationResponse`:**

| Field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| id | uuid | no | |
| status | string | no | `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED` |
| verificationLevel | string | no | `BASIC`, `FULL` |
| documentType | string | no | `ID_CARD`, `PASSPORT` |
| documentReference | string | no | always masked |
| firstName, lastName | string | no | shown in full to the owner |
| rejectionReason | string | yes | set only when `REJECTED` |
| submittedAt, decidedAt | date-time | yes | |
| createdAt, updatedAt | date-time | no | |

**`WalletStatusResponse` / `CustomerWalletStatusResponse`:** `{status}`, one of `ACTIVE`, `FROZEN` or `CLOSED`. `CLOSED` cannot occur in the MVP.

**`MoneyMovementResponse`:**

| Field | Type | Notes |
| --- | --- | --- |
| id | uuid | |
| walletNumber | string | own wallet, unmasked |
| amount | number | scale 2 |
| status | string | `COMPLETED` |
| reference | string | `DEP-…` or `WDR-…`; this is not the client note |
| ledgerStatus | string | `POSTED`, returned after commit |

**`TransferResponse`:**

| Field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| id | uuid | no | |
| reference | string | no | `TRF-…` |
| status | string | no | `COMPLETED`, `PENDING_REVIEW`, `REJECTED`, `CANCELLED`, `EXPIRED`, `BLOCKED`. A receiver only ever sees `COMPLETED` |
| direction | string | no | `SENT`, `RECEIVED` |
| amount | number | no | |
| currency | string | no | `THB` |
| counterparty | object | no | `{maskedName, maskedWalletNumber}` |
| rejectionReason | string | yes | `REVIEW_DECLINED`, `WALLET_UNAVAILABLE` |
| reviewExpiresAt | date-time | yes | set only while `PENDING_REVIEW` |
| createdAt | date-time | no | |
| ledgerStatus | string | yes | `POSTED` when `COMPLETED` |

The response never includes the description, the risk data, the reviewer's reason, or internal ids.

**`KycReviewDetailResponse`:**

| Field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| id, customerId | uuid | no | |
| status, verificationLevel, documentType | string | no | |
| documentReference | string | no | masked |
| firstName, lastName | string | no | full name |
| dateOfBirth | date | no | |
| countryCode | string | no | |
| reviewerId | uuid | yes | |
| rejectionReason | string | yes | |
| submittedAt | date-time | no | |
| decidedAt | date-time | yes | |
| createdAt, updatedAt | date-time | no | |

**`TransferReviewDetailResponse`** (staff only):

| Field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| transferId | uuid | no | |
| reference, status, currency | string | no | |
| amount | number | no | |
| createdAt, heldAt, reviewExpiresAt | date-time | no | |
| decidedAt | date-time | yes | |
| rejectionReasonCategory | string | yes | |
| ledgerStatus | string | yes | |
| risk | object | no | `{score, decision, assessedAt, rules:[{code, weight}]}` |
| sender, recipient | object | no | `{customerId, firstName, lastName, maskedWalletNumber}` |
| history | array | no | 0 or 1 items; fields below |

Each `history` item:

| Field | Type | Values |
| --- | --- | --- |
| action | string | `APPROVE`, `REJECT`, `CANCEL`, `EXPIRE` |
| decidedBy | string | `STAFF`, `CUSTOMER`, `SYSTEM` |
| requestedAction | string, nullable | |
| actorUserId | uuid, nullable | |
| reasonCategory | string, nullable | `STAFF_REJECTION` |
| reason | string, nullable | staff text |
| systemReason | string, nullable | `SENDER_WALLET_FROZEN`, `SENDER_WALLET_CLOSED`, `RECIPIENT_WALLET_FROZEN`, `RECIPIENT_WALLET_CLOSED`, `REVIEW_DEADLINE_PASSED` |
| recordedAt | date-time | |

**`CustomerSummaryResponse`** (operations 41 and 42; ADMIN only). Masked: never a balance, phone number, date of birth, full name or full wallet number (`CustomerSummaryResponse:8-34`):

| Field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| customerId | uuid | no | |
| maskedEmail | string | no | first character, `***`, `@` and the domain |
| maskedLegalName | string | yes | `First L.`; `null` before KYC approval copies the legal name |
| accountStatus | string | no | `ACTIVE`, `FROZEN` or `SUSPENDED` (the account, not the wallet; a `PENDING_VERIFICATION` account is never returned) |
| kycStatus | string | no | `NONE`, `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`: the active application, else the latest rejected one (`CustomerSummaries#find:40-53`; `KycApplicationRepository:113`) |
| wallet | object | yes | `{maskedWalletNumber, status, tier, createdAt}`; `null` without a wallet |

`wallet` fields: `maskedWalletNumber` string (`*******` plus the last 4 digits); `status` string (`ACTIVE`, `FROZEN`, `CLOSED`); `tier` string (`BASIC`, `VERIFIED`); `createdAt` date-time. None is nullable.

**`InvestigationDetailResponse`** (operations 44 and 45; staff only). It has no recipient and no wallet numbers (`InvestigationDetailResponse:10-77`):

| Object.field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| investigation.id | uuid | no | |
| investigation.status | string | no | `OPEN`, `CLOSED` |
| investigation.openedAt | date-time | no | |
| investigation.closedAt | date-time | yes | set by the database on close |
| investigation.closedBy | uuid | yes | the closing officer |
| investigation.outcome | string | yes | the officer's text, staff only, NFC and stripped |
| assessment.assessmentId, assessment.transferId | uuid | no | `transferId` is set even when the transfer row is missing |
| assessment.score | int | no | 0–100 |
| assessment.decision | string | no | `BLOCK` |
| assessment.assessedAt | date-time | no | |
| assessment.amount | number | no | scale 2 (`InvestigationService:128`) |
| assessment.currency | string | no | `THB` |
| assessment.rules[] | array | no | `{code, weight}`, ordered `weight DESC, rule_code` (`RiskAssessmentRepository:159`); codes `TRANSFER_AMOUNT`, `TRANSFER_FREQUENCY`, `NEW_RECIPIENT`, `NEW_SENDER_WALLET` |
| transfer | object | yes | `{transferId, reference, status}`; `null` for an orphan assessment (MVP-ADR-24 Q4) |
| sender | object | no | `{customerId, firstName, lastName}`: the full legal name |

## 4. Endpoints by module

### 4.1 Auth module (`auth/web/AuthController`)

All nine are POSTs and are limited per IP (§1.7). The DTOs override `toString` so that no secret appears in logs. Flows: [04 §11](04-algorithmic-logic-and-control-flow.md#11-authentication-workflows).

#### 4.1.1 `POST /api/v1/auth/register` (`registerAccount`)

Creates a `PENDING_VERIFICATION` customer and emails a code. The response is identical whether or not the account exists. Auth: public.

| Request field | Type | Required | Validation | Notes |
| --- | --- | --- | --- | --- |
| email | string | yes | `@NotBlank @Email @Size(max=254) @Pattern([^\p{Cc}\p{Cs}]*)` | Lower-cased. If it is over 254 characters after that: `email: size is invalid` |
| phoneNumber | string | yes | `@NotBlank @Pattern(\+[0-9]{8,15})` | E.164 |
| password | string | yes | `@NotNull @Pattern([^\p{Cs}]*)` | Service checks `app.auth.password.min-length`/`max-length` (12/128 code points, NFC) |

| Status | Code | When |
| --- | --- | --- |
| 201 | — | Every valid input: `{email, status: "PENDING_VERIFICATION"}` |
| 400 | `VALIDATION_ERROR` | Any field rule fails |

```json
{ "email": "customer@example.test", "phoneNumber": "+66000000000", "password": "<password>" }
```
```json
{ "email": "customer@example.test", "status": "PENDING_VERIFICATION" }
```

#### 4.1.2 `POST /api/v1/auth/verify-otp` (`verifyOtp`)

The effect depends on `purpose`:
- `REGISTRATION` activates the account and returns an empty `200`.
- `PASSWORD_RESET` returns `{resetToken}`.
- `LOGIN` is accepted by the field pattern but always returns `INVALID_OTP`.

| Request field | Type | Required | Validation | Notes |
| --- | --- | --- | --- | --- |
| otp | string | yes | `@NotBlank @Size(max=64)` | The shape is not checked |
| purpose | string | yes | `@Pattern(REGISTRATION\|PASSWORD_RESET\|LOGIN)` | |
| identifier | string | yes | `@NotBlank @Size(max=254)`, no Cc/Cs | the email |
| password | string | no | `@Pattern([^\p{Cs}]*)` | Required in practice for `REGISTRATION`: missing or wrong gives `INVALID_OTP` |

| Status | Code | When |
| --- | --- | --- |
| 200 | — | Empty body (`REGISTRATION`), or `{resetToken}` (`PASSWORD_RESET`; 43 base64url characters, INFERRED) |
| 400 | `INVALID_OTP` (`Invalid or expired code`) | Any failure, with the same body every time |

OTP settings come from `app.auth.otp.*`.

```json
{ "otp": "<otp>", "purpose": "PASSWORD_RESET", "identifier": "customer@example.test" }
```
```json
{ "resetToken": "<reset-token>" }
```

#### 4.1.3 `POST /api/v1/auth/resend-otp` (`resendOtp`)

| Item | Value |
| --- | --- |
| Request | `{identifier, purpose}`, with the rules from §4.1.2 |
| Response | `202`, empty, always. Includes the cases where the identifier is unknown or a limit stops the send |
| Behaviour by purpose | `PASSWORD_RESET` behaves exactly like forgot-password. `REGISTRATION` sends only to a pending account. `LOGIN` does nothing |
| Errors | `400` for a malformed body only |

```json
{ "identifier": "customer@example.test", "purpose": "REGISTRATION" }
```

#### 4.1.4 `POST /api/v1/auth/forgot-password` (`requestPasswordReset`)

- **Request:** `{email}`, `@NotBlank @Email @Size(max=254)`, no Cc/Cs.
- **Response:** `202`, always. The code is emailed only to an `ACTIVE` account.

```json
{ "email": "customer@example.test" }
```

#### 4.1.5 `POST /api/v1/auth/reset-password` (`resetPassword`)

| Request field | Type | Required | Validation |
| --- | --- | --- | --- |
| resetToken | string | yes | `@NotBlank @Size(max=128)`; single use |
| newPassword | string | yes | `@NotNull @Pattern([^\p{Cs}]*)`. Policy: 12–128 characters, not one of the last `app.auth.password.history-depth` (5) |

| Status | Code | When |
| --- | --- | --- |
| 200 | — | Password reset; every session revoked |
| 400 | `INVALID_RESET_TOKEN` | Unknown, expired or used token, or the account is no longer `ACTIVE` |
| 400 | `VALIDATION_ERROR` | Policy refusal. The token stays usable |

```json
{ "resetToken": "<reset-token>", "newPassword": "<password>" }
```

#### 4.1.6 `POST /api/v1/auth/change-password` (`changePassword`)

| Item | Value |
| --- | --- |
| Auth | Bearer token, any role. Rate-limited per IP only |
| Request | `{currentPassword, newPassword}`, both `@NotNull @Pattern([^\p{Cs}]*)` |
| Response | `200`, empty, with `Set-Cookie: refresh_token=; Max-Age=0`. Every session ends |

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Password policy |
| 401 | — | Wrong current password (does not count toward lockout), a concurrent change, or a token problem |

```json
{ "currentPassword": "<password>", "newPassword": "<password>" }
```

#### 4.1.7 `POST /api/v1/auth/login` (`loginUser`)

| Item | Value |
| --- | --- |
| Request | `email` (`@NotBlank @Size(max=254)`, no Cc/Cs, **no `@Email`**) and `password` (`@NotNull`) |
| Response | `200 TokenResponse` plus the refresh cookie |
| Errors | `401` for a wrong password, an unknown account or a locked account, identical in each case. Lockout comes from `app.auth.lockout.*` |

```json
{ "email": "customer@example.test", "password": "<password>" }
```
```json
{ "accessToken": "<access-token>", "expiresIn": 900 }
```

#### 4.1.8 `POST /api/v1/auth/refresh` (`refreshAccessToken`)

| Item | Value |
| --- | --- |
| Request | No body. Needs the `refresh_token` cookie, `X-Requested-With` and an allowed `Origin` |
| Response | `200 TokenResponse` and a rotated cookie |

| Status | When |
| --- | --- |
| 401 | Missing, invalid, expired, revoked or reused token, or the session has ended |
| 403 | CSRF check failed |

Reuse detection: [04 §11.4](04-algorithmic-logic-and-control-flow.md#114-refresh-rotation-and-reuse-detection).

#### 4.1.9 `POST /api/v1/auth/logout` (`logoutUser`)

| Item | Value |
| --- | --- |
| Auth | Bearer token plus the CSRF headers. The session is taken from the token's `sid` |
| Response | `204` and a cleared cookie |
| Errors | `401`, or `403` when the CSRF check fails |

### 4.2 User module (`CustomerController`, `KycController`)

Every endpoint needs a bearer token with role `CUSTOMER`, and the customer is always the JWT `sub`. No endpoint accepts a customer id. Status: IMPLEMENTED.

#### 4.2.1 `GET /api/v1/customers/me` (`getCustomerProfile`)

The first call creates an empty profile row.

| Response field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| email | string | no | masked |
| phoneNumber | string | yes | masked |
| firstName, lastName | string | yes | null until KYC is approved |
| dateOfBirth | date | yes | |
| countryCode | string | yes | ISO alpha-2 |

```json
{ "email": "c***@example.test", "phoneNumber": "***0000", "firstName": null, "lastName": null, "dateOfBirth": null, "countryCode": null }
```

#### 4.2.2 `PUT /api/v1/customers/me` (`updateCustomerProfile`)

| Request field | Type | Required | Validation |
| --- | --- | --- | --- |
| dateOfBirth | date | yes | `@NotNull`. The service also requires it not to be in the future on the `app.business-zone` day |
| countryCode | string | yes | `@NotBlank @Pattern([A-Z]{2})`. The service also checks it against the ISO list |

| Status | Code | When |
| --- | --- | --- |
| 200 | — | Returns the body from §4.2.1 (the change is audited without its values) |
| 400 | `VALIDATION_ERROR` | Date in the future, or unknown country |
| 409 | `INVALID_KYC_STATE` | Locked: an application is `PENDING_REVIEW` or `APPROVED`, or a legal name is already set |

```json
{ "dateOfBirth": "1990-01-01", "countryCode": "TH" }
```

#### 4.2.3 `POST /api/v1/kyc/applications` (`createKycApplication`)

| Request field | Type | Required | Validation |
| --- | --- | --- | --- |
| verificationLevel | string | yes | `@Pattern(BASIC\|FULL)` |
| documentType | string | yes | `@Pattern(ID_CARD\|PASSPORT)` |
| documentReference | string | yes | `@NotBlank @Size(max=50)`, no Cc/Cs/Cf |
| firstName, lastName | string | yes | `@NotBlank @Size(max=100) @LegalNamePart`: at least one letter; no control or format characters, except ZWJ/ZWNJ between letters |

| Status | Code | When |
| --- | --- | --- |
| 201 | — | `KycApplicationResponse` in `DRAFT`, with `Location: /api/v1/kyc/applications/{id}` |
| 409 | `KYC_ALREADY_ACTIVE` | The customer already has an active application, including when two requests race |

```json
{ "verificationLevel": "BASIC", "documentType": "ID_CARD", "documentReference": "TEST0000001", "firstName": "Test", "lastName": "Customer" }
```
```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000010", "status": "DRAFT", "verificationLevel": "BASIC", "documentType": "ID_CARD", "documentReference": "***0001", "firstName": "Test", "lastName": "Customer", "rejectionReason": null, "submittedAt": null, "decidedAt": null, "createdAt": "2026-11-27T03:15:00Z", "updatedAt": "2026-11-27T03:15:00Z" }
```

#### 4.2.4 `PUT /api/v1/kyc/applications/{id}` (`updateKycApplication`)

| Item | Value |
| --- | --- |
| Request | The same body as §4.2.3 |
| Response | `200 KycApplicationResponse` |
| Errors | `404` (identical whether missing or not owned); `409 INVALID_KYC_STATE` when the application is not `DRAFT` |

#### 4.2.5 `GET /api/v1/kyc/applications/{id}` (`getKycApplication`)

`200 KycApplicationResponse`. Otherwise the identical `404`.

#### 4.2.6 `POST /api/v1/kyc/applications/{id}/submit` (`submitKycApplication`)

| Item | Value |
| --- | --- |
| Request | No body |
| Response | `200` with status `PENDING_REVIEW` and `submittedAt` set |

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | `dateOfBirth: must be set in the profile before submitting`, or the same for `countryCode` |
| 404 | `NOT_FOUND` | The application is missing or not owned |
| 409 | `INVALID_KYC_STATE` | The application is not `DRAFT` |

#### 4.2.7 `GET /api/v1/kyc/status` (`getKycStatus`)

| Response field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| status | string | no | `NONE`, or the active application's status (otherwise the latest rejected one) |
| applicationId | uuid | yes | |
| verificationLevel | string | yes | |
| walletCreated | boolean | no | |

```json
{ "status": "APPROVED", "applicationId": "3f2c9a4e-0000-4000-8000-000000000010", "verificationLevel": "BASIC", "walletCreated": true }
```

### 4.3 Wallet module (`WalletController`, `WalletLookupController`)

Every endpoint needs a bearer token with role `CUSTOMER`. Before KYC approval:
- reads and freeze return `404 WALLET_NOT_FOUND`;
- money endpoints return `403 KYC_REQUIRED`.

Status: IMPLEMENTED.

#### 4.3.1 `GET /api/v1/wallet` (`getWallet`)

| Response field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| walletNumber | string | no | own wallet, unmasked |
| status | string | no | `ACTIVE`, `FROZEN`, `CLOSED` |
| tier | string | no | `BASIC` (KYC level BASIC) or `VERIFIED` (KYC level FULL) |
| availableBalance, reservedBalance | number | no | scale 2 |
| currency | string | no | `THB` |
| createdAt | date-time | no | |

```json
{ "walletNumber": "12345678903", "status": "ACTIVE", "tier": "BASIC", "availableBalance": 1500.00, "reservedBalance": 0.00, "currency": "THB", "createdAt": "2026-11-27T03:30:00Z" }
```

#### 4.3.2 `GET /api/v1/wallet/balance` (`getWalletBalance`) and 4.3.3 `GET /api/v1/wallet/status` (`getWalletStatus`)

- `/wallet/balance` returns `{availableBalance, reservedBalance, currency}`.
- `/wallet/status` returns `{status}`.
- Both return `404 WALLET_NOT_FOUND` before KYC approval.

```json
{ "availableBalance": 1500.00, "reservedBalance": 0.00, "currency": "THB" }
```

#### 4.3.4 `GET /api/v1/wallet/limits` (`getWalletLimits`)

Returns the limits for the caller's tier, read from `app.limits.*`, and today's usage of the caller's wallet (UI-B15, doc 06 MVP-ADR-18 amendment of 2026-12-26). The values below are the configured defaults and a wallet with no usage today. "Today" is the Asia/Bangkok day (MVP-ADR-22), returned as `limitDate`. The usage rows (`wallet.daily_limit_usage`) are read without a lock and a missing row reads as `0.00`. Remaining = daily − used − reserved, never below `0.00`. A frozen wallet still gets `200`.

| Response field | Type |
| --- | --- |
| `dailyTransfer`, `dailyWithdrawal`, `dailyDeposit` | number |
| `singleTransfer`, `singleWithdrawal`, `singleDeposit` | number |
| `minTransfer`, `minWithdrawal`, `minDeposit` | number |
| `currency` | string |
| `usedTransfer`, `usedWithdrawal`, `usedDeposit` | number: today's `COMPLETED` movements |
| `reservedTransfer` | number: held today by transfers in `PENDING_REVIEW` (MVP-ADR-24) |
| `remainingTransfer`, `remainingWithdrawal`, `remainingDeposit` | number |
| `limitDate` | string, ISO date |

```json
{ "dailyTransfer": 100000.00, "dailyWithdrawal": 50000.00, "dailyDeposit": 200000.00, "singleTransfer": 50000.00, "singleWithdrawal": 30000.00, "singleDeposit": 100000.00, "minTransfer": 1.00, "minWithdrawal": 100.00, "minDeposit": 100.00, "currency": "THB", "usedTransfer": 0.00, "usedWithdrawal": 0.00, "usedDeposit": 0.00, "reservedTransfer": 0.00, "remainingTransfer": 100000.00, "remainingWithdrawal": 50000.00, "remainingDeposit": 200000.00, "limitDate": "2026-12-27" }
```

#### 4.3.5 `POST /api/v1/wallet/freeze` (`freezeWallet`)

| Item | Value |
| --- | --- |
| Request | No body |
| Response | `200 {status: "FROZEN"}` |
| Repeat | Freezing an already frozen wallet writes nothing |
| Side effects | The change is audited. No email is sent. Only staff can unfreeze |
| Errors | `404 WALLET_NOT_FOUND` |

#### 4.3.6 `POST /api/v1/wallet/deposits` (`createDeposit`)

Headers: `Authorization` and `Idempotency-Key` (required). Counts toward the money rate limit.

| Request field | Type | Required | Validation | Notes |
| --- | --- | --- | --- | --- |
| amount | number | yes | `@NotNull` | The service checks scale, sign and size |
| currency | string | yes | `@NotNull` | `THB` |
| reference | string | no | `@Size(max=100)`, no Cc/Cs/Cf, must contain a letter or digit | Client note. Hashed into the request fingerprint. Never returned, logged or audited |
| fundingSource | any | no | `@Null` (`fundingSource: is not supported`) | An explicit `null` counts as absent |

**Errors, in the order they are checked:**

| # | Status | Code | When | Stored for the key? |
| --- | --- | --- | --- | --- |
| 1 | 400 | `VALIDATION_ERROR` | Body, then `Idempotency-Key` | no |
| 2 | 400 | `INVALID_AMOUNT` | Amount too large, more than 2 decimals, or not greater than zero | no |
| 3 | 400 | `CURRENCY_MISMATCH` | Currency is not THB | no |
| 4 | 403 | `KYC_REQUIRED` | No wallet. The key is not consumed | no |
| 5 | 409 | `IDEMPOTENCY_KEY_REUSED` | Same key, different request | no |
| 5 | — | (replay) | Same key, same request: the stored outcome is returned | — |
| 6 | 409 | `WALLET_FROZEN` | Wallet is frozen | yes |
| 7 | 400 | `INVALID_AMOUNT` | Below the minimum | no |
| 7 | 409 | `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED` | Over a limit (`app.limits.deposit.*`) | yes |

- **Response:** `201 MoneyMovementResponse`. A replay returns the same status and body.
- **Side effect:** a `DEPOSIT_COMPLETED` outbox row.

```json
{ "amount": 1500.00, "currency": "THB", "reference": "Top up 1" }
```
```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000020", "walletNumber": "12345678903", "amount": 1500.00, "status": "COMPLETED", "reference": "DEP-3F2C9A4E000040008000000000000001", "ledgerStatus": "POSTED" }
```

#### 4.3.7 `POST /api/v1/wallet/withdrawals` (`createWithdrawal`)

| Item | Value |
| --- | --- |
| Request | `{amount, currency}`, both `@NotNull` |
| Response | `201`, with a `WDR-…` reference |
| Errors | The same order as deposits, using `app.limits.withdrawal.*`, plus `409 INSUFFICIENT_BALANCE` (stored). No overdraft |
| Side effect | A `WITHDRAWAL_COMPLETED` outbox row |

```json
{ "amount": 200.00, "currency": "THB" }
```
```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000021", "walletNumber": "12345678903", "amount": 200.00, "status": "COMPLETED", "reference": "WDR-3F2C9A4E000040008000000000000002", "ledgerStatus": "POSTED" }
```

#### 4.3.7a `GET /api/v1/wallet/deposits/{id}` (`getDeposit`) and `GET /api/v1/wallet/withdrawals/{id}` (`getWithdrawal`)

Added by PR 15 (doc 08 §4P; doc 06 MVP-ADR-11 amendment of 2026-12-27). `MoneyMovementQueryService` reads the row by id **and** the caller's customer id (`MoneyMovementRepository#findDetail`), joined to the wallet for its number.

| Item | Value |
| --- | --- |
| Auth | Bearer token, `CUSTOMER` only; staff `403` |
| Path | `id` (UUID): the `201` body's `id` or a history item's `movementId` |
| Response | `200 MoneyMovementDetailResponse` `{id, walletNumber, amount, currency, status, reference, ledgerStatus, note, createdAt}`; `note` the deposit's `client_reference`, `null` for a withdrawal |
| Errors | `404 NOT_FOUND`, identical for another customer's id, an unknown id, the other type's id and a caller without a wallet; `400 VALIDATION_ERROR` for a path id that is not a UUID |
| Other | Read-only, no lock, not audited; a frozen wallet stays readable |

```json
{ "id": "a7d1c0de-0000-4000-8000-000000000001", "walletNumber": "12345678903", "amount": 150.50, "currency": "THB", "status": "COMPLETED", "reference": "DEP-A7D1C0DE000040008000000000000001", "ledgerStatus": "POSTED", "note": "Rent for December", "createdAt": "2026-12-27T03:00:00Z" }
```

#### 4.3.8 `GET /api/v1/wallets/lookup?walletNumber=` (`lookupWallet`)

The wallet number travels in the query string only. Its format is checked in the service.

| Status | Code | When | Counted and audited? |
| --- | --- | --- | --- |
| 400 | `VALIDATION_ERROR` | `walletNumber: must be 11 digits`, or the parameter is missing | no |
| 403 | `KYC_REQUIRED` | The caller has no wallet | no |
| 409 | `WALLET_FROZEN` | The caller's own wallet is frozen | no |
| 429 | `RATE_LIMITED` | Over a lookup window | no |
| 404 | `NOT_FOUND` | Wrong check digit, no `ACTIVE` wallet with that number, or the caller's own wallet. The same response in every case | yes (FAILURE) |
| 200 | — | `{maskedName, maskedWalletNumber}` | yes (SUCCESS, internal id only) |

```json
{ "maskedName": "Other C.", "maskedWalletNumber": "*******2103" }
```

### 4.4 Transfer module (`TransferController`)

Every endpoint needs a bearer token with role `CUSTOMER`. A path id is checked against the JWT subject, so anyone else gets the identical `404`. Status: IMPLEMENTED.

#### 4.4.1 `POST /api/v1/transfers` (`createTransfer`)

Headers: `Authorization` and `Idempotency-Key` (required). Counts toward the money rate limit and the lookup windows.

| Request field | Type | Required | Validation | Notes |
| --- | --- | --- | --- | --- |
| receiverWalletNumber | string | yes | `@NotNull @Pattern([0-9]{11})` | |
| amount | number | yes | `@NotNull` | The service runs the same checks as for deposits |
| currency | string | yes | `@NotNull` | `THB` |
| description | string | no | `@Pattern((?s).{0,140})` (code points), no Cc/Cs/Cf | Not trimmed. `""` and `null` count as different requests. Never returned, logged or audited |

Unknown fields such as `receiverCustomerId` or `beneficiaryId` are ignored.

**Response:** `201 TransferResponse` with one of these statuses:
- `COMPLETED`, when the risk decision is ALLOW or MONITOR;
- `PENDING_REVIEW`, when it is MANUAL_REVIEW. The amount is held until `reviewExpiresAt`, which is `held_at` plus `app.transfer.review.duration`.

**Errors, in the order they are checked** ([04 §4.1](04-algorithmic-logic-and-control-flow.md#41-check-order)):

| # | Status | Code | Stored for the key? |
| --- | --- | --- | --- |
| 1 | 400 | `VALIDATION_ERROR` (body, then key) | no |
| 2 | 400 | `INVALID_AMOUNT`, then `CURRENCY_MISMATCH` | no |
| 3 | 403 | `KYC_REQUIRED` | no |
| 4 | 429 | `RATE_LIMITED` (lookup window) | no |
| 4 | 404 | `NOT_FOUND` (recipient missing, frozen or closed, wrong check digit, or own wallet not `ACTIVE`) | no |
| 4 | 409 | `SELF_TRANSFER` | no |
| 5 | 409 | `IDEMPOTENCY_KEY_REUSED`, or a replay | — |
| 6 | 409 | `WALLET_FROZEN` (sender) | yes |
| 6 | 400 | `INVALID_AMOUNT` (below the minimum) | no |
| 6 | 409 | `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED` (counts used plus reserved), `INSUFFICIENT_BALANCE` | yes |
| 7 | 500 | `SYSTEM_ERROR`: risk evaluation failed and nothing moved. Not stored, so a retry runs a fresh evaluation | no |
| 7 | 403 | `RISK_BLOCKED` (`The transfer was refused`), recorded as `BLOCKED` | yes |

**Side effects:** emails `TRANSFER_SENT` and `TRANSFER_RECEIVED` for `COMPLETED`; `TRANSFER_HELD` to the sender for `PENDING_REVIEW`.

```json
{ "receiverWalletNumber": "98765432103", "amount": 1500.00, "currency": "THB", "description": "Dinner" }
```
```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000030", "reference": "TRF-3F2C9A4E000040008000000000000003", "status": "COMPLETED", "direction": "SENT", "amount": 1500.00, "currency": "THB", "counterparty": { "maskedName": "Other C.", "maskedWalletNumber": "*******2103" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED" }
```

#### 4.4.2 `GET /api/v1/transfers` (`listTransfers`)

| Item | Value |
| --- | --- |
| Query | `page`, `size` |
| Response | `200 PageResponse<TransferResponse>` |
| Order | Newest first (`created_at DESC, id DESC`) |
| Visibility | The sender sees every status; the receiver sees `COMPLETED` only |
| Errors | `400 VALIDATION_ERROR`: `page: invalid value` or `size: invalid value` (out of range or not an integer; `GlobalExceptionHandler:103-117`) |

```json
{ "items": [ { "id": "3f2c9a4e-0000-4000-8000-000000000030", "reference": "TRF-3F2C9A4E000040008000000000000003", "status": "COMPLETED", "direction": "SENT", "amount": 1500.00, "currency": "THB", "counterparty": { "maskedName": "Other C.", "maskedWalletNumber": "*******2103" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

#### 4.4.3 `GET /api/v1/transfers/{id}` (`getTransfer`) and 4.4.4 `GET /api/v1/transfers/{id}/status` (`getTransferStatus`)

- `/transfers/{id}` returns `200 TransferResponse`.
- `/transfers/{id}/status` returns `200 {status, ledgerStatus}`.
- Both return the identical `404` for an unknown id, a caller who is not a party, or a receiver asking about a transfer that is not `COMPLETED`.

```json
{ "status": "PENDING_REVIEW", "ledgerStatus": null }
```

#### 4.4.5 `POST /api/v1/transfers/{id}/cancel` (`cancelTransfer`)

| Item | Value |
| --- | --- |
| Request | No body and no `Idempotency-Key` |
| Response | `200 TransferResponse` with status `CANCELLED`; the hold is released |

| Status | Code | When |
| --- | --- | --- |
| 404 | `NOT_FOUND` | The caller is not the sender, or the id is unknown |
| 409 | `INVALID_TRANSFER_STATE` | The transfer is not `PENDING_REVIEW`, or the deadline has passed. In the second case the expiry is committed first |

```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000031", "reference": "TRF-3F2C9A4E000040008000000000000004", "status": "CANCELLED", "direction": "SENT", "amount": 45000.00, "currency": "THB", "counterparty": { "maskedName": "Other C.", "maskedWalletNumber": "*******2103" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:10:00Z", "ledgerStatus": null }
```

### 4.5 Transaction module (`TransactionController`)

#### 4.5.1 `GET /api/v1/transactions` (`listTransactions`)

| Item | Value |
| --- | --- |
| Auth | Bearer token, `CUSTOMER` only |
| Query | `page`, `size`, with a maximum of 100. Optional (PR 17, doc 08 §4R): `type` (repeatable enum), `from` and `to` (`date`, inclusive Asia/Bangkok days of `postedAt`) |
| Response | `200 PageResponse<TransactionResponse>`: the caller's own ledger entries the filters keep, newest first; `totalElements` counts them. Empty before KYC approval. Still readable when the wallet is frozen |
| Errors | `400 VALIDATION_ERROR`: `type: invalid value`, `from: invalid value`, `to: invalid value`, `from: must not be after to`, and the paging messages |
| Not provided | `GET /transactions/{id}`: an item opens its record by `movementId` (PR 15) |

| Item field | Type | Notes |
| --- | --- | --- |
| reference | string | `DEP-`, `WDR-` or `TRF-` |
| type | string | `DEPOSIT`, `WITHDRAWAL`, `TRANSFER_IN`, `TRANSFER_OUT` |
| amount | number | positive, scale 2 |
| currency | string | |
| postedAt | date-time | |
| ledgerStatus | string | `POSTED` |
| movementId | uuid or null | The deposit, withdrawal or transfer behind the item, by `type`: #23a, #23b or #27. Found by reference (`MoneyMovementQueryService`, `TransferQueryService#visibleIds`); `null` with a WARN `TRANSACTION_RECORD_MISSING` log if not found (PR 15) |

```json
{ "items": [ { "reference": "TRF-3F2C9A4E000040008000000000000003", "type": "TRANSFER_OUT", "amount": 1500.00, "currency": "THB", "postedAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED", "movementId": "3f2c9a4e-0000-4000-8000-000000000031" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

#### 4.5.2 `GET /api/v1/transactions/monthly-totals` (`getMonthlyTransactionTotals`)

| Item | Value |
| --- | --- |
| Auth | Bearer token, `CUSTOMER` only |
| Query | `months`, 1–12, default 6 |
| Response | `200 MonthlyTotalsResponse` `{currency, months: [{month, moneyIn, moneyOut}]}`: consecutive Asia/Bangkok months by `postedAt`, ending with the current month of the clock, oldest first, every month present. Money in = `DEPOSIT` + `TRANSFER_IN`, money out = `WITHDRAWAL` + `TRANSFER_OUT`; exact sums at scale 2. `0.00` for every month before KYC approval. Frozen wallet readable |
| Errors | `400 VALIDATION_ERROR` `months: must be between 1 and 12` (also for a non-number) |
| Source | `TransactionHistoryService#monthlyTotals` → `LedgerHistoryService#customerMonthlyTotals` → `LedgerHistoryRepository#monthTotals` (grouped by month bucket, transaction type, entry side and currency; the month starts are Bangkok instants computed in Java and bound as parameters, so PostgreSQL interprets no zone; every group mapped through `AccountMovement#of` and a bucket outside the requested months fails the read, so an entry no MVP posting produces fails the read) |

```json
{ "currency": "THB", "months": [ { "month": "2026-11", "moneyIn": 2000.00, "moneyOut": 0.00 }, { "month": "2026-12", "moneyIn": 1000.30, "moneyOut": 150.25 } ] }
```

### 4.6 Admin module (`admin/web/*`)

The staff identity is the JWT `sub`. A wrong role is refused before the body is read (path rules in §1.2), and `@PreAuthorize` checks again. Roles by group: `ADMIN` for `/admin/customers/**` (§4.6.1–4.6.2, §4.6.11–4.6.12); `COMPLIANCE_OFFICER` for KYC, transfer reviews and investigations (§4.6.3–4.6.10, §4.6.13–4.6.15); both roles for the audit log (§4.6.16). No staff action uses an `Idempotency-Key`, and none counts toward the money rate limit; all count toward the per-user limit. Status: IMPLEMENTED.

#### 4.6.1 `POST /api/v1/admin/customers/{customerId}/freeze` and 4.6.2 `…/unfreeze`

| Item | Value |
| --- | --- |
| Role | `ADMIN`. Since PR 12 the SPA finds the `customerId` with §4.6.11 and reads the status again with §4.6.12; these two endpoints themselves did not change (`CustomerSearchController:29-30`) |
| Path | `customerId` (UUID) |
| Request | `reason`: `@NotBlank @Size(max=500)`, no Cc/Cs/Cf, must contain a letter or digit. Audited; never shown to the customer |
| Response | `200 {status}`. A repeat changes nothing and writes no audit or outbox row |
| Errors | `404`, identical for an unknown customer and a customer without a wallet |
| Side effects | A real change updates the wallet and its ledger account, writes an audit row with the reason, and writes an outbox email |

```json
{ "reason": "Customer reported a lost phone" }
```
```json
{ "status": "FROZEN" }
```

#### 4.6.3 `GET /api/v1/admin/kyc/applications` (`listKycApplicationsForReview`)

| Item | Value |
| --- | --- |
| Role | `COMPLIANCE_OFFICER` |
| Query | `status`: default `PENDING_REVIEW`; only `PENDING_REVIEW`, `APPROVED` or `REJECTED`, otherwise `400`. Also `page`, `size` |
| Order | `submitted_at`, then `id`. Drafts are never listed |

| Item field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| id, customerId | uuid | no | |
| status, verificationLevel, documentType | string | no | |
| documentReference | string | no | masked |
| maskedName | string | no | |
| submittedAt | date-time | no | |
| decidedAt | date-time | yes | |
| createdAt | date-time | no | |

```json
{ "items": [ { "id": "3f2c9a4e-0000-4000-8000-000000000010", "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "status": "PENDING_REVIEW", "verificationLevel": "BASIC", "documentType": "ID_CARD", "documentReference": "***0001", "maskedName": "Test C.", "submittedAt": "2026-11-27T03:20:00Z", "decidedAt": null, "createdAt": "2026-11-27T03:15:00Z" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

#### 4.6.4 `GET /api/v1/admin/kyc/applications/{id}` (`getKycApplicationForReview`)

Returns `200 KycReviewDetailResponse`. A `DRAFT` gets the same `404` as a missing id.

```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000010", "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "status": "PENDING_REVIEW", "verificationLevel": "BASIC", "documentType": "ID_CARD", "documentReference": "***0001", "firstName": "Test", "lastName": "Customer", "dateOfBirth": "1990-01-01", "countryCode": "TH", "reviewerId": null, "rejectionReason": null, "submittedAt": "2026-11-27T03:20:00Z", "decidedAt": null, "createdAt": "2026-11-27T03:15:00Z", "updatedAt": "2026-11-27T03:20:00Z" }
```

#### 4.6.5 `POST /api/v1/admin/kyc/applications/{id}/approve` (`approveKycApplication`)

| Item | Value |
| --- | --- |
| Request | No body |
| Response | `200` with status `APPROVED`. In the same transaction the legal name is copied to the profile, and the wallet and its ledger account are opened |
| Side effect | A `KYC_APPROVED` outbox row |

| Status | Code | When |
| --- | --- | --- |
| 403 | `FORBIDDEN` (`A reviewer cannot decide their own application`) | The reviewer is the applicant |
| 404 | — | Missing id, or the application is a `DRAFT` |
| 409 | `INVALID_KYC_STATE` | No longer pending, a legal name is already set, or the customer already has a wallet |

#### 4.6.6 `POST /api/v1/admin/kyc/applications/{id}/reject` (`rejectKycApplication`)

| Item | Value |
| --- | --- |
| Request | `reason`, validated as in §4.6.1. The customer sees it. A reason that contains the document reference is `400` |
| Response | `200` with status `REJECTED` |
| Side effects | A `KYC_REJECTED` outbox row. The audit row records the states, not the reason |
| Errors | `400`, `403` (own application), `404`, `409` |

```json
{ "reason": "The document photo is not readable" }
```

#### 4.6.7 `GET /api/v1/admin/transfer-reviews` (`listTransferReviews`)

| Item | Value |
| --- | --- |
| Query | `page`, `size` (maximum 100) |
| Content | `PENDING_REVIEW` transfers only |
| Order | `review_expires_at`, then `id` |

| Item field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| transferId | uuid | no | |
| reference, currency | string | no | |
| amount | number | no | |
| heldAt, reviewExpiresAt | date-time | no | |
| score | int | yes | 0–100 |

```json
{ "items": [ { "transferId": "3f2c9a4e-0000-4000-8000-000000000031", "reference": "TRF-3F2C9A4E000040008000000000000004", "amount": 45000.00, "currency": "THB", "heldAt": "2026-11-27T04:10:00Z", "reviewExpiresAt": "2026-11-28T04:10:00Z", "score": 75 } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

#### 4.6.8 `GET /api/v1/admin/transfer-reviews/{transferId}` (`getTransferReview`)

Returns `200 TransferReviewDetailResponse`. A transfer that is missing, or that was never held, gets the same `404`.

```json
{ "transferId": "3f2c9a4e-0000-4000-8000-000000000031", "reference": "TRF-3F2C9A4E000040008000000000000004", "status": "PENDING_REVIEW", "amount": 45000.00, "currency": "THB", "createdAt": "2026-11-27T04:10:00Z", "heldAt": "2026-11-27T04:10:00Z", "reviewExpiresAt": "2026-11-28T04:10:00Z", "decidedAt": null, "rejectionReasonCategory": null, "ledgerStatus": null, "risk": { "score": 75, "decision": "MANUAL_REVIEW", "assessedAt": "2026-11-27T04:10:00Z", "rules": [ { "code": "TRANSFER_AMOUNT", "weight": 30 }, { "code": "TRANSFER_FREQUENCY", "weight": 25 }, { "code": "NEW_SENDER_WALLET", "weight": 20 } ] }, "sender": { "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "firstName": "Test", "lastName": "Customer", "maskedWalletNumber": "*******8903" }, "recipient": { "customerId": "3f2c9a4e-0000-4000-8000-000000000002", "firstName": "Other", "lastName": "Customer", "maskedWalletNumber": "*******2103" }, "history": [] }
```

#### 4.6.9 `POST /api/v1/admin/transfer-reviews/{transferId}/approve` (`approveTransferReview`)

| Item | Value |
| --- | --- |
| Request | No body |
| Response | `200` with the committed detail. The status is `COMPLETED`, or `REJECTED` with `WALLET_UNAVAILABLE` if a wallet is frozen or closed |

| Status | Code | When |
| --- | --- | --- |
| 403 | `FORBIDDEN` (`A reviewer cannot decide a transfer they are a party to`) | The reviewer is the sender or the recipient |
| 404 | — | Missing, or never held |
| 409 | `INVALID_TRANSFER_STATE` | No longer held, or the deadline has passed. In the second case the expiry is committed first |

#### 4.6.10 `POST /api/v1/admin/transfer-reviews/{transferId}/reject` (`rejectTransferReview`)

**Request.** `reason` has no DTO validation. The service checks it under the row locks: required, at most 500 characters, must contain a letter or digit, no Cc/Cs/Cf.

**Body handling.** The body is optional on the server (`@RequestBody(required=false)`).
- After the deadline, any reject expires the transfer, whatever the body says.
- An unreadable body (`400`) or a wrong media type (`415`) is refused before anything is locked, and expires nothing.

| Status | Code | When |
| --- | --- | --- |
| 200 | — | `REJECTED` with `REVIEW_DECLINED`; the hold and the daily-limit reservation are released |
| 400 | `VALIDATION_ERROR` | Before the deadline only: missing, blank or invalid reason |
| 403 | — | The reviewer is a party to the transfer |
| 404 | — | Missing, or never held |
| 409 | `INVALID_TRANSFER_STATE` | No longer held, or the deadline has passed |

```json
{ "reason": "Recipient pattern matches a known scam" }
```

#### 4.6.11 `POST /api/v1/admin/customers/search` (`searchCustomer`)

Finds one customer by an exact email or wallet number (MVP-ADR-29). Status: IMPLEMENTED (`CustomerSearchController:45-72`; `CustomerSearchService:116-178`).

| Item | Value |
| --- | --- |
| Role | `ADMIN`. `COMPLIANCE_OFFICER` and `CUSTOMER` get `403`; anonymous callers get the identical `401` |
| Headers | `Authorization`, `Content-Type: application/json`. No `Idempotency-Key`. The search term travels only in the body, never in a URL or access log |
| Body handling | `@RequestBody`, required, **without** Bean Validation: the service validates after counting. A malformed or missing body gets `400` `Malformed request body` from the framework and is not counted |
| Transaction | One `TransactionTemplate`: D14 timeouts, then a per-admin advisory lock, then the window count, the attempt insert, validation, the lookup and the audit row. The outcome becomes a response or an exception only after commit, so the attempt and the audit row are kept whatever the answer |
| Rate limit | `app.admin.customer-search.limit` (10) per `window` (1 m), sliding, PostgreSQL (§1.7). Over the limit: `429` with `Retry-After` = seconds until the oldest attempt leaves the window; neither counted nor audited |

| Request field | Type | Required | Validation (service) | Notes |
| --- | --- | --- | --- | --- |
| email | string or null | exactly one of the two | well-formed (`@Email`), at most 254 characters, no `Cc`/`Cs`, checked after `strip()` (`CustomerSearchService.EmailField:308`, `Query.of:281-294`) | matched in canonical form, case-insensitively |
| walletNumber | string or null | exactly one of the two | 11 ASCII digits, taken as sent (`WalletDirectory.hasValidNumberFormat`) | a wrong check digit is a `404` without a wallet query; a wallet in any status is found |

A `null` or blank field counts as absent.

| Status | Code | When | Counted / audited |
| --- | --- | --- | --- |
| 200 | — | `CustomerSummaryResponse` (§3) | yes / `CUSTOMER_SEARCH`, `SUCCESS`, `{by, outcome: FOUND}`, resource id = customer id |
| 400 | `VALIDATION_ERROR` | `email, walletNumber: exactly one of them is required`; `email: must be a well-formed email address`; `walletNumber: must be 11 digits` (`CustomerSearchService:79-81`) | yes / `FAILURE`, `{by: NONE\|BOTH\|EMAIL\|WALLET_NUMBER, outcome: INVALID}` |
| 400 | `VALIDATION_ERROR` | `Malformed request body` | no / no |
| 404 | `NOT_FOUND` | unknown email or number, wrong check digit, a staff account, a `PENDING_VERIFICATION` account, or no profile contact; identical in every case | yes / `FAILURE`, `{by, outcome: NOT_FOUND}` |
| 429 | `RATE_LIMITED` | over the search window, or the 300/min per-user limit | no / no |

The audit row never holds the email or the wallet number, and neither is logged (`CustomerSearchService:55-71, 237-260`; the request `toString` is `CustomerSearchRequest[]`).

```json
{ "email": "customer@example.test" }
```
```json
{ "walletNumber": "12345678903" }
```
```json
{ "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "maskedEmail": "c***@example.test", "maskedLegalName": "Test C.", "accountStatus": "ACTIVE", "kycStatus": "APPROVED", "wallet": { "maskedWalletNumber": "*******8903", "status": "ACTIVE", "tier": "BASIC", "createdAt": "2026-11-27T03:30:00Z" } }
```
Before KYC approval: `"maskedLegalName": null`, `"kycStatus": "PENDING_REVIEW"` (for example), `"wallet": null`.
```json
{ "success": false, "errorCode": "VALIDATION_ERROR", "message": "email, walletNumber: exactly one of them is required", "correlationId": "3f2c9a4e-0000-4000-8000-0000000000c1", "timestamp": "2026-12-22T03:00:00Z" }
```

#### 4.6.12 `GET /api/v1/admin/customers/{customerId}/wallet` (`getCustomerWalletSummary`)

Returns the summary of §4.6.11 by id, for reading the wallet status again after a freeze or unfreeze. Status: IMPLEMENTED (`CustomerSearchController:74-89`; `CustomerSearchService#walletRead:139-152`).

| Item | Value |
| --- | --- |
| Role | `ADMIN` |
| Path | `customerId` (UUID; anything else is `400` `customerId: invalid value`) |
| Response | `200 CustomerSummaryResponse`. `wallet.status` shows the wallet; `accountStatus` shows the account, which a wallet freeze does not change (INFERRED from `CustomerSearchService#summary:214-235`) |
| Errors | The identical `404` for an unknown id, a staff account or a `PENDING_VERIFICATION` account |
| Rate limit | Not counted by the search window; per-user limit only |
| Audit | `CUSTOMER_WALLET_READ`, `{by: CUSTOMER_ID, outcome: FOUND\|NOT_FOUND}`, `SUCCESS` or `FAILURE`, in one transaction with the read |

```json
{ "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "maskedEmail": "c***@example.test", "maskedLegalName": "Test C.", "accountStatus": "ACTIVE", "kycStatus": "APPROVED", "wallet": { "maskedWalletNumber": "*******8903", "status": "FROZEN", "tier": "BASIC", "createdAt": "2026-11-27T03:30:00Z" } }
```

#### 4.6.13 `GET /api/v1/admin/investigations` (`listInvestigations`)

| Item | Value |
| --- | --- |
| Role | `COMPLIANCE_OFFICER` |
| Query | `status`: optional. Absent lists every investigation; otherwise exactly `OPEN` or `CLOSED`, case-sensitive. Anything else is `400` `status: must be OPEN or CLOSED`. Also `page` and `size` (§1.8) |
| Order | `opened_at DESC, id` (`InvestigationRepository:100`) |
| Consistency | The count and the page are read in one read-only `REPEATABLE READ` transaction, so `totalElements` matches the items (`InvestigationService:82-101`) |

| Item field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| investigationId | uuid | no | |
| status | string | no | `OPEN`, `CLOSED` |
| openedAt | date-time | no | |
| closedAt | date-time | yes | `null` while `OPEN` |
| score | int | no | 0–100 |
| amount | number | no | scale 2 |
| currency | string | no | |

```json
{ "items": [ { "investigationId": "3f2c9a4e-0000-4000-8000-000000000050", "status": "OPEN", "openedAt": "2026-12-21T02:00:00Z", "closedAt": null, "score": 90, "amount": 45000.00, "currency": "THB" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

#### 4.6.14 `GET /api/v1/admin/investigations/{investigationId}` (`getInvestigation`)

Returns `200 InvestigationDetailResponse` (§3); an unknown id gets the generic `404`. The risk data is read in one read-only `REPEATABLE READ` transaction. The transfer (`TransferReferences#find`) and the sender's legal name (`CustomerLegalNames#of`) are read afterwards, outside that transaction, so a detail can be slightly behind a close that commits in between (`InvestigationReviewService:22-27, 89-122`). Status: IMPLEMENTED.

```json
{ "investigation": { "id": "3f2c9a4e-0000-4000-8000-000000000050", "status": "OPEN", "openedAt": "2026-12-21T02:00:00Z", "closedAt": null, "closedBy": null, "outcome": null }, "assessment": { "assessmentId": "3f2c9a4e-0000-4000-8000-000000000051", "transferId": "3f2c9a4e-0000-4000-8000-000000000032", "score": 90, "decision": "BLOCK", "assessedAt": "2026-12-21T02:00:00Z", "amount": 45000.00, "currency": "THB", "rules": [ { "code": "TRANSFER_FREQUENCY", "weight": 35 }, { "code": "TRANSFER_AMOUNT", "weight": 30 }, { "code": "NEW_RECIPIENT", "weight": 15 }, { "code": "NEW_SENDER_WALLET", "weight": 10 } ] }, "transfer": { "transferId": "3f2c9a4e-0000-4000-8000-000000000032", "reference": "TRF-3F2C9A4E000040008000000000000005", "status": "BLOCKED" }, "sender": { "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "firstName": "Test", "lastName": "Customer" } }
```
The weights follow the defaults (8 or more transfers in 10 minutes +35, above 40,000.00 +30, new recipient +15, wallet younger than 7 days +10), totalling 90, which is the `BLOCK` threshold (`application.yaml:257-299`).

#### 4.6.15 `POST /api/v1/admin/investigations/{investigationId}/close` (`closeInvestigation`)

| Item | Value |
| --- | --- |
| Role | `COMPLIANCE_OFFICER`; any officer may close |
| Request | `{outcome}`. The body is required (a missing or malformed body is `400` `Malformed request body`). There is no Bean Validation: the service checks `outcome` with `TextRules.requireReason("outcome", …, 500)`: NFC-normalised and stripped, not blank, no control or format characters, at most 500 code points, and at least one letter or digit |
| Check order | The outcome first, so an invalid outcome is `400` even for an unknown id or a closed investigation. Then a conditional `UPDATE … WHERE status = 'OPEN'` (the database sets `closed_at`). If no row changed, a re-read gives `409` if the investigation exists, else `404` (`InvestigationService:133-164`) |
| Response | `200 InvestigationDetailResponse` read after the commit, with `status: CLOSED`, `closedAt`, `closedBy` = the officer, and `outcome` |
| Audit | One `INVESTIGATION_CLOSE` row (actor = the officer) in the same transaction, without the outcome text. A refused close writes none |
| Concurrency | Of two concurrent closes, the second waits for the row lock, finds `CLOSED` and gets `409` |
| Idempotency | No key. A repeat is `409` and changes nothing |

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | `outcome: must not be blank`, `…: must not contain control or format characters`, `…: must have at most 500 characters`, `…: must contain a letter or a digit` (`TextRules:54-76`) |
| 404 | `NOT_FOUND` | unknown id |
| 409 | `INVALID_INVESTIGATION_STATE` (`The investigation is no longer OPEN`) | already `CLOSED` |

```json
{ "outcome": "Reviewed the transfer pattern; no further action" }
```
```json
{ "investigation": { "id": "3f2c9a4e-0000-4000-8000-000000000050", "status": "CLOSED", "openedAt": "2026-12-21T02:00:00Z", "closedAt": "2026-12-22T03:00:00Z", "closedBy": "3f2c9a4e-0000-4000-8000-000000000091", "outcome": "Reviewed the transfer pattern; no further action" }, "assessment": { "assessmentId": "3f2c9a4e-0000-4000-8000-000000000051", "transferId": "3f2c9a4e-0000-4000-8000-000000000032", "score": 90, "decision": "BLOCK", "assessedAt": "2026-12-21T02:00:00Z", "amount": 45000.00, "currency": "THB", "rules": [ { "code": "TRANSFER_FREQUENCY", "weight": 35 }, { "code": "TRANSFER_AMOUNT", "weight": 30 }, { "code": "NEW_RECIPIENT", "weight": 15 }, { "code": "NEW_SENDER_WALLET", "weight": 10 } ] }, "transfer": { "transferId": "3f2c9a4e-0000-4000-8000-000000000032", "reference": "TRF-3F2C9A4E000040008000000000000005", "status": "BLOCKED" }, "sender": { "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "firstName": "Test", "lastName": "Customer" } }
```
```json
{ "success": false, "errorCode": "INVALID_INVESTIGATION_STATE", "message": "The investigation is no longer OPEN", "correlationId": "3f2c9a4e-0000-4000-8000-0000000000c3", "timestamp": "2026-12-22T03:01:00Z" }
```

#### 4.6.16 `GET /api/v1/admin/audit-logs` (`listAuditLogs`)

Read-only access to the audit log of the caller's category (MVP-ADR-28). Status: IMPLEMENTED (`AuditLogController:56-131`; `AuditLogReadService:98-198`; `AuditCategory:10-52`).

| Item | Value |
| --- | --- |
| Roles | `ADMIN` or `COMPLIANCE_OFFICER`. The category comes from the token: `ADMIN` reads the account, session, access, wallet-status, email-failure, search and audit-read actions; `COMPLIANCE_OFFICER` reads the KYC, profile, wallet-opening, risk, money, lookup and investigation actions (the full lists are in `AuditCategory`). A token with both roles is refused with `403` (`AuditLogController:117-131`); MVP-ADR-12 makes that unreachable (INFERRED) |
| Methods | `GET` only. `POST`/`PUT`/`DELETE` are `405` for staff and `403` for a customer (§1.1) |
| Transaction | One `REPEATABLE READ` transaction: count, page, then one `AUDIT_LOG_READ` row (resource `AUDIT_LOG`, `STAFF`, `SUCCESS`, the filters applied, plus `page` and `size`, as `newValue`). The row is written after the query, so a read never lists itself. A `400` writes none; a `403` writes the throttled `ACCESS_DENIED` row |
| Page past the end | Empty `items` and no page query; the read is still audited (`AuditLogReadService:128-138`) |

| Query parameter | Required | Rule | Message on failure |
| --- | --- | --- | --- |
| from | yes | ISO-8601 with an offset (`Z` or `±hh:mm`, sent as `%2B` in a URL), year 1–9999; inclusive | `from: parameter is required`; `from: must be an ISO-8601 timestamp with an offset` |
| to | no | same format; exclusive; defaults to the server's current time | `to: must be an ISO-8601 timestamp with an offset` |
| (range) | — | `from` ≤ `to`; `to − from` at most 31 × 24 h exactly | `from: must not be after to`; `from: must be at most 31 days before to` |
| action | no | must be in the caller's category | `action: must be an action of the caller's category` |
| resource | no | `[A-Z_]{1,60}` | `resource: must be 1 to 60 characters A-Z or _` |
| resourceId, actorId | no | canonical 8-4-4-4-12 UUID | `resourceId: must be a UUID`, `actorId: must be a UUID` |
| result | no | `SUCCESS`, `FAILURE` or `DENIED` | `result: must be SUCCESS, FAILURE or DENIED` |
| page, size | no | §1.8 | `page: invalid value`, `size: invalid value` |

Validation order: `from` is checked by the framework, then `page`/`size` by the controller constraints, then the service checks in the order of the table (`AuditLogReadService:142-174`). All filters are exact matches inside the category.

| Item field | Type | Nullable | Notes |
| --- | --- | --- | --- |
| id | int64 | no | |
| occurredAt | date-time | no | |
| actorType | string | no | `CUSTOMER`, `STAFF`, `SYSTEM`, `ANONYMOUS` |
| actorId | uuid | yes | `null` for anonymous and system rows |
| action | string | no | |
| resource | string | no | |
| resourceId | string | yes | only a UUID, or the email kind on `EMAIL` rows; other identifiers (such as the keyed email hashes) are withheld as `null` |
| result | string | no | `SUCCESS`, `FAILURE`, `DENIED` |
| correlationId | string | yes | |

Never returned: client IP, device, old or new values (`AuditLogResponse:8-11`).

`GET /api/v1/admin/audit-logs?from=2026-12-21T00:00:00%2B07:00&action=WALLET_FREEZE`
```json
{ "items": [ { "id": 1042, "occurredAt": "2026-12-21T03:05:00Z", "actorType": "STAFF", "actorId": "3f2c9a4e-0000-4000-8000-000000000090", "action": "WALLET_FREEZE", "resource": "WALLET", "resourceId": "3f2c9a4e-0000-4000-8000-000000000040", "result": "SUCCESS", "correlationId": "3f2c9a4e-0000-4000-8000-0000000000c2" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```
(Resource `WALLET` for `WALLET_FREEZE`: `WalletAudit:18-20`.)

#### 4.6.17 `GET /api/v1/admin/dashboard` (`getAdminDashboard`)

| Item | Value |
| --- | --- |
| Auth | Bearer token, `ADMIN` only (`SecurityConfig` `ADMIN_PATHS` and `@PreAuthorize`); `COMPLIANCE_OFFICER` and `CUSTOMER` `403`, anonymous the identical `401` |
| Query | none |
| Response | `200 AdminDashboard` `{asOf, businessDay, currency, customers, wallets, today, attention, reconciliation}`: counts and exact THB sums at scale 2, no personal data or ids, `no-store`. `customers` per account status (customer role only); `wallets` `ACTIVE`/`FROZEN`; `today` for the current Asia/Bangkok day: `deposits`, `withdrawals`, `transfers` as `{count, amount}` of ledger postings, `transfersRejected`, `transfersExpired`, `transfersCancelled` by `decided_at`, `riskBlocks` as `BLOCKED` transfer rows by `created_at`; `attention` `pendingKyc`, `heldTransfers`, `openInvestigations`, `failedEmails`; `reconciliation` `{finishedAt, completed, mismatches, mismatchesByCheck}` of this instance's last run, `null` before the first |
| Errors | `401`, `403` only |
| Source | `AdminDashboardService#read`: one read-only `REPEATABLE READ` transaction, D14 timeouts first, over `AccountDashboardReads`, `KycDashboardReads`, `WalletDashboardReads`, `LedgerDashboardReads` (types outside the MVP fail closed), `TransferDashboardReads` (held, ended, blocked), `RiskDashboardReads` (open investigations), `NotificationDashboardReads` (each `MANDATORY`, own schema), and `LastReconciliation` (in memory, recorded by `ReconciliationService`). No audit row (MVP-ADR-30) |

```json
{ "asOf": "2026-12-27T05:00:00Z", "businessDay": "2026-12-27", "currency": "THB",
  "customers": { "pendingVerification": 2, "active": 120, "frozen": 1, "suspended": 0 },
  "wallets": { "active": 110, "frozen": 3 },
  "today": { "deposits": { "count": 12, "amount": 15000.50 }, "withdrawals": { "count": 2, "amount": 300.00 },
             "transfers": { "count": 7, "amount": 2100.01 }, "transfersRejected": 1, "transfersExpired": 0,
             "transfersCancelled": 2, "riskBlocks": 1 },
  "attention": { "pendingKyc": 5, "heldTransfers": 3, "openInvestigations": 1, "failedEmails": 0 },
  "reconciliation": { "finishedAt": "2026-12-27T04:30:00Z", "completed": true, "mismatches": 0, "mismatchesByCheck": {} } }
```

## 5. Cross-check against `openapi/openapi.json` and doc 02

### 5.1 Code compared with `openapi/openapi.json`

**Matches.** Status: IMPLEMENTED.
- All 50 operations agree with the controllers: paths, methods, operationIds, tags (`Admin`, `Auth`, `Customer`/`KYC`, `Transaction`, `Transfer`, `Wallet`) and security.
- `Idempotency-Key` is a required uuid header on the 3 money POSTs only.
- Every response property is `required`; nullable fields use type unions, and nullable objects use `anyOf [$ref, null]` (`CustomerSummaryResponse.wallet`, `InvestigationDetailResponse.transfer`).
- Error responses come from `@ApiError` plus the shared rules, including `415 UNSUPPORTED_MEDIA_TYPE` on every operation with a body and, since PR 19, `413 PAYLOAD_TOO_LARGE` on every operation (`OpenApiDocumentation:112-118`).
- Paging parameters carry their default, minimum and maximum.
- New in 0.2: the investigations `status` and audit-log `result` parameters have `enum`; `from`/`to` are `date-time`; `resourceId`/`actorId` are `uuid`. `CloseInvestigationRequest` has `required: [outcome]` and `maxLength 500`. `CustomerSearchRequest` has nullable `email` (`maxLength 254`) and `walletNumber` (`pattern ^[0-9]{11}$`), with no `required` list.

**Gaps in the OpenAPI document** (observations of the committed file at 0.2). **Items 1–5 and 7–10 are closed by PR 19** (doc 08 §4T; spec 07 D-19, D-22, D-27, D-28, D-33), except `format: email` in item 10, left out because the server trims surrounding whitespace that a format check would refuse; items 6 and 11 stay accepted:
1. Fields with two `@Pattern` annotations still show **no pattern**: `DepositRequest.reference` (`openapi.json:248-252`), `CreateTransferRequest.description` (115-117, so the 140-character limit is invisible), `RejectKycRequest.reason` (900-906), `WalletStatusReasonRequest.reason` (1322-1328). INFERRED cause: springdoc does not render repeated patterns.
2. `@LegalNamePart` on the name fields is not represented.
3. `@NotBlank` together with `@Size(max)` renders as `minLength: 0` (for example 250, 1326).
4. Enums are inconsistent: the newer investigations `status` and audit `result` parameters have them, but the KYC review `status` filter does not (2368-2374). Response status fields carry enums only in descriptions. The lookup `walletNumber` query parameter has no `pattern`.
5. Undeclared headers: `X-Correlation-Id` (response), `Set-Cookie`, `Location` (KYC create), and `X-Requested-With`/`Origin` (only in descriptions). There is no `servers` block.
6. The `RejectTransferRequest` body is declared required, but the server treats it as optional. The owner accepted this (doc 02 §7 item 10, 2026-11-23).
7. Duplicated `RATE_LIMITED` lines in the 429 description of `lookupWallet` (6147), `searchCustomer` (1625) and `createTransfer`.
8. **New:** configuration values appear as literals in the contract text: "(1 MiB)" in every 413 description (`OpenApiDocumentation:117`) and "the limit of 10 per minute per ADMIN" (`CustomerSearchController:50`). A configuration change would not reach the contract.
9. **New:** `413` is listed only for operations with a body, but the filter applies to every request (`RequestBodyLimitFilter:36-38`).
10. **New:** `CustomerSearchRequest.email` has no `format: email`, although the service enforces `@Email`. The `walletNumber` pattern is enforced only in the service, after counting, so a violating request gets a counted `400`.
11. `verifyOtp` documents one `200` body although `REGISTRATION` answers an empty `200`. The owner accepted this (doc 02 §7 item 10).

### 5.2 Code compared with doc 02 v1.2 (PR 13, working tree)

**Resolved since 0.1** (doc 02 now labels target text and states the MVP behaviour): the deposit and withdrawal emails (§2.3); the roles (§1.2); the correlation id (§1.3 "MVP"); `verify-otp` accepting `LOGIN` (§2.1); ownership as an identical `404`, never `403` (§1.7); `fundingSource` and `PENDING` deposits marked as target (§2.3); `SERVICE_DEGRADED` marked as not used (§1.7).

**Matches for the new endpoints:** §1.7 lists `413 PAYLOAD_TOO_LARGE`, and the code list includes `PAYLOAD_TOO_LARGE` and `INVALID_INVESTIGATION_STATE`. §1.8 has the customer-search row. The §2.7 rows "Customer search", "Investigations" and "Audit log" agree with §4.6.11–4.6.16 (paths, roles, fields, order, validation, audit rows, limit).

**Remaining mismatches:**
1. Resolved in PR 13: §2.7 "Wallet freeze" now writes `{customerId}`, as the code and OpenAPI do.
2. §1.3 header table omits `X-Requested-With`/`Origin` (only in §2.1), `Set-Cookie` and `Location`.
3. §1.7 and MVP-ADR-26 say `413` applies "on every path". `/internal/**` gets `404` first (filter order +1 before +2; INFERRED).
4. §2.7 "Audit log" says `POST`, `PUT` and `DELETE` are `405`. That holds for staff callers only; a customer gets `403` (`RoutedAuthorization:28-32`). Doc 02 does state that `CUSTOMER` gets `403`, so this is only imprecise.
5. Doc 02 does not mention that a token with both staff roles gets `403` on the audit log (unreachable under MVP-ADR-12).

## Recommendations

All items are PROPOSED.
- **Done (PR 19):** Add `@Schema` annotations or a springdoc customiser, so that combined patterns, `@LegalNamePart`, response enums, the KYC review `status` enum, `format: email` on `CustomerSearchRequest.email` and `minLength: 1` reach `openapi.json`. Run the `api-documentation` skill afterwards.
- **Done (PR 19):** Declare `X-Correlation-Id`, `Set-Cookie`, `Location` and the cookie-endpoint headers in the contract.
- Name the configuration keys (`app.http.max-request-body`, `app.admin.customer-search.*`) in OpenAPI descriptions instead of literal values, or render them from the bound properties.
- Doc 02 §1.7: state the `/internal/**` precedence over `413` in §1.7, or change the filter order if MVP-ADR-26 means every path literally.
- Remove the duplicated `RATE_LIMITED` lines (the `@ApiError` text and the shared rule both add one).

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):

| Type | Items |
| --- | --- |
| Discrepancies | `413` "every path" vs `/internal/**` (§5.2 item 3); literal config values in OpenAPI text (§5.1 item 8); OpenAPI `413` only on body operations; `minLength: 0`; reject body declared required (accepted); `verifyOtp` single `200` body (accepted) |
| Gaps | OpenAPI patterns, enums and headers (§5.1 items 1–5, 10); limiter works for a single instance only (accepted, MVP-ADR-06) |
| Open questions | Enums in OpenAPI; config keys vs literals in the contract; `/internal/**` vs `413`; `documentReference` minimum length and character set; whether a string amount binds to `BigDecimal`; timestamp precision; reset-token format |
