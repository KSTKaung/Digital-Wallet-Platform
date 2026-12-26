package com.portfolio.wallet.wallet.web;

import com.portfolio.wallet.wallet.application.WalletLimitsView;
import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * {@code GET /wallet/limits} (documentations/02 §2.3), the doc's fields plus {@code currency},
 * which every amount carries (MVP-ADR-21), and today's usage of each daily limit (UI-B15, R13 / G5;
 * MVP-ADR-18 amendment): used, held for review (transfers only) and remaining, on the Bangkok day
 * {@code limitDate}.
 */
record WalletLimitsResponse(
    BigDecimal dailyTransfer,
    BigDecimal dailyWithdrawal,
    BigDecimal dailyDeposit,
    BigDecimal singleTransfer,
    BigDecimal singleWithdrawal,
    BigDecimal singleDeposit,
    BigDecimal minTransfer,
    BigDecimal minWithdrawal,
    BigDecimal minDeposit,
    String currency,
    BigDecimal usedTransfer,
    BigDecimal usedWithdrawal,
    BigDecimal usedDeposit,
    BigDecimal reservedTransfer,
    BigDecimal remainingTransfer,
    BigDecimal remainingWithdrawal,
    BigDecimal remainingDeposit,
    LocalDate limitDate) {

  static WalletLimitsResponse from(WalletLimitsView view) {
    return new WalletLimitsResponse(
        view.dailyTransfer(),
        view.dailyWithdrawal(),
        view.dailyDeposit(),
        view.singleTransfer(),
        view.singleWithdrawal(),
        view.singleDeposit(),
        view.minTransfer(),
        view.minWithdrawal(),
        view.minDeposit(),
        view.currency(),
        view.usedTransfer(),
        view.usedWithdrawal(),
        view.usedDeposit(),
        view.reservedTransfer(),
        view.remainingTransfer(),
        view.remainingWithdrawal(),
        view.remainingDeposit(),
        view.limitDate());
  }
}
