package com.portfolio.wallet.ledger.persistence;

import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Which entries of one customer account a history read covers (documentations/08 §4R P17-Q2,
 * P17-Q3).
 *
 * @param accountId the customer account
 * @param kinds the {@code transaction_type:entry_type} pairs to keep, for example {@code
 *     DEPOSIT:CREDIT}; empty keeps every entry
 * @param from the first instant kept, or null for no lower bound
 * @param to the first instant no longer kept (exclusive), or null for no upper bound
 */
public record LedgerHistoryCriteria(UUID accountId, Set<String> kinds, Instant from, Instant to) {

  public LedgerHistoryCriteria {
    Objects.requireNonNull(accountId, "accountId");
    kinds = Set.copyOf(kinds);
  }

  /** Every entry of the account. */
  public static LedgerHistoryCriteria all(UUID accountId) {
    return new LedgerHistoryCriteria(accountId, Set.of(), null, null);
  }
}
