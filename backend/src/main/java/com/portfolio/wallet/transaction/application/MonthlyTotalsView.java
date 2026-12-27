package com.portfolio.wallet.transaction.application;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;

/**
 * {@code GET /transactions/monthly-totals} (documentations/08 §4R P17-Q5, P17-Q6): consecutive
 * business months (Asia/Bangkok, by {@code postedAt}) ending with the current one, oldest first.
 *
 * @param currency always {@code THB} (MVP-ADR-21)
 * @param months every month of the window, including months without movements
 */
public record MonthlyTotalsView(String currency, List<Month> months) {

  public MonthlyTotalsView {
    months = List.copyOf(months);
  }

  /**
   * @param month the business month
   * @param moneyIn the exact sum of the month's deposits and incoming transfers, scale 2
   * @param moneyOut the exact sum of the month's withdrawals and outgoing transfers, scale 2
   */
  public record Month(YearMonth month, BigDecimal moneyIn, BigDecimal moneyOut) {}
}
