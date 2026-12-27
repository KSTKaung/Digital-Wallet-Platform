package com.portfolio.wallet.transfer.persistence;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Counts for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without locks, transfer
 * schema only; never a party, amount, description or id.
 */
@Repository
public class TransferDashboardRepository {

  private final JdbcClient jdbc;

  public TransferDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Transfers held for review now. */
  public long held() {
    return jdbc.sql("SELECT count(*) FROM transfer.transfers WHERE status = 'PENDING_REVIEW'")
        .query(Long.class)
        .single();
  }

  /**
   * Transfers refused by a risk block, created in {@code [from, to)}. The row is written when the
   * request is refused, so its {@code created_at} is the time of the refusal; a block whose refusal
   * was never written (its assessment commits first) is not counted.
   */
  public long blocked(Instant from, Instant to) {
    return jdbc.sql(
            """
            SELECT count(*) FROM transfer.transfers
             WHERE status = 'BLOCKED' AND created_at >= :from AND created_at < :to
            """)
        .param("from", OffsetDateTime.ofInstant(from, ZoneOffset.UTC))
        .param("to", OffsetDateTime.ofInstant(to, ZoneOffset.UTC))
        .query(Long.class)
        .single();
  }

  /**
   * Transfers that ended {@code REJECTED}, {@code EXPIRED} or {@code CANCELLED} with {@code
   * decided_at} in {@code [from, to)}, per status.
   */
  public Map<String, Long> endedWithoutPosting(Instant from, Instant to) {
    Map<String, Long> counts = new LinkedHashMap<>();
    jdbc.sql(
            """
            SELECT status, count(*) AS n FROM transfer.transfers
             WHERE status IN ('REJECTED', 'EXPIRED', 'CANCELLED')
               AND decided_at >= :from AND decided_at < :to
             GROUP BY status
            """)
        .param("from", OffsetDateTime.ofInstant(from, ZoneOffset.UTC))
        .param("to", OffsetDateTime.ofInstant(to, ZoneOffset.UTC))
        .query(
            rs -> {
              counts.put(rs.getString("status"), rs.getLong("n"));
            });
    return counts;
  }
}
