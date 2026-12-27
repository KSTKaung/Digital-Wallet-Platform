package com.portfolio.wallet.admin.application;

import com.portfolio.wallet.ledger.application.LedgerDashboardReads.Activity;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.Optional;

/**
 * The admin dashboard's figures (documentations/06 MVP-ADR-30; doc 08 §4S): counts and exact THB
 * sums, all read in one snapshot; no personal data and no identifiers.
 *
 * @param asOf when the figures were read, by the application clock
 * @param businessDay the current Asia/Bangkok day the "today" figures cover (MVP-ADR-22)
 * @param reconciliation this instance's last reconciliation run, empty before the first one
 */
public record AdminDashboard(
    Instant asOf,
    LocalDate businessDay,
    Customers customers,
    Wallets wallets,
    Today today,
    Attention attention,
    Optional<LastReconciliation.Run> reconciliation) {

  public AdminDashboard {
    Objects.requireNonNull(asOf, "asOf");
    Objects.requireNonNull(businessDay, "businessDay");
    Objects.requireNonNull(customers, "customers");
    Objects.requireNonNull(wallets, "wallets");
    Objects.requireNonNull(today, "today");
    Objects.requireNonNull(attention, "attention");
    Objects.requireNonNull(reconciliation, "reconciliation");
  }

  /** Customer accounts per status; staff accounts are not counted. */
  public record Customers(long pendingVerification, long active, long frozen, long suspended) {}

  /** Wallets per status. */
  public record Wallets(long active, long frozen) {}

  /**
   * The current business day: completed movements from the ledger, transfers that ended without a
   * posting, and risk blocks (P18-Q3: each its own figure, never one "failed" total).
   */
  public record Today(
      Activity deposits,
      Activity withdrawals,
      Activity transfers,
      long transfersRejected,
      long transfersExpired,
      long transfersCancelled,
      long riskBlocks) {

    public Today {
      Objects.requireNonNull(deposits, "deposits");
      Objects.requireNonNull(withdrawals, "withdrawals");
      Objects.requireNonNull(transfers, "transfers");
    }
  }

  /** Work waiting now. */
  public record Attention(
      long pendingKyc, long heldTransfers, long openInvestigations, long failedEmails) {}
}
