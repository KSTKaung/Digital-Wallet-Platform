package com.portfolio.wallet.wallet.application;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * The limits that apply to the customer's wallet, for its tier (documentations/02 §2.3; doc 06
 * MVP-ADR-18), from configuration, and today's usage of each daily limit (UI-B15, R13 / G5).
 * Amounts have scale 2.
 *
 * @param usedTransfer completed transfers on {@code limitDate}
 * @param reservedTransfer transfers held for review on {@code limitDate} (MVP-ADR-24)
 * @param remainingTransfer daily limit − used − reserved, never below 0 (B15-Q2); information only,
 *     the money transaction decides under its locks
 * @param limitDate today's business day (Asia/Bangkok, MVP-ADR-22)
 */
public record WalletLimitsView(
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
    LocalDate limitDate) {}
