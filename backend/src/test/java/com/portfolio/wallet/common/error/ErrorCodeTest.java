package com.portfolio.wallet.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class ErrorCodeTest {

  /** Every code listed in documentations/02 §1.7. */
  private static final List<String> DOCUMENTED =
      List.of(
          "INSUFFICIENT_BALANCE",
          "DAILY_LIMIT_EXCEEDED",
          "SINGLE_LIMIT_EXCEEDED",
          "WALLET_FROZEN",
          "WALLET_NOT_FOUND",
          "SELF_TRANSFER",
          "BENEFICIARY_BLOCKED",
          "RISK_BLOCKED",
          "INVALID_AMOUNT",
          "CURRENCY_MISMATCH",
          "KYC_REQUIRED",
          "KYC_ALREADY_ACTIVE",
          "INVALID_KYC_STATE",
          "INVALID_OTP",
          "OTP_EXPIRED",
          "OTP_ATTEMPTS_EXCEEDED",
          "ACCOUNT_LOCKED",
          "IDEMPOTENCY_KEY_REUSED",
          "INVALID_TRANSFER_STATE",
          "RATE_LIMITED",
          "UNSUPPORTED_MEDIA_TYPE",
          "INVALID_RESET_TOKEN",
          "SERVICE_DEGRADED",
          "QR_EXPIRED",
          "MERCHANT_NOT_APPROVED",
          "REFUND_EXCEEDS_PAYMENT",
          "CARD_NOT_FOUND",
          "CARD_DECLINED",
          "CARD_EXPIRED",
          "BILLER_UNAVAILABLE",
          "BILL_INQUIRY_FAILED",
          "BILL_PAYMENT_PENDING",
          "FACE_MISMATCH",
          "LIVENESS_FAILED",
          "VERIFICATION_ATTEMPTS_EXCEEDED",
          "CONSENT_REQUIRED",
          "SYSTEM_ERROR");

  @Test
  void containsEveryDocumentedCode() {
    List<String> names = Arrays.stream(ErrorCode.values()).map(Enum::name).toList();

    assertThat(names).containsAll(DOCUMENTED);
  }

  @Test
  void mapsStatusesFromTheDocumentedErrorTable() {
    assertThat(ErrorCode.INSUFFICIENT_BALANCE.status().value()).isEqualTo(409);
    assertThat(ErrorCode.IDEMPOTENCY_KEY_REUSED.status().value()).isEqualTo(409);
    assertThat(ErrorCode.KYC_REQUIRED.status().value()).isEqualTo(403);
    assertThat(ErrorCode.WALLET_NOT_FOUND.status().value()).isEqualTo(404);
    assertThat(ErrorCode.SERVICE_DEGRADED.status().value()).isEqualTo(503);
    assertThat(ErrorCode.SYSTEM_ERROR.status().value()).isEqualTo(500);
    assertThat(ErrorCode.INVALID_TRANSFER_STATE.status().value()).isEqualTo(409);
    assertThat(ErrorCode.RATE_LIMITED.status().value()).isEqualTo(429);
    assertThat(ErrorCode.UNSUPPORTED_MEDIA_TYPE.status().value()).isEqualTo(415);
    assertThat(ErrorCode.INVALID_KYC_STATE.status().value()).isEqualTo(409);
    assertThat(ErrorCode.INVALID_INVESTIGATION_STATE.status().value()).isEqualTo(409);
  }

  /** The PR 7 addition (documentations/08 §4E.2 E3): the status of the code it replaces. */
  @Test
  void anInvalidResetTokenKeepsTheValidationStatus() {
    assertThat(ErrorCode.INVALID_RESET_TOKEN.status())
        .isEqualTo(ErrorCode.VALIDATION_ERROR.status());
    assertThat(ErrorCode.INVALID_RESET_TOKEN.status().value()).isEqualTo(400);
  }
}
