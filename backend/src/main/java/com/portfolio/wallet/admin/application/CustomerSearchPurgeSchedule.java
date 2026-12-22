package com.portfolio.wallet.admin.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Runs the customer search attempt purge on the configured interval. Per instance; two instances
 * purging at once only delete the same expired rows. Tests turn it off and call {@link
 * CustomerSearchPurgeService} directly.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.admin.customer-search.purge.enabled", havingValue = "true")
public class CustomerSearchPurgeSchedule {

  private final CustomerSearchPurgeService purge;

  public CustomerSearchPurgeSchedule(CustomerSearchPurgeService purge) {
    this.purge = purge;
  }

  @Scheduled(
      initialDelayString = "${app.admin.customer-search.purge.interval}",
      fixedDelayString = "${app.admin.customer-search.purge.interval}")
  void run() {
    purge.purgeExpired();
  }
}
