package com.portfolio.wallet.wallet.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.wallet.persistence.WalletDashboardRepository;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** A dashboard count of the wallet module (documentations/06 MVP-ADR-30). */
class WalletDashboardReadsTest {

  private final WalletDashboardRepository repository = mock(WalletDashboardRepository.class);

  @Test
  void theCountComesFromTheRepository() {
    when(repository.walletsByStatus()).thenReturn(Map.of("ACTIVE", 4L));

    assertThat(new WalletDashboardReads(repository).walletsByStatus())
        .containsExactly(Map.entry("ACTIVE", 4L));
  }
}
