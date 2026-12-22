package com.portfolio.wallet.audit.persistence;

import java.time.Instant;
import java.util.UUID;

/**
 * One {@code audit.audit_logs} row as the staff read selects it: these nine columns only, never
 * {@code client_ip}, {@code device}, {@code old_value} or {@code new_value} (documentations/06
 * MVP-ADR-28). {@code resourceId} is the stored value; the service decides whether it may be shown.
 */
public record AuditLogRecord(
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
    return "AuditLogRecord[id=" + id + ", action=" + action + "]";
  }
}
