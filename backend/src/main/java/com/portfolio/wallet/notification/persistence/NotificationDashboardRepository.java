package com.portfolio.wallet.notification.persistence;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks,
 * notification schema only; never a recipient or payload.
 */
@Repository
public class NotificationDashboardRepository {

  private final JdbcClient jdbc;

  public NotificationDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Emails that gave up after their retries and are still kept (MVP-ADR-27 retention). */
  public long failed() {
    return jdbc.sql("SELECT count(*) FROM notification.notifications WHERE status = 'FAILED'")
        .query(Long.class)
        .single();
  }
}
