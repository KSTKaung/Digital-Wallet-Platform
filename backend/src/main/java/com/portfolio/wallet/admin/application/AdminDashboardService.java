package com.portfolio.wallet.admin.application;

import com.portfolio.wallet.auth.application.AccountDashboardReads;
import com.portfolio.wallet.common.database.TransactionTimeouts;
import com.portfolio.wallet.common.time.BusinessTimeProperties;
import com.portfolio.wallet.ledger.application.LedgerDashboardReads;
import com.portfolio.wallet.ledger.application.LedgerDashboardReads.Activity;
import com.portfolio.wallet.notification.application.NotificationDashboardReads;
import com.portfolio.wallet.risk.application.RiskDashboardReads;
import com.portfolio.wallet.transfer.application.TransferDashboardReads;
import com.portfolio.wallet.user.application.KycDashboardReads;
import com.portfolio.wallet.wallet.application.WalletDashboardReads;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The admin dashboard (documentations/06 MVP-ADR-30; doc 08 §4S). Each module counts its own schema
 * through its application service, and every read runs in <b>one read-only {@code REPEATABLE READ}
 * transaction</b> whose first statement applies the D14 timeouts, so the figures agree with each
 * other as of one instant, as the reconciliation's do. No row lock is taken; no audit row is
 * written, as the figures hold no personal data (P18-Q5).
 *
 * <p>"Today" is the current day in the business zone (MVP-ADR-22), {@code [00:00, next day 00:00)}
 * there; queues and statuses are as of the snapshot.
 */
@Service
public class AdminDashboardService {

  private final AccountDashboardReads accounts;
  private final KycDashboardReads kyc;
  private final WalletDashboardReads wallets;
  private final LedgerDashboardReads ledger;
  private final TransferDashboardReads transfers;
  private final RiskDashboardReads risk;
  private final NotificationDashboardReads notifications;
  private final LastReconciliation reconciliation;
  private final TransactionTimeouts timeouts;
  private final TransactionTemplate snapshot;
  private final ZoneId zone;
  private final Clock clock;

  AdminDashboardService(
      AccountDashboardReads accounts,
      KycDashboardReads kyc,
      WalletDashboardReads wallets,
      LedgerDashboardReads ledger,
      TransferDashboardReads transfers,
      RiskDashboardReads risk,
      NotificationDashboardReads notifications,
      LastReconciliation reconciliation,
      TransactionTimeouts timeouts,
      PlatformTransactionManager transactionManager,
      BusinessTimeProperties businessTime,
      Clock clock) {
    this.accounts = Objects.requireNonNull(accounts, "accounts");
    this.kyc = Objects.requireNonNull(kyc, "kyc");
    this.wallets = Objects.requireNonNull(wallets, "wallets");
    this.ledger = Objects.requireNonNull(ledger, "ledger");
    this.transfers = Objects.requireNonNull(transfers, "transfers");
    this.risk = Objects.requireNonNull(risk, "risk");
    this.notifications = Objects.requireNonNull(notifications, "notifications");
    this.reconciliation = Objects.requireNonNull(reconciliation, "reconciliation");
    this.timeouts = Objects.requireNonNull(timeouts, "timeouts");
    this.snapshot = new TransactionTemplate(transactionManager);
    this.snapshot.setReadOnly(true);
    this.snapshot.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    this.zone = Objects.requireNonNull(businessTime.businessZone(), "businessZone");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** The figures as of now. */
  public AdminDashboard read() {
    Instant asOf = clock.instant();
    LocalDate day = LocalDate.ofInstant(asOf, zone);
    Instant from = day.atStartOfDay(zone).toInstant();
    Instant to = day.plusDays(1).atStartOfDay(zone).toInstant();
    AdminDashboard figures =
        snapshot.execute(
            status -> {
              timeouts.apply();
              Map<String, Long> byAccount = accounts.customerAccountsByStatus();
              Map<String, Long> byWallet = wallets.walletsByStatus();
              Map<String, Activity> activity = ledger.activity(from, to);
              Map<String, Long> ended = transfers.endedWithoutPosting(from, to);
              return new AdminDashboard(
                  asOf,
                  day,
                  new AdminDashboard.Customers(
                      count(byAccount, "PENDING_VERIFICATION"),
                      count(byAccount, "ACTIVE"),
                      count(byAccount, "FROZEN"),
                      count(byAccount, "SUSPENDED")),
                  new AdminDashboard.Wallets(count(byWallet, "ACTIVE"), count(byWallet, "FROZEN")),
                  new AdminDashboard.Today(
                      activity.get("DEPOSIT"),
                      activity.get("WITHDRAWAL"),
                      activity.get("TRANSFER"),
                      count(ended, "REJECTED"),
                      count(ended, "EXPIRED"),
                      count(ended, "CANCELLED"),
                      transfers.blocked(from, to)),
                  new AdminDashboard.Attention(
                      kyc.pendingReview(),
                      transfers.held(),
                      risk.openInvestigations(),
                      notifications.failedEmails()),
                  reconciliation.last());
            });
    return Objects.requireNonNull(figures);
  }

  private static long count(Map<String, Long> counts, String key) {
    return counts.getOrDefault(key, 0L);
  }
}
