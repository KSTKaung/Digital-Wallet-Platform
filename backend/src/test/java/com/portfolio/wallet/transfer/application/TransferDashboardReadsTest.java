package com.portfolio.wallet.transfer.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.transfer.persistence.TransferDashboardRepository;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The transfer module's dashboard counts (documentations/06 MVP-ADR-30). */
class TransferDashboardReadsTest {

  private static final Instant FROM = Instant.parse("2026-12-26T17:00:00Z");
  private static final Instant TO = Instant.parse("2026-12-27T17:00:00Z");

  private final TransferDashboardRepository repository = mock(TransferDashboardRepository.class);
  private final TransferDashboardReads reads = new TransferDashboardReads(repository);

  @Test
  void countsComeFromTheRepository() {
    when(repository.held()).thenReturn(3L);
    when(repository.endedWithoutPosting(FROM, TO)).thenReturn(Map.of("REJECTED", 2L));
    when(repository.blocked(FROM, TO)).thenReturn(4L);

    assertThat(reads.held()).isEqualTo(3);
    assertThat(reads.endedWithoutPosting(FROM, TO)).containsExactly(Map.entry("REJECTED", 2L));
    assertThat(reads.blocked(FROM, TO)).isEqualTo(4);
  }

  @Test
  void theRangeMustBeOrdered() {
    assertThatIllegalArgumentException().isThrownBy(() -> reads.endedWithoutPosting(TO, FROM));
    assertThatIllegalArgumentException().isThrownBy(() -> reads.endedWithoutPosting(TO, TO));
    assertThatIllegalArgumentException().isThrownBy(() -> reads.blocked(TO, FROM));
    assertThatIllegalArgumentException().isThrownBy(() -> reads.blocked(TO, TO));
    verifyNoInteractions(repository);
  }
}
