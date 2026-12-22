package com.portfolio.wallet.admin.application;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The ADMIN customer search limit and its purge (documentations/06 MVP-ADR-29 F9; doc 08 §4L.2
 * B-Q8). Checked at startup, as the wallet lookup's limits (MVP-ADR-20).
 *
 * @param limit searches per window per ADMIN: 10 (MVP-ADR-29)
 * @param window the sliding window: 1 minute (MVP-ADR-29); whole seconds
 * @param purge deletes attempts that the window can no longer count
 */
@ConfigurationProperties(prefix = "app.admin.customer-search")
public record CustomerSearchProperties(int limit, Duration window, Purge purge) {

  private static final String PREFIX = "app.admin.customer-search.";

  public CustomerSearchProperties {
    if (limit < 1) {
      throw new IllegalArgumentException(PREFIX + "limit must be at least 1");
    }
    if (window == null
        || window.compareTo(Duration.ofSeconds(1)) < 0
        || window.toNanosPart() != 0) {
      throw new IllegalArgumentException(PREFIX + "window must be whole seconds, at least 1s");
    }
    if (purge == null) {
      throw new IllegalArgumentException(PREFIX + "purge must be configured");
    }
  }

  /**
   * @param enabled turns the scheduled purge on; tests turn it off and call it directly
   * @param interval how often the purge runs; not a documented value
   * @param batchSize the most rows one DELETE removes; not a documented value
   */
  public record Purge(boolean enabled, Duration interval, int batchSize) {

    public Purge {
      if (interval == null || interval.isNegative() || interval.isZero()) {
        throw new IllegalArgumentException(PREFIX + "purge.interval must be positive");
      }
      if (batchSize < 1) {
        throw new IllegalArgumentException(PREFIX + "purge.batch-size must be at least 1");
      }
    }
  }
}
