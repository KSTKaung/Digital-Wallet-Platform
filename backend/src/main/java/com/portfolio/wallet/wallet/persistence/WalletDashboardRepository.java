package com.portfolio.wallet.wallet.persistence;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks, wallet
 * schema only; never a wallet number, balance or id.
 */
@Repository
public class WalletDashboardRepository {

  private final JdbcClient jdbc;

  public WalletDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Wallets per status. */
  public Map<String, Long> walletsByStatus() {
    Map<String, Long> counts = new LinkedHashMap<>();
    jdbc.sql("SELECT status, count(*) AS n FROM wallet.wallets GROUP BY status")
        .query(
            rs -> {
              counts.put(rs.getString("status"), rs.getLong("n"));
            });
    return counts;
  }
}
