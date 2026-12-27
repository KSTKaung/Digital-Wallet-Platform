package com.portfolio.wallet.user.web;

import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.user.application.KycApplicationView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * A KYC application for its owner: the document reference masked, the rejection reason shown
 * (documentations/02 §2.2). {@link #toString()} leaves the KYC content out.
 */
record KycApplicationResponse(
    UUID id,
    @KnownValues({"DRAFT", "PENDING_REVIEW", "APPROVED", "REJECTED"}) String status,
    String verificationLevel,
    String documentType,
    String documentReference,
    String firstName,
    String lastName,
    @Schema(nullable = true, description = "The reviewer's reason; null unless REJECTED")
        String rejectionReason,
    @Schema(nullable = true, description = "Null while DRAFT") Instant submittedAt,
    @Schema(nullable = true, description = "Null until approved or rejected") Instant decidedAt,
    Instant createdAt,
    Instant updatedAt) {

  static KycApplicationResponse from(KycApplicationView view) {
    return new KycApplicationResponse(
        view.id(),
        view.status(),
        view.verificationLevel(),
        view.documentType(),
        view.maskedDocumentReference(),
        view.firstName(),
        view.lastName(),
        view.rejectionReason(),
        view.submittedAt(),
        view.decidedAt(),
        view.createdAt(),
        view.updatedAt());
  }

  @Override
  public String toString() {
    return "KycApplicationResponse[id=" + id + ", status=" + status + "]";
  }
}
