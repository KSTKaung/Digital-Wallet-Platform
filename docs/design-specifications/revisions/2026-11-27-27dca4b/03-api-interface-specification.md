# 03 — API Interface Specification

| Field | Value |
| --- | --- |
| Document | 03 — API Interface Specification |
| Version | 0.1 |
| Baseline commit | `27dca4b33c94e3d94926be08c066f3a4f1540789` (`main`) |
| Date | 2026-11-27 |
| Status | Draft (as-built specification) |
| Related documents | [README](README.md) · [01 Overview](01-overview-and-scope.md) · [02 Database](02-database-schema-design.md) · [04 Logic](04-algorithmic-logic-and-control-flow.md) · [05 Security](05-error-handling-and-security-constraints.md) · [06 UI/UX](06-ui-ux-and-form-design-specification.md) · [07 Traceability](07-traceability-and-open-questions.md) |

**Sources, in order of evidence:**
1. Controllers and DTO records under `backend/src/main/java/com/portfolio/wallet/**/web`, plus the services they call.
2. `SecurityConfig` and `application.yaml`.
3. `openapi/openapi.json`, then docs 06 and 02.

Status labels are explained in the [README](README.md#status-labels). Error-code semantics are in [05 §5.4](05-error-handling-and-security-constraints.md#54-error-code-catalogue). Processing logic is in [04](04-algorithmic-logic-and-control-flow.md).

## 1. API conventions

### 1.1 Base path, surfaces and transport

| Item | Value | Status / evidence |
| --- | --- | --- |
| Base path | `/api/v1` | IMPLEMENTED (every `@RequestMapping`) |
| Versioning | URI versioning; a breaking change would go under `/api/v2` | DOCUMENTED doc 02 §1.9 |
| Content type | Request and response bodies are `application/json`. Anything else gets `415` | IMPLEMENTED |
| Public non-API paths | `/actuator/health`, `/actuator/health/**`, `/actuator/info`, `/v3/api-docs/**` (only in the `local` profile), `/error` (hidden from OpenAPI). `/internal/**` returns `404` | IMPLEMENTED `SecurityConfig:69-71`; `application.yaml:74-88, 361-363` |
| Operations | 40 operations on 37 paths, all in `openapi/openapi.json` | IMPLEMENTED |
| Unknown path | Signed in: the generic `404`. Anonymous: `401` | IMPLEMENTED `RoutedAuthorization` |

### 1.2 Authentication and roles

| Item | Value | Status / evidence |
| --- | --- | --- |
| Header | `Authorization: Bearer <access-token>` | IMPLEMENTED |
| Token | JWT signed with RS256. The `kid` header must match. Claims: `sub` (user id), `roles` (bare names, mapped to `ROLE_*`), `sid` (session id), `iss` = `app.jwt.issuer` | IMPLEMENTED `JwtDecoderConfiguration:22-58` |
| Session check | Every authenticated request checks that its `sid` session is still active | IMPLEMENTED `SessionValidator` |
| Lifetimes | `app.auth.token.access-ttl` (15 m), `refresh-ttl` (7 d), `reset-ttl` (15 m); `app.auth.session.idle-timeout` (30 m) | IMPLEMENTED `application.yaml:344-350` |
| Stale bearer token | Ignored on the 7 public auth POSTs | IMPLEMENTED `SecurityConfig:305-310` |
| Roles | `CUSTOMER`, `ADMIN`, `COMPLIANCE_OFFICER`. Role table: [05 §5.6.3](05-error-handling-and-security-constraints.md#563-path-authorisation-rules) | IMPLEMENTED |
| Wrong role | `403 FORBIDDEN`, audited (`ACCESS_DENIED`, capped) | IMPLEMENTED |
| 401 body | Always `UNAUTHORIZED` / `Authentication required` | IMPLEMENTED |

### 1.3 Cookie endpoints

| Item | Value |
| --- | --- |
| Cookie | `refresh_token`, with `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` and `Max-Age` equal to the remaining session lifetime. Set by `login` and `refresh`; cleared by `logout` and `change-password` |
| In a response body | Never. `TokenResponse` holds only `accessToken` and `expiresIn` |
| CSRF guard | `POST /auth/refresh` and `POST /auth/logout` need a non-blank `X-Requested-With` **and** an `Origin` that is exactly in `app.cors.allowed-origins`. A missing `Origin` is refused. A refusal returns `403` and is audited `CSRF_REFUSED` |
| CORS | Origins from `APP_CORS_ALLOWED_ORIGINS`. Methods: GET, POST, PUT, DELETE, OPTIONS. Allowed headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `X-Correlation-Id`, `X-Requested-With`. Exposed headers: `X-Correlation-Id`, `Retry-After`. `allowCredentials=false` |

Status: IMPLEMENTED (`AuthController:46-47, 234-250`; `CookieEndpointCsrfFilter:45-60`; `SecurityConfig:259-278`).

### 1.4 `Idempotency-Key`

| Item | Value | Status / evidence |
| --- | --- | --- |
| Where | Required only on `POST /wallet/deposits`, `POST /wallet/withdrawals` and `POST /transfers`. Not used by cancel, review actions, freeze or KYC | IMPLEMENTED `WalletController:128, 159`; `TransferController:122` |
| Format | Canonical UUID v4, RFC 4122 variant, either case | IMPLEMENTED `IdempotencyKeyHeader:21-27` |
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
| `429 RATE_LIMITED` and `500 SYSTEM_ERROR` | every operation |
| `401 UNAUTHORIZED` | endpoints that need a bearer token |
| `403 FORBIDDEN` | endpoints guarded by a role |
| `400 VALIDATION_ERROR` (malformed or invalid body) and `415` | endpoints that take a body |
| `400` (id is not a UUID) | endpoints with a UUID path id |
| identical `404 NOT_FOUND` | endpoints with a UUID path id, when the id is unknown or belongs to another user |

Status: IMPLEMENTED (`OpenApiDocumentation#customize:86-127`).

### 1.7 Rate limits

| Scope | Limit (configuration key, default) | Store |
| --- | --- | --- |
| `/api/v1/auth/**` (all methods) | `app.rate-limit.auth-requests-per-minute-per-ip` (10/min per IP; IPv6 /64) | in memory |
| Every other authenticated path (not `/auth/**`, not health) | `app.rate-limit.other-requests-per-minute-per-user` (300/min) | in memory |
| Money POSTs (on top of the above) | `app.rate-limit.money-requests-per-minute-per-customer` (30/min) | in memory |
| Wallet lookup and transfer recipient resolution | `app.wallet.lookup.per-user` (10) and `per-ip` (30) per `window` (1 m), sliding | PostgreSQL |
| OTP resend | `app.auth.otp.resend-cooldown` (60 s), `max-resends-per-hour` (5); still returns `202` when limited | PostgreSQL |

A `429` always carries `Retry-After` in seconds. Preflight `OPTIONS` requests are never limited. The in-memory limiters are correct only for a single instance (MVP-ADR-06). Status: IMPLEMENTED.

### 1.8 Pagination

- **Response shape:** `{ "items": [...], "page": { "page": int, "size": int, "totalElements": long, "totalPages": long } }`. `page` counts from 0 (`PageResponse:5-20`).
- **Parameters:** `page` (default 0, `@Min(0)`) and `size` (default 20, between 1 and 100). Out of range gives `400`.
- **Sorting:** fixed for each endpoint. There is no sort parameter.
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

All examples below are synthetic. `00000000001` fails the Luhn check, so a real lookup of it returns 404. The limit numbers are the `application.yaml` defaults and are given for illustration only; configuration is the source of truth (MVP-ADR-18).

## API inventory

Idempotent column legend:
- **Key:** requires `Idempotency-Key`, with replay.
- **Safe:** read-only.
- **Repeat-safe:** repeating the call has no further effect.
- **No:** a repeat gets `409`, creates something new, or rotates state.

| # | Method | Path | Controller#method | Module | Roles | Idempotent |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | POST | `/api/v1/auth/register` | `AuthController#register` | auth | public | No (identical response) |
| 2 | POST | `/api/v1/auth/verify-otp` | `AuthController#verifyOtp` | auth | public | No |
| 3 | POST | `/api/v1/auth/resend-otp` | `AuthController#resendOtp` | auth | public | No (always 202) |
| 4 | POST | `/api/v1/auth/forgot-password` | `AuthController#forgotPassword` | auth | public | No (always 202) |
| 5 | POST | `/api/v1/auth/reset-password` | `AuthController#resetPassword` | auth | public | No (single-use token) |
| 6 | POST | `/api/v1/auth/change-password` | `AuthController#changePassword` | auth | any signed-in | No |
| 7 | POST | `/api/v1/auth/login` | `AuthController#login` | auth | public | No |
| 8 | POST | `/api/v1/auth/refresh` | `AuthController#refresh` | auth | public (cookie + CSRF) | No (rotates) |
| 9 | POST | `/api/v1/auth/logout` | `AuthController#logout` | auth | any signed-in (+ CSRF) | No |
| 10 | GET | `/api/v1/customers/me` | `CustomerController#profile` | user | CUSTOMER | Safe (creates an empty row on first call) |
| 11 | PUT | `/api/v1/customers/me` | `CustomerController#update` | user | CUSTOMER | Repeat-safe |
| 12 | POST | `/api/v1/kyc/applications` | `KycController#create` | user | CUSTOMER | No (`409 KYC_ALREADY_ACTIVE`) |
| 13 | PUT | `/api/v1/kyc/applications/{id}` | `KycController#edit` | user | CUSTOMER (owner) | Repeat-safe while DRAFT |
| 14 | GET | `/api/v1/kyc/applications/{id}` | `KycController#get` | user | CUSTOMER (owner) | Safe |
| 15 | POST | `/api/v1/kyc/applications/{id}/submit` | `KycController#submit` | user | CUSTOMER (owner) | No |
| 16 | GET | `/api/v1/kyc/status` | `KycController#status` | user | CUSTOMER | Safe |
| 17 | GET | `/api/v1/wallet` | `WalletController#wallet` | wallet | CUSTOMER | Safe |
| 18 | GET | `/api/v1/wallet/balance` | `WalletController#balance` | wallet | CUSTOMER | Safe |
| 19 | GET | `/api/v1/wallet/status` | `WalletController#status` | wallet | CUSTOMER | Safe |
| 20 | GET | `/api/v1/wallet/limits` | `WalletController#limits` | wallet | CUSTOMER | Safe |
| 21 | POST | `/api/v1/wallet/freeze` | `WalletController#freeze` | wallet | CUSTOMER | Repeat-safe |
| 22 | POST | `/api/v1/wallet/deposits` | `WalletController#deposit` | wallet | CUSTOMER | Key |
| 23 | POST | `/api/v1/wallet/withdrawals` | `WalletController#withdraw` | wallet | CUSTOMER | Key |
| 24 | GET | `/api/v1/wallets/lookup` | `WalletLookupController#lookup` | wallet | CUSTOMER | Safe (counted and audited) |
| 25 | POST | `/api/v1/transfers` | `TransferController#create` | transfer | CUSTOMER | Key |
| 26 | GET | `/api/v1/transfers` | `TransferController#list` | transfer | CUSTOMER | Safe |
| 27 | GET | `/api/v1/transfers/{id}` | `TransferController#get` | transfer | CUSTOMER (party) | Safe |
| 28 | GET | `/api/v1/transfers/{id}/status` | `TransferController#status` | transfer | CUSTOMER (party) | Safe |
| 29 | POST | `/api/v1/transfers/{id}/cancel` | `TransferController#cancel` | transfer | CUSTOMER (sender) | No |
| 30 | GET | `/api/v1/transactions` | `TransactionController#list` | transaction | CUSTOMER | Safe |
| 31 | POST | `/api/v1/admin/customers/{customerId}/freeze` | `CustomerWalletController#freeze` | admin | ADMIN | Repeat-safe |
| 32 | POST | `/api/v1/admin/customers/{customerId}/unfreeze` | `CustomerWalletController#unfreeze` | admin | ADMIN | Repeat-safe |
| 33 | GET | `/api/v1/admin/kyc/applications` | `KycReviewController#list` | admin | COMPLIANCE_OFFICER | Safe |
| 34 | GET | `/api/v1/admin/kyc/applications/{id}` | `KycReviewController#get` | admin | COMPLIANCE_OFFICER | Safe |
| 35 | POST | `/api/v1/admin/kyc/applications/{id}/approve` | `KycReviewController#approve` | admin | COMPLIANCE_OFFICER | No |
| 36 | POST | `/api/v1/admin/kyc/applications/{id}/reject` | `KycReviewController#reject` | admin | COMPLIANCE_OFFICER | No |
| 37 | GET | `/api/v1/admin/transfer-reviews` | `TransferReviewController#queue` | admin | COMPLIANCE_OFFICER | Safe |
| 38 | GET | `/api/v1/admin/transfer-reviews/{transferId}` | `TransferReviewController#get` | admin | COMPLIANCE_OFFICER | Safe |
| 39 | POST | `/api/v1/admin/transfer-reviews/{transferId}/approve` | `TransferReviewController#approve` | admin | COMPLIANCE_OFFICER | No |
| 40 | POST | `/api/v1/admin/transfer-reviews/{transferId}/reject` | `TransferReviewController#reject` | admin | COMPLIANCE_OFFICER | No |

Status: IMPLEMENTED. All 40 operationIds match `openapi/openapi.json`. Operations 18, 19 and 28 are never called by the SPA ([06 §8](06-ui-ux-and-form-design-specification.md#8-api-to-ui-mapping)).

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
{ "walletNumber": "00000000001", "status": "ACTIVE", "tier": "BASIC", "availableBalance": 1500.00, "reservedBalance": 0.00, "currency": "THB", "createdAt": "2026-11-27T03:30:00Z" }
```

#### 4.3.2 `GET /api/v1/wallet/balance` (`getWalletBalance`) and 4.3.3 `GET /api/v1/wallet/status` (`getWalletStatus`)

- `/wallet/balance` returns `{availableBalance, reservedBalance, currency}`.
- `/wallet/status` returns `{status}`.
- Both return `404 WALLET_NOT_FOUND` before KYC approval.

```json
{ "availableBalance": 1500.00, "reservedBalance": 0.00, "currency": "THB" }
```

#### 4.3.4 `GET /api/v1/wallet/limits` (`getWalletLimits`)

Returns the limits for the caller's tier, read from `app.limits.*`. The values below are the configured defaults.

| Response field | Type |
| --- | --- |
| `dailyTransfer`, `dailyWithdrawal`, `dailyDeposit` | number |
| `singleTransfer`, `singleWithdrawal`, `singleDeposit` | number |
| `minTransfer`, `minWithdrawal`, `minDeposit` | number |
| `currency` | string |

```json
{ "dailyTransfer": 100000.00, "dailyWithdrawal": 50000.00, "dailyDeposit": 200000.00, "singleTransfer": 50000.00, "singleWithdrawal": 30000.00, "singleDeposit": 100000.00, "minTransfer": 1.00, "minWithdrawal": 100.00, "minDeposit": 100.00, "currency": "THB" }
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
{ "id": "3f2c9a4e-0000-4000-8000-000000000020", "walletNumber": "00000000001", "amount": 1500.00, "status": "COMPLETED", "reference": "DEP-3F2C9A4E000040008000000000000001", "ledgerStatus": "POSTED" }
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
{ "id": "3f2c9a4e-0000-4000-8000-000000000021", "walletNumber": "00000000001", "amount": 200.00, "status": "COMPLETED", "reference": "WDR-3F2C9A4E000040008000000000000002", "ledgerStatus": "POSTED" }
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
{ "maskedName": "Test C.", "maskedWalletNumber": "*******0001" }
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
{ "receiverWalletNumber": "00000000001", "amount": 1500.00, "currency": "THB", "description": "Dinner" }
```
```json
{ "id": "3f2c9a4e-0000-4000-8000-000000000030", "reference": "TRF-3F2C9A4E000040008000000000000003", "status": "COMPLETED", "direction": "SENT", "amount": 1500.00, "currency": "THB", "counterparty": { "maskedName": "Test C.", "maskedWalletNumber": "*******0001" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED" }
```

#### 4.4.2 `GET /api/v1/transfers` (`listTransfers`)

| Item | Value |
| --- | --- |
| Query | `page`, `size` |
| Response | `200 PageResponse<TransferResponse>` |
| Order | Newest first (`created_at DESC, id DESC`) |
| Visibility | The sender sees every status; the receiver sees `COMPLETED` only |
| Errors | `400` (`page: must be at least 0`, `size: must be between 1 and 100`) |

```json
{ "items": [ { "id": "3f2c9a4e-0000-4000-8000-000000000030", "reference": "TRF-3F2C9A4E000040008000000000000003", "status": "COMPLETED", "direction": "SENT", "amount": 1500.00, "currency": "THB", "counterparty": { "maskedName": "Test C.", "maskedWalletNumber": "*******0001" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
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
{ "id": "3f2c9a4e-0000-4000-8000-000000000031", "reference": "TRF-3F2C9A4E000040008000000000000004", "status": "CANCELLED", "direction": "SENT", "amount": 45000.00, "currency": "THB", "counterparty": { "maskedName": "Test C.", "maskedWalletNumber": "*******0001" }, "rejectionReason": null, "reviewExpiresAt": null, "createdAt": "2026-11-27T04:10:00Z", "ledgerStatus": null }
```

### 4.5 Transaction module (`TransactionController`)

#### 4.5.1 `GET /api/v1/transactions` (`listTransactions`)

| Item | Value |
| --- | --- |
| Auth | Bearer token, `CUSTOMER` only |
| Query | `page`, `size`, with a maximum of 100 |
| Response | `200 PageResponse<TransactionResponse>`: the caller's own ledger entries, newest first. Empty before KYC approval. Still readable when the wallet is frozen |
| Not provided | `GET /transactions/{id}` |

| Item field | Type | Notes |
| --- | --- | --- |
| reference | string | `DEP-`, `WDR-` or `TRF-` |
| type | string | `DEPOSIT`, `WITHDRAWAL`, `TRANSFER_IN`, `TRANSFER_OUT` |
| amount | number | positive, scale 2 |
| currency | string | |
| postedAt | date-time | |
| ledgerStatus | string | `POSTED` |

```json
{ "items": [ { "reference": "TRF-3F2C9A4E000040008000000000000003", "type": "TRANSFER_OUT", "amount": 1500.00, "currency": "THB", "postedAt": "2026-11-27T04:00:00Z", "ledgerStatus": "POSTED" } ], "page": { "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 } }
```

### 4.6 Admin module (`admin/web/*`)

The staff identity is the JWT `sub`. A wrong role is refused before the body is read, and `@PreAuthorize` checks again. No staff action uses an `Idempotency-Key`. Status: IMPLEMENTED.

#### 4.6.1 `POST /api/v1/admin/customers/{customerId}/freeze` and 4.6.2 `…/unfreeze`

| Item | Value |
| --- | --- |
| Role | `ADMIN` |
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
{ "transferId": "3f2c9a4e-0000-4000-8000-000000000031", "reference": "TRF-3F2C9A4E000040008000000000000004", "status": "PENDING_REVIEW", "amount": 45000.00, "currency": "THB", "createdAt": "2026-11-27T04:10:00Z", "heldAt": "2026-11-27T04:10:00Z", "reviewExpiresAt": "2026-11-28T04:10:00Z", "decidedAt": null, "rejectionReasonCategory": null, "ledgerStatus": null, "risk": { "score": 75, "decision": "MANUAL_REVIEW", "assessedAt": "2026-11-27T04:10:00Z", "rules": [ { "code": "TRANSFER_AMOUNT", "weight": 30 }, { "code": "NEW_RECIPIENT", "weight": 15 } ] }, "sender": { "customerId": "3f2c9a4e-0000-4000-8000-000000000001", "firstName": "Test", "lastName": "Customer", "maskedWalletNumber": "*******0001" }, "recipient": { "customerId": "3f2c9a4e-0000-4000-8000-000000000002", "firstName": "Other", "lastName": "Customer", "maskedWalletNumber": "*******0002" }, "history": [] }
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

## 5. Cross-check against `openapi/openapi.json` and doc 02

**Matches.** Status: IMPLEMENTED.
- All 40 operations agree with the controllers: paths, methods, operationIds, tags and security.
- `Idempotency-Key` is required, with format uuid, on the 3 money POSTs.
- Response properties are listed as `required`, and nullable fields use type unions.
- Error responses come from `@ApiError` plus shared rules.
- Paging parameters carry their default, minimum and maximum.

**Gaps in the OpenAPI document** (what follows is an observation of the committed file):
1. Fields with two `@Pattern` annotations show **no pattern at all**: `DepositRequest.reference`, `CreateTransferRequest.description` (so its 140-character limit is invisible), `RejectKycRequest.reason`, `WalletStatusReasonRequest.reason`. The cause is INFERRED: springdoc does not render repeated patterns.
2. `@LegalNamePart` on the name fields is not represented.
3. `@NotBlank` together with `@Size(max)` renders as `minLength: 0`.
4. Missing constraints: no `pattern` on the `walletNumber` query parameter, no `enum` on the KYC `status` filter, and no enums on response status fields.
5. Undeclared headers: `X-Correlation-Id`, `Set-Cookie`, `X-Requested-With`, `Origin`. There is no `servers` block either.
6. The `RejectTransferRequest` body is declared required, but the server treats it as optional. This is deliberate.
7. The `lookupWallet` 429 description repeats `RATE_LIMITED`.

## Recommendations

All items are PROPOSED.
- Add `@Schema` annotations, or a springdoc customiser, so that combined patterns, `@LegalNamePart`, enums and `minLength: 1` reach `openapi.json`. Run the `api-documentation` skill afterwards.
- Declare `X-Correlation-Id`, `Set-Cookie` and the cookie-endpoint headers in the contract.
- Correct doc 02 where doc 06 supersedes it (see [07](07-traceability-and-open-questions.md#documentation-gaps-and-discrepancies)).

## Discrepancies, gaps and open questions

These are consolidated in [07](07-traceability-and-open-questions.md):

| Type | Items |
| --- | --- |
| Discrepancies | Doc 02 says "no email for deposits"; doc 02 roles; correlation id said to come from a gateway; verify-otp accepts `LOGIN`; doc 02 contradicts itself on 403 vs 404 for ownership; doc 02 deposit table describes `fundingSource` and `PENDING`; `minLength: 0`; reject body declared required |
| Gaps | OpenAPI patterns, enums and headers; `SERVICE_DEGRADED` never thrown; limiter works for a single instance only |
| Open questions | Enums in OpenAPI; correcting doc 02; `documentReference` minimum length and character set; whether a string amount binds to `BigDecimal`; timestamp precision; reset-token format |
