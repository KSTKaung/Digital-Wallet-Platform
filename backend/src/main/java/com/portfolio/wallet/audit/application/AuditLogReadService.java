package com.portfolio.wallet.audit.application;

import com.portfolio.wallet.audit.persistence.AuditLogCriteria;
import com.portfolio.wallet.audit.persistence.AuditLogRecord;
import com.portfolio.wallet.audit.persistence.AuditLogRepository;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The staff audit-log read (documentations/06 MVP-ADR-28; doc 08 §4K), for {@code ADMIN} and {@code
 * COMPLIANCE_OFFICER} through the {@code admin} module.
 *
 * <ul>
 *   <li>Each role reads only the rows whose action is in its {@link AuditCategory} (F5): the
 *       category is part of every query, so a crafted {@code actorId} or {@code resourceId} only
 *       narrows within it, and an {@code action} outside it is {@code 400} (A-Q3).
 *   <li>The range is half-open {@code [from, to)}, {@code from} required, {@code to} the server's
 *       current time when absent, at most exactly 31 × 24 hours (A-Q4).
 *   <li>Nine fields per row; {@code resourceId} only when it is a UUID or the email kind on {@code
 *       EMAIL} rows, so keyed email hashes are never returned (A-Q2).
 *   <li>One transaction: the count and the page are read in one {@code REPEATABLE READ} snapshot,
 *       then one {@code AUDIT_LOG_READ} row records the filters applied (A-Q5). The row is written
 *       after the query, so a read never lists itself; a refused read writes none.
 * </ul>
 *
 * Every message names the field, never the value.
 */
@Service
public class AuditLogReadService {

  /** doc 02 §1.5: size 1–100. */
  public static final int MAX_PAGE_SIZE = 100;

  /** MVP-ADR-28, A-Q4: at most exactly 31 × 24 hours. */
  public static final Duration MAX_RANGE = Duration.ofHours(31L * 24);

  static final String ACTION_READ = "AUDIT_LOG_READ";
  static final String RESOURCE_AUDIT_LOG = "AUDIT_LOG";
  static final String EMAIL_RESOURCE = "EMAIL";

  static final String FROM_REQUIRED = "from: parameter is required";
  static final String FROM_INVALID = "from: must be an ISO-8601 timestamp with an offset";
  static final String TO_INVALID = "to: must be an ISO-8601 timestamp with an offset";
  static final String FROM_AFTER_TO = "from: must not be after to";
  static final String RANGE_TOO_LONG = "from: must be at most 31 days before to";
  static final String ACTION_OUTSIDE_CATEGORY =
      "action: must be an action of the caller's category";
  static final String RESOURCE_INVALID = "resource: must be 1 to 60 characters A-Z or _";
  static final String RESOURCE_ID_INVALID = "resourceId: must be a UUID";
  static final String ACTOR_ID_INVALID = "actorId: must be a UUID";
  static final String RESULT_INVALID = "result: must be SUCCESS, FAILURE or DENIED";
  static final String PAGE_INVALID = "page: must be at least 0";
  static final String SIZE_INVALID = "size: must be between 1 and 100";

  private static final Pattern UUID_TEXT =
      Pattern.compile(
          "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  private static final Pattern RESOURCE_TEXT = Pattern.compile("[A-Z_]{1,60}");

  /** The email kind labels on {@code EMAIL} rows are enum names (EmailDispatcher). */
  private static final Pattern EMAIL_KIND = Pattern.compile("[A-Z][A-Z0-9_]*");

  private static final Set<String> RESULTS =
      Set.of(AuditResult.SUCCESS.name(), AuditResult.FAILURE.name(), AuditResult.DENIED.name());

  // Four-digit years only: PostgreSQL's timestamptz cannot hold every year Java can parse.
  private static final int MIN_YEAR = 1;
  private static final int MAX_YEAR = 9999;

  private final AuditLogRepository repository;
  private final AuditService audit;
  private final Clock clock;

  public AuditLogReadService(AuditLogRepository repository, AuditService audit, Clock clock) {
    this.repository = Objects.requireNonNull(repository, "repository");
    this.audit = Objects.requireNonNull(audit, "audit");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /**
   * One page of the caller's category, newest {@code occurred_at} first, then id descending.
   *
   * @param category the caller's role
   * @param staffId the caller, the actor of the {@code AUDIT_LOG_READ} row
   * @param clientIp the caller's address, for the audit row; may be null
   * @param page from 0
   * @param size 1–100
   * @throws ApiException {@code VALIDATION_ERROR} naming the field for each invalid filter; nothing
   *     is read or written then
   */
  @Transactional(isolation = Isolation.REPEATABLE_READ)
  public AuditLogPage search(
      AuditCategory category,
      UUID staffId,
      InetAddress clientIp,
      AuditLogFilter filter,
      int page,
      int size) {
    Objects.requireNonNull(category, "category");
    Objects.requireNonNull(staffId, "staffId");
    Objects.requireNonNull(filter, "filter");
    AuditLogCriteria criteria = criteria(category, filter);
    if (page < 0) {
      throw invalid(PAGE_INVALID);
    }
    if (size < 1 || size > MAX_PAGE_SIZE) {
      throw invalid(SIZE_INVALID);
    }

    long total = repository.count(criteria);
    long offset = (long) page * size;
    // A page past the end is empty: no page query, so a huge page cannot make the database skip
    // rows for nothing. The read is still audited.
    List<AuditLogView> items =
        offset >= total
            ? List.of()
            : repository.search(criteria, size, offset).stream()
                .map(AuditLogReadService::view)
                .toList();
    audit.record(readEntry(staffId, clientIp, criteria, page, size));
    return new AuditLogPage(items, page, size, total, (total + size - 1) / size);
  }

  private AuditLogCriteria criteria(AuditCategory category, AuditLogFilter filter) {
    if (filter.from() == null) {
      throw invalid(FROM_REQUIRED);
    }
    Instant from = timestamp(filter.from(), FROM_INVALID);
    Instant to = filter.to() == null ? clock.instant() : timestamp(filter.to(), TO_INVALID);
    if (from.isAfter(to)) {
      throw invalid(FROM_AFTER_TO);
    }
    if (Duration.between(from, to).compareTo(MAX_RANGE) > 0) {
      throw invalid(RANGE_TOO_LONG);
    }
    if (filter.action() != null && !category.contains(filter.action())) {
      throw invalid(ACTION_OUTSIDE_CATEGORY);
    }
    if (filter.resource() != null && !RESOURCE_TEXT.matcher(filter.resource()).matches()) {
      throw invalid(RESOURCE_INVALID);
    }
    UUID resourceId = uuid(filter.resourceId(), RESOURCE_ID_INVALID);
    UUID actorId = uuid(filter.actorId(), ACTOR_ID_INVALID);
    if (filter.result() != null && !RESULTS.contains(filter.result())) {
      throw invalid(RESULT_INVALID);
    }
    return new AuditLogCriteria(
        category.actions(),
        from,
        to,
        filter.action(),
        filter.resource(),
        resourceId == null ? null : resourceId.toString(),
        actorId,
        filter.result());
  }

  // ISO-8601 with an offset (or Z); a local date-time without one is refused.
  private static Instant timestamp(String text, String message) {
    try {
      OffsetDateTime value = OffsetDateTime.parse(text, DateTimeFormatter.ISO_OFFSET_DATE_TIME);
      if (value.getYear() < MIN_YEAR || value.getYear() > MAX_YEAR) {
        throw invalid(message);
      }
      return value.toInstant();
    } catch (DateTimeParseException e) {
      throw invalid(message);
    }
  }

  // The canonical 8-4-4-4-12 form only; UUID.fromString alone accepts shorter groups.
  private static UUID uuid(String text, String message) {
    if (text == null) {
      return null;
    }
    if (!UUID_TEXT.matcher(text).matches()) {
      throw invalid(message);
    }
    return UUID.fromString(text);
  }

  private static AuditLogView view(AuditLogRecord row) {
    return new AuditLogView(
        row.id(),
        row.occurredAt(),
        row.actorType(),
        row.actorId(),
        row.action(),
        row.resource(),
        shownResourceId(row.resource(), row.resourceId()),
        row.result(),
        row.correlationId());
  }

  /**
   * A-Q2: a UUID, or the email kind on {@code EMAIL} rows; anything else, such as the keyed email
   * hash on OTP-challenge and unknown-account login rows, is withheld.
   */
  static String shownResourceId(String resource, String resourceId) {
    if (resourceId == null) {
      return null;
    }
    if (UUID_TEXT.matcher(resourceId).matches()) {
      return resourceId;
    }
    if (EMAIL_RESOURCE.equals(resource) && EMAIL_KIND.matcher(resourceId).matches()) {
      return resourceId;
    }
    return null;
  }

  private static AuditEntry readEntry(
      UUID staffId, InetAddress clientIp, AuditLogCriteria criteria, int page, int size) {
    // Every filter key is always present; an absent filter is recorded as null.
    Map<String, Object> filters = new LinkedHashMap<>();
    filters.put("from", criteria.from().toString());
    filters.put("to", criteria.to().toString());
    filters.put("action", criteria.action());
    filters.put("resource", criteria.resource());
    filters.put("resourceId", criteria.resourceId());
    filters.put("actorId", criteria.actorId() == null ? null : criteria.actorId().toString());
    filters.put("result", criteria.result());
    filters.put("page", page);
    filters.put("size", size);
    return AuditEntry.of(ActorType.STAFF, ACTION_READ, RESOURCE_AUDIT_LOG, AuditResult.SUCCESS)
        .withActor(staffId)
        .withClientIp(clientIp)
        .withNewValue(filters);
  }

  private static ApiException invalid(String message) {
    return new ApiException(ErrorCode.VALIDATION_ERROR, message);
  }
}
