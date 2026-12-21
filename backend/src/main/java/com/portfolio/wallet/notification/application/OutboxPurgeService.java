package com.portfolio.wallet.notification.application;

import com.portfolio.wallet.notification.persistence.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Deletes email outbox rows that have been {@code SENT} or {@code FAILED} for longer than the
 * retention period (documentations/06 MVP-ADR-27): batches of {@code batch-size}, each one short
 * {@code DELETE} in its own transaction that skips rows another run holds, until a batch comes back
 * short. {@code PENDING} rows are never touched, and V13's trigger refuses any other delete. The
 * log holds the count only, never an event id, recipient or payload, and no audit row is written
 * (owner, 2026-12-21, R-Q3). A failure is logged by exception class only, and the next run tries
 * again.
 */
@Service
public class OutboxPurgeService {

  static final String TABLE = "notification.notifications";

  private static final Logger log = LoggerFactory.getLogger(OutboxPurgeService.class);

  private final NotificationRepository notifications;
  private final OutboxRetentionProperties retention;

  public OutboxPurgeService(
      NotificationRepository notifications, OutboxRetentionProperties retention) {
    this.notifications = notifications;
    this.retention = retention;
  }

  /**
   * @return how many rows were deleted
   */
  public int purgeExpired() {
    long seconds = retention.period().toSeconds();
    int batchSize = retention.batchSize();
    int total = 0;
    try {
      int deleted;
      do {
        deleted = notifications.deleteFinalOlderThan(seconds, batchSize);
        total += deleted;
      } while (deleted == batchSize);
    } catch (RuntimeException e) {
      log.warn("Purge failed: table={}, failure={}", TABLE, e.getClass().getSimpleName());
    }
    if (total > 0) {
      log.info("Purged expired rows: table={}, count={}", TABLE, total);
    }
    return total;
  }
}
