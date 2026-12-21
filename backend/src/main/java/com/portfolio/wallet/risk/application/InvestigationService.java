package com.portfolio.wallet.risk.application;

import com.portfolio.wallet.audit.application.AuditService;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.money.Money;
import com.portfolio.wallet.common.text.InvalidTextException;
import com.portfolio.wallet.common.text.TextRules;
import com.portfolio.wallet.risk.persistence.InvestigationRepository;
import com.portfolio.wallet.risk.persistence.InvestigationRepository.InvestigationRow;
import com.portfolio.wallet.risk.persistence.InvestigationRepository.SummaryRow;
import com.portfolio.wallet.risk.persistence.RiskAssessmentRepository;
import java.net.InetAddress;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The investigations a risk {@code BLOCK} opens (documentations/06 MVP-ADR-24 Q13; doc 08 §4J, §4F
 * F2): the list, the detail and the close, for compliance officers through the {@code admin}
 * module. Internal, staff-only data; nothing here is logged.
 *
 * <ul>
 *   <li>{@link #list}: newest {@code opened_at} first, then by id, all statuses or one (I-Q2),
 *       paged 1–100; the count and the page are read in one read-only {@code REPEATABLE READ}
 *       snapshot, so {@code totalElements} matches the items;
 *   <li>{@link #get}: one investigation with its assessment and triggered rules; a missing id is
 *       the generic {@code 404};
 *   <li>{@link #close}: one transaction. A conditional {@code UPDATE … WHERE status = 'OPEN'}
 *       closes it (the database sets {@code closed_at}); if no row changed, a re-read decides
 *       between {@code 409 INVALID_INVESTIGATION_STATE} (it exists, so it is already {@code
 *       CLOSED}) and the generic {@code 404}. Exactly one {@code INVESTIGATION_CLOSE} audit row is
 *       written with a successful close, in the same transaction, and none for a refused one
 *       (I-Q6). Of two concurrent closes the second waits for the first's row lock, then finds the
 *       row {@code CLOSED} and gets the {@code 409}. Any compliance officer may close (I-Q4).
 * </ul>
 *
 * Investigations are never deleted (V5 revokes {@code DELETE} and {@code TRUNCATE}).
 */
@Service
public class InvestigationService {

  /** doc 02 §1.5: size 1–100. */
  public static final int MAX_PAGE_SIZE = 100;

  /** The size of {@code risk.investigations.outcome} (V5) and of the reviewer's reason (I-Q1). */
  public static final int MAX_OUTCOME_LENGTH = 500;

  static final String OUTCOME_FIELD = "outcome";
  static final String INVALID_STATUS = "status: must be OPEN or CLOSED";
  static final String INVALID_PAGE = "page: must be at least 0";
  static final String INVALID_SIZE = "size: must be between 1 and 100";
  static final String NOT_OPEN = "The investigation is no longer OPEN";

  private static final Set<String> STATUSES = Set.of("OPEN", "CLOSED");

  private final InvestigationRepository investigations;
  private final RiskAssessmentRepository assessments;
  private final AuditService audit;

  public InvestigationService(
      InvestigationRepository investigations,
      RiskAssessmentRepository assessments,
      AuditService audit) {
    this.investigations = Objects.requireNonNull(investigations, "investigations");
    this.assessments = Objects.requireNonNull(assessments, "assessments");
    this.audit = Objects.requireNonNull(audit, "audit");
  }

  /**
   * @param status {@code OPEN} or {@code CLOSED}; empty lists every investigation
   * @param page from 0
   * @param size 1–100
   * @throws ApiException {@code VALIDATION_ERROR} for another status, or a page or size out of
   *     range; the message names the parameter, never the value
   */
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public InvestigationPage list(Optional<String> status, int page, int size) {
    Objects.requireNonNull(status, "status");
    if (status.isPresent() && !STATUSES.contains(status.get())) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, INVALID_STATUS);
    }
    if (page < 0) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, INVALID_PAGE);
    }
    if (size < 1 || size > MAX_PAGE_SIZE) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, INVALID_SIZE);
    }
    String filter = status.orElse(null);
    long total = investigations.count(filter);
    List<InvestigationSummaryView> items =
        investigations.page(filter, size, (long) page * size).stream()
            .map(InvestigationService::summary)
            .toList();
    return new InvestigationPage(items, page, size, total, (total + size - 1) / size);
  }

  /**
   * @throws ApiException the generic {@code NOT_FOUND} for a missing id
   */
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public InvestigationView get(UUID investigationId) {
    Objects.requireNonNull(investigationId, "investigationId");
    InvestigationRow row = investigations.find(investigationId).orElseThrow(ApiException::notFound);
    List<InvestigationView.RuleHit> rules =
        assessments.findRuleHits(row.assessmentId()).stream()
            .map(hit -> new InvestigationView.RuleHit(hit.ruleCode(), hit.weight()))
            .toList();
    return new InvestigationView(
        row.id(),
        row.status(),
        row.openedAt(),
        row.closedAt(),
        row.closedBy(),
        row.outcome(),
        new InvestigationView.Assessment(
            row.assessmentId(),
            row.transferId(),
            row.customerId(),
            row.score(),
            row.decision(),
            row.assessedAt(),
            row.amount().setScale(Money.SCALE),
            row.currency(),
            rules));
  }

  /**
   * Closes an {@code OPEN} investigation with the officer's outcome, stored normalised (NFC,
   * stripped). The outcome is checked first, so an invalid one changes nothing whatever the
   * investigation's state.
   *
   * @param clientIp the officer's address, for the audit row; may be null
   * @throws ApiException {@code VALIDATION_ERROR} naming the field for a missing, blank or invalid
   *     outcome or one over 500 characters (the MVP-ADR-10 reason text rules); {@code
   *     INVALID_INVESTIGATION_STATE} if it is no longer {@code OPEN}; the generic {@code NOT_FOUND}
   *     for a missing id
   */
  @Transactional
  public void close(UUID officerId, UUID investigationId, String outcome, InetAddress clientIp) {
    Objects.requireNonNull(officerId, "officerId");
    Objects.requireNonNull(investigationId, "investigationId");
    String checked = checkedOutcome(outcome);
    if (!investigations.close(investigationId, officerId, checked)) {
      if (investigations.exists(investigationId)) {
        throw new ApiException(ErrorCode.INVALID_INVESTIGATION_STATE, NOT_OPEN);
      }
      throw ApiException.notFound();
    }
    audit.record(RiskAudit.investigationClosed(officerId, clientIp, investigationId));
  }

  private static String checkedOutcome(String outcome) {
    try {
      return TextRules.requireReason(OUTCOME_FIELD, outcome, MAX_OUTCOME_LENGTH);
    } catch (InvalidTextException e) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, e.getMessage());
    }
  }

  private static InvestigationSummaryView summary(SummaryRow row) {
    return new InvestigationSummaryView(
        row.id(),
        row.status(),
        row.openedAt(),
        row.closedAt(),
        row.score(),
        row.amount().setScale(Money.SCALE),
        row.currency());
  }
}
