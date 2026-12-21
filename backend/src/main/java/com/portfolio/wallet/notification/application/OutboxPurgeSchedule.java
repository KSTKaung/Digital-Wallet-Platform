package com.portfolio.wallet.notification.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Runs the email outbox purge on the configured interval (documentations/06 MVP-ADR-27). Per
 * instance; {@code SKIP LOCKED} keeps it correct with more than one. Tests turn it off and call
 * {@link OutboxPurgeService} directly.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.notification.outbox.retention.enabled", havingValue = "true")
public class OutboxPurgeSchedule {

  private final OutboxPurgeService purge;

  public OutboxPurgeSchedule(OutboxPurgeService purge) {
    this.purge = purge;
  }

  @Scheduled(
      initialDelayString = "${app.notification.outbox.retention.interval}",
      fixedDelayString = "${app.notification.outbox.retention.interval}")
  void run() {
    purge.purgeExpired();
  }
}
