package com.portfolio.wallet.admin.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One item of the investigation list (doc 08 §4J): no names, transfer or outcome; those are in the
 * detail.
 *
 * @param closedAt null while {@code OPEN}
 * @param score the risk score, staff-only
 */
public record InvestigationReviewSummary(
    UUID investigationId,
    String status,
    Instant openedAt,
    Instant closedAt,
    int score,
    BigDecimal amount,
    String currency) {

  @Override
  public String toString() {
    return "InvestigationReviewSummary[investigationId=" + investigationId + "]";
  }
}
