# 05 — Error Handling and Security Constraints

| Field | Value |
| --- | --- |
| Document | 05 — Error Handling and Security Constraints |
| Version | 0.1 |
| Baseline commit | `27dca4b33c94e3d94926be08c066f3a4f1540789` (`main`) |
| Date | 2026-11-27 |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

This document is based on the code under `backend/src/main/java/com/portfolio/wallet/**`, migrations V1–V12, `application.yaml`, `application-local.yaml`, `compose.yaml`, `frontend/nginx.conf`, `.github/workflows/security.yml`, and docs 02, 03 and 06. No commands or tests were run for it. Status labels are explained in the [README](README.md#status-labels).

## 5.1 Error response model

### 5.1.1 Body

**IMPLEMENTED.** Every error, whatever produces it, uses one record, `ApiErrorResponse` (`common/web/ApiErrorResponse.java:13-26`). This matches doc 02 §1.7 and MVP-ADR-19.

| Field | Type | Nullable | Source |
| --- | --- | --- | --- |
| `success` | boolean | no | always `false` |
| `errorCode` | string | no | `ErrorCode.name()` |
| `message` | string | no | A fixed, generic text from the code. It never contains a secret, a token or a rejected value (`ApiException.java:3-6`, `GlobalExceptionHandler.java:168-171`) |
| `correlationId` | string | yes | `CorrelationId.current()` (MDC). Null only if no filter set it |
| `timestamp` | string (ISO-8601) | no | `Instant.now()` when the error is built. The ISO string form is INFERRED from Jackson defaults |

```json
{
  "success": false,
  "errorCode": "IDEMPOTENCY_KEY_REUSED",
  "message": "Idempotency-Key was already used for a different request",
  "correlationId": "3f2c9a4e-0000-4000-8000-000000000001",
  "timestamp": "2026-11-27T03:00:00Z"
}
```

A 429 response also carries `Retry-After`, in whole seconds and at least 1 (`JsonSecurityErrorHandler#tooManyRequests`, `GlobalExceptionHandler#handleRateLimited`, `RateLimitedException`).

### 5.1.2 Correlation id

**IMPLEMENTED** (`CorrelationIdFilter.java:25-55`, `CorrelationId.java:14-30`).

- The filter runs at `Ordered.HIGHEST_PRECEDENCE`, before Spring Security, so 401, 403 and 429 bodies carry the id too.
- A client `X-Correlation-Id` is accepted only if it matches `[A-Za-z0-9._-]{1,64}`, which prevents log injection. Any other value is replaced by a random UUID.
- The id is put in the MDC under `correlationId` and echoed in the response header.
- On the ERROR dispatch the original id is reused.

### 5.1.3 Who writes error bodies

| Producer | Runs | Codes | Evidence |
| --- | --- | --- | --- |
| `InternalPathBlockingFilter` | servlet filter at `HIGHEST_PRECEDENCE + 1`, before security | `404 NOT_FOUND` | `InternalPathBlockingFilter.java:23-50` |
| `RateLimitFilter` (3 instances) | inside the security chain | `429 RATE_LIMITED` | `RateLimitFilter.java:61-76` |
| `CookieEndpointCsrfFilter` | inside the security chain | `403 FORBIDDEN` | `CookieEndpointCsrfFilter.java:45-60` |
| `JsonCorsProcessor` | inside the security chain (`CorsFilter`) | `403 FORBIDDEN` | `JsonCorsProcessor.java:25-29` |
| `JsonSecurityErrorHandler` | entry point and access-denied handler | `401`, `403`, `429` | `JsonSecurityErrorHandler.java:40-83`; `SecurityConfig.java:176, 184-185` |
| `GlobalExceptionHandler` | `@RestControllerAdvice` | every code thrown by services, plus framework mappings | `GlobalExceptionHandler.java:39-172` |
| `ApiErrorController` | `/error` (container error dispatch) | a generic code per status (§5.3) | `ApiErrorController.java:25-68` |

Spring Boot's own error details are switched off: `server.error.include-message: never`, `include-stacktrace: never`, `include-exception: false` (`application.yaml:69-72`). Status: IMPLEMENTED.

## 5.2 `GlobalExceptionHandler`: exception → status → code

**IMPLEMENTED.** File: `common/web/GlobalExceptionHandler.java`.

| # | Handler (line) | Exception | HTTP | `errorCode` | Message (verbatim) | Side effects |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `handleRateLimited` (53) | `RateLimitedException` | 429 | `RATE_LIMITED` | `Too many requests` | sets `Retry-After` |
| 2 | `handleApi` (62) | `ApiException` | `errorCode.status()` | the exception's code | the exception's message | `FORBIDDEN` writes an `ACCESS_DENIED` audit row |
| 3 | `handleValidation` (70) | `MethodArgumentNotValidException` | 400 | `VALIDATION_ERROR` | `<field>: <constraint message>` for the first field error, else `Request validation failed` | — |
| 4 | `handleUnreadable` (80) | `HttpMessageNotReadableException` | 400 | `VALIDATION_ERROR` | `Malformed request body` | — |
| 5 | `handleMissingHeader` (86) | `MissingRequestHeaderException` | 400 | `VALIDATION_ERROR` | `<header>: header is required` | — |
| 6 | `handleMissingParameter` (91) | `MissingServletRequestParameterException` | 400 | `VALIDATION_ERROR` | `<param>: parameter is required` | — |
| 7 | `handleMissingCookie` (97) | `MissingRequestCookieException` | 400 | `VALIDATION_ERROR` | `<cookie>: cookie is required` | — |
| 8 | `handleMethodValidation` (103) | `HandlerMethodValidationException` | 400 | `VALIDATION_ERROR` | `<param>: invalid value` | — |
| 9 | `handleTypeMismatch` (114) | `MethodArgumentTypeMismatchException` (for example a non-UUID path id) | 400 | `VALIDATION_ERROR` | `<name>: invalid value` | — |
| 10 | `handleMediaType` (119) | `HttpMediaTypeNotSupportedException` | 415 | `UNSUPPORTED_MEDIA_TYPE` | `Unsupported media type` | — |
| 11 | `handleAccessDenied` (126) | `AccessDeniedException` | 401 when anonymous, otherwise 403 | `UNAUTHORIZED` / `FORBIDDEN` | `Authentication required` / `Access denied` | 403 is audited; 401 is logged only |
| 12 | `handleAuthentication` (136) | `AuthenticationException` | 401 | `UNAUTHORIZED` | `Authentication required` | INFO log |
| 13 | `handleNotFound` (141) | `NoResourceFoundException` | 404 | `NOT_FOUND` | `Resource not found` | — |
| 14 | `handleMethod` (146) | `HttpRequestMethodNotSupportedException` | 405 | `METHOD_NOT_ALLOWED` | `Method not allowed` | — |
| 15 | `handleUnexpected` (151) | any other `Exception` | 500 | `SYSTEM_ERROR` | `An unexpected error occurred` | ERROR log with the stack trace (server side only) |

- `ApiException.notFound()` (`ApiException.java:21-25`) is the only factory for a missing resource. It is used both for resources that do not exist and for resources owned by another user (doc 03 T3; MVP-ADR-19). Status: IMPLEMENTED.
- `HttpMediaTypeNotAcceptableException` (406), `UnsatisfiedServletRequestParameterException` and `ConstraintViolationException` have no explicit handler, so inside MVC they reach row 15 (`500`). Status: INFERRED. `ApiErrorControllerWebTest.java:36` covers 406 only on the `/error` path ([07](07-traceability-and-open-questions.md#frontendbackend-inconsistencies-and-technical-risks)).
- The catch-all logs the full exception. A `DataAccessException` message contains SQL text but no bound values, because all queries are parameterised. PostgreSQL error detail is turned off (`logServerErrorDetail: false`). Status: INFERRED.

## 5.3 `ApiErrorController` (errors raised before MVC)

**IMPLEMENTED** (`ApiErrorController.java:25-68`). The controller reads only `RequestDispatcher.ERROR_STATUS_CODE`. It never copies the original message, exception or path into the response. It is public and `@Hidden` from OpenAPI.

| Container status | `errorCode` | Message |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | `Authentication required` |
| 403 | `FORBIDDEN` | `Access denied` |
| 404, or no status (direct `/error`) | `NOT_FOUND` | `Resource not found` |
| 405 | `METHOD_NOT_ALLOWED` | `Method not allowed` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Unsupported media type` |
| 429 | `RATE_LIMITED` | `Too many requests` |
| any other 4xx | `VALIDATION_ERROR` (keeps the status) | `Invalid request` |
| 5xx | `SYSTEM_ERROR` (keeps the status) | `An unexpected error occurred` |

## 5.4 Error-code catalogue

**IMPLEMENTED.** `common.error.ErrorCode` (`ErrorCode.java:14-83`) declares **42** codes. The **Thrown?** column comes from a search of `backend/src/main/java` for code uses outside the enum.

### 5.4.1 Generic codes (MVP additions, MVP-ADR-19)

| Code | HTTP | Meaning | Returned by | Thrown? |
| --- | --- | --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Malformed or invalid input. Names the field, never the value | every endpoint with input. Service-level sources: password policy, registration email size, `Idempotency-Key` missing or not a UUID v4, paging, wallet-number format, staff reason text, KYC fields | yes |
| `UNAUTHORIZED` | 401 | Missing, invalid, expired or revoked credential. The body is identical on every path | every signed-in endpoint; `login`; `refresh`; `change-password` with a wrong current password | yes |
| `FORBIDDEN` | 403 | Wrong role, CSRF refusal, foreign `Origin`, or a business refusal | role rules and `@PreAuthorize`; the cookie-endpoint CSRF filter; CORS; a reviewer deciding their own KYC application (`KycReviewService.java:196`); a reviewer who is a party to the transfer (`TransferReviewDecisionService.java:131`) | yes |
| `NOT_FOUND` | 404 | Missing resource or another user's resource (identical response); unmapped path; `/internal/**` | `ApiException.notFound()` in the profile, KYC, KYC review, transfer query, cancel, review decision, review query, staff freeze, lookup and wallet-transfer services | yes |
| `METHOD_NOT_ALLOWED` | 405 | Wrong method on an existing path | framework | yes |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Body is not `application/json` | framework | yes |
| `RATE_LIMITED` | 429 | Over a limit; `Retry-After` is set | in-memory filters; lookup and transfer through `RateLimitedException` | yes |

### 5.4.2 Wallet and money movement

| Code | HTTP | Meaning | Returned by | Thrown? |
| --- | --- | --- | --- | --- |
| `INSUFFICIENT_BALANCE` | 409 | Available balance is below the amount | withdrawals; transfers | yes; stored and replayed |
| `DAILY_LIMIT_EXCEEDED` | 409 | Over the Asia/Bangkok daily limit (`app.limits.*.daily`) | deposits, withdrawals, transfers | yes; stored |
| `SINGLE_LIMIT_EXCEEDED` | 409 | Over `app.limits.*.maximum-per-transaction` | deposits, withdrawals, transfers | yes; stored |
| `WALLET_FROZEN` | 409 | The caller's own wallet is not `ACTIVE` | deposits, withdrawals; lookup caller; transfer sender | yes; stored for money POSTs |
| `WALLET_NOT_FOUND` | 404 | The caller has no wallet yet | wallet reads; customer freeze | yes |
| `SELF_TRANSFER` | 409 | The recipient is the sender's own `ACTIVE` wallet | transfers (`WalletLookupService.java:338`) | yes |
| `INVALID_TRANSFER_STATE` | 409 | The transfer is no longer `PENDING_REVIEW`, or its deadline passed during the statement | cancel; staff approve and reject | yes |
| `BENEFICIARY_BLOCKED` | 409 | Target scope only | none | **no** |
| `RISK_BLOCKED` | 403 | Risk decision `BLOCK` | transfers | yes; stored together with the `BLOCKED` row |
| `INVALID_AMOUNT` | 400 | More than 2 decimals, more than 17 integer digits, not positive, or below the minimum | deposits, withdrawals, transfers | yes |
| `CURRENCY_MISMATCH` | 400 | A currency other than THB | deposits, withdrawals, transfers | yes |
| `IDEMPOTENCY_KEY_REUSED` | 409 | The same key with a different request hash, or a transfer key already bound to a different transfer | money POSTs | yes |
| `SERVICE_DEGRADED` | 503 | Target degraded mode; does not apply to the MVP (MVP-ADR-03) | none | **no** |

### 5.4.3 KYC

| Code | HTTP | Meaning | Returned by | Thrown? |
| --- | --- | --- | --- | --- |
| `KYC_REQUIRED` | 403 | A money or lookup endpoint called before KYC approval | deposits, withdrawals, lookup, transfers | yes; never stored |
| `KYC_ALREADY_ACTIVE` | 409 | A non-final application already exists | `POST /kyc/applications` | yes |
| `INVALID_KYC_STATE` | 409 | The application or profile is in the wrong state for the action | `PUT /customers/me`; KYC update and submit; admin approve and reject; approval when a wallet already exists | yes |

### 5.4.4 Authentication

| Code | HTTP | Meaning | Returned by | Thrown? |
| --- | --- | --- | --- | --- |
| `INVALID_OTP` | 400 | Any OTP failure. Message: `Invalid or expired code` | `verify-otp` | yes |
| `INVALID_RESET_TOKEN` | 400 | Unknown, expired, used or superseded reset token, or an account that can no longer reset | `reset-password` | yes |
| `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED` | 400 | — | none | **no**; unused by decision (MVP-ADR-23) |
| `ACCOUNT_LOCKED` | 403 | — (a locked account gets the same 401 as a wrong password) | none | **no**; unused by decision |

### 5.4.5 Target scope (kept for contract completeness)

These codes are declared in `ErrorCode.java:56-70` and **never thrown**: `QR_EXPIRED` (409), `MERCHANT_NOT_APPROVED` (409), `REFUND_EXCEEDS_PAYMENT` (409), `CARD_NOT_FOUND` (404), `CARD_DECLINED` (409), `CARD_EXPIRED` (409), `BILLER_UNAVAILABLE` (409), `BILL_INQUIRY_FAILED` (502), `BILL_PAYMENT_PENDING` (409), `FACE_MISMATCH` (409), `LIVENESS_FAILED` (409), `VERIFICATION_ATTEMPTS_EXCEEDED` (429), `CONSENT_REQUIRED` (403).

### 5.4.6 System

| Code | HTTP | Meaning | Thrown? |
| --- | --- | --- | --- |
| `SYSTEM_ERROR` | 500 | Unexpected failure, failed risk assessment, lock or statement timeout, or an unmapped database constraint failure | yes (catch-all; explicit in `RiskAssessmentService.java:173`, `TransferService.java:330`); never stored for a key |

**Summary.** 22 codes are thrown and 20 are declared but never thrown. Adding a code needs a doc 06 entry (MVP-ADR-19).

## 5.5 Error categories

### 5.5.1 Validation (400)

Checks run in this order:
1. Media type and body parsing.
2. Bean validation: the first field error only.
3. Controller-level header parsing. `Idempotency-Key` must be a canonical UUID v4. A missing key gives `Idempotency-Key: header is required`; a malformed one gives `Idempotency-Key: must be a UUID v4` (`IdempotencyKeyHeader.java:22-41`).
4. Service rules: `VALIDATION_ERROR`, `INVALID_AMOUNT`, `CURRENCY_MISMATCH`. Money is parsed with `setScale(2, RoundingMode.UNNECESSARY)`, so a non-zero third decimal is rejected, never rounded (`Money.java:44-58`).

Status: IMPLEMENTED. Two related points:
- `/auth/refresh` without its cookie returns the generic 401, not 400 (`AuthController.java:189, 205`).
- No maximum request body size is configured (OPEN QUESTION, doc 07 D32).

### 5.5.2 Authentication (401)

**IMPLEMENTED.** Every cause returns the same body: `UNAUTHORIZED` / `Authentication required`.

| Cause | Where |
| --- | --- |
| Missing, malformed, tampered or expired bearer token; wrong `kid` or `iss`; inactive session | resource server, then `JsonSecurityErrorHandler#commence` |
| Anonymous caller reaching a role rule | `GlobalExceptionHandler.java:126-131` or the entry point |
| Login failure: unknown account, wrong password, locked account, account not `ACTIVE`, lost race | `LoginService#login` (always after one Argon2id computation) |
| Refresh failure | `SessionService#refresh` |
| Wrong current password, or a concurrent password change | `PasswordService#changePassword` |

A 401 is logged at INFO and is **not audited**: anyone can send them without limit, and the audit table is append-only. The auth services audit login and refresh failures themselves (§5.7). A stale bearer token sent to a public auth path is ignored (`SecurityConfig.java:305-310`).

### 5.5.3 Authorisation (403 / 404)

**IMPLEMENTED.**

| Case | Response | Recording |
| --- | --- | --- |
| Wrong role | `FORBIDDEN` / `Access denied` | audited as `ACCESS_DENIED`, at most one row per user per `app.audit.access-denied-window` (counter held in memory) |
| CSRF refusal | `FORBIDDEN` | audited as `CSRF_REFUSED`, never capped |
| Foreign `Origin` | `FORBIDDEN` | logged only |
| Another customer's resource | identical `404 NOT_FOUND` | — |
| Unknown path for a signed-in caller | the generic 404 (`RoutedAuthorization.java:21-80`) | — |
| Business refusals `KYC_REQUIRED`, `RISK_BLOCKED` | 403 with that code | not audited as access denials (`GlobalExceptionHandler.java:62-68`) |

### 5.5.4 Business refusals (409 / 403 / 400)

The money refusals that are stored for an `Idempotency-Key` are listed in `IdempotencyEngine.STORABLE_REJECTIONS`:

| Module | Stored refusals | Evidence |
| --- | --- | --- |
| wallet | `INSUFFICIENT_BALANCE`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `WALLET_FROZEN` | `IdempotencyService.java:40-43` |
| transfer | the four above plus `RISK_BLOCKED` | `TransferIdempotency.java:54-58` |

A stored refusal gets exactly one audit row, written in the same separate transaction (MVP-ADR-03 W5). Status: IMPLEMENTED.

### 5.5.5 Database errors

| Condition | SQLSTATE | Mapping | Evidence | Status |
| --- | --- | --- | --- | --- |
| `lock_timeout` (`app.database.lock-timeout`) | `55P03` | catch-all → `500 SYSTEM_ERROR`; never stored; a retry with the same key runs fresh | `TransactionTimeouts.java:24-29` | IMPLEMENTED |
| `statement_timeout` (`app.database.statement-timeout`) | `57014` | same as above | same | IMPLEMENTED |
| Transfer state guard (V4) | `23001` | caught in `HeldTransferDecider#update` → `409 INVALID_TRANSFER_STATE`; the whole transaction rolls back | `HeldTransferDecider.java:81-82, 309-334` | IMPLEMENTED |
| Append-only trigger | `23001` | `500`. Unreachable from application code | `V2:220-245` | INFERRED |
| Unbalanced ledger transaction (deferred trigger) | `23514` | `500` at commit | `V2:192-216` | INFERRED |
| Balance `CHECK >= 0` | `23514` | `500`; the last guard behind the domain checks | MVP-ADR-08 | INFERRED |
| Unique wallet per customer | `23505` | `CustomerAlreadyHasWalletException` → `409 INVALID_KYC_STATE` | `WalletService.java:86-101` | IMPLEMENTED |
| `uq_risk_reviews_transfer` | `23505` | `ReviewAlreadyRecordedException`, which nothing maps → `500` | `RiskReviewService.java:64-81` | INFERRED (designed to be unreachable) |
| Optimistic `version` mismatch under a held row lock | — | `IllegalStateException` → `500` (guard against a should-never-happen case) | `MoneyMovementService.java:284, 293`; `WalletTransferService.java:441, 456` | IMPLEMENTED |

### 5.5.6 Idempotency errors

| Situation | Response |
| --- | --- |
| New key | The movement runs; the outcome is stored before commit |
| Same key, same hash, completed | Replay of the stored outcome (current `correlationId` and `timestamp`) |
| Same key, different hash | `409 IDEMPOTENCY_KEY_REUSED` |
| Concurrent duplicate | Waits on the lock, then replays |
| Expired record (24 h) | Treated as absent; the business row's unique `(customer, key)` is the final guard |
| Validation error, `KYC_REQUIRED`, 404, `SELF_TRANSFER`, `SYSTEM_ERROR`, timeout | Rethrown and not stored, so a retry runs fresh |

The engine logs nothing (`IdempotencyEngine.java:80`). Flow: [04 §1](04-algorithmic-logic-and-control-flow.md#1-idempotency-engine). Status: IMPLEMENTED.

### 5.5.7 Concurrency errors

| Race | Outcome | Status |
| --- | --- | --- |
| Money movements on the same wallets | Serialised by the lock order ([04 §0.3](04-algorithmic-logic-and-control-flow.md#03-global-lock-order)); a lock timeout gives `500` | IMPLEMENTED |
| Two uses of one refresh token | No grace period: the second use counts as reuse, which revokes the session (401) | IMPLEMENTED |
| Concurrent wrong OTP guesses | Counted under the challenge row lock | IMPLEMENTED |
| Login racing a lockout or a password change | `resetFailures` refuses → 401 | IMPLEMENTED |
| Concurrent password changes or resets | Compare-and-swap on the old hash → 401 or `INVALID_RESET_TOKEN` | IMPLEMENTED |
| Staff decision after the deadline | V4 guard → `409 INVALID_TRANSFER_STATE` | IMPLEMENTED |

## 5.6 Security architecture

### 5.6.1 Trust boundaries

Browser → nginx (`127.0.0.1:5173`) → backend (`127.0.0.1:8080`) → PostgreSQL and Mailpit. There is no HTTPS locally, and it is required for any deployment (MVP-ADR-05; doc 06 §4). There are no internal network APIs (MVP-ADR-04). Boundary detail: [01 §6](01-overview-and-scope.md#6-system-and-trust-boundaries).

### 5.6.2 Request filter chain

The order of the application's own filters is IMPLEMENTED (`@Order` annotations and `SecurityConfig.java:166-233`). The positions of Spring Security's built-in filters, and the order between the `user` and `money` limiters, are INFERRED from framework defaults.

```mermaid
flowchart TD
    C["Browser (SPA)"] --> N["nginx :5173: CSP, nosniff, DENY, no-referrer, overwrites X-Forwarded-For, /internal/ returns 404"]
    N --> T["Tomcat RemoteIpValve: X-Forwarded-For trusted only from TRUSTED_PROXIES"]
    T --> F1["CorrelationIdFilter: accept or generate X-Correlation-Id"]
    F1 --> F2{"InternalPathBlockingFilter: path is /internal?"}
    F2 -- yes --> E404["404 NOT_FOUND"]
    F2 -- no --> S0["Spring Security FilterChainProxy"]
    S0 --> H["HeaderWriterFilter: X-Frame-Options DENY, Referrer-Policy no-referrer"]
    H --> RA{"RateLimitFilter auth: /api/v1/auth/** per IP"}
    RA -- "over limit" --> E429a["429 RATE_LIMITED + Retry-After"]
    RA -- ok --> CS{"CookieEndpointCsrfFilter: POST /auth/refresh or /auth/logout"}
    CS -- "no X-Requested-With or Origin not allowed" --> E403c["403 FORBIDDEN, audited CSRF_REFUSED"]
    CS -- ok --> CO{"CorsFilter with JsonCorsProcessor"}
    CO -- "foreign Origin" --> E403o["403 FORBIDDEN, logged only"]
    CO -- ok --> B{"BearerTokenAuthenticationFilter: RS256, kid, exp, iss, session check"}
    B -- "invalid token" --> E401["401 UNAUTHORIZED"]
    B -- "valid or no token" --> RU{"RateLimitFilter user: authenticated, not /auth/**"}
    RU -- "over limit" --> E429b["429 RATE_LIMITED"]
    RU -- ok --> RM{"RateLimitFilter money: POST deposits, withdrawals, transfers"}
    RM -- "over limit" --> E429c["429 RATE_LIMITED"]
    RM -- ok --> AZ{"AuthorizationFilter via RoutedAuthorization"}
    AZ -- "anonymous on protected path" --> E401b["401 UNAUTHORIZED"]
    AZ -- "wrong role on existing endpoint" --> E403r["403 FORBIDDEN, audited ACCESS_DENIED"]
    AZ -- allowed --> D["DispatcherServlet"]
    D --> PA{"@PreAuthorize role check"}
    PA -- denied --> E403m["403 FORBIDDEN"]
    PA -- ok --> V["Controller: @Valid DTO, header parsing"]
    V --> SV["Application service: ownership-scoped SQL, @Transactional"]
    SV -- exception --> G["GlobalExceptionHandler: error body"]
    SV -- ok --> OK["2xx response"]
```

Preflight `OPTIONS` requests skip all three rate limiters (`RateLimitFilter.java:56-59`). The CSRF filter matches `POST` only.

### 5.6.3 Path authorisation rules

**IMPLEMENTED** (`SecurityConfig.java:69-128, 234-255`). The rules are evaluated in order and the first match wins. Each controller's `@PreAuthorize` is a second layer.

| # | Matcher | Rule |
| --- | --- | --- |
| 1 | `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/v3/api-docs/**`, `/error` | permit all |
| 2 | `POST /api/v1/auth/{register,login,refresh,verify-otp,resend-otp,forgot-password,reset-password}` | permit all |
| 3 | `/api/v1/auth/logout`, `/api/v1/auth/change-password` | any authenticated user |
| 4 | `/api/v1/admin/kyc/**`, `/api/v1/admin/transfer-reviews/**` | `COMPLIANCE_OFFICER`, on existing endpoints |
| 5 | `/api/v1/admin/customers/**` | `ADMIN`, on existing endpoints |
| 6 | `/api/v1/admin/**` (anything else) | deny all, on existing endpoints |
| 7 | `/api/v1/{customers,kyc,wallet,wallets,transfers,transactions}/**` | `CUSTOMER`, on existing endpoints |
| 8 | `/api/v1/**` (anything else) | `CUSTOMER`, on existing endpoints (closed to staff by default) |
| 9 | anything else | authenticated |

"On existing endpoints" means the rule applies only where a handler exists:
- An authenticated request with no matching handler falls through to the generic 404.
- A path that has a handler for a different method still counts as existing, so a wrong role gets 403, not a 405 that would reveal the path.
- Lookup failures fail closed (`RoutedAuthorization.java:48-80`).

## 5.7 Security control table

STRIDE ids come from doc 03 §4.2. "Accepted" means the gap is listed in doc 06 §4 or in an ADR. Every entry in the last column is **PROPOSED**. Status is **IMPLEMENTED** unless the row says otherwise.

| # | Control | Threat | Existing protection | How it works | Code location | Remaining gaps | Recommended improvement (PROPOSED) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | In-memory rate limiting | T1 brute force, T22 DoS | per IP on `/auth/**`; per user elsewhere; per customer on money POSTs | Fixed window per key, starting at the key's first request (1 minute). Limits: `app.rate-limit.auth-requests-per-minute-per-ip` (10), `other-requests-per-minute-per-user` (300), `money-requests-per-minute-per-customer` (30). Memory bound `max-tracked-keys` (100,000). When full, a new key is refused rather than an existing window evicted. Keys are the IPv4 address or the IPv6 /64. Returns 429 with `Retry-After` | `RateLimiter.java`; `RateLimitFilter.java`; `SecurityConfig.java:196-233`; `ClientAddresses.java:40-52` | Accepted: single instance only, reset on restart (MVP-ADR-06); a full table means 429 for up to a minute. INFERRED: unauthenticated requests outside `/auth/**` are not limited | A distributed limiter before running more than one instance; a coarse per-IP limit on unauthenticated paths |
| 2 | PostgreSQL rate limiting | T1, T22, enumeration | wallet-lookup windows; OTP counters | Lookup: sliding windows `app.wallet.lookup.per-user` (10) and `per-ip` (30) over `window` (1 m). A not-found transfer recipient also counts. OTP: resend cooldown, hourly cap and a 24-hour used-up cap, decided under an identifier lock. A limited OTP send sends nothing and still returns 202 | `WalletLookupService.java:305-322`; `OtpService.java:63-96` | Accepted: one NAT shares the per-IP window (MVP-ADR-20); anyone can use up a victim's OTP allowance for 24 h (MVP-ADR-23) | none |
| 3 | JWT access token | T2 forged or stolen JWT | RS256 only; `kid` = `JWT_KID`; `exp` with zero skew; `iss`; session check on each request | `NimbusJwtDecoder` restricted to RS256. Claim validators run first, then the session validator. Claims: `sub`, `roles`, `sid`, `jti`, `iss`, `iat`, `exp`. Lifetime is the lesser of `access-ttl` (15 m) and the session's remaining time | `JwtDecoderConfiguration.java:28-81`; `AccessTokenIssuer.java:31-44` | Accepted: one key, no JWKS, no KMS, no rotation | `kid` overlap rotation once a secret manager is in place |
| 4 | Session validity on each request | T2 | revocation takes effect at once | `SessionService#isActive`: the session must exist, belong to `sub`, be unrevoked, and its user must be `ACTIVE`. An idle session (`idle-timeout`, 30 m) is revoked as `IDLE_TIMEOUT` | `SessionService.java:88-112` | INFERRED: no code sets an account to `FROZEN` or `SUSPENDED`, and a wallet freeze does not end sessions | — |
| 5 | Refresh-token lifecycle | T2 | HttpOnly cookie; rotation; reuse detection; absolute cap | 32 random bytes from `SecureRandom`, stored as HMAC-SHA256 with `REFRESH_TOKEN_PEPPER`. Locks: session row, then token row. Presenting a used token revokes the whole session (`TOKEN_REUSE`). Each new token inherits the earlier expiry, giving an absolute cap of `refresh-ttl` (7 d). Cookie: `refresh_token; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. The token is never in a response body | `SessionService.java:138-311`; `AuthController.java:46-47, 234-250` | Accepted: if a refresh response is lost, the next refresh counts as reuse and ends the session (MVP-ADR-14) | — |
| 6 | OTP | T23 | keyed hash, short life, attempt cap, identical failures | 6 digits from `SecureRandom`. Stored as HMAC-SHA256 with `OTP_HMAC_SECRET`, bound to the identifier and the purpose. Constant-time comparison. Settings from `app.auth.otp.*`. A resend cancels the previous code. `REGISTRATION` also requires the password. Every failure returns `400 INVALID_OTP` | `OtpService.java:55-163`; `KeyedHasher.java:29-49` | Accepted: phone squatting; burning a victim's OTP allowance | — |
| 7 | Password hashing and lockout | T1 | Argon2id; password policy; history; lockout; uniform timing | Argon2id with `app.auth.argon2.*`, NFC-normalised input, a fair semaphore of `max-concurrent-hashes` (4), and never inside a transaction. Unknown and locked accounts get a dummy verify. Policy 12–128 characters, history 5. Lockout after `max-failed-attempts` (5) for `duration` (15 m) | `PasswordHasher.java`; `LoginService.java`; `PasswordService.java` | Accepted: no breached-password check; no MFA or step-up (MVP-ADR-12) | Breached-password check (doc 03 T1) |
| 8 | Password reset | T1, T23 | single-use hashed token | 32 random bytes, stored as an HMAC, valid for `reset-ttl` (15 m). A reset revokes every session. Only `ACTIVE` accounts are eligible | `PasswordService.java:110-214` | — | — |
| 9 | RBAC | T4 privilege escalation | two layers | §5.6.3. Roles claim mapped to `ROLE_*`. Staff never hold `CUSTOMER` | `SecurityConfig.java`; `RoutedAuthorization.java` | Accepted: no maker-checker. Self-decisions are refused with 403 | — |
| 10 | Ownership and identical 404 | T3 IDOR | caller-scoped SQL | The customer id comes from the JWT `sub`. Repositories filter by owner inside the statement. A miss always returns `ApiException.notFound()` | `KycApplicationRepository.java:85, 97`; `TransferCancellationService.java:118`; `TransferQueryService.java:107` | — | — |
| 11 | Staff provisioning | T4, T21 | no staff endpoints; startup runner only | `STAFF_*_EMAIL` / `PASSWORD` are read raw and must be set in pairs. They are checked against the email and password policy; an error names the variable and stops startup. An existing account is never changed. A conflict is audited as `STAFF_BOOTSTRAP` / `DENIED` | `StaffBootstrapRunner.java:25-145` | INFERRED: staff passwords live in the container environment | One-time setup flow, or a forced password rotation after first login |
| 12 | CORS | T13 | allow-list; no credentials | `app.cors.allowed-origins` on `/api/**`. Methods GET, POST, PUT, DELETE, OPTIONS. Exposes `X-Correlation-Id` and `Retry-After`. `allowCredentials=false` | `SecurityConfig.java:259-278`; `JsonCorsProcessor.java` | — | Drop `DELETE`, which no endpoint uses |
| 13 | CSRF on cookie endpoints | T13 | `SameSite=Strict` plus header and `Origin` checks | `POST /auth/refresh` and `/auth/logout` need a non-blank `X-Requested-With` **and** an allow-listed `Origin`. A missing `Origin` is refused | `CookieEndpointCsrfFilter.java:13-60` | — | — |
| 14 | SQL injection | T13; T7 | parameterised `JdbcClient`; separate DB roles | Every query uses bound parameters. The only string concatenation joins compile-time constants. The runtime role cannot `ALTER` or disable triggers | `*/persistence/**`; `V1` | — | Static check against non-constant SQL strings |
| 15 | XSS and CSP | T13 | CSP at nginx; React escaping; tokens kept out of script reach | CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. No `dangerouslySetInnerHTML`. The access token lives in memory only; the refresh cookie is HttpOnly | `frontend/nginx.conf:30-33`; `frontend/src/auth/tokenStore.ts:3` | INFERRED: the backend itself sends no CSP (only matters for local direct access to :8080) | — |
| 16 | Security headers | T13 | set by nginx and by Spring Security | nginx: `nosniff`, `DENY`, `no-referrer`, CSP, `server_tokens off`. Backend: frame `DENY`, `no-referrer`, plus Spring defaults (INFERRED) | `nginx.conf:22, 30-42`; `SecurityConfig.java:177-180` | Accepted: no HSTS, no Permissions-Policy | Add both together with HTTPS |
| 17 | PII and masking | T12 | masked output; `toString` redaction | Email `a***@domain`; phone `***` plus the last 4 digits; document reference masked; legal name and wallet number masked in lookups. Records override `toString` | `user/domain/Masking.java`; MVP-ADR-20 | Accepted: no field-level encryption (MVP-ADR-12) | — |
| 18 | Logging rules | T12 | JSON logs; MDC correlation id; no values | Logstash format. Filters never log header values, keys, addresses or user ids. `logServerErrorDetail=false`. nginx does not log query strings | `application.yaml:24-27, 90-94`; `nginx.conf:3-17, 51-56`; `*LogsIT` tests | INFERRED: the catch-all logs full stack traces | — |
| 19 | Audit logging | T21 (repudiation) | append-only `audit.audit_logs` | `record` (`MANDATORY`) and `recordIndependently` (`REQUIRES_NEW`). Correlation id and client IP on every row. `ACCESS_DENIED` capped; `CSRF_REFUSED` never capped | `AuditService.java`; `AccessDenialAuditService.java`; `V6` | Accepted: the cap is per instance; 7-year retention is a target | — |
| 20 | Money integrity | T5 double spend, T6 lost update, T7 tampering | one transaction; ordered locks; `version` columns; DB triggers and grants | Append-only triggers on the ledger, deposits, withdrawals, risk and audit tables. `REVOKE UPDATE, DELETE, TRUNCATE` from `wallet_app`. Deferred balanced-transaction trigger. Transfer state guard. `search_path` pinned in triggers ([02 §2](02-database-schema-design.md#2-common-mechanics)) | `V1`–`V6` | Accepted: no ledger hash checksums; the backend container holds the `wallet_owner` password | A separate migration job so the runtime never holds owner credentials |
| 21 | Reconciliation | T7, T9 | hourly read-only check | REPEATABLE READ snapshot; mismatches logged at ERROR ([04 §7](04-algorithmic-logic-and-control-flow.md#7-reconciliation)) | `ReconciliationService.java` | Accepted: no alert routing | — |
| 22 | Secrets management | T24 | required environment secrets | `JWT_PRIVATE_KEY` (base64 PKCS#8 RSA, at least 2048 bits), `JWT_KID`, and `OTP_HMAC_SECRET` / `REFRESH_TOKEN_PEPPER` (at least 32 bytes each). A missing or invalid value names the variable, never the value. No defaults. DB credentials default to empty, so startup fails | `RequiredSecrets.java:16-163`; `.env.example` (placeholders only) | Accepted: secrets are plain environment variables; no secret manager | Secret manager before deployment |
| 23 | Actuator and API-docs exposure | information disclosure | minimal exposure | Only `health` and `info`, with `show-details: never`. springdoc is off by default and on only in the `local` profile. nginx proxies only `/actuator/health` | `application.yaml:74-88, 359-365`; `application-local.yaml:13-15` | INFERRED: Compose defaults to the `local` profile, so `/v3/api-docs` is reachable on 127.0.0.1:8080 | Use a non-`local` profile beyond local demos |
| 24 | No `/internal/**` | T11 | two blocks | The backend filter matches the decoded, normalised path. nginx also returns 404 | `InternalPathBlockingFilter.java`; `nginx.conf:68-71` | — | — |
| 25 | Trusted proxies and client IP | T1, T22 (spoofed IP) | Tomcat trusts `X-Forwarded-For` only from listed proxies | `server.tomcat.remoteip.internal-proxies: ${TRUSTED_PROXIES:}` (empty means trust nobody). nginx overwrites `X-Forwarded-For`. The address is parsed without a DNS lookup | `application.yaml:62-68`; `compose.yaml`; `ClientAddresses.java` | — | — |
| 26 | Dependency and secret scanning | T24, T25 | CI `security.yml` | Gitleaks over the full history; OWASP Dependency-Check (CVSS 7 or above fails); npm audit gate; actions pinned by SHA; containers run as non-root | `.github/workflows/security.yml` | Accepted: no SAST, image scanning or SBOM | Add them (doc 04 §4.1) |
| 27 | Error non-disclosure | T3, T12 | generic messages; identical 401 and 404 | §5.1–§5.3 | `GlobalExceptionHandler.java`; `ApiErrorController.java` | INFERRED: 406 and some binding exceptions return 500 | Explicit 406 mapping (a new code would need a doc 06 entry) |

## 5.8 Known gaps

### Accepted (doc 06 §4 or an ADR)

1. The in-memory rate limiter works for a single instance only.
2. When the limiter table is full, new auth clients get 429.
3. No maximum request body size.
4. No HSTS, no Permissions-Policy, and no HTTPS locally.
5. No breached-password check, no MFA, no step-up authentication.
6. One JWT signing key, with no JWKS, KMS or rotation.
7. No field-level encryption.
8. No ledger hash checksums.
9. No SAST, image scanning or SBOM.
10. Reconciliation has no alert routing.
11. The `ACCESS_DENIED` cap is per instance.
12. The backend holds the `wallet_owner` password.
13. Phone squatting and OTP-allowance burn.
14. Callers behind one NAT share the per-IP lookup window.
15. The risk rules are public in the repository.
16. Investigations cannot be listed or closed.

### Found in this review (INFERRED, not accepted anywhere)

17. 406 and some binding exceptions return `500 SYSTEM_ERROR`.
18. `ReviewAlreadyRecordedException` is not mapped and would return `500`.
19. No code sets `auth.users.status` to `FROZEN` or `SUSPENDED`.
20. Unauthenticated requests outside `/auth/**` are not rate-limited by the application.

## Recommendations

Every PROPOSED item is in the last column of [§5.7](#57-security-control-table). They are also ranked in [07 Recommended improvements](07-traceability-and-open-questions.md#recommended-improvements).

## Discrepancies, gaps and open questions

The items found in this area are consolidated in [07](07-traceability-and-open-questions.md):

| Source ids in this area | What they cover |
| --- | --- |
| D-1 to D-8 | 422 vs 500; `ReviewAlreadyRecordedException` javadoc; freeze wording in MVP-ADR-23; `SERVICE_DEGRADED`; the doc 02 §1.8 title; missing generic codes in doc 02 §1.7; "placeholder secrets" wording; superseded reset-token wording |
| G-1 to G-12 | the gaps listed in §5.8 |
| OQ-1 to OQ-6 | body size; the 406 mapping; account freeze; `ReviewAlreadyRecordedException` mapping; doc 02 annotations; unauthenticated rate limiting |
