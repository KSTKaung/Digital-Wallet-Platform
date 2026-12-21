package com.portfolio.wallet.transfer.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.portfolio.wallet.notification.application.OutboxRetentionProperties;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * A review reminder's outbox row must outlive the review (documentations/07 D29; MVP-ADR-27): the
 * review duration is shorter than the outbox retention period, or the application does not start.
 */
class ReviewReminderRetentionCheckTest {

  private static OutboxRetentionProperties retention(Duration period) {
    return new OutboxRetentionProperties(true, period, Duration.ofHours(1), 500);
  }

  private static TransferReviewProperties review(Duration duration) {
    return new TransferReviewProperties(duration, Duration.ofHours(12));
  }

  @Test
  void theMvpValuesPass() {
    assertThat(
            ReviewReminderRetentionCheck.verify(
                review(Duration.ofHours(24)), retention(Duration.ofDays(30))))
        .isNotNull();
  }

  @Test
  void aReviewAsLongAsTheRetentionPeriodFails() {
    assertThatIllegalStateException()
        .isThrownBy(
            () ->
                ReviewReminderRetentionCheck.verify(
                    review(Duration.ofDays(30)), retention(Duration.ofDays(30))))
        .withMessageContaining("app.transfer.review.duration")
        .withMessageContaining("app.notification.outbox.retention.period");
  }

  @Test
  void aReviewLongerThanTheRetentionPeriodFails() {
    assertThatIllegalStateException()
        .isThrownBy(
            () ->
                ReviewReminderRetentionCheck.verify(
                    review(Duration.ofDays(31)), retention(Duration.ofDays(30))));
  }
}
