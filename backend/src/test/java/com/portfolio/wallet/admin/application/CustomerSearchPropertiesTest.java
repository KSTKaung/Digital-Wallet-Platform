package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The startup checks of {@link CustomerSearchProperties} (MVP-ADR-29 F9). */
class CustomerSearchPropertiesTest {

  private static final CustomerSearchProperties.Purge PURGE =
      new CustomerSearchProperties.Purge(true, Duration.ofHours(1), 500);

  @Test
  void theDocumentedValuesAreAccepted() {
    CustomerSearchProperties properties =
        new CustomerSearchProperties(10, Duration.ofMinutes(1), PURGE);

    assertThat(properties.limit()).isEqualTo(10);
    assertThat(properties.window()).isEqualTo(Duration.ofSeconds(60));
  }

  @ParameterizedTest
  @ValueSource(ints = {0, -1})
  void aLimitBelowOneIsRefused(int limit) {
    assertThatThrownBy(() -> new CustomerSearchProperties(limit, Duration.ofMinutes(1), PURGE))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("app.admin.customer-search.limit");
  }

  @Test
  void aWindowThatIsMissingShorterThanASecondOrNotWholeSecondsIsRefused() {
    for (Duration window :
        new Duration[] {
          null,
          Duration.ZERO,
          Duration.ofMillis(999),
          Duration.ofMillis(1500),
          Duration.ofSeconds(-1)
        }) {
      assertThatThrownBy(() -> new CustomerSearchProperties(10, window, PURGE))
          .as(String.valueOf(window))
          .isInstanceOf(IllegalArgumentException.class)
          .hasMessageContaining("app.admin.customer-search.window");
    }
  }

  @Test
  void aMissingPurgeIsRefused() {
    assertThatThrownBy(() -> new CustomerSearchProperties(10, Duration.ofMinutes(1), null))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("purge");
  }

  @Test
  void aPurgeIntervalThatIsNotPositiveOrABatchSizeBelowOneIsRefused() {
    assertThatThrownBy(() -> new CustomerSearchProperties.Purge(true, Duration.ZERO, 1))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("purge.interval");
    assertThatThrownBy(() -> new CustomerSearchProperties.Purge(true, null, 1))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new CustomerSearchProperties.Purge(true, Duration.ofSeconds(-5), 1))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new CustomerSearchProperties.Purge(true, Duration.ofHours(1), 0))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("purge.batch-size");
  }
}
