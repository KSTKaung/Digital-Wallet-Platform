package com.portfolio.wallet.database;

import static com.portfolio.wallet.database.NotificationConstraintsIT.plantedRow;
import static org.assertj.core.api.Assertions.assertThat;

import com.portfolio.wallet.notification.application.OutboxPurgeService;
import com.portfolio.wallet.notification.application.OutboxRetentionProperties;
import com.portfolio.wallet.notification.persistence.NotificationRepository;
import com.portfolio.wallet.support.DatabaseIntegrationTest;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The email outbox purge against PostgreSQL, as the runtime role (documentations/06 MVP-ADR-27; doc
 * 08 §4I.4 criteria 1, 4): only rows final for more than the retention period go, batch by batch.
 * Other test classes share the database, so assertions look at this test's own rows only.
 */
class OutboxRetentionIT extends DatabaseIntegrationTest {

  private static final Duration EXPIRED = Duration.ofDays(30).plusHours(1);
  private static final Duration RECENT = Duration.ofDays(30).minusHours(1);

  @Autowired NotificationRepository notifications;
  @Autowired OutboxRetentionProperties retention;
  @Autowired OutboxPurgeService purge;

  private OutboxPurgeService purgeWithBatchSize(int batchSize) {
    return new OutboxPurgeService(
        notifications,
        new OutboxRetentionProperties(true, retention.period(), retention.interval(), batchSize));
  }

  private List<UUID> remaining(List<UUID> eventIds) {
    return jdbc.queryForList(
        "SELECT event_id FROM notification.notifications WHERE event_id = ANY (?)",
        UUID.class,
        (Object) eventIds.toArray(UUID[]::new));
  }

  @Test
  void theConfiguredPeriodIsThe30DayMvpValue() {
    assertThat(retention.period()).isEqualTo(Duration.ofDays(30));
    assertThat(retention.batchSize()).isEqualTo(500);
    assertThat(retention.interval()).isEqualTo(Duration.ofHours(1));
  }

  @Test
  void onlyRowsFinalForMoreThanThePeriodAreDeleted() throws SQLException {
    UUID expiredSent = plantedRow("SENT", EXPIRED);
    UUID expiredFailed = plantedRow("FAILED", Duration.ofDays(400));
    UUID recentSent = plantedRow("SENT", RECENT);
    UUID recentFailed = plantedRow("FAILED", RECENT);
    UUID oldPending = plantedRow("PENDING", Duration.ofDays(400));

    assertThat(purge.purgeExpired()).isGreaterThanOrEqualTo(2);

    assertThat(remaining(List.of(expiredSent, expiredFailed, recentSent, recentFailed, oldPending)))
        .containsExactlyInAnyOrder(recentSent, recentFailed, oldPending);
  }

  @Test
  void theJobKeepsDeletingBatchesUntilNoExpiredRowIsLeft() throws SQLException {
    List<UUID> expired =
        List.of(
            plantedRow("SENT", EXPIRED),
            plantedRow("SENT", EXPIRED),
            plantedRow("FAILED", EXPIRED),
            plantedRow("SENT", EXPIRED),
            plantedRow("FAILED", EXPIRED));

    assertThat(purgeWithBatchSize(2).purgeExpired()).isGreaterThanOrEqualTo(5);

    assertThat(remaining(expired)).isEmpty();
  }

  @Test
  void oneStatementDeletesAtMostTheBatchSize() throws SQLException {
    for (int i = 0; i < 3; i++) {
      plantedRow("SENT", EXPIRED);
    }

    assertThat(notifications.deleteFinalOlderThan(retention.period().toSeconds(), 2)).isEqualTo(2);
  }

  @Test
  void aSecondRunFindsNothingLeft() throws SQLException {
    plantedRow("FAILED", EXPIRED);
    purge.purgeExpired();

    assertThat(purge.purgeExpired()).isZero();
  }
}
