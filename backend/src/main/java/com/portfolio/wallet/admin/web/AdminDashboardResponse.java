package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.AdminDashboard;
import com.portfolio.wallet.admin.application.LastReconciliation;
import com.portfolio.wallet.ledger.application.LedgerDashboardReads.Activity;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.TreeMap;

/**
 * The admin dashboard (documentations/02 §2.7 "Dashboard"; doc 06 MVP-ADR-30): counts and exact THB
 * sums only, no personal data and no identifiers.
 */
@Schema(name = "AdminDashboard")
public record AdminDashboardResponse(
    @Schema(description = "When the figures were read") Instant asOf,
    @Schema(description = "The Asia/Bangkok day the today figures cover", example = "2026-12-27")
        LocalDate businessDay,
    @Schema(example = "THB") String currency,
    Customers customers,
    Wallets wallets,
    Today today,
    Attention attention,
    @Schema(
            nullable = true,
            description = "This instance's last reconciliation run; null before the first run")
        Reconciliation reconciliation) {

  @Schema(name = "AdminDashboardCustomers", description = "Customer accounts per status")
  public record Customers(long pendingVerification, long active, long frozen, long suspended) {}

  @Schema(name = "AdminDashboardWallets")
  public record Wallets(long active, long frozen) {}

  @Schema(name = "AdminDashboardActivity", description = "Completed movements of one type")
  public record Movements(long count, @Schema(example = "1500.00") BigDecimal amount) {

    static Movements from(Activity activity) {
      return new Movements(activity.count(), activity.amount());
    }
  }

  @Schema(name = "AdminDashboardToday")
  public record Today(
      Movements deposits,
      Movements withdrawals,
      Movements transfers,
      @Schema(description = "Transfers rejected by staff today") long transfersRejected,
      @Schema(description = "Held transfers that expired today") long transfersExpired,
      @Schema(description = "Held transfers the sender cancelled today") long transfersCancelled,
      @Schema(description = "Transfers refused by a risk block today") long riskBlocks) {}

  @Schema(name = "AdminDashboardAttention")
  public record Attention(
      long pendingKyc, long heldTransfers, long openInvestigations, long failedEmails) {}

  @Schema(name = "AdminDashboardReconciliation")
  public record Reconciliation(
      Instant finishedAt,
      boolean completed,
      long mismatches,
      @Schema(description = "Mismatches per check (1–5, SUM); empty when none")
          Map<String, Long> mismatchesByCheck) {

    static Reconciliation from(LastReconciliation.Run run) {
      return new Reconciliation(
          run.finishedAt(),
          run.completed(),
          run.mismatches(),
          new TreeMap<>(run.mismatchesByCheck()));
    }
  }

  static AdminDashboardResponse from(AdminDashboard figures) {
    AdminDashboard.Customers c = figures.customers();
    AdminDashboard.Today t = figures.today();
    AdminDashboard.Attention a = figures.attention();
    return new AdminDashboardResponse(
        figures.asOf(),
        figures.businessDay(),
        "THB",
        new Customers(c.pendingVerification(), c.active(), c.frozen(), c.suspended()),
        new Wallets(figures.wallets().active(), figures.wallets().frozen()),
        new Today(
            Movements.from(t.deposits()),
            Movements.from(t.withdrawals()),
            Movements.from(t.transfers()),
            t.transfersRejected(),
            t.transfersExpired(),
            t.transfersCancelled(),
            t.riskBlocks()),
        new Attention(a.pendingKyc(), a.heldTransfers(), a.openInvestigations(), a.failedEmails()),
        figures.reconciliation().map(Reconciliation::from).orElse(null));
  }
}
