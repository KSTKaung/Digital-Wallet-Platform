package com.portfolio.wallet.notification.application;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Retention of the email outbox ({@code app.notification.outbox.retention}; documentations/06
 * MVP-ADR-27). Checked at startup.
 *
 * @param enabled turns the scheduled purge on; tests turn it off and call the purge directly
 * @param period how long a {@code SENT} or {@code FAILED} row is kept after it became final: 30
 *     days (owner, 2026-11-28). Whole seconds and at least {@link #MINIMUM_PERIOD}, the floor V13's
 *     delete trigger enforces (owner, 2026-12-21, R-Q1): a longer period is configuration only, a
 *     shorter one needs a migration and an ADR
 * @param interval how often the job runs: hourly (owner, 2026-12-21, R-Q6; as MVP-ADR-06 Z7)
 * @param batchSize the most rows one DELETE statement removes, so each statement is short: 500
 *     (R-Q6; as Z7)
 */
@ConfigurationProperties(prefix = "app.notification.outbox.retention")
public record OutboxRetentionProperties(
    boolean enabled, Duration period, Duration interval, int batchSize) {

  /** The floor of V13's delete trigger; a change needs a migration. */
  public static final Duration MINIMUM_PERIOD = Duration.ofDays(30);

  private static final String PREFIX = "app.notification.outbox.retention.";

  public OutboxRetentionProperties {
    if (period == null || period.compareTo(MINIMUM_PERIOD) < 0 || period.toNanosPart() != 0) {
      throw new IllegalArgumentException(
          PREFIX + "period must be whole seconds and at least 30 days (V13's delete trigger)");
    }
    if (interval == null || interval.isNegative() || interval.isZero()) {
      throw new IllegalArgumentException(PREFIX + "interval must be positive");
    }
    if (batchSize < 1) {
      throw new IllegalArgumentException(PREFIX + "batch-size must be at least 1");
    }
  }
}
