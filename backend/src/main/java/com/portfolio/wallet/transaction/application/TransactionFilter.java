package com.portfolio.wallet.transaction.application;

import java.time.LocalDate;
import java.util.Set;

/**
 * The optional filters of {@code GET /transactions} (documentations/08 §4R P17-Q2, P17-Q3).
 *
 * @param types the item types to keep; empty keeps every type
 * @param from the first business day kept (Asia/Bangkok, inclusive), or null
 * @param to the last business day kept (inclusive), or null
 */
public record TransactionFilter(Set<HistoryType> types, LocalDate from, LocalDate to) {

  /** No filter: every completed movement. */
  public static final TransactionFilter NONE = new TransactionFilter(Set.of(), null, null);

  public TransactionFilter {
    types = Set.copyOf(types);
  }
}
