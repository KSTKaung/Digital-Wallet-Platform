package com.portfolio.wallet.auth.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.auth.persistence.AccountDashboardRepository;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** A dashboard count of the auth module (documentations/06 MVP-ADR-30). */
class AccountDashboardReadsTest {

  private final AccountDashboardRepository repository = mock(AccountDashboardRepository.class);

  @Test
  void theCountComesFromTheRepository() {
    when(repository.customerAccountsByStatus()).thenReturn(Map.of("ACTIVE", 4L));

    assertThat(new AccountDashboardReads(repository).customerAccountsByStatus())
        .containsExactly(Map.entry("ACTIVE", 4L));
  }
}
