package com.portfolio.wallet.wallet.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/**
 * Body of {@code POST /api/v1/wallet/withdrawals} (documentations/02 §2.3). Amount scale, sign and
 * currency are checked by the service ({@code INVALID_AMOUNT}, {@code CURRENCY_MISMATCH}).
 */
record WithdrawalRequest(
    @NotNull BigDecimal amount,
    @NotNull
        @Schema(
            allowableValues = "THB",
            description = "THB only; another value is CURRENCY_MISMATCH")
        String currency) {

  @Override
  public String toString() {
    return "WithdrawalRequest[]";
  }
}
