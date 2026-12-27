package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

/** The admin dashboard's snapshot and day (documentations/06 MVP-ADR-30; doc 08 §4S). */
class AdminDashboardServiceTest {

  /** 2026-12-28 00:30 in Bangkok: the business day is already the 28th. */
  private static final Instant NOW = Instant.parse("2026-12-27T17:30:00Z");

  private static final Instant FROM = Instant.parse("2026-12-27T17:00:00Z");
  private static final Instant TO = Instant.parse("2026-12-28T17:00:00Z");

  private final AccountDashboardReads accounts = mock(AccountDashboardReads.class);
  private final KycDashboardReads kyc = mock(KycDashboardReads.class);
  private final WalletDashboardReads wallets = mock(WalletDashboardReads.class);
  private final LedgerDashboardReads ledger = mock(LedgerDashboardReads.class);
  private final TransferDashboardReads transfers = mock(TransferDashboardReads.class);
  private final RiskDashboardReads risk = mock(RiskDashboardReads.class);
  private final NotificationDashboardReads notifications = mock(NotificationDashboardReads.class);
  private final TransactionTimeouts timeouts = mock(TransactionTimeouts.class);
  private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
  private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
  private final LastReconciliation last = new LastReconciliation(clock);

  private final AdminDashboardService service =
      new AdminDashboardService(
          accounts,
          kyc,
          wallets,
          ledger,
          transfers,
          risk,
          notifications,
          last,
          timeouts,
          transactions,
          new BusinessTimeProperties(ZoneId.of("Asia/Bangkok")),
          clock);

  private static Activity activity(long count, String amount) {
    return new Activity(count, new BigDecimal(amount));
  }

  @BeforeEach
  void readers() {
    when(transactions.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
    when(accounts.customerAccountsByStatus())
        .thenReturn(Map.of("ACTIVE", 7L, "PENDING_VERIFICATION", 2L));
    when(wallets.walletsByStatus()).thenReturn(Map.of("ACTIVE", 5L, "FROZEN", 1L));
    when(ledger.activity(any(), any()))
        .thenReturn(
            Map.of(
                "DEPOSIT", activity(3, "1500.00"),
                "WITHDRAWAL", activity(1, "0.01"),
                "TRANSFER", activity(0, "0.00")));
    when(transfers.endedWithoutPosting(any(), any())).thenReturn(Map.of("EXPIRED", 4L));
    when(transfers.held()).thenReturn(6L);
    when(transfers.blocked(any(), any())).thenReturn(8L);
    when(risk.openInvestigations()).thenReturn(9L);
    when(kyc.pendingReview()).thenReturn(10L);
    when(notifications.failedEmails()).thenReturn(11L);
  }

  @Test
  void readsEveryModuleInOneReadOnlyRepeatableReadSnapshotWithTheTimeoutsFirst() {
    service.read();

    ArgumentCaptor<TransactionDefinition> definition =
        ArgumentCaptor.forClass(TransactionDefinition.class);
    verify(transactions).getTransaction(definition.capture());
    assertThat(definition.getValue().isReadOnly()).isTrue();
    assertThat(definition.getValue().getIsolationLevel())
        .isEqualTo(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    InOrder order = inOrder(timeouts, accounts, kyc, notifications);
    order.verify(timeouts).apply();
    order.verify(accounts).customerAccountsByStatus();
    order.verify(kyc).pendingReview();
    order.verify(notifications).failedEmails();
    verify(transactions).commit(any());
  }

  @Test
  void todayIsTheCurrentBangkokDayAsAHalfOpenRange() {
    AdminDashboard figures = service.read();

    assertThat(figures.asOf()).isEqualTo(NOW);
    assertThat(figures.businessDay()).isEqualTo(LocalDate.of(2026, 12, 28));
    verify(ledger).activity(FROM, TO);
    verify(transfers).endedWithoutPosting(FROM, TO);
    verify(transfers).blocked(FROM, TO);
  }

  @Test
  void figuresAreMappedAndAMissingStatusIsZero() {
    AdminDashboard figures = service.read();

    assertThat(figures.customers()).isEqualTo(new AdminDashboard.Customers(2, 7, 0, 0));
    assertThat(figures.wallets()).isEqualTo(new AdminDashboard.Wallets(5, 1));
    assertThat(figures.today())
        .isEqualTo(
            new AdminDashboard.Today(
                activity(3, "1500.00"), activity(1, "0.01"), activity(0, "0.00"), 0, 4, 0, 8));
    assertThat(figures.attention()).isEqualTo(new AdminDashboard.Attention(10, 6, 9, 11));
    assertThat(figures.reconciliation()).isEmpty();
  }

  @Test
  void theLastReconciliationRunIsPassedOn() {
    last.record(new ReconciliationReport(true, List.of(), Map.of()));

    assertThat(service.read().reconciliation())
        .hasValueSatisfying(run -> assertThat(run.completed()).isTrue());
  }
}
