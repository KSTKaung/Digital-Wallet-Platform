package com.portfolio.wallet.audit.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The checked filter of a staff audit-log read (documentations/06 MVP-ADR-28; doc 08 §4K). {@code
 * categoryActions} is always applied, whatever the other filters; the range is half-open {@code
 * [from, to)}. The optional filters are exact matches and null when absent.
 *
 * @param categoryActions the caller's category: only rows whose action is in it are read; never
 *     empty
 */
public record AuditLogCriteria(
    List<String> categoryActions,
    Instant from,
    Instant to,
    String action,
    String resource,
    String resourceId,
    UUID actorId,
    String result) {

  public AuditLogCriteria {
    categoryActions = List.copyOf(categoryActions);
    if (categoryActions.isEmpty()) {
      throw new IllegalArgumentException("categoryActions must not be empty");
    }
    Objects.requireNonNull(from, "from");
    Objects.requireNonNull(to, "to");
  }
}
