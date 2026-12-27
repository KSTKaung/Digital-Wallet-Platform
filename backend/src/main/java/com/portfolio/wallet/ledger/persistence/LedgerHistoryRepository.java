package com.portfolio.wallet.ledger.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Reads a customer account's entries for the history (documentations/06 MVP-ADR-11 amendments; doc
 * 07 D06; doc 08 §4R). Read-only and without locks. The page, the count and the monthly totals are
 * served by V2's {@code ix_ledger_entries_account_created (account_id, created_at, id)}: the
 * account and an optional {@code created_at} range, scanned backwards for {@code ORDER BY
 * created_at DESC, id DESC}. A kind filter needs the entry's transaction type, so it joins {@code
 * financial_transactions} on its primary key.
 *
 * <p>The SQL text is built from constants only; every value is a bound parameter.
 */
@Repository
public class LedgerHistoryRepository {

  private static final String ENTRIES = "FROM ledger.ledger_entries e";
  private static final String JOIN =
      " JOIN ledger.financial_transactions t ON t.id = e.transaction_id";

  private final JdbcClient jdbc;

  public LedgerHistoryRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** The id of a wallet's {@code CUSTOMER} account, without a lock. */
  public Optional<UUID> findCustomerAccountId(UUID walletId) {
    return jdbc.sql(
            """
            SELECT id FROM ledger.ledger_accounts
            WHERE owner_reference = :owner AND account_type = 'CUSTOMER'
            """)
        .param("owner", walletId)
        .query(UUID.class)
        .optional();
  }

  /** How many of the account's entries the criteria keep. */
  public long countEntries(LedgerHistoryCriteria criteria) {
    Filter filter = Filter.of(criteria);
    String from = criteria.kinds().isEmpty() ? ENTRIES : ENTRIES + JOIN;
    return jdbc.sql("SELECT count(*) " + from + " WHERE " + filter.where())
        .params(filter.params())
        .query(Long.class)
        .single();
  }

  /**
   * One page of the entries the criteria keep, newest first; entries posted by the same database
   * transaction share {@code created_at}, so the entry id breaks the tie (PostgreSQL's uuid order).
   */
  public List<LedgerHistoryRow> pageEntries(
      LedgerHistoryCriteria criteria, int limit, long offset) {
    Filter filter = Filter.of(criteria);
    Map<String, Object> params = new LinkedHashMap<>(filter.params());
    params.put("limit", limit);
    params.put("offset", offset);
    return jdbc.sql(
            """
            SELECT t.transaction_reference, t.transaction_type, e.entry_type, e.amount,
                   e.currency, e.created_at
            """
                + ENTRIES
                + JOIN
                + " WHERE "
                + filter.where()
                + " ORDER BY e.created_at DESC, e.id DESC LIMIT :limit OFFSET :offset")
        .params(params)
        .query(LedgerHistoryRepository::map)
        .list();
  }

  /**
   * The sums of the account's entries per bucket, transaction type, entry side and currency. Bucket
   * {@code i} is {@code [bounds[i], bounds[i + 1])}; entries outside {@code [bounds[0], last)} are
   * not read. The bounds are instants computed by the caller, so PostgreSQL never interprets a zone
   * (P17-Q5). Exact {@code NUMERIC} sums; buckets without entries have no row.
   *
   * @param bounds at least two instants, strictly ascending
   */
  public List<LedgerMonthTotalRow> monthTotals(UUID accountId, List<Instant> bounds) {
    if (bounds.size() < 2) {
      throw new IllegalArgumentException("at least two bounds");
    }
    for (int i = 1; i < bounds.size(); i++) {
      if (!bounds.get(i - 1).isBefore(bounds.get(i))) {
        throw new IllegalArgumentException("bounds must be strictly ascending");
      }
    }
    int last = bounds.size() - 1;
    StringBuilder bucket = new StringBuilder("CASE");
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("account", accountId);
    params.put("b0", bind(bounds.getFirst()));
    for (int i = 1; i <= last; i++) {
      bucket.append(" WHEN e.created_at < :b").append(i).append(" THEN ").append(i - 1);
      params.put("b" + i, bind(bounds.get(i)));
    }
    bucket.append(" END");
    return jdbc.sql(
            "SELECT "
                + bucket
                + " AS bucket, t.transaction_type, e.entry_type, e.currency, sum(e.amount) AS total "
                + ENTRIES
                + JOIN
                + " WHERE e.account_id = :account AND e.created_at >= :b0 AND e.created_at < :b"
                + last
                + " GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4")
        .params(params)
        .query(
            (rs, row) ->
                new LedgerMonthTotalRow(
                    rs.getInt("bucket"),
                    rs.getString("transaction_type"),
                    rs.getString("entry_type"),
                    rs.getString("currency"),
                    rs.getBigDecimal("total")))
        .list();
  }

  private static LedgerHistoryRow map(ResultSet rs, int row) throws SQLException {
    return new LedgerHistoryRow(
        rs.getString("transaction_reference"),
        rs.getString("transaction_type"),
        rs.getString("entry_type"),
        rs.getBigDecimal("amount"),
        rs.getString("currency"),
        rs.getObject("created_at", OffsetDateTime.class).toInstant());
  }

  private static OffsetDateTime bind(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }

  /** The WHERE clause of the criteria and its named parameters. */
  private record Filter(String where, Map<String, Object> params) {

    static Filter of(LedgerHistoryCriteria criteria) {
      StringBuilder where = new StringBuilder("e.account_id = :account");
      Map<String, Object> params = new LinkedHashMap<>();
      params.put("account", criteria.accountId());
      if (!criteria.kinds().isEmpty()) {
        where.append(" AND t.transaction_type || ':' || e.entry_type IN (:kinds)");
        params.put("kinds", List.copyOf(criteria.kinds()));
      }
      if (criteria.from() != null) {
        where.append(" AND e.created_at >= :from");
        params.put("from", bind(criteria.from()));
      }
      if (criteria.to() != null) {
        where.append(" AND e.created_at < :to");
        params.put("to", bind(criteria.to()));
      }
      return new Filter(where.toString(), params);
    }
  }
}
