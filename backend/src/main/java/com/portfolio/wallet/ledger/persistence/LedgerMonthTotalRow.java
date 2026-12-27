package com.portfolio.wallet.ledger.persistence;

import java.math.BigDecimal;

/**
 * The sum of one customer account's entries of one kind in one bucket of the given bounds
 * (documentations/08 §4R P17-Q5).
 *
 * @param bucket the bucket's index, from 0
 * @param transactionType the financial transaction's type
 * @param entryType the entry's side on the customer account
 * @param currency the entries' currency
 * @param total the exact sum of the entries' amounts
 */
public record LedgerMonthTotalRow(
    int bucket, String transactionType, String entryType, String currency, BigDecimal total) {}
