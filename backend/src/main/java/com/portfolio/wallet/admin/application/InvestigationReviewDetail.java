package com.portfolio.wallet.admin.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The staff detail of an investigation (doc 08 §4J.2 I-Q3): the investigation, the assessment that
 * opened it, the transfer when its row exists, and the sender's legal name. No recipient and no
 * wallet numbers. Internal and Confidential data for compliance officers only. {@link #toString()}
 * keeps the id and status, never the outcome or a name.
 *
 * @param transfer null when the assessment has no transfer row (an orphan, MVP-ADR-24 Q4)
 */
public record InvestigationReviewDetail(
    Investigation investigation, Assessment assessment, Transfer transfer, Sender sender) {

  /**
   * The investigation.
   *
   * @param closedAt null while {@code OPEN}
   * @param closedBy the closing compliance officer; null while {@code OPEN}
   * @param outcome the closing officer's text; null while {@code OPEN}
   */
  public record Investigation(
      UUID id, String status, Instant openedAt, Instant closedAt, UUID closedBy, String outcome) {

    @Override
    public String toString() {
      return "Investigation[id=" + id + ", status=" + status + "]";
    }
  }

  /** The assessment: score, decision, amount and the triggered rules, highest weight first. */
  public record Assessment(
      UUID assessmentId,
      UUID transferId,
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

  /** One triggered rule. */
  public record RuleHit(String code, int weight) {

    @Override
    public String toString() {
      return "RuleHit[…]";
    }
  }

  /** The assessed transfer's id, reference and status. */
  public record Transfer(UUID transferId, String reference, String status) {}

  /** The sender: customer id and full legal name. */
  public record Sender(UUID customerId, String firstName, String lastName) {

    @Override
    public String toString() {
      return "Sender[customerId=" + customerId + "]";
    }
  }

  @Override
  public String toString() {
    return "InvestigationReviewDetail[" + investigation + "]";
  }
}
