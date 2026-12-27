package com.portfolio.wallet.ledger.application;

import java.math.BigDecimal;
import java.time.YearMonth;

/**
 * One calendar month of a customer account (documentations/08 §4R P17-Q5).
 *
 * @param month the month in the zone the caller gave
 * @param moneyIn the exact sum of the month's deposits and incoming transfers, scale 2
 * @param moneyOut the exact sum of the month's withdrawals and outgoing transfers, scale 2
 */
public record LedgerMonthTotals(YearMonth month, BigDecimal moneyIn, BigDecimal moneyOut) {}
