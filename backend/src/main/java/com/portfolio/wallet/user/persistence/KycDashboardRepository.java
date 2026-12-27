package com.portfolio.wallet.user.persistence;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks, usr
 * schema only; never an application's content.
 */
@Repository
public class KycDashboardRepository {

  private final JdbcClient jdbc;

  public KycDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Applications waiting for a decision. */
  public long pendingReview() {
    return jdbc.sql("SELECT count(*) FROM usr.kyc_applications WHERE status = 'PENDING_REVIEW'")
        .query(Long.class)
        .single();
  }
}
