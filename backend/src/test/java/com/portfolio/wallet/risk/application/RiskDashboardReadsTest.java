package com.portfolio.wallet.risk.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.risk.persistence.RiskDashboardRepository;
import org.junit.jupiter.api.Test;

/** The risk module's dashboard counts (documentations/06 MVP-ADR-30). */
class RiskDashboardReadsTest {

  private final RiskDashboardRepository repository = mock(RiskDashboardRepository.class);
  private final RiskDashboardReads reads = new RiskDashboardReads(repository);

  @Test
  void countsComeFromTheRepository() {
    when(repository.openInvestigations()).thenReturn(5L);

    assertThat(reads.openInvestigations()).isEqualTo(5);
  }
}
