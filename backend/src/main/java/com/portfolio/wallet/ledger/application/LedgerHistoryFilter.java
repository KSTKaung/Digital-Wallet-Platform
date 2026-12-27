package com.portfolio.wallet.ledger.application;

import java.time.Instant;
import java.util.Set;

/**
 * Which entries of a customer account a history page keeps (documentations/08 §4R P17-Q2, P17-Q3).
 * The caller turns business days into instants; the ledger knows only instants.
 *
 * @param movements the movement names to keep ({@code DEPOSIT}, {@code WITHDRAWAL}, {@code
 *     TRANSFER_IN}, {@code TRANSFER_OUT}); empty keeps every entry
 * @param from the first instant kept, or null for no lower bound
 * @param to the first instant no longer kept (exclusive), or null for no upper bound
 */
public record LedgerHistoryFilter(Set<String> movements, Instant from, Instant to) {

  /** Every entry. */
  public static final LedgerHistoryFilter NONE = new LedgerHistoryFilter(Set.of(), null, null);

  public LedgerHistoryFilter {
    movements = Set.copyOf(movements);
  }
}
