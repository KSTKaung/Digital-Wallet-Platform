package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.InvestigationReviewSummary;
import com.portfolio.wallet.common.web.KnownValues;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** One item of {@code GET /admin/investigations}; staff-only. */
record InvestigationSummaryResponse(
    UUID investigationId,
    @KnownValues({"OPEN", "CLOSED"}) String status,
    Instant openedAt,
    @Schema(nullable = true, description = "Null while OPEN") Instant closedAt,
    @Schema(description = "The risk score of the assessment, 0-100") int score,
    BigDecimal amount,
    String currency) {

  static InvestigationSummaryResponse from(InvestigationReviewSummary summary) {
    return new InvestigationSummaryResponse(
        summary.investigationId(),
        summary.status(),
        summary.openedAt(),
        summary.closedAt(),
        summary.score(),
        summary.amount(),
        summary.currency());
  }

  @Override
  public String toString() {
    return "InvestigationSummaryResponse[investigationId=" + investigationId + "]";
  }
}
