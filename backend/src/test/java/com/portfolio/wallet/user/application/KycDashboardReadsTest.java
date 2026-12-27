package com.portfolio.wallet.user.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.user.persistence.KycDashboardRepository;
import org.junit.jupiter.api.Test;

/** A dashboard count of the user module (documentations/06 MVP-ADR-30). */
class KycDashboardReadsTest {

  private final KycDashboardRepository repository = mock(KycDashboardRepository.class);

  @Test
  void theCountComesFromTheRepository() {
    when(repository.pendingReview()).thenReturn(4L);

    assertThat(new KycDashboardReads(repository).pendingReview()).isEqualTo(4L);
  }
}
