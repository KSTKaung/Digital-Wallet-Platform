package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.audit.application.AuditLogView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * One item of {@code GET /admin/audit-logs}; staff-only (documentations/06 MVP-ADR-28). Exactly
 * these nine fields: never the client IP, device, old or new values.
 */
record AuditLogResponse(
    long id,
    Instant occurredAt,
    @Schema(description = "CUSTOMER, STAFF, SYSTEM or ANONYMOUS") String actorType,
    @Schema(nullable = true, description = "Null for anonymous and system actions") UUID actorId,
    String action,
    String resource,
    @Schema(
            nullable = true,
            description =
                "A UUID, or the email kind on EMAIL rows; null otherwise (other identifiers are"
                    + " withheld)")
        String resourceId,
    @Schema(description = "SUCCESS, FAILURE or DENIED") String result,
    @Schema(nullable = true) String correlationId) {

  static AuditLogResponse from(AuditLogView view) {
    return new AuditLogResponse(
        view.id(),
        view.occurredAt(),
        view.actorType(),
        view.actorId(),
        view.action(),
        view.resource(),
        view.resourceId(),
        view.result(),
        view.correlationId());
  }

  @Override
  public String toString() {
    return "AuditLogResponse[id=" + id + ", action=" + action + "]";
  }
}
