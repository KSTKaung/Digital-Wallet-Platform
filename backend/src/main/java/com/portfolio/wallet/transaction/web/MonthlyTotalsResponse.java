package com.portfolio.wallet.transaction.web;

import com.portfolio.wallet.transaction.application.MonthlyTotalsView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.List;

/**
 * {@code GET /transactions/monthly-totals}: {@code {currency, months: [{month, moneyIn,
 * moneyOut}]}} (documentations/08 §4R P17-Q5, P17-Q6), oldest month first, every month present.
 */
record MonthlyTotalsResponse(@Schema(example = "THB") String currency, List<MonthTotals> months) {

  static MonthlyTotalsResponse from(MonthlyTotalsView view) {
    return new MonthlyTotalsResponse(
        view.currency(),
        view.months().stream()
            .map(m -> new MonthTotals(m.month().toString(), m.moneyIn(), m.moneyOut()))
            .toList());
  }

  /** One business month (Asia/Bangkok, by {@code postedAt}). */
  record MonthTotals(
      @Schema(
              example = "2026-12",
              pattern = "^[0-9]{4}-[0-9]{2}$",
              description = "The business month (Asia/Bangkok), YYYY-MM")
          String month,
      @Schema(description = "Deposits and incoming transfers; exact, scale 2") BigDecimal moneyIn,
      @Schema(description = "Withdrawals and outgoing transfers; exact, scale 2")
          BigDecimal moneyOut) {}
}
