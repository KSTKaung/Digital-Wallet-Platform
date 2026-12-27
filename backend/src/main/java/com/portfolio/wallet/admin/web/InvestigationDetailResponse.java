package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.InvestigationReviewDetail;
import com.portfolio.wallet.common.web.KnownValues;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET /admin/investigations/{investigationId}} and the close response (doc 08 §4J.2 I-Q3):
 * staff-only. No recipient and no wallet numbers. {@link #toString()} keeps the id and status only,
 * never the outcome or a name.
 */
record InvestigationDetailResponse(
    Investigation investigation,
    InvestigationAssessment assessment,
    @Schema(
            nullable = true,
            description =
                "The assessed transfer; null when the assessment has no transfer row (an orphan"
                    + " assessment, documentations/06 MVP-ADR-24 Q4)")
        InvestigationTransfer transfer,
    InvestigationSender sender) {

  record Investigation(
      UUID id,
      @KnownValues({"OPEN", "CLOSED"}) String status,
      Instant openedAt,
      @Schema(nullable = true, description = "Null while OPEN; set by the server when it closes")
          Instant closedAt,
      @Schema(nullable = true, description = "The closing compliance officer; null while OPEN")
          UUID closedBy,
      @Schema(
              nullable = true,
              description = "The closing officer's text, staff-only; null while OPEN")
          String outcome) {

    @Override
    public String toString() {
      return "Investigation[id=" + id + ", status=" + status + "]";
    }
  }

  record InvestigationAssessment(
      UUID assessmentId,
      UUID transferId,
      @Schema(description = "The risk score, 0-100") int score,
      @Schema(description = "BLOCK for an assessment that opened an investigation") String decision,
      Instant assessedAt,
      BigDecimal amount,
      String currency,
      List<InvestigationRuleHit> rules) {

    @Override
    public String toString() {
      return "InvestigationAssessment[assessmentId=" + assessmentId + "]";
    }
  }

  record InvestigationRuleHit(
      @Schema(
              description =
                  "TRANSFER_AMOUNT, TRANSFER_FREQUENCY, NEW_RECIPIENT or NEW_SENDER_WALLET"
                      + " (documentations/06 MVP-ADR-24)")
          String code,
      int weight) {}

  record InvestigationTransfer(
      UUID transferId,
      String reference,
      @KnownValues({"COMPLETED", "PENDING_REVIEW", "REJECTED", "CANCELLED", "EXPIRED", "BLOCKED"})
          String status) {}

  record InvestigationSender(UUID customerId, String firstName, String lastName) {

    @Override
    public String toString() {
      return "InvestigationSender[customerId=" + customerId + "]";
    }
  }

  static InvestigationDetailResponse from(InvestigationReviewDetail detail) {
    InvestigationReviewDetail.Investigation investigation = detail.investigation();
    InvestigationReviewDetail.Assessment assessment = detail.assessment();
    InvestigationReviewDetail.Transfer transfer = detail.transfer();
    InvestigationReviewDetail.Sender sender = detail.sender();
    return new InvestigationDetailResponse(
        new Investigation(
            investigation.id(),
            investigation.status(),
            investigation.openedAt(),
            investigation.closedAt(),
            investigation.closedBy(),
            investigation.outcome()),
        new InvestigationAssessment(
            assessment.assessmentId(),
            assessment.transferId(),
            assessment.score(),
            assessment.decision(),
            assessment.assessedAt(),
            assessment.amount(),
            assessment.currency(),
            assessment.rules().stream()
                .map(hit -> new InvestigationRuleHit(hit.code(), hit.weight()))
                .toList()),
        transfer == null
            ? null
            : new InvestigationTransfer(
                transfer.transferId(), transfer.reference(), transfer.status()),
        new InvestigationSender(sender.customerId(), sender.firstName(), sender.lastName()));
  }

  @Override
  public String toString() {
    return "InvestigationDetailResponse[" + investigation + "]";
  }
}
