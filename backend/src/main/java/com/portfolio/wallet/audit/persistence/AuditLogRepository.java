package com.portfolio.wallet.audit.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Access to the append-only {@code audit.audit_logs}: the insert, and the staff read
 * (documentations/06 MVP-ADR-28; doc 08 §4K). Plain SQL rather than a JPA entity: the table is
 * append-only, so nothing here needs an entity's state tracking, and the {@code inet} and {@code
 * jsonb} columns need only a cast. It joins the caller's transaction through the shared DataSource.
 *
 * <p>The read selects only the columns of {@link AuditLogRecord}; {@code client_ip}, {@code
 * device}, {@code old_value} and {@code new_value} are never read. Every read is limited to the
 * caller's category ({@code action IN (…)}) and a half-open {@code occurred_at} range; V14's
 * indexes serve both.
 */
@Repository
public class AuditLogRepository {

  private static final String INSERT =
      """
      INSERT INTO audit.audit_logs (actor_id, actor_type, action, resource, resource_id, result,
                                    client_ip, correlation_id, old_value, new_value)
      VALUES (?, ?, ?, ?, ?, ?, ?::inet, ?, ?::jsonb, ?::jsonb)
      """;

  private static final String READ_COLUMNS =
      "id, occurred_at, actor_type, actor_id, action, resource, resource_id, result,"
          + " correlation_id";

  private final JdbcClient jdbc;

  public AuditLogRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public void insert(AuditLogRow row) {
    jdbc.sql(INSERT)
        .params(
            row.actorId(),
            row.actorType(),
            row.action(),
            row.resource(),
            row.resourceId(),
            row.result(),
            row.clientIp(),
            row.correlationId(),
            row.oldValue(),
            row.newValue())
        .update();
  }

  /** The number of rows that match {@code criteria}. */
  public long count(AuditLogCriteria criteria) {
    Filter filter = Filter.of(criteria);
    return jdbc.sql("SELECT count(*) FROM audit.audit_logs WHERE " + filter.where())
        .params(filter.params())
        .query(Long.class)
        .single();
  }

  /**
   * One page of the rows that match {@code criteria}, newest {@code occurred_at} first, then by id
   * descending. The order is total and stable within one request's snapshot; rows committed between
   * requests can shift OFFSET pages. The staff screen pins {@code to} across pages to limit this,
   * but it takes "now" from the browser clock and a transaction can commit late, so a shift is
   * still possible (documentations/08 §4K, database review M1; open item in documentations/08a).
   */
  public List<AuditLogRecord> search(AuditLogCriteria criteria, int limit, long offset) {
    Filter filter = Filter.of(criteria);
    Map<String, Object> params = new LinkedHashMap<>(filter.params());
    params.put("limit", limit);
    params.put("offset", offset);
    return jdbc.sql(
            "SELECT "
                + READ_COLUMNS
                + " FROM audit.audit_logs WHERE "
                + filter.where()
                + " ORDER BY occurred_at DESC, id DESC LIMIT :limit OFFSET :offset")
        .params(params)
        .query((rs, rowNumber) -> record(rs))
        .list();
  }

  private static AuditLogRecord record(ResultSet rs) throws SQLException {
    OffsetDateTime occurredAt = rs.getObject("occurred_at", OffsetDateTime.class);
    return new AuditLogRecord(
        rs.getLong("id"),
        occurredAt.toInstant(),
        rs.getString("actor_type"),
        rs.getObject("actor_id", UUID.class),
        rs.getString("action"),
        rs.getString("resource"),
        rs.getString("resource_id"),
        rs.getString("result"),
        rs.getString("correlation_id"));
  }

  private static OffsetDateTime bind(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }

  /**
   * The WHERE clause and its named parameters. The SQL text is built from constants only; every
   * value is a bound parameter.
   */
  private record Filter(String where, Map<String, Object> params) {

    static Filter of(AuditLogCriteria criteria) {
      StringBuilder where =
          new StringBuilder(
              "action IN (:categoryActions) AND occurred_at >= :from AND occurred_at < :to");
      Map<String, Object> params = new LinkedHashMap<>();
      params.put("categoryActions", criteria.categoryActions());
      params.put("from", bind(criteria.from()));
      params.put("to", bind(criteria.to()));
      optional(where, params, "action", criteria.action());
      optional(where, params, "resource", criteria.resource());
      optional(where, params, "resource_id", "resourceId", criteria.resourceId());
      optional(where, params, "actor_id", "actorId", criteria.actorId());
      optional(where, params, "result", criteria.result());
      return new Filter(where.toString(), params);
    }

    private static void optional(
        StringBuilder where, Map<String, Object> params, String column, Object value) {
      optional(where, params, column, column, value);
    }

    private static void optional(
        StringBuilder where,
        Map<String, Object> params,
        String column,
        String parameter,
        Object value) {
      if (value != null) {
        where.append(" AND ").append(column).append(" = :").append(parameter);
        params.put(parameter, value);
      }
    }
  }
}
