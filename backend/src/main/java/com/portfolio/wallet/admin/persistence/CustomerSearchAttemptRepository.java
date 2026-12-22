package com.portfolio.wallet.admin.persistence;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * {@code admin.customer_search_attempts} (V15; documentations/06 MVP-ADR-29 F9): one row per
 * counted customer search, read as a sliding window per ADMIN. The database sets {@code
 * attempted_at}, so the application cannot move an attempt out of the window. The runtime role may
 * read, insert and delete (the purge), never update. No search term is stored.
 *
 * <p><b>Time (MVP-ADR-20 Y1, as {@code wallet.persistence.LookupAttemptRepository}).</b> Every time
 * here is {@code statement_timestamp()}, never {@code now()}: the advisory lock is taken first, by
 * a statement of its own ({@link #lock}), and a search may wait there; the window count, the {@code
 * Retry-After} and the attempt {@code INSERT} (whose trigger stamps {@code statement_timestamp()})
 * are later statements, so they all see the time after the wait. The purge uses the same clock.
 */
@Repository
public class CustomerSearchAttemptRepository {

  /**
   * How many attempts an admin has in the window, and in how many whole seconds the oldest of them
   * leaves it.
   *
   * @param secondsUntilOldestLeaves 0 when there are none
   */
  public record WindowCount(int count, long secondsUntilOldestLeaves) {}

  private final JdbcClient jdbc;

  public CustomerSearchAttemptRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * Serialises the searches of one admin until the transaction ends, so a count and the insert that
   * follows it are one step (no lost increments).
   */
  public void lock(UUID adminId) {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
        .param("key", "admin.customer-search:" + adminId)
        .query((rs, row) -> 1)
        .single();
  }

  public WindowCount count(UUID adminId, long windowSeconds) {
    return jdbc.sql(
            "SELECT count(*) AS n,"
                + " coalesce(ceil(extract(epoch FROM"
                + " (min(attempted_at) + make_interval(secs => :window) - statement_timestamp()))), 0) AS wait"
                + " FROM admin.customer_search_attempts WHERE admin_id = :admin"
                + " AND attempted_at > statement_timestamp() - make_interval(secs => :window)")
        .param("admin", adminId)
        .param("window", windowSeconds)
        .query((rs, row) -> new WindowCount(rs.getInt("n"), rs.getLong("wait")))
        .single();
  }

  /** Records an attempt; the database sets the time. */
  public void insert(UUID adminId) {
    jdbc.sql("INSERT INTO admin.customer_search_attempts (admin_id) VALUES (:admin)")
        .param("admin", adminId)
        .update();
  }

  /**
   * Deletes at most {@code limit} attempts older than {@code retentionSeconds}, in one statement,
   * as the lookup purge does: no row lock clause (it needs UPDATE, which V15 revokes), and nothing
   * else ever locks an attempt, so the delete waits on nobody.
   */
  public int deleteOlderThan(long retentionSeconds, int limit) {
    return jdbc.sql(
            """
            DELETE FROM admin.customer_search_attempts WHERE id IN (
              SELECT id FROM admin.customer_search_attempts
              WHERE attempted_at < statement_timestamp() - make_interval(secs => :retention)
              ORDER BY attempted_at
              LIMIT :limit)
            """)
        .param("retention", retentionSeconds)
        .param("limit", limit)
        .update();
  }
}
