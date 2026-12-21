package com.portfolio.wallet.risk.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * An investigation with its assessment (doc 08 §4J.2 I-Q3). Internal, staff-only data: the outcome
 * is the closing officer's text and the assessment holds the score and the triggered rules. {@link
 * #toString()} keeps the id and status only, never the outcome.
 *
 * @param closedAt null while {@code OPEN}; set by the database when it closes
 * @param closedBy the closing compliance officer; null while {@code OPEN}
 * @param outcome the closing officer's text; null while {@code OPEN}
 */
public record InvestigationView(
    UUID investigationId,
    String status,
    Instant openedAt,
    Instant closedAt,
    UUID closedBy,
    String outcome,
    Assessment assessment) {

  /**
   * The assessment that opened the investigation (a risk {@code BLOCK}).
   *
   * @param transferId the transfer it assessed; a transfer row may not exist for it (an orphan
   *     assessment, doc 06 MVP-ADR-24 Q4)
   * @param customerId the sender
   * @param rules the triggered rules, highest weight first, then by code
   */
  public record Assessment(
      UUID assessmentId,
      UUID transferId,
      UUID customerId,
      int score,
      String decision,
      Instant assessedAt,
      BigDecimal amount,
      String currency,
      List<RuleHit> rules) {

    public Assessment {
      rules = List.copyOf(rules);
    }

    @Override
    public String toString() {
      return "Assessment[assessmentId=" + assessmentId + "]";
    }
  }

  /** One triggered rule and its weight. */
  public record RuleHit(String code, int weight) {

    @Override
    public String toString() {
      return "RuleHit[…]";
    }
  }

  @Override
  public String toString() {
    return "InvestigationView[investigationId=" + investigationId + ", status=" + status + "]";
  }
}
