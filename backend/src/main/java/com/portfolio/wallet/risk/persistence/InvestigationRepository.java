package com.portfolio.wallet.risk.persistence;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The staff reads and the close of {@code risk.investigations} (V5; documentations/06 MVP-ADR-24
 * Q13; doc 08 §4J). Every read joins the investigation's assessment in the same schema. Rows are
 * opened by {@link RiskAssessmentRepository#openInvestigation} and never deleted (V5 revokes {@code
 * DELETE} and {@code TRUNCATE}); the V5 guard makes {@code CLOSED} final and stamps {@code
 * closed_at} with the server's time.
 */
@Repository
public class InvestigationRepository {

  private static final String DETAIL_COLUMNS =
      """
      i.id, i.status, i.opened_at, i.closed_at, i.closed_by, i.outcome, a.id AS assessment_id,
      a.transfer_id, a.customer_id, a.score, a.decision, a.assessed_at, a.amount, a.currency
      """;

  private static final String JOINED =
      " FROM risk.investigations i JOIN risk.risk_assessments a ON a.id = i.assessment_id";

  private final JdbcClient jdbc;

  public InvestigationRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** One list item: the investigation and its assessment's score and amount. */
  public record SummaryRow(
      UUID id,
      String status,
      Instant openedAt,
      Instant closedAt,
      int score,
      BigDecimal amount,
      String currency) {

    @Override
    public String toString() {
      return "SummaryRow[id=" + id + ", status=" + status + "]";
    }
  }

  /**
   * An investigation with its assessment. {@code outcome} is the closing officer's text
   * (staff-only); {@link #toString()} leaves it out.
   */
  public record InvestigationRow(
      UUID id,
      String status,
      Instant openedAt,
      Instant closedAt,
      UUID closedBy,
      String outcome,
      UUID assessmentId,
      UUID transferId,
      UUID customerId,
      int score,
      String decision,
      Instant assessedAt,
      BigDecimal amount,
      String currency) {

    @Override
    public String toString() {
      return "InvestigationRow[id=" + id + ", status=" + status + "]";
    }
  }

  /** The number of investigations in {@code status}, or of all when it is null. */
  public long count(String status) {
    if (status == null) {
      return jdbc.sql("SELECT count(*) FROM risk.investigations").query(Long.class).single();
    }
    return jdbc.sql("SELECT count(*) FROM risk.investigations WHERE status = :status")
        .param("status", status)
        .query(Long.class)
        .single();
  }

  /**
   * One page of investigations in {@code status} (all when null), newest {@code opened_at} first,
   * then by id, so pages never overlap.
   */
  public List<SummaryRow> page(String status, int limit, long offset) {
    String where = status == null ? "" : " WHERE i.status = :status";
    JdbcClient.StatementSpec statement =
        jdbc.sql(
                "SELECT i.id, i.status, i.opened_at, i.closed_at, a.score, a.amount, a.currency"
                    + JOINED
                    + where
                    + " ORDER BY i.opened_at DESC, i.id LIMIT :limit OFFSET :offset")
            .param("limit", limit)
            .param("offset", offset);
    if (status != null) {
      statement = statement.param("status", status);
    }
    return statement
        .query(
            (rs, row) ->
                new SummaryRow(
                    rs.getObject("id", UUID.class),
                    rs.getString("status"),
                    Timestamps.read(rs, "opened_at"),
                    Timestamps.read(rs, "closed_at"),
                    rs.getInt("score"),
                    rs.getBigDecimal("amount"),
                    rs.getString("currency")))
        .list();
  }

  /** The investigation with its assessment, as committed now. */
  public Optional<InvestigationRow> find(UUID id) {
    return jdbc.sql("SELECT " + DETAIL_COLUMNS + JOINED + " WHERE i.id = :id")
        .param("id", id)
        .query(
            (rs, row) ->
                new InvestigationRow(
                    rs.getObject("id", UUID.class),
                    rs.getString("status"),
                    Timestamps.read(rs, "opened_at"),
                    Timestamps.read(rs, "closed_at"),
                    rs.getObject("closed_by", UUID.class),
                    rs.getString("outcome"),
                    rs.getObject("assessment_id", UUID.class),
                    rs.getObject("transfer_id", UUID.class),
                    rs.getObject("customer_id", UUID.class),
                    rs.getInt("score"),
                    rs.getString("decision"),
                    Timestamps.read(rs, "assessed_at"),
                    rs.getBigDecimal("amount"),
                    rs.getString("currency")))
        .optional();
  }

  /** Whether the investigation exists, whatever its status. */
  public boolean exists(UUID id) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM risk.investigations WHERE id = :id)")
        .param("id", id)
        .query(Boolean.class)
        .single();
  }

  /**
   * Closes the investigation if it is still {@code OPEN}, in one conditional statement: a
   * concurrent close waits for the row lock, then re-checks the condition and changes nothing. The
   * V5 trigger sets {@code closed_at}.
   *
   * @return whether this statement closed it
   */
  public boolean close(UUID id, UUID closedBy, String outcome) {
    return jdbc.sql(
                """
                UPDATE risk.investigations SET status = 'CLOSED', closed_by = :closedBy,
                  outcome = :outcome
                WHERE id = :id AND status = 'OPEN'
                """)
            .param("id", id)
            .param("closedBy", closedBy)
            .param("outcome", outcome)
            .update()
        == 1;
  }
}
