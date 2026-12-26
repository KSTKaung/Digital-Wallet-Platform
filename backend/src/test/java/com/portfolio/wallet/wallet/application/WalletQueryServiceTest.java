package com.portfolio.wallet.wallet.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.time.BusinessTimeProperties;
import com.portfolio.wallet.wallet.persistence.DailyLimitUsageRepository;
import com.portfolio.wallet.wallet.persistence.DailyLimitUsageRow;
import com.portfolio.wallet.wallet.persistence.WalletRepository;
import com.portfolio.wallet.wallet.persistence.WalletRow;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The customer's own wallet reads (documentations/02 §2.3; doc 06 MVP-ADR-10, -18, -21). */
class WalletQueryServiceTest {

  private static final UUID CUSTOMER = UUID.randomUUID();
  private static final Instant CREATED = Instant.parse("2026-11-03T08:00:00Z");
  private static final UUID WALLET = UUID.randomUUID();
  // 01:30 on 27 December in Bangkok, still 26 December in UTC: the day is Bangkok's (MVP-ADR-22).
  private static final Instant NOW = Instant.parse("2026-12-26T18:30:00Z");
  private static final LocalDate BANGKOK_TODAY = LocalDate.parse("2026-12-27");

  private final WalletRepository repository = mock(WalletRepository.class);
  private final DailyLimitUsageRepository usages = mock(DailyLimitUsageRepository.class);
  private final WalletQueryService service =
      new WalletQueryService(
          repository,
          usages,
          LimitPropertiesTest.adrValues().toPolicy(),
          new BusinessTimeProperties(ZoneId.of("Asia/Bangkok")),
          Clock.fixed(NOW, ZoneOffset.UTC));

  private void used(String operation, String used, String reserved) {
    when(usages.find(WALLET, operation, BANGKOK_TODAY))
        .thenReturn(
            Optional.of(new DailyLimitUsageRow(new BigDecimal(used), new BigDecimal(reserved), 4)));
  }

  private void stored(String tier, String status, String available, String reserved) {
    when(usages.find(any(), anyString(), any())).thenReturn(Optional.empty());
    when(repository.findByCustomer(CUSTOMER))
        .thenReturn(
            Optional.of(
                new WalletRow(
                    WALLET,
                    "12345678903",
                    CUSTOMER,
                    tier,
                    status,
                    "THB",
                    new BigDecimal(available),
                    new BigDecimal(reserved),
                    3,
                    CREATED,
                    CREATED)));
  }

  @Test
  void theWalletWithBalancesAtScaleTwoAndNoInternalId() {
    stored("BASIC", "ACTIVE", "1250.5", "0");

    WalletView view = service.wallet(CUSTOMER);

    assertThat(view.walletNumber()).isEqualTo("12345678903");
    assertThat(view.status()).isEqualTo("ACTIVE");
    assertThat(view.tier()).isEqualTo("BASIC");
    assertThat(view.availableBalance()).isEqualTo(new BigDecimal("1250.50"));
    assertThat(view.reservedBalance()).isEqualTo(new BigDecimal("0.00"));
    assertThat(view.currency()).isEqualTo("THB");
    assertThat(view.createdAt()).isEqualTo(CREATED);
    assertThat(view.toString()).doesNotContain("12345678903", "1250");
  }

  @Test
  void theBalance() {
    stored("BASIC", "FROZEN", "10.00", "2.50");

    WalletBalanceView balance = service.balance(CUSTOMER);

    assertThat(balance)
        .isEqualTo(new WalletBalanceView(new BigDecimal("10.00"), new BigDecimal("2.50"), "THB"));
    assertThat(balance.toString()).doesNotContain("10.00");
  }

  @Test
  void theStatus() {
    stored("VERIFIED", "FROZEN", "0", "0");

    assertThat(service.status(CUSTOMER)).isEqualTo(new WalletStatusView("FROZEN"));
  }

  @Test
  void limitsOfABasicWallet() {
    stored("BASIC", "ACTIVE", "0", "0");

    assertThat(service.limits(CUSTOMER))
        .isEqualTo(
            new WalletLimitsView(
                new BigDecimal("100000.00"),
                new BigDecimal("50000.00"),
                new BigDecimal("200000.00"),
                new BigDecimal("50000.00"),
                new BigDecimal("30000.00"),
                new BigDecimal("100000.00"),
                new BigDecimal("1.00"),
                new BigDecimal("100.00"),
                new BigDecimal("100.00"),
                "THB",
                new BigDecimal("0.00"),
                new BigDecimal("0.00"),
                new BigDecimal("0.00"),
                new BigDecimal("0.00"),
                new BigDecimal("100000.00"),
                new BigDecimal("50000.00"),
                new BigDecimal("200000.00"),
                BANGKOK_TODAY));
  }

  /** UI-B15 (R13 / G5): what the money services count, on the Bangkok day. */
  @Test
  void todaysUsageSubtractsUsedAndHeldAndNeverGoesBelowZero() {
    stored("BASIC", "ACTIVE", "0", "0");
    used("TRANSFER", "2000", "40001.50");
    used("WITHDRAWAL", "50000.00", "0");
    // More than a (lowered) limit: the remainder is 0.00, not negative (B15-Q2).
    used("DEPOSIT", "250000.00", "0");

    WalletLimitsView limits = service.limits(CUSTOMER);

    assertThat(limits.usedTransfer()).isEqualTo(new BigDecimal("2000.00"));
    assertThat(limits.reservedTransfer()).isEqualTo(new BigDecimal("40001.50"));
    assertThat(limits.remainingTransfer()).isEqualTo(new BigDecimal("57998.50"));
    assertThat(limits.usedWithdrawal()).isEqualTo(new BigDecimal("50000.00"));
    assertThat(limits.remainingWithdrawal()).isEqualTo(new BigDecimal("0.00"));
    assertThat(limits.usedDeposit()).isEqualTo(new BigDecimal("250000.00"));
    assertThat(limits.remainingDeposit()).isEqualTo(new BigDecimal("0.00"));
    assertThat(limits.limitDate()).isEqualTo(BANGKOK_TODAY);
    verify(usages).find(WALLET, "TRANSFER", BANGKOK_TODAY);
  }

  @Test
  void aHeldAmountOnAnOperationOtherThanTransferStillReducesTheRemainder() {
    // LimitPolicy subtracts the reserved amount for every operation; so does the read.
    stored("BASIC", "ACTIVE", "0", "0");
    used("WITHDRAWAL", "100.00", "900.00");

    assertThat(service.limits(CUSTOMER).remainingWithdrawal())
        .isEqualTo(new BigDecimal("49000.00"));
  }

  @Test
  void aVerifiedWalletHasTheHigherDailyTransferLimitOnly() {
    stored("VERIFIED", "ACTIVE", "0", "0");

    WalletLimitsView limits = service.limits(CUSTOMER);

    assertThat(limits.dailyTransfer()).isEqualTo(new BigDecimal("500000.00"));
    assertThat(limits.singleTransfer()).isEqualTo(new BigDecimal("50000.00"));
    assertThat(limits.dailyWithdrawal()).isEqualTo(new BigDecimal("50000.00"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"wallet", "balance", "status", "limits"})
  void withoutAWalletEveryReadIsWalletNotFound(String read) {
    when(repository.findByCustomer(CUSTOMER)).thenReturn(Optional.empty());
    Function<UUID, Object> call =
        switch (read) {
          case "wallet" -> service::wallet;
          case "balance" -> service::balance;
          case "status" -> service::status;
          default -> service::limits;
        };

    assertThatThrownBy(() -> call.apply(CUSTOMER))
        .isInstanceOf(ApiException.class)
        .hasMessage(WalletQueryService.NOT_FOUND)
        .extracting(e -> ((ApiException) e).errorCode())
        .isEqualTo(ErrorCode.WALLET_NOT_FOUND);
  }

  /** For {@code GET /transactions} (MVP-ADR-11): the id in any status, empty before approval. */
  @ParameterizedTest
  @ValueSource(strings = {"ACTIVE", "FROZEN"})
  void theWalletIdInAnyStatus(String status) {
    stored("BASIC", status, "0", "0");
    UUID id = repository.findByCustomer(CUSTOMER).orElseThrow().id();

    assertThat(service.findWalletId(CUSTOMER)).contains(id);
  }

  @Test
  void noWalletIdBeforeApproval() {
    when(repository.findByCustomer(CUSTOMER)).thenReturn(Optional.empty());

    assertThat(service.findWalletId(CUSTOMER)).isEmpty();
  }
}
