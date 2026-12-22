package com.portfolio.wallet.audit.application;

import java.util.List;

/** One page of the staff audit-log read (documentations/02 §1.5); {@code page} counts from 0. */
public record AuditLogPage(
    List<AuditLogView> items, int page, int size, long totalElements, long totalPages) {

  public AuditLogPage {
    items = List.copyOf(items);
  }
}
