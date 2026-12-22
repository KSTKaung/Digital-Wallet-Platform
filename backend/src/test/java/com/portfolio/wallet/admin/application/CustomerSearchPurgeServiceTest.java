package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.admin.persistence.CustomerSearchAttemptRepository;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;

/**
 * {@link CustomerSearchPurgeService} (MVP-ADR-29; doc 08 §4L.4 AC 10): attempts older than the
 * window are deleted in batches; a failure never throws into the scheduler and is logged by
 * exception class only, never by its message.
 */
@ExtendWith(OutputCaptureExtension.class)
class CustomerSearchPurgeServiceTest {

  private final CustomerSearchAttemptRepository attempts =
      mock(CustomerSearchAttemptRepository.class);

  private final CustomerSearchPurgeService purge =
      new CustomerSearchPurgeService(
          attempts,
          new CustomerSearchProperties(
              10,
              Duration.ofMinutes(1),
              new CustomerSearchProperties.Purge(true, Duration.ofHours(1), 2)));

  @Test
  void itDeletesFullBatchesUntilOneIsShortWithTheWindowAsRetention(CapturedOutput output) {
    when(attempts.deleteOlderThan(60, 2)).thenReturn(2, 2, 1);

    assertThat(purge.purgeExpired()).isEqualTo(5);

    verify(attempts, times(3)).deleteOlderThan(60, 2);
    assertThat(output.getAll()).contains("table=admin.customer_search_attempts, count=5");
  }

  @Test
  void nothingToDeleteLogsNothing(CapturedOutput output) {
    when(attempts.deleteOlderThan(anyLong(), anyInt())).thenReturn(0);

    assertThat(purge.purgeExpired()).isZero();
    assertThat(output.getAll()).doesNotContain("admin.customer_search_attempts");
  }

  @Test
  void aFailureIsLoggedByClassOnlyAndTheNextRunStartsAgain(CapturedOutput output) {
    when(attempts.deleteOlderThan(anyLong(), anyInt()))
        .thenThrow(new DataIntegrityViolationException("key (admin_id)=(7c1e-secret) violates"))
        .thenReturn(1);

    assertThatCode(() -> assertThat(purge.purgeExpired()).isZero()).doesNotThrowAnyException();
    assertThat(output.getAll())
        .contains("table=admin.customer_search_attempts")
        .contains("DataIntegrityViolationException")
        .doesNotContain("7c1e-secret");

    assertThat(purge.purgeExpired()).isEqualTo(1);
  }
}
