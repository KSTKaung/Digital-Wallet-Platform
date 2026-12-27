package com.portfolio.wallet.ledger.persistence;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The ledger's figures for the admin dashboard (documentations/06 MVP-ADR-30). Read-only, without
 * locks, ledger schema only. A ledger transaction is posted only when its movement completes
 * (MVP-ADR-03), so these are completed movements. Its amount is the sum of its {@code DEBIT}
 * entries, which equals the sum of its credits (Σ DEBIT = Σ CREDIT); the entries are found through
 * {@code ix_ledger_entries_transaction}. {@code financial_transactions} has no {@code created_at}
 * index, so the day is a full scan of that table: sized for the MVP.
 */
@Repository
public class LedgerDashboardRepository {

  private final JdbcClient jdbc;

  public LedgerDashboardRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * Per transaction type, posted in {@code [from, to)}.
   *
   * @param transactionType {@code DEPOSIT}, {@code WITHDRAWAL} or {@code TRANSFER}
   * @param count the ledger transactions
   * @param amount the exact sum of their amounts
   */
  public record ActivityRow(
      String transactionType, String currency, long count, BigDecimal amount) {}

  public List<ActivityRow> activity(Instant from, Instant to) {
    return jdbc.sql(
            """
            SELECT t.transaction_type, t.currency, count(DISTINCT t.id) AS n, sum(e.amount) AS total
              FROM ledger.financial_transactions t
              JOIN ledger.ledger_entries e ON e.transaction_id = t.id AND e.entry_type = 'DEBIT'
             WHERE t.created_at >= :from AND t.created_at < :to
             GROUP BY t.transaction_type, t.currency
             ORDER BY t.transaction_type, t.currency
            """)
        .param("from", OffsetDateTime.ofInstant(from, ZoneOffset.UTC))
        .param("to", OffsetDateTime.ofInstant(to, ZoneOffset.UTC))
        .query(
            (rs, row) ->
                new ActivityRow(
                    rs.getString("transaction_type"),
                    rs.getString("currency"),
                    rs.getLong("n"),
                    rs.getBigDecimal("total")))
        .list();
  }
}
