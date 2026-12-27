package com.portfolio.wallet.ledger.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.money.InvalidAmountException;
import com.portfolio.wallet.ledger.application.LedgerDashboardReads.Activity;
import com.portfolio.wallet.ledger.persistence.LedgerDashboardRepository;
import com.portfolio.wallet.ledger.persistence.LedgerDashboardRepository.ActivityRow;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The ledger's dashboard figures (documentations/06 MVP-ADR-30). */
class LedgerDashboardReadsTest {

  private static final Instant FROM = Instant.parse("2026-12-26T17:00:00Z");
  private static final Instant TO = Instant.parse("2026-12-27T17:00:00Z");

  private final LedgerDashboardRepository repository = mock(LedgerDashboardRepository.class);
  private final LedgerDashboardReads reads = new LedgerDashboardReads(repository);

  @Test
  void everyTypeIsPresentInOrderWithExactSums() {
    when(repository.activity(FROM, TO))
        .thenReturn(List.of(new ActivityRow("WITHDRAWAL", "THB", 2, new BigDecimal("100.5"))));

    assertThat(reads.activity(FROM, TO))
        .containsExactly(
            Map.entry("DEPOSIT", new Activity(0, new BigDecimal("0.00"))),
            Map.entry("WITHDRAWAL", new Activity(2, new BigDecimal("100.50"))),
            Map.entry("TRANSFER", new Activity(0, new BigDecimal("0.00"))));
  }

  @Test
  void aTypeOrCurrencyTheMvpNeverPostsFailsClosed() {
    when(repository.activity(FROM, TO))
        .thenReturn(List.of(new ActivityRow("REFUND", "THB", 1, BigDecimal.ONE)));
    assertThatIllegalStateException().isThrownBy(() -> reads.activity(FROM, TO));

    when(repository.activity(FROM, TO))
        .thenReturn(List.of(new ActivityRow("DEPOSIT", "USD", 1, BigDecimal.ONE)));
    assertThatIllegalStateException().isThrownBy(() -> reads.activity(FROM, TO));
  }

  @Test
  void aThirdDecimalIsRefusedNotRounded() {
    when(repository.activity(FROM, TO))
        .thenReturn(List.of(new ActivityRow("DEPOSIT", "THB", 1, new BigDecimal("1.005"))));

    assertThatThrownBy(() -> reads.activity(FROM, TO)).isInstanceOf(InvalidAmountException.class);
  }

  @Test
  void theRangeMustBeOrdered() {
    assertThatIllegalArgumentException().isThrownBy(() -> reads.activity(TO, TO));
    assertThatIllegalArgumentException().isThrownBy(() -> reads.activity(TO, FROM));
    assertThatIllegalArgumentException().isThrownBy(() -> new Activity(-1, BigDecimal.ZERO));
    verifyNoInteractions(repository);
  }
}
