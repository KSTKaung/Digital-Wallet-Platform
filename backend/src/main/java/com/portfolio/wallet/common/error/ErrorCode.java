package com.portfolio.wallet.common.error;

import org.springframework.http.HttpStatus;

/**
 * API error codes (documentations/02 §1.7) with their default HTTP status.
 *
 * <p>{@link #VALIDATION_ERROR}, {@link #UNAUTHORIZED}, {@link #FORBIDDEN}, {@link #NOT_FOUND} and
 * {@link #METHOD_NOT_ALLOWED} are MVP additions for generic framework errors that doc 02 maps to a
 * status but does not name (documentations/06 MVP-ADR-19, which also adds {@link #RATE_LIMITED},
 * {@link #UNSUPPORTED_MEDIA_TYPE}, {@link #INVALID_TRANSFER_STATE} and {@link #INVALID_KYC_STATE}).
 * {@link #INVALID_RESET_TOKEN} is the PR 7 addition (documentations/08 §4E.2 E3), {@link
 * #PAYLOAD_TOO_LARGE} the PR 8 one (§4F F1) and {@link #INVALID_INVESTIGATION_STATE} the PR 10 one
 * (§4F F2).
 */
public enum ErrorCode {
  // Generic (MVP additions)
  VALIDATION_ERROR(HttpStatus.BAD_REQUEST),
  UNAUTHORIZED(HttpStatus.UNAUTHORIZED),
  FORBIDDEN(HttpStatus.FORBIDDEN),
  NOT_FOUND(HttpStatus.NOT_FOUND),
  METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED),
  UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE),
  // A request body over app.http.max-request-body (owner, 2026-11-28, documentations/08 §4F F1).
  PAYLOAD_TOO_LARGE(HttpStatus.CONTENT_TOO_LARGE),
  RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS),

  // Wallet and money movement
  INSUFFICIENT_BALANCE(HttpStatus.CONFLICT),
  DAILY_LIMIT_EXCEEDED(HttpStatus.CONFLICT),
  SINGLE_LIMIT_EXCEEDED(HttpStatus.CONFLICT),
  WALLET_FROZEN(HttpStatus.CONFLICT),
  WALLET_NOT_FOUND(HttpStatus.NOT_FOUND),
  SELF_TRANSFER(HttpStatus.CONFLICT),
  INVALID_TRANSFER_STATE(HttpStatus.CONFLICT),
  BENEFICIARY_BLOCKED(HttpStatus.CONFLICT),
  RISK_BLOCKED(HttpStatus.FORBIDDEN),
  INVALID_AMOUNT(HttpStatus.BAD_REQUEST),
  CURRENCY_MISMATCH(HttpStatus.BAD_REQUEST),
  IDEMPOTENCY_KEY_REUSED(HttpStatus.CONFLICT),
  SERVICE_DEGRADED(HttpStatus.SERVICE_UNAVAILABLE),

  // KYC
  KYC_REQUIRED(HttpStatus.FORBIDDEN),
  KYC_ALREADY_ACTIVE(HttpStatus.CONFLICT),
  INVALID_KYC_STATE(HttpStatus.CONFLICT),

  // Investigations: a close of one that is no longer OPEN (owner, 2026-11-28, documentations/08
  // §4F F2).
  INVALID_INVESTIGATION_STATE(HttpStatus.CONFLICT),

  // Authentication
  INVALID_OTP(HttpStatus.BAD_REQUEST),
  // An unknown, expired or used password-reset token, or one whose account can no longer reset
  // (owner, 2026-11-22, documentations/08 §4E.2 E3): same status and message as the former
  // VALIDATION_ERROR, so a client can tell it from a password-policy refusal by the code.
  INVALID_RESET_TOKEN(HttpStatus.BAD_REQUEST),
  // The next three stay in the contract but are unused by decision: every OTP failure is
  // INVALID_OTP and a locked account gets the same 401 as a wrong password (MVP-ADR-23).
  OTP_EXPIRED(HttpStatus.BAD_REQUEST),
  OTP_ATTEMPTS_EXCEEDED(HttpStatus.BAD_REQUEST),
  ACCOUNT_LOCKED(HttpStatus.FORBIDDEN),

  // Payments, cards, bills and face verification (target scope; out of MVP scope, kept for
  // contract completeness)
  QR_EXPIRED(HttpStatus.CONFLICT),
  MERCHANT_NOT_APPROVED(HttpStatus.CONFLICT),
  REFUND_EXCEEDS_PAYMENT(HttpStatus.CONFLICT),
  CARD_NOT_FOUND(HttpStatus.NOT_FOUND),
  CARD_DECLINED(HttpStatus.CONFLICT),
  CARD_EXPIRED(HttpStatus.CONFLICT),
  BILLER_UNAVAILABLE(HttpStatus.CONFLICT),
  BILL_INQUIRY_FAILED(HttpStatus.BAD_GATEWAY),
  BILL_PAYMENT_PENDING(HttpStatus.CONFLICT),
  FACE_MISMATCH(HttpStatus.CONFLICT),
  LIVENESS_FAILED(HttpStatus.CONFLICT),
  VERIFICATION_ATTEMPTS_EXCEEDED(HttpStatus.TOO_MANY_REQUESTS),
  CONSENT_REQUIRED(HttpStatus.FORBIDDEN),

  SYSTEM_ERROR(HttpStatus.INTERNAL_SERVER_ERROR);

  private final HttpStatus status;

  ErrorCode(HttpStatus status) {
    this.status = status;
  }

  public HttpStatus status() {
    return status;
  }
}
