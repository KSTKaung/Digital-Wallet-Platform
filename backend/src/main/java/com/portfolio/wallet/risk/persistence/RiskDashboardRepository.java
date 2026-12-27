package com.portfolio.wallet.risk.persistence;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks, risk
 * schema only; never a score, rule, customer or id.
 */
@Repository
public class RiskDashboardRepository {

  private final JdbcClient jdbc;

  public RiskDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Investigations still open. */
  public long openInvestigations() {
    return jdbc.sql("SELECT count(*) FROM risk.investigations WHERE status = 'OPEN'")
        .query(Long.class)
        .single();
  }
}
