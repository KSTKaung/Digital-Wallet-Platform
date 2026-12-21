package com.portfolio.wallet.notification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.notification.persistence.NotificationRepository;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.QueryTimeoutException;

/** The email outbox purge (MVP-ADR-27; owner, 2026-12-21, R-Q3, R-Q6). */
@ExtendWith(OutputCaptureExtension.class)
class OutboxPurgeServiceTest {

  private static final long THIRTY_DAYS = Duration.ofDays(30).toSeconds();

  private final NotificationRepository notifications = mock(NotificationRepository.class);
  private final OutboxPurgeService service =
      new OutboxPurgeService(
          notifications,
          new OutboxRetentionProperties(true, Duration.ofDays(30), Duration.ofHours(1), 500));

  @Test
  void deletesBatchByBatchUntilABatchComesBackShort() {
    when(notifications.deleteFinalOlderThan(THIRTY_DAYS, 500)).thenReturn(500, 500, 201);

    assertThat(service.purgeExpired()).isEqualTo(1201);

    verify(notifications, times(3)).deleteFinalOlderThan(THIRTY_DAYS, 500);
  }

  @Test
  void anEmptyOutboxTakesOneStatement(CapturedOutput output) {
    assertThat(service.purgeExpired()).isZero();

    verify(notifications, times(1)).deleteFinalOlderThan(anyLong(), anyInt());
    assertThat(output.getAll()).doesNotContain("Purged");
  }

  @Test
  void theLogHoldsTheTableAndCountOnly(CapturedOutput output) {
    when(notifications.deleteFinalOlderThan(THIRTY_DAYS, 500)).thenReturn(3);

    service.purgeExpired();

    assertThat(output.getAll())
        .contains("Purged expired rows: table=notification.notifications, count=3");
  }

  @Test
  void aFailureIsLoggedByClassOnlyAndKeepsWhatWasDeleted(CapturedOutput output) {
    when(notifications.deleteFinalOlderThan(THIRTY_DAYS, 500))
        .thenReturn(500)
        .thenThrow(new QueryTimeoutException("event 1f0c secret-detail"));

    assertThat(service.purgeExpired()).isEqualTo(500);

    assertThat(output.getAll())
        .contains("Purge failed: table=notification.notifications, failure=QueryTimeoutException")
        .contains("count=500")
        .doesNotContain("secret-detail");
  }

  @Test
  void theNextRunTriesAgainAfterAFailure() {
    when(notifications.deleteFinalOlderThan(THIRTY_DAYS, 500))
        .thenThrow(new QueryTimeoutException("timeout"))
        .thenReturn(2);

    assertThat(service.purgeExpired()).isZero();
    assertThat(service.purgeExpired()).isEqualTo(2);
  }

  @Test
  void theScheduleRunsOnTheConfiguredIntervalOnlyWhenEnabled() {
    OutboxPurgeService purge = mock(OutboxPurgeService.class);
    ApplicationContextRunner runner =
        new ApplicationContextRunner()
            .withBean(OutboxPurgeService.class, () -> purge)
            .withUserConfiguration(OutboxPurgeSchedule.class)
            .withPropertyValues("app.notification.outbox.retention.interval=10ms");

    runner
        .withPropertyValues("app.notification.outbox.retention.enabled=false")
        .run(context -> assertThat(context).doesNotHaveBean(OutboxPurgeSchedule.class));
    runner
        .withPropertyValues("app.notification.outbox.retention.enabled=true")
        .run(
            context ->
                await()
                    .atMost(Duration.ofSeconds(5))
                    .untilAsserted(() -> verify(purge, atLeastOnce()).purgeExpired()));
  }
}
