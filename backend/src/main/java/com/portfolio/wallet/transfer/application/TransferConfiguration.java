package com.portfolio.wallet.transfer.application;

import com.portfolio.wallet.notification.application.OutboxRetentionProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Binds {@link TransferIdempotencyProperties}, {@link TransferReviewProperties}, {@link
 * TransferExpiryProperties} and {@link TransferReviewReminderProperties}, and checks at startup
 * that a review reminder's outbox row outlives the review ({@link ReviewReminderRetentionCheck}).
 */
@Configuration
@EnableConfigurationProperties({
  TransferIdempotencyProperties.class,
  TransferReviewProperties.class,
  TransferExpiryProperties.class,
  TransferReviewReminderProperties.class
})
class TransferConfiguration {

  @Bean
  ReviewReminderRetentionCheck reviewReminderRetentionCheck(
      TransferReviewProperties review, OutboxRetentionProperties retention) {
    return ReviewReminderRetentionCheck.verify(review, retention);
  }
}
