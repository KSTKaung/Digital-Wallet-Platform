package com.portfolio.wallet.risk.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One item of the investigation list (doc 08 §4J): what a compliance officer needs to choose the
 * next investigation. Internal, staff-only data.
 *
 * @param closedAt null while {@code OPEN}
 * @param score the assessment's risk score
 */
public record InvestigationSummaryView(
    UUID investigationId,
    String status,
    Instant openedAt,
    Instant closedAt,
    int score,
    BigDecimal amount,
    String currency) {

  @Override
  public String toString() {
    return "InvestigationSummaryView[investigationId=" + investigationId + "]";
  }
}
