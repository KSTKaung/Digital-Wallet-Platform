package com.portfolio.wallet.audit.application;

import java.time.Instant;
import java.util.UUID;

/**
 * One audit row as staff may see it (documentations/06 MVP-ADR-28): nine fields, never the client
 * IP, device, old or new values.
 *
 * @param actorId null for anonymous and system actions
 * @param resourceId only a UUID, or the email kind on {@code EMAIL} rows; otherwise null (A-Q2)
 * @param correlationId null when the action had no request
 */
public record AuditLogView(
    long id,
    Instant occurredAt,
    String actorType,
    UUID actorId,
    String action,
    String resource,
    String resourceId,
    String result,
    String correlationId) {

  @Override
  public String toString() {
    return "AuditLogView[id=" + id + ", action=" + action + "]";
  }
}
