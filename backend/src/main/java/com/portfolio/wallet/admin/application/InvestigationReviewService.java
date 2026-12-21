package com.portfolio.wallet.admin.application;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.risk.application.InvestigationPage;
import com.portfolio.wallet.risk.application.InvestigationService;
import com.portfolio.wallet.risk.application.InvestigationView;
import com.portfolio.wallet.transfer.application.TransferReferences;
import com.portfolio.wallet.user.application.CustomerLegalNames;
import com.portfolio.wallet.user.application.CustomerLegalNames.LegalNameView;
import java.net.InetAddress;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * The compliance officer's investigations (documentations/06 MVP-ADR-24 Q13; doc 08 §4J): the list,
 * the detail and the close. The officer is the JWT subject; {@code SecurityConfig} admits only
 * {@code COMPLIANCE_OFFICER}.
 *
 * <p>This service composes the modules and opens no transaction of its own: the close runs in the
 * risk module's own transaction (the conditional update and the audit row, committed together), and
 * the detail is read after the commit from the risk, transfer (id, reference and status, when the
 * assessment's transfer row exists) and user (the sender's full legal name; only this module may
 * read it) modules. A close committed between those reads can make one detail slightly behind; the
 * next read is current.
 */
@Service
public class InvestigationReviewService {

  private final InvestigationService investigations;
  private final TransferReferences transfers;
  private final CustomerLegalNames names;

  public InvestigationReviewService(
      InvestigationService investigations, TransferReferences transfers, CustomerLegalNames names) {
    this.investigations = Objects.requireNonNull(investigations, "investigations");
    this.transfers = Objects.requireNonNull(transfers, "transfers");
    this.names = Objects.requireNonNull(names, "names");
  }

  /**
   * Newest first, then by id.
   *
   * @param status {@code OPEN} or {@code CLOSED}; null lists every investigation (I-Q2)
   * @throws ApiException {@code VALIDATION_ERROR} for another status, or a page or size out of
   *     range
   */
  public InvestigationReviewPage list(String status, int page, int size) {
    InvestigationPage result = investigations.list(Optional.ofNullable(status), page, size);
    List<InvestigationReviewSummary> items =
        result.items().stream()
            .map(
                item ->
                    new InvestigationReviewSummary(
                        item.investigationId(),
                        item.status(),
                        item.openedAt(),
                        item.closedAt(),
                        item.score(),
                        item.amount(),
                        item.currency()))
            .toList();
    return new InvestigationReviewPage(
        items, result.page(), result.size(), result.totalElements(), result.totalPages());
  }

  /**
   * @throws ApiException the generic {@code NOT_FOUND} for a missing id
   */
  public InvestigationReviewDetail get(UUID investigationId) {
    return detail(investigations.get(investigationId));
  }

  /**
   * Closes an {@code OPEN} investigation, then returns the detail as committed.
   *
   * @throws ApiException {@code VALIDATION_ERROR} for an invalid outcome, {@code
   *     INVALID_INVESTIGATION_STATE} if no longer {@code OPEN}, the generic {@code NOT_FOUND} for a
   *     missing id
   */
  public InvestigationReviewDetail close(
      UUID officerId, UUID investigationId, String outcome, InetAddress clientIp) {
    investigations.close(officerId, investigationId, outcome, clientIp);
    return get(investigationId);
  }

  private InvestigationReviewDetail detail(InvestigationView view) {
    InvestigationView.Assessment assessment = view.assessment();
    InvestigationReviewDetail.Transfer transfer =
        transfers
            .find(assessment.transferId())
            .map(
                found ->
                    new InvestigationReviewDetail.Transfer(
                        found.transferId(), found.reference(), found.status()))
            .orElse(null);
    LegalNameView name = names.of(List.of(assessment.customerId())).get(assessment.customerId());
    return new InvestigationReviewDetail(
        new InvestigationReviewDetail.Investigation(
            view.investigationId(),
            view.status(),
            view.openedAt(),
            view.closedAt(),
            view.closedBy(),
            view.outcome()),
        new InvestigationReviewDetail.Assessment(
            assessment.assessmentId(),
            assessment.transferId(),
            assessment.score(),
            assessment.decision(),
            assessment.assessedAt(),
            assessment.amount(),
            assessment.currency(),
            assessment.rules().stream()
                .map(hit -> new InvestigationReviewDetail.RuleHit(hit.code(), hit.weight()))
                .toList()),
        transfer,
        new InvestigationReviewDetail.Sender(
            assessment.customerId(), name.firstName(), name.lastName()));
  }
}
