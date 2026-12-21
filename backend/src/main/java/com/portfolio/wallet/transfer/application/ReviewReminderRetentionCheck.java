package com.portfolio.wallet.transfer.application;

import com.portfolio.wallet.notification.application.OutboxRetentionProperties;

/**
 * Startup check (documentations/07 D29 constraint; doc 06 MVP-ADR-27): the review reminder's
 * deduplication relies on its {@code TRANSFER_REVIEW_EXPIRING} outbox row existing until the
 * transfer's review deadline, so a row must outlive the review. The outbox purge deletes a row at
 * the earliest one retention period after it became final, and the row is written after the hold,
 * so the review duration must be shorter than that period. The context does not start otherwise.
 */
final class ReviewReminderRetentionCheck {

  private ReviewReminderRetentionCheck() {}

  static ReviewReminderRetentionCheck verify(
      TransferReviewProperties review, OutboxRetentionProperties retention) {
    if (review.duration().compareTo(retention.period()) >= 0) {
      throw new IllegalStateException(
          "app.transfer.review.duration must be shorter than"
              + " app.notification.outbox.retention.period, so a review reminder's outbox row"
              + " outlives the review (documentations/07 D29)");
    }
    return new ReviewReminderRetentionCheck();
  }
}
