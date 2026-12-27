package com.portfolio.wallet.auth.persistence;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks, auth
 * schema only; counts, never an email, phone number or id.
 */
@Repository
public class AccountDashboardRepository {

  private final JdbcClient jdbc;

  public AccountDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Customer accounts per status; staff accounts are not counted. */
  public Map<String, Long> customerAccountsByStatus() {
    Map<String, Long> counts = new LinkedHashMap<>();
    jdbc.sql("SELECT status, count(*) AS n FROM auth.users WHERE role = 'CUSTOMER' GROUP BY status")
        .query(
            rs -> {
              counts.put(rs.getString("status"), rs.getLong("n"));
            });
    return counts;
  }
}
