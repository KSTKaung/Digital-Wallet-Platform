package com.portfolio.wallet.audit.application;

/**
 * The filters of a staff audit-log read as the request gave them, unchecked (documentations/06
 * MVP-ADR-28; doc 08 §4K): {@link AuditLogReadService} validates each one and answers {@code 400
 * VALIDATION_ERROR} naming the field. Absent filters are null.
 *
 * @param from required; ISO-8601 with an offset, inclusive
 * @param to ISO-8601 with an offset, exclusive; null means the server's current time
 * @param action an action of the caller's category
 * @param resource 1–60 characters {@code A-Z} and {@code _}
 * @param resourceId a UUID
 * @param actorId a UUID
 * @param result {@code SUCCESS}, {@code FAILURE} or {@code DENIED}
 */
public record AuditLogFilter(
    String from,
    String to,
    String action,
    String resource,
    String resourceId,
    String actorId,
    String result) {}
