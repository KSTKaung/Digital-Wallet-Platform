package com.portfolio.wallet.notification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.notification.persistence.NotificationDashboardRepository;
import org.junit.jupiter.api.Test;

/** A dashboard count of the notification module (documentations/06 MVP-ADR-30). */
class NotificationDashboardReadsTest {

  private final NotificationDashboardRepository repository =
      mock(NotificationDashboardRepository.class);

  @Test
  void theCountComesFromTheRepository() {
    when(repository.failed()).thenReturn(4L);

    assertThat(new NotificationDashboardReads(repository).failedEmails()).isEqualTo(4L);
  }
}
