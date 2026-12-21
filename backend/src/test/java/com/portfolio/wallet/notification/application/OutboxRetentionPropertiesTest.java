package com.portfolio.wallet.notification.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/** The retention settings of the email outbox (MVP-ADR-27; owner, 2026-12-21, R-Q1, R-Q6). */
class OutboxRetentionPropertiesTest {

  private static final Duration HOUR = Duration.ofHours(1);

  @Test
  void theMvpValuesAreAccepted() {
    OutboxRetentionProperties properties =
        new OutboxRetentionProperties(true, Duration.ofDays(30), HOUR, 500);

    assertThat(properties.period()).isEqualTo(Duration.ofDays(30));
    assertThat(properties.batchSize()).isEqualTo(500);
  }

  @Test
  void aLongerPeriodIsConfigurationOnly() {
    assertThat(new OutboxRetentionProperties(true, Duration.ofDays(90), HOUR, 500).period())
        .isEqualTo(Duration.ofDays(90));
  }

  @Test
  void thePeriodCannotGoBelowTheTriggersFloor() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                new OutboxRetentionProperties(true, Duration.ofDays(30).minusSeconds(1), HOUR, 500))
        .withMessageContaining("retention.period");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new OutboxRetentionProperties(true, null, HOUR, 500));
  }

  @Test
  void thePeriodIsWholeSeconds() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                new OutboxRetentionProperties(true, Duration.ofDays(30).plusMillis(1), HOUR, 500));
  }

  @Test
  void theIntervalIsPositive() {
    Duration period = Duration.ofDays(30);
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new OutboxRetentionProperties(true, period, Duration.ZERO, 500))
        .withMessageContaining("retention.interval");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new OutboxRetentionProperties(true, period, Duration.ofSeconds(-1), 500));
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new OutboxRetentionProperties(true, period, null, 500));
  }

  @Test
  void theBatchSizeIsAtLeastOne() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new OutboxRetentionProperties(true, Duration.ofDays(30), HOUR, 0))
        .withMessageContaining("retention.batch-size");
  }
}
