# 05 — Error Handling and Security Constraints

| Field | Value |
| --- | --- |
| Document | 05 — Error Handling and Security Constraints |
| Version | 0.2 |
| Baseline commit | `d7d904a7f4f7cbd55342cbbb3def445dbd38a152` (`main`); docs 02 and 05–08 from the working tree of `chore/docs-refresh` |
| Date | 2026-12-22 |
| Status | Draft (as-built specification) |
| Previous version | 0.1, baseline `27dca4b`, 2026-11-27 ([revisions/2026-11-27-27dca4b](revisions/2026-11-27-27dca4b/05-error-handling-and-security-constraints.md)) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [03 API](03-api-interface-specification.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

`This document is based on the code under `backend/src/main/java/com/portfolio/wallet/**`, migrations V1–V15, `application.yaml`, `application-local.yaml`, `compose.yaml`, `frontend/nginx.conf`, `.github/workflows/security.yml`, docs 02, 03 and 06 (including MVP-ADR-26 to -29 and the MVP-ADR-19 and -23 amendments), and doc 08 §4F–§4L (PRs 8–12).` No commands or tests were run for it. Status labels are explained in the [README](README.md#status-labels).

## 5.1 Error response model

### 5.1.1 Body

**IMPLEMENTED.** Every error, whatever produces it, uses one record, `ApiErrorResponse` (`common/web/ApiErrorResponse.java:13-26`). This matches doc 02 §1.7 and MVP-ADR-19.

| Field | Type | Nullable | Source |
| --- | --- | --- | --- |
| `success` | boolean | no | always `false` |
| `errorCode` | string | no | `ErrorCode.name()` |
| `message` | string | no | A fixed, generic text from the code. It never contains a secret, a token or a rejected value (`ApiException.java:3-6`, `GlobalExceptionHandler#body`) |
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

A 429 response also carries `Retry-After`, in whole seconds and at least 1 (`JsonSecurityErrorHandler#tooManyRequests`, `GlobalExceptionHandler#handleRateLimited`, `RateLimitedException.java:18-21` clamps to at least 1).

A `413 PAYLOAD_TOO_LARGE` answered by nginx (the body never reached the backend) uses the same five fields, written by nginx itself. Its `correlationId` is nginx's `$request_id` (a hex string, not a UUID) and its `timestamp` is `$time_iso8601` (`frontend/nginx.conf:41-47`; MVP-ADR-26). Status: IMPLEMENTED. INFERRED from the same lines: this response has no `X-Correlation-Id` header. The request id is written to the nginx access log instead (`nginx.conf:17-19`).

### 5.1.2 Correlation id

**IMPLEMENTED** (`CorrelationIdFilter.java:25-55`, `CorrelationId.java:14-30`).

- The filter runs at `Ordered.HIGHEST_PRECEDENCE`, before Spring Security, so 401, 403 and 429 bodies carry the id too.
- A client `X-Correlation-Id` is accepted only if it matches `[A-Za-z0-9._-]{1,64}`, which prevents log injection. Any other value is replaced by a random UUID.
- The id is put in the MDC under `correlationId` and echoed in the response header.
- On the ERROR dispatch the original id is reused.

### 5.1.3 Who writes error bodies

| Producer | Runs | Codes | Evidence |
| --- | --- | --- | --- |
| nginx | before the backend, on every proxied path | `413 PAYLOAD_TOO_LARGE` (body over `client_max_body_size 1m`), JSON written by nginx | `frontend/nginx.conf:37-47` |
| `InternalPathBlockingFilter` | servlet filter at `HIGHEST_PRECEDENCE + 1`, before security | `404 NOT_FOUND` | `InternalPathBlockingFilter.java:23-50` |
| `RequestBodyLimitFilter` | servlet filter at `HIGHEST_PRECEDENCE + 2`, before security, rate limiting and MVC, on every path | `413 PAYLOAD_TOO_LARGE` | `RequestBodyLimitFilter.java:52-124` |
| `RateLimitFilter` (3 instances) | inside the security chain | `429 RATE_LIMITED` | `RateLimitFilter.java:61-76`; `SecurityConfig.java:205-242` |
| `CookieEndpointCsrfFilter` | inside the security chain | `403 FORBIDDEN` | `CookieEndpointCsrfFilter.java:45-60` |
| `JsonCorsProcessor` | inside the security chain (`CorsFilter`) | `403 FORBIDDEN` | `JsonCorsProcessor.java:25-29`; `SecurityConfig.java:175-176` |
| `JsonSecurityErrorHandler` | entry point and access-denied handler | `401`, `403`, `429` | `JsonSecurityErrorHandler.java:40-83`; `SecurityConfig.java:185, 193-194` |
| `GlobalExceptionHandler` | `@RestControllerAdvice` | every code thrown by services, plus framework mappings | `GlobalExceptionHandler.java` |
| `ApiErrorController` | `/error` (container error dispatch) | a generic code per status (§5.3) | `ApiErrorController.java` |

Spring Boot's own error details are switched off: `server.error.include-message: never`, `include-stacktrace: never`, `include-exception: false` (`application.yaml:65-68`). Status: IMPLEMENTED.

## 5.2 `GlobalExceptionHandler`: exception → status → code

**IMPLEMENTED.** File: `common/web/GlobalExceptionHandler.java`.

| # | Handler | Exception | HTTP | `errorCode` | Message (verbatim) | Side effects |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `handleRateLimited` | `RateLimitedException` | 429 | `RATE_LIMITED` | `Too many requests` | sets `Retry-After` |
| 2 | `handleApi` | `ApiException` | `errorCode.status()` | the exception's code | the exception's message | `FORBIDDEN` writes an `ACCESS_DENIED` audit row |
| 3 | `handleValidation` | `MethodArgumentNotValidException` | 400 | `VALIDATION_ERROR` | `<field>: <constraint message>` for the first field error, else `Request validation failed` | — |
| 4 | `handleUnreadable` | `HttpMessageNotReadableException` | 400 | `VALIDATION_ERROR` | `Malformed request body` | — |
| 5 | `handleMissingHeader` | `MissingRequestHeaderException` | 400 | `VALIDATION_ERROR` | `<header>: header is required` | — |
| 6 | `handleMissingParameter` | `MissingServletRequestParameterException` | 400 | `VALIDATION_ERROR` | `<param>: parameter is required` | — |
| 7 | `handleMissingCookie` | `MissingRequestCookieException` | 400 | `VALIDATION_ERROR` | `<cookie>: cookie is required` | — |
| 8 | `handleMethodValidation` | `HandlerMethodValidationException` | 400 | `VALIDATION_ERROR` | `<param>: invalid value` | — |
| 9 | `handleTypeMismatch` | `MethodArgumentTypeMismatchException` (for example a non-UUID path id) | 400 | `VALIDATION_ERROR` | `<name>: invalid value` | — |
| 10 | `handleMediaType` | `HttpMediaTypeNotSupportedException` | 415 | `UNSUPPORTED_MEDIA_TYPE` | `Unsupported media type` | — |
| 11 | `handleAccessDenied` | `AccessDeniedException` | 401 when anonymous, otherwise 403 | `UNAUTHORIZED` / `FORBIDDEN` | `Authentication required` / `Access denied` | 403 is audited; 401 is logged only |
| 12 | `handleAuthentication` | `AuthenticationException` | 401 | `UNAUTHORIZED` | `Authentication required` | INFO log |
| 13 | `handleNotFound` | `NoResourceFoundException` | 404 | `NOT_FOUND` | `Resource not found` | — |
| 14 | `handleMethod` | `HttpRequestMethodNotSupportedException` | 405 | `METHOD_NOT_ALLOWED` | `Method not allowed` | — |
| 15a | `handleUnexpected` | a Spring `ErrorResponse` with a 4xx status and no handler above (for example `HttpMediaTypeNotAcceptableException`, `UnsatisfiedServletRequestParameterException`, `NoHandlerFoundException`) | Spring's status | `ErrorStatuses#codeFor` (406 → `VALIDATION_ERROR`) | `ErrorStatuses#messageFor` (`Invalid request` for `VALIDATION_ERROR`) | DEBUG log with the exception class only (PR 14) |
| 15b | `handleUnexpected` | any other `Exception`, a 5xx `ErrorResponse` included | 500 | `SYSTEM_ERROR` | `An unexpected error occurred` | ERROR log with the stack trace (server side only) |

- `PAYLOAD_TOO_LARGE` never reaches this handler: the body-size filter answers before MVC (§5.1.3). Status: IMPLEMENTED (`RequestBodyLimitFilter.java:79-93`).
- Row 11 is also reached by `AuditLogController#category` (`AuditLogController.java:117-131`). It throws `AccessDeniedException` for a token that holds both staff roles or neither, so the caller gets `403 FORBIDDEN` and an audited `ACCESS_DENIED`, not the union of both categories. Status: IMPLEMENTED. INFERRED: unreachable with provisioned accounts, because a staff token carries one role.
- Validation order for paged staff reads: `@Min`/`@Max` on `page` and `size` in `AuditLogController.java:94-95` and `InvestigationController.java:69-71` run as method validation first (row 8, message `<param>: invalid value`). The service's own page and size messages (`AuditLogReadService.java:69-70`, `InvestigationService.java:56-57`) can therefore only be reached by non-HTTP callers. Status: INFERRED from Spring MVC built-in method validation.
- `ApiException.notFound()` (`ApiException.java:21-25`) is the only factory for a missing resource. It is used both for resources that do not exist and for resources owned by another user (doc 03 T3; MVP-ADR-19). Status: IMPLEMENTED.
- **PR 14 (doc 06 MVP-ADR-19 amendment of 2026-12-26):** every row writes its body as `application/json`, whatever `Accept` says; before, an error for a client that did not accept JSON escaped to the container as `500 SYSTEM_ERROR` (measured over real HTTP: `GET /wallet` before KYC with `Accept: text/html`). In row 15, a Spring `ErrorResponse` with a 4xx status (`HttpMediaTypeNotAcceptableException` 406, `UnsatisfiedServletRequestParameterException`, other binding failures, `NoHandlerFoundException`) keeps its status under the code and generic message of `ApiErrorController` (shared `ErrorStatuses`), with no error log; a 5xx `ErrorResponse` stays `500 SYSTEM_ERROR`. `ConstraintViolationException` stays `500` by decision: it cannot come from HTTP. Before any of this, `JsonAcceptInterceptor` (registered for `/api/**` by `ApiWebConfig`) refuses a controller request whose `Accept` rules out JSON with `406`, using Spring's `produces` matching, so a money movement can never commit behind a `406` (P14-Q7). Status: IMPLEMENTED (`GlobalExceptionHandler`, `ErrorStatuses`, `JsonAcceptInterceptor`; `GlobalExceptionHandlerTest`, `AcceptNegotiationIT`, `AcceptBeforeWorkIT`).
- The catch-all logs the full exception. A `DataAccessException` message contains SQL text but no bound values, because all queries are parameterised. PostgreSQL error detail is turned off (`logServerErrorDetail: false`). Status: INFERRED.

## 5.3 `ApiErrorController` (errors raised before MVC)

**IMPLEMENTED** (`ApiErrorController.java`; the status-to-code-and-message table is `ErrorStatuses.java`, shared with `GlobalExceptionHandler` since PR 14). The controller reads only `RequestDispatcher.ERROR_STATUS_CODE`. It never copies the original message, exception or path into the response. It is public and `@Hidden` from OpenAPI.

| Container status | `errorCode` | Message |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | `Authentication required` |
| 403 | `FORBIDDEN` | `Access denied` |
| 404, or no status (direct `/error`) | `NOT_FOUND` | `Resource not found` |
| 405 | `METHOD_NOT_ALLOWED` | `Method not allowed` |
| 413 | `PAYLOAD_TOO_LARGE` | `Request body too large` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Unsupported media type` |
| 429 | `RATE_LIMITED` | `Too many requests` |
| any other 4xx | `VALIDATION_ERROR` (keeps the status) | `Invalid request` |
| 5xx | `SYSTEM_ERROR` (keeps the status) | `An unexpected error occurred` |

## 5.4 Error-code catalogue

**IMPLEMENTED.** `common.error.ErrorCode` (`ErrorCode.java:16-91`) declares **44** codes. There are two new codes since v0.1:
- `PAYLOAD_TOO_LARGE` (PR 8; MVP-ADR-19 amendment 2026-11-28; MVP-ADR-26).
- `INVALID_INVESTIGATION_STATE` (PR 10; MVP-ADR-19 amendment 2026-11-28).

PR 11 (MVP-ADR-28) and PR 12 (MVP-ADR-29) add no code. The **Returned?** column comes from a search of `backend/src/main/java` for code uses outside the enum and outside `@ApiError` annotations.

### 5.4.1 Generic codes (MVP additions, MVP-ADR-19)

| Code | HTTP | Meaning | Returned by | Returned? |
| --- | --- | --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Malformed or invalid input. Names the field, never the value | Every endpoint with input. Service-level sources: password policy, registration email size, `Idempotency-Key` missing or not a UUID v4, paging, wallet-number format, staff reason text (`WalletStatusService.java:166-178`), KYC fields, investigation `status`/`outcome` (`InvestigationService.java:85-92, 158-164`), audit-log filters (`AuditLogReadService.java:58-70, 142-174`), customer search "exactly one field", email or wallet-number format (`CustomerSearchService.java:79-81, 180-192`; counted toward the limit and audited, §5.5.1). Also `ApiErrorController` for any other 4xx container status | yes |
| `UNAUTHORIZED` | 401 | Missing, invalid, expired or revoked credential. The body is identical on every path | Every signed-in endpoint; `login` (`LoginService.java:206`); `refresh` (`SessionService.java:331`); `change-password` with a wrong current password (`PasswordService.java:354`) | yes |
| `FORBIDDEN` | 403 | Wrong role, CSRF refusal, foreign `Origin`, or a business refusal | Role rules and `@PreAuthorize`; the cookie-endpoint CSRF filter; CORS; a reviewer deciding their own KYC application (`KycReviewService.java:196`); a reviewer who is a party to the transfer (`TransferReviewDecisionService.java:131`); an audit-log read with a token that does not hold exactly one staff role (`AuditLogController.java:117-131`) | yes |
| `NOT_FOUND` | 404 | Missing resource or another user's resource (identical response); unmapped path; `/internal/**` | `ApiException.notFound()` (`ApiException.java:21-25`) in the profile, KYC, KYC review, transfer query, cancel, review decision, review query, lookup and wallet-transfer services; staff freeze and unfreeze (`WalletStatusService.java:109, 123`); investigation detail and close (`InvestigationService.java:109, 153`); customer search and status read, where an unknown account, a wrong check digit, a staff account and a `PENDING_VERIFICATION` account are all identical (`CustomerSearchService.java:214-217, 336-343`; MVP-ADR-29 B-Q3) | yes |
| `METHOD_NOT_ALLOWED` | 405 | Wrong method on an existing path | framework (`GlobalExceptionHandler#handleMethod`; `ErrorStatuses#codeFor`) | yes |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Body is not `application/json` | framework (`GlobalExceptionHandler#handleMediaType`) | yes |
| `PAYLOAD_TOO_LARGE` | 413 (`HttpStatus.CONTENT_TOO_LARGE`) | Request body over `app.http.max-request-body` (`application.yaml:98-99`; `1MB`, which Spring reads as 1 MiB). Message `Request body too large` | `RequestBodyLimitFilter` on every path, before security (`RequestBodyLimitFilter.java:79-91, 116-124`); `ApiErrorController` for a container 413 (`ErrorStatuses#codeFor, #messageFor`); nginx (`nginx.conf:41-47`) | yes; never audited |
| `RATE_LIMITED` | 429 | Over a limit; `Retry-After` is set | In-memory filters; lookup, transfer and ADMIN customer search through `RateLimitedException` (`CustomerSearchService.java:322-327`) | yes |

### 5.4.2 Wallet and money movement

| Code | HTTP | Meaning | Returned by | Returned? |
| --- | --- | --- | --- | --- |
| `INSUFFICIENT_BALANCE` | 409 | Available balance is below the amount | withdrawals; transfers | yes; stored and replayed |
| `DAILY_LIMIT_EXCEEDED` | 409 | Over the Asia/Bangkok daily limit (`app.limits.*.daily`) | deposits, withdrawals, transfers | yes; stored |
| `SINGLE_LIMIT_EXCEEDED` | 409 | Over `app.limits.*.maximum-per-transaction` | deposits, withdrawals, transfers | yes; stored |
| `WALLET_FROZEN` | 409 | The caller's own wallet is not `ACTIVE` | deposits, withdrawals; lookup caller; transfer sender | yes; stored for money POSTs |
| `WALLET_NOT_FOUND` | 404 | The caller has no wallet yet | wallet reads (`WalletQueryService.java:96`); customer self-freeze (`WalletStatusService.java:90`) | yes |
| `SELF_TRANSFER` | 409 | The recipient is the sender's own `ACTIVE` wallet | transfers (`WalletLookupService.java:338`) | yes |
| `INVALID_TRANSFER_STATE` | 409 | The transfer is no longer `PENDING_REVIEW`, or its deadline passed during the statement | cancel (`TransferCancellationService.java:120, 147`); staff approve and reject (`TransferReviewDecisionService.java:135, 142`; `HeldTransferDecider.java:320`) | yes |
| `BENEFICIARY_BLOCKED` | 409 | Target scope only | none | **no** |
| `RISK_BLOCKED` | 403 | Risk decision `BLOCK` | transfers | yes; stored together with the `BLOCKED` row |
| `INVALID_AMOUNT` | 400 | More than 2 decimals, more than 17 integer digits, not positive, or below the minimum | deposits, withdrawals, transfers | yes |
| `CURRENCY_MISMATCH` | 400 | A currency other than THB | deposits, withdrawals, transfers | yes |
| `IDEMPOTENCY_KEY_REUSED` | 409 | The same key with a different request hash, or a transfer key already bound to a different transfer | money POSTs (`IdempotencyEngine.java:239`) | yes |
| `SERVICE_DEGRADED` | 503 | Target degraded mode; does not apply to the MVP (MVP-ADR-03) | none | **no** |

### 5.4.3 KYC

| Code | HTTP | Meaning | Returned by | Returned? |
| --- | --- | --- | --- | --- |
| `KYC_REQUIRED` | 403 | A money or lookup endpoint called before KYC approval | deposits, withdrawals, lookup, transfers | yes; never stored |
| `KYC_ALREADY_ACTIVE` | 409 | A non-final application already exists | `POST /kyc/applications` (`KycApplicationService.java:76`) | yes |
| `INVALID_KYC_STATE` | 409 | The application or profile is in the wrong state for the action | `PUT /customers/me`; KYC update and submit; admin approve and reject; approval when a wallet already exists | yes |

### 5.4.4 Investigations

| Code | HTTP | Meaning | Returned by | Returned? |
| --- | --- | --- | --- | --- |
| `INVALID_INVESTIGATION_STATE` | 409 | Closing an investigation that is no longer `OPEN`. Message `The investigation is no longer OPEN`. An unknown id is the generic `404` | `POST /api/v1/admin/investigations/{investigationId}/close` (`InvestigationService.java:144-156`; conditional update `InvestigationRepository.java:159-171`) | yes; no `Idempotency-Key`, so a repeat gets this `409` and changes nothing |

### 5.4.5 Authentication

| Code | HTTP | Meaning | Returned by | Returned? |
| --- | --- | --- | --- | --- |
| `INVALID_OTP` | 400 | Any OTP failure. Message: `Invalid or expired code` | `verify-otp` (`RegistrationService.java:203`; `PasswordService.java:159`) | yes |
| `INVALID_RESET_TOKEN` | 400 | Unknown, expired, used or superseded reset token, or an account that can no longer reset | `reset-password` (`PasswordService.java:338`) | yes |
| `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED` | 400 | — | none | **no**; unused by decision (MVP-ADR-23; `ErrorCode.java:58-61`) |
| `ACCOUNT_LOCKED` | 403 | — (a locked account gets the same 401 as a wrong password) | none | **no**; unused by decision |

### 5.4.6 Target scope (kept for contract completeness)

These codes are declared in `ErrorCode.java:64-78` and **never returned**: `QR_EXPIRED` (409), `MERCHANT_NOT_APPROVED` (409), `REFUND_EXCEEDS_PAYMENT` (409), `CARD_NOT_FOUND` (404), `CARD_DECLINED` (409), `CARD_EXPIRED` (409), `BILLER_UNAVAILABLE` (409), `BILL_INQUIRY_FAILED` (502), `BILL_PAYMENT_PENDING` (409), `FACE_MISMATCH` (409), `LIVENESS_FAILED` (409), `VERIFICATION_ATTEMPTS_EXCEEDED` (429), `CONSENT_REQUIRED` (403).

### 5.4.7 System

| Code | HTTP | Meaning | Returned? |
| --- | --- | --- | --- |
| `SYSTEM_ERROR` | 500 | Unexpected failure, failed risk assessment, lock or statement timeout, or an unmapped database constraint failure | yes (catch-all `GlobalExceptionHandler#handleUnexpected`; explicit in `RiskAssessmentService.java:173`, `TransferService.java:330, 342`); never stored for a key |

**Summary.** 26 codes are returned and 18 are declared but never returned: `BENEFICIARY_BLOCKED`, `SERVICE_DEGRADED`, `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `ACCOUNT_LOCKED` and the 13 target-scope codes. Adding a code needs a doc 06 entry (MVP-ADR-19).

*Correction to v0.1:* it said "22 thrown and 20 never thrown" out of 42. Its own tables gave 24 and 18.

## 5.5 Error categories

### 5.5.1 Validation (400)

Checks run in this order:
0. Body size, before security (§5.6.2): a body over `app.http.max-request-body` (1 MiB) gets `413 PAYLOAD_TOO_LARGE` whatever the path or credentials, so an unauthenticated oversized request gets `413`, not `401` (MVP-ADR-26; `RequestBodyLimitFilter.java:79-93`).
1. Media type and body parsing.
2. Bean validation: the first field error only.
3. Controller-level header parsing. `Idempotency-Key` must be a canonical UUID v4. A missing key gives `Idempotency-Key: header is required`; a malformed one gives `Idempotency-Key: must be a UUID v4` (`IdempotencyKeyHeader.java:22-41`).
4. Service rules: `VALIDATION_ERROR`, `INVALID_AMOUNT`, `CURRENCY_MISMATCH`. Money is parsed with `setScale(2, RoundingMode.UNNECESSARY)`, so a non-zero third decimal is rejected, never rounded (`Money.java:44-58`).

Status: IMPLEMENTED. Related points:
- `/auth/refresh` without its cookie returns the generic 401, not 400 (`AuthController.java:189, 205`).
- The ADMIN customer search deliberately has no Bean Validation (`CustomerSearchRequest.java:5-10`). The service counts the attempt first, then validates. A `400` there is counted toward the search limit and audited with `outcome` `INVALID` (`CustomerSearchService.java:164-173`; MVP-ADR-29 B-Q5).
- The audit-log read refuses an invalid filter before reading or writing anything; a refused read writes no `AUDIT_LOG_READ` row (`AuditLogReadService.java:120-126`).
- A body within the limit but of unknown length (chunked) is buffered by the filter and passed on (`RequestBodyLimitFilter.java:84-91`).

### 5.5.2 Authentication (401)

**IMPLEMENTED.** Every cause returns the same body: `UNAUTHORIZED` / `Authentication required`.

| Cause | Where |
| --- | --- |
| Missing, malformed, tampered or expired bearer token; wrong `kid` or `iss`; inactive session | resource server, then `JsonSecurityErrorHandler#commence` |
| Anonymous caller reaching a role rule | `GlobalExceptionHandler#handleAccessDenied` or the entry point |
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
| Staff audit-log read outside the caller's category | not visible: the category's action list is in every query's `WHERE`, so `actorId`/`resourceId` only narrow within it; an `action` filter outside it is `400 VALIDATION_ERROR` (`AuditLogRepository.java:118-131`; `AuditLogReadService.java:154-156`; MVP-ADR-28) | the successful read is audited as `AUDIT_LOG_READ` |
| Audit-log read with a token holding both or neither staff role | `403 FORBIDDEN` (`AuditLogController.java:117-131`) | audited `ACCESS_DENIED` (capped) |
| ADMIN customer search: staff account, `PENDING_VERIFICATION` account, unknown email or number, wrong check digit | identical `404 NOT_FOUND` (`CustomerSearchService.java:214-217`) | audited `CUSTOMER_SEARCH` with `outcome` `NOT_FOUND`, never the term |
| Business refusals `KYC_REQUIRED`, `RISK_BLOCKED` | 403 with that code | not audited as access denials (`GlobalExceptionHandler#handleApi`) |

### 5.5.4 Business refusals (409 / 403 / 400)

The money refusals that are stored for an `Idempotency-Key` are listed in `IdempotencyEngine.STORABLE_REJECTIONS`:

| Module | Stored refusals | Evidence |
| --- | --- | --- |
| wallet | `INSUFFICIENT_BALANCE`, `SINGLE_LIMIT_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `WALLET_FROZEN` | `IdempotencyService.java:40-43` |
| transfer | the four above plus `RISK_BLOCKED` | `TransferIdempotency.java:54-58` |

A stored refusal gets exactly one audit row, written in the same separate transaction (MVP-ADR-03 W5). Status: IMPLEMENTED.

Non-money business refusals are not stored for any key, because they take no `Idempotency-Key`. These are `INVALID_TRANSFER_STATE` on cancel and staff decisions, `INVALID_KYC_STATE`, and `INVALID_INVESTIGATION_STATE` (a repeated close gets the `409` and changes nothing; `InvestigationController.java:36-42`). Status: IMPLEMENTED.

### 5.5.5 Database errors

| Condition | SQLSTATE | Mapping | Evidence | Status |
| --- | --- | --- | --- | --- |
| `lock_timeout` (`app.database.lock-timeout`, 2 s) | `55P03` | catch-all → `500 SYSTEM_ERROR`; never stored; a retry with the same key runs fresh. Since PR 8 this is the default of **every** application connection (Hikari `options` startup parameter), not only of the D14 transactions, which still `SET LOCAL` it first | `application.yaml:100-110`; `DatabaseTimeoutConfiguration.java:45-108` (startup refuses to run unless a pooled connection carries both values, lines 61-95); `TransactionTimeouts#apply` (`TransactionTimeouts.java:59`) | IMPLEMENTED |
| `statement_timeout` (`app.database.statement-timeout`, 10 s) | `57014` | same as above | same | IMPLEMENTED |
| Advisory-lock wait of the ADMIN customer search | `55P03` | `500`; the D14 timeouts are applied before `pg_advisory_xact_lock` (`CustomerSearchService.java:155-157`; `CustomerSearchAttemptRepository.java:40-45`) | same | IMPLEMENTED |
| Transfer state guard (V4) | `23001` | caught in `HeldTransferDecider#update` → `409 INVALID_TRANSFER_STATE`; the whole transaction rolls back | `HeldTransferDecider.java:81-82, 309-334` | IMPLEMENTED |
| Append-only trigger | `23001` | `500`. Unreachable from application code | `V2:220-245` | INFERRED |
| Unbalanced ledger transaction (deferred trigger) | `23514` | `500` at commit | `V2:192-216` | INFERRED |
| Balance `CHECK >= 0` | `23514` | `500`; the last guard behind the domain checks | MVP-ADR-08 | INFERRED |
| Unique wallet per customer | `23505` | `CustomerAlreadyHasWalletException` → `409 INVALID_KYC_STATE` | `WalletService.java:86-101` | IMPLEMENTED |
| `uq_risk_reviews_transfer` | `23505` | `ReviewAlreadyRecordedException` → `409 INVALID_TRANSFER_STATE` in `HeldTransferDecider` (PR 14) | `RiskReviewService.java:64-81`; `HeldTransferDecider#record` | IMPLEMENTED (designed to be unreachable; `ReviewAlreadyRecordedIT`) |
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
| Two officers close the same investigation | The conditional `UPDATE … WHERE id = :id AND status = 'OPEN'` lets one win; the other updates 0 rows → `409 INVALID_INVESTIGATION_STATE` (`InvestigationRepository.java:159-171`; `InvestigationService.java:149-153`) | IMPLEMENTED (the row-lock wait and re-check are INFERRED from PostgreSQL READ COMMITTED) |
| Concurrent customer searches by one ADMIN | Serialised by a transaction-scoped advisory lock per admin, so count-then-insert cannot exceed the limit (`CustomerSearchAttemptRepository.java:36-45`) | IMPLEMENTED |

## 5.6 Security architecture

### 5.6.1 Trust boundaries

Browser → nginx (`http://localhost:5173`, the only browser origin allowed by default; bound to `127.0.0.1`) → backend (`127.0.0.1:8080`) → PostgreSQL and Mailpit. There is no HTTPS locally, and it is required for any deployment (MVP-ADR-05; doc 06 §4). There are no internal network APIs (MVP-ADR-04). Boundary detail: [01 §6](01-overview-and-scope.md#6-system-and-trust-boundaries).

### 5.6.2 Request filter chain

The order of the application's own filters is IMPLEMENTED (`@Order` annotations on `CorrelationIdFilter`, `InternalPathBlockingFilter` and `RequestBodyLimitFilter`; `SecurityConfig.java:171-242`). The positions of Spring Security's built-in filters, and the order between the `user` and `money` limiters, are INFERRED from framework defaults.

```mermaid
flowchart TD
    C["Browser (SPA)"] --> N0{"nginx :5173: body over 1m?"}
    N0 -- yes --> E413n["413 PAYLOAD_TOO_LARGE written by nginx, correlationId = request_id"]
    N0 -- no --> N["nginx: CSP, nosniff, DENY, no-referrer, overwrites X-Forwarded-For, /internal/ returns 404"]
    N --> T["Tomcat RemoteIpValve: X-Forwarded-For trusted only from TRUSTED_PROXIES"]
    T --> F1["CorrelationIdFilter: accept or generate X-Correlation-Id"]
    F1 --> F2{"InternalPathBlockingFilter: path is /internal?"}
    F2 -- yes --> E404["404 NOT_FOUND"]
    F2 -- no --> F3{"RequestBodyLimitFilter: body over app.http.max-request-body?"}
    F3 -- yes --> E413["413 PAYLOAD_TOO_LARGE, WARN log with declared size only"]
    F3 -- no --> S0["Spring Security FilterChainProxy"]
    S0 --> H["HeaderWriterFilter: X-Frame-Options DENY, Referrer-Policy no-referrer"]
    H --> RA{"RateLimitFilter auth: /api/v1/auth/** per IP"}
    RA -- "over limit" --> E429a["429 RATE_LIMITED + Retry-After"]
    RA -- ok --> CS{"CookieEndpointCsrfFilter: POST /auth/refresh or /auth/logout"}
    CS -- "no X-Requested-With or Origin not allowed" --> E403c["403 FORBIDDEN, audited CSRF_REFUSED"]
    CS -- ok --> CO{"CorsFilter with JsonCorsProcessor"}
    CO -- "foreign Origin" --> E403o["403 FORBIDDEN, logged only"]
    CO -- ok --> B{"BearerTokenAuthenticationFilter: RS256, kid, exp, iss, session check"}
    B -- "invalid token" --> E401["401 UNAUTHORIZED"]
    B -- "valid or no token" --> RU{"RateLimitFilter user: authenticated, not /auth/** or /actuator/health/**"}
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
    V --> SV["Application service: ownership-scoped SQL, @Transactional, PostgreSQL limits (lookup, OTP, customer search)"]
    SV -- exception --> G["GlobalExceptionHandler: error body"]
    SV -- ok --> OK["2xx response"]
```

Preflight `OPTIONS` requests skip all three in-memory rate limiters (`RateLimitFilter.java:56-59`). The CSRF filter matches `POST` only. The per-user limiter excludes `/api/v1/auth/**` and `/actuator/health/**` and does nothing for an anonymous request, whose key is null (`SecurityConfig.java:217-228, 308-316`).

### 5.6.3 Path authorisation rules

**IMPLEMENTED** (`SecurityConfig.java:69-137, 243-268`). The rules are evaluated in order and the first match wins. Each controller's `@PreAuthorize` is a second layer.

| # | Matcher | Rule |
| --- | --- | --- |
| 1 | `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/v3/api-docs/**`, `/error` | permit all |
| 2 | `POST /api/v1/auth/{register,login,refresh,verify-otp,resend-otp,forgot-password,reset-password}` | permit all |
| 3 | `/api/v1/auth/logout`, `/api/v1/auth/change-password` | any authenticated user |
| 4 | `/api/v1/admin/kyc/**`, `/api/v1/admin/transfer-reviews/**`, `/api/v1/admin/investigations/**` | `COMPLIANCE_OFFICER`, on existing endpoints (`InvestigationController.java:50`) |
| 5 | `/api/v1/admin/customers/**` (freeze, unfreeze, customer search, status read) | `ADMIN`, on existing endpoints (`CustomerWalletController.java:32`; `CustomerSearchController.java:36`) |
| 6 | `/api/v1/admin/audit-logs/**` | `ADMIN` or `COMPLIANCE_OFFICER`, on existing endpoints. The service then limits each role to its category (`AuditLogController.java:43`; MVP-ADR-28) |
| 7 | `/api/v1/admin/**` (anything else) | deny all, on existing endpoints |
| 8 | `/api/v1/{customers,kyc,wallet,wallets,transfers,transactions}/**` | `CUSTOMER`, on existing endpoints |
| 9 | `/api/v1/**` (anything else) | `CUSTOMER`, on existing endpoints (closed to staff by default) |
| 10 | anything else | authenticated |

"On existing endpoints" means the rule applies only where a handler exists:
- An authenticated request with no matching handler falls through to the generic 404.
- A path that has a handler for a different method still counts as existing, so a wrong role gets 403, not a 405 that would reveal the path.
- Lookup failures fail closed (`RoutedAuthorization.java:48-80`).

## 5.7 Security control table

STRIDE ids come from doc 03 §4.2. "Accepted" means the gap is listed in doc 06 §4 or in an ADR. Every entry in the last column is **PROPOSED**. Status is **IMPLEMENTED** unless the row says otherwise.

| # | Control | Threat | Existing protection | How it works | Code location | Remaining gaps | Recommended improvement (PROPOSED) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | In-memory rate limiting | T1 brute force, T22 DoS | per IP on `/auth/**`; per user elsewhere; per customer on money POSTs | Fixed window per key, starting at the key's first request (1 minute). Limits: `app.rate-limit.auth-requests-per-minute-per-ip` (10), `other-requests-per-minute-per-user` (300), `money-requests-per-minute-per-customer` (30). Memory bound `max-tracked-keys` (100,000). When full, a new key is refused rather than an existing window evicted. Keys are the IPv4 address or the IPv6 /64. The per-user limiter skips `/auth/**` and `/actuator/health/**`. Returns 429 with `Retry-After` | `RateLimiter.java`; `RateLimitFilter.java`; `SecurityConfig.java:205-242`; `application.yaml:331-340`; `ClientAddresses.java:40-52` | Accepted: single instance only, reset on restart (MVP-ADR-06); a full table means 429 for up to a minute. INFERRED: unauthenticated requests outside `/auth/**` are not limited (an anonymous key is null, `SecurityConfig.java:308-316`); since PR 8 their bodies are at least bounded by row 28 | A distributed limiter before running more than one instance; a coarse per-IP limit on unauthenticated paths |
| 2 | PostgreSQL rate limiting | T1, T22, enumeration | wallet-lookup windows; OTP counters; ADMIN customer search window | Lookup: sliding windows `app.wallet.lookup.per-user` (10) and `per-ip` (30) over `window` (1 m); a not-found transfer recipient also counts. OTP: resend cooldown, hourly cap and a 24-hour used-up cap, decided under an identifier lock; a limited OTP send sends nothing and still returns 202. **Customer search (MVP-ADR-29):** sliding window `app.admin.customer-search.limit` (10) per `window` (1 m) per ADMIN, keyed by the JWT subject, under `pg_advisory_xact_lock` per admin. Every request that reaches the service counts, a `400` included. Over the limit: `429` with `Retry-After` until the oldest attempt leaves, neither counted nor audited. Times are `statement_timestamp()`, set by the database. Purged hourly in batches of 500 | `WalletLookupService.java:305-322`; `OtpService.java:63-96`; `CustomerSearchService.java:154-178`; `CustomerSearchAttemptRepository.java:36-84`; `CustomerSearchProperties.java:14-49`; `application.yaml:134-146`; V15 | Accepted: one NAT shares the per-IP lookup window (MVP-ADR-20); anyone can use up a victim's OTP allowance for 24 h (MVP-ADR-23). The doc 06 §4 rate-limiting row was brought in line with MVP-ADR-29 in PR 13 (X-1, resolved) | — |
| 3 | JWT access token | T2 forged or stolen JWT | RS256 only; `kid` = `JWT_KID`; `exp` with zero skew; `iss`; session check on each request | `NimbusJwtDecoder` restricted to RS256. Claim validators run first, then the session validator. Claims: `sub`, `roles`, `sid`, `jti`, `iss`, `iat`, `exp`. Lifetime is the lesser of `access-ttl` (15 m) and the session's remaining time | `JwtDecoderConfiguration.java:28-81`; `AccessTokenIssuer.java:31-44` | Accepted: one key, no JWKS, no KMS, no rotation | `kid` overlap rotation once a secret manager is in place |
| 4 | Session validity on each request | T2 | revocation takes effect at once | `SessionService#isActive`: the session must exist, belong to `sub`, be unrevoked, and its user must be `ACTIVE`. An idle session (`idle-timeout`, 30 m) is revoked as `IDLE_TIMEOUT` | `SessionService.java:88-112` | Accepted (MVP-ADR-23 amendment, 2026-12-22): no code sets an account to `FROZEN` or `SUSPENDED` (suspension is not in the MVP; its rules are recorded for later), and a wallet freeze does not end sessions | Build suspension per the recorded rules when needed |
| 5 | Refresh-token lifecycle | T2 | HttpOnly cookie; rotation; reuse detection; absolute cap | 32 random bytes from `SecureRandom`, stored as HMAC-SHA256 with `REFRESH_TOKEN_PEPPER`. Locks: session row, then token row. Presenting a used token revokes the whole session (`TOKEN_REUSE`). Each new token inherits the earlier expiry, giving an absolute cap of `refresh-ttl` (7 d). Cookie: `refresh_token; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. The token is never in a response body | `SessionService.java:138-311`; `AuthController.java:46-47, 234-250` | Accepted: if a refresh response is lost, the next refresh counts as reuse and ends the session (MVP-ADR-14) | — |
| 6 | OTP | T23 | keyed hash, short life, attempt cap, identical failures | 6 digits from `SecureRandom`. Stored as HMAC-SHA256 with `OTP_HMAC_SECRET`, bound to the identifier and the purpose. Constant-time comparison. Settings from `app.auth.otp.*`. A resend cancels the previous code. `REGISTRATION` also requires the password. Every failure returns `400 INVALID_OTP` | `OtpService.java:55-163`; `KeyedHasher.java:29-49` | Accepted: phone squatting; burning a victim's OTP allowance | — |
| 7 | Password hashing and lockout | T1 | Argon2id; password policy; history; lockout; uniform timing | Argon2id with `app.auth.argon2.*`, NFC-normalised input, a fair semaphore of `max-concurrent-hashes` (4), and never inside a transaction. Unknown and locked accounts get a dummy verify. Policy 12–128 characters, history 5. Lockout after `max-failed-attempts` (5) for `duration` (15 m) | `PasswordHasher.java`; `LoginService.java`; `PasswordService.java`; `application.yaml:344-362` | Accepted: no breached-password check; no MFA or step-up (MVP-ADR-12) | Breached-password check (doc 03 T1) |
| 8 | Password reset | T1, T23 | single-use hashed token | 32 random bytes, stored as an HMAC, valid for `reset-ttl` (15 m). A reset revokes every session. Only `ACTIVE` accounts are eligible | `PasswordService.java:110-214` | — | — |
| 9 | RBAC | T4 privilege escalation | two layers; server-side audit categories | §5.6.3. Roles claim mapped to `ROLE_*`. Staff never hold `CUSTOMER`. The audit-log read is limited per role to an `AuditCategory` action list (ADMIN: accounts, sessions, access refusals, wallet status, email failures, customer search, audit reads; COMPLIANCE_OFFICER: KYC, money, risk, lookups, investigations). The list is in every query, and an action in neither list is shown to nobody | `SecurityConfig.java:243-268`; `RoutedAuthorization.java`; `AuditCategory.java:10-69`; `AuditLogRepository.java:116-131` | Accepted: no maker-checker (MVP-ADR-12). Self-decisions on KYC and transfer reviews are refused with 403; closing an investigation has no self-check (any compliance officer may close, MVP-ADR-24 Q13 / I-Q4) | — |
| 10 | Ownership and identical 404 | T3 IDOR; enumeration | caller-scoped SQL; one not-found factory | The customer id comes from the JWT `sub`. Repositories filter by owner inside the statement. A miss always returns `ApiException.notFound()`. Staff lookups use the same factory: an unknown customer and one without a wallet on freeze/unfreeze, an unknown investigation, and every customer-search miss (unknown, wrong check digit, staff account, `PENDING_VERIFICATION`) give the identical 404 | `ApiException.java:16-25`; `KycApplicationRepository.java:85, 97`; `TransferCancellationService.java:118`; `TransferQueryService.java:107`; `WalletStatusService.java:99-124`; `InvestigationService.java:109, 153`; `CustomerSearchService.java:214-217, 336-343` | Accepted (MVP-ADR-29): a successful search confirms that a customer exists; mitigated by exact match, ADMIN only, the limit and an audit row per search | — |
| 11 | Staff provisioning | T4, T21 | no staff endpoints; startup runner only | `STAFF_*_EMAIL` / `PASSWORD` are read raw and must be set in pairs. They are checked against the email and password policy; an error names the variable and stops startup. An existing account is never changed. A conflict is audited as `STAFF_BOOTSTRAP` / `DENIED` | `StaffBootstrapRunner.java:25-145` | INFERRED: staff passwords live in the container environment | One-time setup flow, or a forced password rotation after first login |
| 12 | CORS | T13 | allow-list; no credentials | `app.cors.allowed-origins` on `/api/**`. Methods GET, POST, PUT, DELETE, OPTIONS. Exposes `X-Correlation-Id` and `Retry-After`. `allowCredentials=false`. Max age 3600 s | `SecurityConfig.java:272-291`; `JsonCorsProcessor.java` | — | Drop `DELETE`, which no endpoint uses |
| 13 | CSRF on cookie endpoints | T13 | `SameSite=Strict` plus header and `Origin` checks | `POST /auth/refresh` and `/auth/logout` need a non-blank `X-Requested-With` **and** an allow-listed `Origin`. A missing `Origin` is refused. Every other endpoint, including the staff POSTs, authenticates with a bearer header, which a browser does not attach by itself | `CookieEndpointCsrfFilter.java:13-60`; `SecurityConfig.java:44-58, 200-204` | — | — |
| 14 | SQL injection | T13; T7 | parameterised `JdbcClient`; separate DB roles | Every query binds its values. Dynamic SQL is built only from constant fragments: the audit-log `WHERE` appends fixed column names with bound parameters. One startup check (`DatabaseTimeoutConfiguration#requireDefaults`) concatenates two numbers derived from typed `Duration` configuration, never request data. The runtime role cannot `ALTER` or disable triggers | `*/persistence/**`; `AuditLogRepository.java:112-150`; `DatabaseTimeoutConfiguration.java:76-95`; `V1` | — | Static check against non-constant SQL strings (allow-listing the startup check) |
| 15 | XSS and CSP | T13 | CSP at nginx; React escaping; tokens kept out of script reach | CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. No `dangerouslySetInnerHTML`. The access token lives in memory only; the refresh cookie is HttpOnly | `frontend/nginx.conf:35`; `frontend/src/auth/tokenStore.ts:3` | INFERRED: the backend itself sends no CSP (only matters for local direct access to :8080) | — |
| 16 | Security headers | T13 | set by nginx and by Spring Security | nginx: `nosniff`, `DENY`, `no-referrer`, CSP, `server_tokens off`; the backend's copies are hidden on proxied API paths so only nginx's single copy is sent. Backend: frame `DENY`, `no-referrer`, plus Spring defaults (INFERRED) | `nginx.conf:24, 32-35, 53-56`; `SecurityConfig.java:186-189` | Accepted: no HSTS, no Permissions-Policy | Add both together with HTTPS |
| 17 | PII and masking | T12 | masked output; `toString` redaction | Email: first character, `***`, `@` and the domain. Phone: `***` plus the last 4 digits. Document reference masked. Legal name (first name plus last-name initial) and wallet number (`*******` plus the last 4 digits) masked in lookups, transfer views, review views and the **customer search summary**, which never returns a balance, phone, date of birth, full name or full wallet number (MVP-ADR-29 B-Q2). Records override `toString` (`CustomerSearchRequest[]`, `Query[by=…]`). The audit-log read returns nine fields only: never `client_ip`, `device`, `old_value` or `new_value`, and `resourceId` only when it is a UUID or an email kind on `EMAIL` rows, so keyed email hashes are withheld (MVP-ADR-28 F6, A-Q2) | `user/domain/Masking.java`; `CustomerSummaries.java:47-56`; `CustomerSearchSummary.java`; `CustomerSearchRequest.java:27-30`; `CustomerSearchService.java:296-299`; `AuditLogReadService.java:200-228`; MVP-ADR-20, -28, -29 | Accepted: no field-level encryption (MVP-ADR-12) | — |
| 18 | Logging rules | T12 | JSON logs; MDC correlation id; no values | Logstash format. Filters never log header values, keys, addresses or user ids. `logServerErrorDetail=false`. The body-size refusal logs the declared size only, never the body. The customer-search limit logs neither the admin id nor any term, and no search term is ever logged. nginx logs paths without query strings, with its `$request_id`, and logs the lookup path only at `crit` | `application.yaml:24-27, 87-90`; `RequestBodyLimitFilter.java:116-117`; `CustomerSearchService.java:71, 159-162`; `RateLimitFilter.java:69-70`; `nginx.conf:3-19, 65-70`; `*LogsIT` tests | INFERRED: the catch-all logs full stack traces | — |
| 19 | Audit logging | T21 (repudiation) | append-only `audit.audit_logs`; staff reads audited | `record` (`MANDATORY`) and `recordIndependently` (`REQUIRES_NEW`). Correlation id and client IP on every row. `ACCESS_DENIED` capped; `CSRF_REFUSED` never capped. Since v0.1: `INVESTIGATION_CLOSE`; `AUDIT_LOG_READ` (one row per successful read, filters as `newValue`, written after the query so a read never lists itself; none for a refused read); `CUSTOMER_SEARCH` and `CUSTOMER_WALLET_READ` (`newValue {by, outcome}`, customer id only when found, never the term; `CUSTOMER_SEARCH` is written for every counted request, including a counted `400`) | `AuditService.java`; `AccessDenialAuditService.java`; `AuditLogReadService.java:109-140, 230-247`; `CustomerSearchService.java:166-177, 237-260`; `InvestigationService.java:155`; `V6`, `V14` | Accepted: the cap is per instance; 7-year retention is a target | — |
| 20 | Money integrity | T5 double spend, T6 lost update, T7 tampering | one transaction; ordered locks; `version` columns; DB triggers and grants | Append-only triggers on the ledger, deposits, withdrawals, risk and audit tables. `REVOKE UPDATE, DELETE, TRUNCATE` from `wallet_app`. Deferred balanced-transaction trigger. Transfer state guard. `search_path` pinned in triggers ([02 §2](02-database-schema-design.md#2-common-mechanics)) | `V1`–`V6` | Accepted: no ledger hash checksums; the backend container holds the `wallet_owner` password | A separate migration job so the runtime never holds owner credentials |
| 21 | Reconciliation | T7, T9 | hourly read-only check | REPEATABLE READ snapshot; mismatches logged at ERROR ([04 §7](04-algorithmic-logic-and-control-flow.md#7-reconciliation)) | `ReconciliationService.java` | Accepted: no alert routing | — |
| 22 | Secrets management | T24 | required environment secrets | `JWT_PRIVATE_KEY` (base64 PKCS#8 RSA, at least 2048 bits), `JWT_KID` (`[A-Za-z0-9._-]{1,64}`), and `OTP_HMAC_SECRET` / `REFRESH_TOKEN_PEPPER` (base64 of at least 32 bytes each). A missing or invalid value names the variable, never the value, and carries no cause. No defaults. DB and Flyway credentials default to empty, so startup fails | `RequiredSecrets.java:16-97, 119-163`; `application.yaml:21-23, 36-37`; `.env.example` (placeholders only) | Accepted: secrets are plain environment variables; no secret manager. The startup check covers format and size only, so a well-formed value copied from an example would still be accepted (doc 06 §4) | Secret manager before deployment; refuse known example values at startup |
| 23 | Actuator and API-docs exposure | information disclosure | minimal exposure | Only `health` and `info`, with `show-details: never`. springdoc is off by default and on only in the `local` profile. nginx proxies only `/actuator/health` | `application.yaml:70-84, 388-392`; `application-local.yaml:13-15`; `nginx.conf:87-90` | INFERRED: Compose defaults to the `local` profile (`compose.yaml:40`), so `/v3/api-docs` is reachable on 127.0.0.1:8080 | Use a non-`local` profile beyond local demos |
| 24 | No `/internal/**` | T11 | two blocks | The backend filter matches the decoded, normalised path. nginx also returns 404 | `InternalPathBlockingFilter.java:33-50`; `nginx.conf:83-85` | — | — |
| 25 | Trusted proxies and client IP | T1, T22 (spoofed IP) | Tomcat trusts `X-Forwarded-For` only from listed proxies | `server.tomcat.remoteip.internal-proxies: ${TRUSTED_PROXIES:}` (empty means trust nobody). Compose names only nginx's fixed address. nginx overwrites `X-Forwarded-For`. The address is parsed without a DNS lookup | `application.yaml:56-64`; `compose.yaml:58, 87`; `nginx.conf:59, 76`; `ClientAddresses.java` | — | — |
| 26 | Dependency and secret scanning | T24, T25 | CI `security.yml` | Gitleaks over the full history; OWASP Dependency-Check (CVSS 7 or above fails); npm audit gate; actions pinned by SHA; containers run as non-root | `.github/workflows/security.yml` | Accepted: no SAST, image scanning or SBOM | Add them (doc 04 §4.1) |
| 27 | Error non-disclosure | T3, T12 | generic messages; identical 401 and 404; size-only 413 | §5.1–§5.3. The `413` depends only on the size, so it reveals nothing about the path, and the identical-401 rule holds for requests within the limit (MVP-ADR-26) | `GlobalExceptionHandler.java`; `ApiErrorController.java`; `RequestBodyLimitFilter.java` | INFERRED: 406 and some binding exceptions return 500 | Explicit 406 mapping (a new code would need a doc 06 entry) |
| 28 | Request body size limit | T22 DoS (memory and parsing) | 1 MiB on every path, before security; same limit at nginx | `app.http.max-request-body` (checked at startup: positive and below 2 GiB). A declared `Content-Length` over the limit is refused unread. A body of unknown length is read to at most limit + 1 byte; over that it is refused, otherwise it is passed on buffered without a copy. nginx `client_max_body_size 1m` answers its own JSON 413. No audit row | `RequestBodyLimitFilter.java:52-124`; `application.yaml:95-99`; `nginx.conf:37-47`; MVP-ADR-26 | Accepted (doc 06 §4): no edge limit at a WAF or load balancer. INFERRED: the nginx 413 carries no `X-Correlation-Id` header and its id is not a UUID | Edge limit at the WAF or load balancer when deployed |
| 29 | Database lock and statement timeouts | T22 (resource exhaustion), T5/T6 lock pile-ups | bounded waits on every application connection | `lock_timeout` 2 s and `statement_timeout` 10 s as pool startup parameters for every application connection. Startup refuses to run unless a pooled connection carries both. D14 transactions still `SET LOCAL` them first. Flyway's own DataSource is unaffected. A timeout is `500 SYSTEM_ERROR`, never stored for a key | `DatabaseTimeoutConfiguration.java:16-108`; `TransactionTimeouts.java:59`; `application.yaml:100-110` | Accepted (doc 08 §4F.7): more `500`s under contention; no global raise | — |
| 30 | Staff audit-log read exposure | T12 information disclosure, T4 | category filter, field allow-list, bounded range, audited reads | `from` required; `to` defaults to server time; ISO-8601 with an offset; half-open, at most 31 × 24 h; four-digit years; UUIDs in canonical form only; `resource` `[A-Z_]{1,60}`; `result` one of three. One `REPEATABLE READ` snapshot. A page past the end runs no page query | `AuditLogReadService.java:45-251`; `AuditLogController.java:31-132`; `AuditLogRepository.java:62-150`; MVP-ADR-28 | INFERRED (doc 08a open item, cited in `AuditLogRepository.java:71-77`): OFFSET pages can shift between requests; no data-exposure effect | — |
| 31 | ADMIN customer search anti-enumeration | T12, enumeration of customers | exact match, identical 404, PostgreSQL limit, audit, ADMIN only | `POST` with a body so no term is in a URL, access log or history. Exactly one of email (canonical, whitespace stripped, registration's email rules) or 11-digit wallet number (check digit verified without a wallet query). Masked summary (row 17). Status read by customer id, not counted by the limit, audited as `CUSTOMER_WALLET_READ` | `CustomerSearchController.java:22-94`; `CustomerSearchService.java:34-345`; MVP-ADR-29 | Accepted (MVP-ADR-29 "Security implications"): a hit confirms that a customer exists. The status read is not limited beyond the in-memory 300/min per user | — |

## 5.8 Known gaps

### Accepted (doc 06 §4 or an ADR)

1. The in-memory rate limiter works for a single instance only (MVP-ADR-06).
2. When the limiter table is full, new auth clients get 429.
3. No HSTS, no Permissions-Policy, and no HTTPS locally.
4. No breached-password check, no MFA, no step-up authentication.
5. One JWT signing key, with no JWKS, KMS or rotation.
6. No field-level encryption.
7. No ledger hash checksums.
8. No SAST, image scanning or SBOM.
9. Reconciliation has no alert routing.
10. The `ACCESS_DENIED` cap is per instance.
11. The backend holds the `wallet_owner` password.
12. Phone squatting and OTP-allowance burn (MVP-ADR-23).
13. Callers behind one NAT share the per-IP lookup window (MVP-ADR-20).
14. The risk rules are public in the repository (MVP-ADR-24).
15. Account suspension is not built; nothing sets `auth.users.status` to `FROZEN` or `SUSPENDED`, and a wallet freeze does not end sessions (MVP-ADR-23 amendment, 2026-12-22).
16. The startup secret check covers format and size only; a well-formed copied example value is accepted (doc 06 §4).
17. A customer-search hit confirms that the customer exists (MVP-ADR-29).
18. The body-size limit has no edge (WAF or load balancer) counterpart (doc 06 §4).

### Closed since v0.1

- "No maximum request body size": closed by MVP-ADR-26 (PR 8), §5.7 row 28.
- "Investigations cannot be listed or closed": closed by the MVP-ADR-24 Q13 amendment (PR 10).
- "No code sets `auth.users.status` to `FROZEN` or `SUSPENDED`": now accepted (item 15).
- Staff could read audit rows only in the database: closed by MVP-ADR-28 (PR 11).

### Found in this review (INFERRED, not accepted anywhere)

19. **Closed (PR 14):** 406 and Spring's other client errors are mapped, and every error body is JSON whatever `Accept` says; `ConstraintViolationException` stays `500` by decision (§5.2).
20. **Closed (PR 14):** `ReviewAlreadyRecordedException` returns `409 INVALID_TRANSFER_STATE` (§5.5.5).
21. Unauthenticated requests outside `/auth/**` are not rate-limited by the application.
22. The nginx `413` carries nginx's `$request_id` (not a UUID) as `correlationId` and no `X-Correlation-Id` header.
23. Service-level `page`/`size` messages on the staff reads cannot be reached over HTTP, because the controller `@Min`/`@Max` fire first with `<param>: invalid value` (§5.2).

## Recommendations

Every PROPOSED item is in the last column of [§5.7](#57-security-control-table). They are also ranked in [07 Recommended improvements](07-traceability-and-open-questions.md#recommended-improvements).

## Discrepancies, gaps and open questions

The items found in this area are consolidated in [07](07-traceability-and-open-questions.md):

| Source ids in this area | What they cover |
| --- | --- |
| D-1 to D-8 (v0.1) | 422 vs 500; `ReviewAlreadyRecordedException` javadoc; freeze wording in MVP-ADR-23 (**resolved** by the 2026-12-22 amendment); `SERVICE_DEGRADED`; the doc 02 §1.8 title; missing generic codes in doc 02 §1.7; "placeholder secrets" wording (doc 06 §4 reworded in the working tree; recheck at the next baseline); superseded reset-token wording |
| X-1 to X-3 (v0.2) | doc 06 §4 rate-limit row omitted the customer search (**resolved** in PR 13); doc 06 §4 "checked in PR 7" heading vs PR 8–12 rows (heading **resolved** in PR 13; its audit row still omits the staff-read actions); v0.1 catalogue count |
| G-1 to G-12 (v0.1) | the gaps in §5.8 (body size, investigations and account status now closed or accepted) |
| OQ-1 to OQ-6 (v0.1) | body size (**decided**, MVP-ADR-26); the 406 mapping; account freeze (**decided**, MVP-ADR-23 amendment); `ReviewAlreadyRecordedException` mapping; doc 02 annotations; unauthenticated rate limiting |
