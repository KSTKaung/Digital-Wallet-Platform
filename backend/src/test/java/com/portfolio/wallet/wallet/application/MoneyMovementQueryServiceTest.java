package com.portfolio.wallet.wallet.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNullPointerException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.wallet.persistence.MoneyMovementDetailRow;
import com.portfolio.wallet.wallet.persistence.MoneyMovementRepository;
import com.portfolio.wallet.wallet.persistence.MoneyMovementRepository.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * {@link MoneyMovementQueryService}: the customer's own deposit and withdrawal reads and the
 * history's id lookups (doc 08 §4P P15-Q1…Q6). End-to-end: {@code wallet.web.MovementDetailIT}.
 */
class MoneyMovementQueryServiceTest {

  private static final UUID CUSTOMER = UUID.randomUUID();
  private static final UUID WALLET = UUID.randomUUID();
  private static final UUID ID = UUID.randomUUID();
  private static final Instant AT = Instant.parse("2026-12-27T03:00:00Z");

  private final MoneyMovementRepository movements = mock(MoneyMovementRepository.class);
  private final MoneyMovementQueryService service = new MoneyMovementQueryService(movements);

  private static MoneyMovementDetailRow row(String note) {
    return new MoneyMovementDetailRow(
        ID, "12345678901", new BigDecimal("25.5"), "THB", "COMPLETED", "DEP-1", "POSTED", note, AT);
  }

  @Test
  void theCallersDepositIsReadWithItsNoteAndScaleTwo() {
    when(movements.findDetail(Table.DEPOSITS, CUSTOMER, ID)).thenReturn(Optional.of(row("rent")));

    MoneyMovementDetailView view = service.deposit(CUSTOMER, ID);

    assertThat(view)
        .isEqualTo(
            new MoneyMovementDetailView(
                ID,
                "12345678901",
                new BigDecimal("25.50"),
                "THB",
                "COMPLETED",
                "DEP-1",
                "POSTED",
                "rent",
                AT));
    assertThat(view.toString()).doesNotContain("12345678901", "rent");
  }

  @Test
  void aWithdrawalIsReadFromTheWithdrawalsTable() {
    when(movements.findDetail(Table.WITHDRAWALS, CUSTOMER, ID)).thenReturn(Optional.of(row(null)));

    assertThat(service.withdrawal(CUSTOMER, ID).note()).isNull();
  }

  /** Not the caller's, unknown or the other type's: the same NOT_FOUND (P15-Q6). */
  @Test
  void anyMovementNotTheCallersIsTheIdenticalNotFound() {
    when(movements.findDetail(Table.DEPOSITS, CUSTOMER, ID)).thenReturn(Optional.empty());
    when(movements.findDetail(Table.WITHDRAWALS, CUSTOMER, ID)).thenReturn(Optional.empty());

    for (Runnable read :
        List.<Runnable>of(
            () -> service.deposit(CUSTOMER, ID), () -> service.withdrawal(CUSTOMER, ID))) {
      assertThatThrownBy(read::run)
          .isInstanceOf(ApiException.class)
          .hasMessage(ApiException.notFound().getMessage())
          .extracting(e -> ((ApiException) e).errorCode())
          .isEqualTo(ErrorCode.NOT_FOUND);
    }
  }

  @Test
  void idLookupsReadTheirOwnTableOnTheGivenWallet() {
    UUID other = UUID.randomUUID();
    when(movements.findIdsByReference(Table.DEPOSITS, WALLET, List.of("DEP-1")))
        .thenReturn(new HashMap<>(Map.of("DEP-1", ID)));
    when(movements.findIdsByReference(Table.WITHDRAWALS, WALLET, List.of("WDR-1")))
        .thenReturn(new HashMap<>(Map.of("WDR-1", other)));

    assertThat(service.depositIds(WALLET, List.of("DEP-1")))
        .containsExactly(Map.entry("DEP-1", ID));
    assertThat(service.withdrawalIds(WALLET, List.of("WDR-1")))
        .containsExactly(Map.entry("WDR-1", other));
  }

  @Test
  void argumentsAreRequired() {
    assertThatNullPointerException().isThrownBy(() -> service.deposit(null, ID));
    assertThatNullPointerException().isThrownBy(() -> service.withdrawal(CUSTOMER, null));
    assertThatNullPointerException().isThrownBy(() -> service.depositIds(null, List.of()));
    assertThatNullPointerException().isThrownBy(() -> service.withdrawalIds(WALLET, null));
    verifyNoInteractions(movements);
  }
}
