package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.risk.application.InvestigationPage;
import com.portfolio.wallet.risk.application.InvestigationService;
import com.portfolio.wallet.risk.application.InvestigationSummaryView;
import com.portfolio.wallet.risk.application.InvestigationView;
import com.portfolio.wallet.transfer.application.TransferReferenceView;
import com.portfolio.wallet.transfer.application.TransferReferences;
import com.portfolio.wallet.user.application.CustomerLegalNames;
import com.portfolio.wallet.user.application.CustomerLegalNames.LegalNameView;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/** How the admin module composes the investigations (doc 08 §4J.2 I-Q3). */
class InvestigationReviewServiceTest {

  private static final UUID OFFICER = UUID.randomUUID();
  private static final UUID INVESTIGATION = UUID.randomUUID();
  private static final UUID ASSESSMENT = UUID.randomUUID();
  private static final UUID TRANSFER = UUID.randomUUID();
  private static final UUID SENDER = UUID.randomUUID();
  private static final Instant OPENED = Instant.parse("2026-12-20T03:00:00Z");
  private static final Instant CLOSED = Instant.parse("2026-12-21T04:00:00Z");
  private static final String OUTCOME = "No fraud found";

  private final InvestigationService investigations = mock(InvestigationService.class);
  private final TransferReferences transfers = mock(TransferReferences.class);
  private final CustomerLegalNames names = mock(CustomerLegalNames.class);
  private final InvestigationReviewService service =
      new InvestigationReviewService(investigations, transfers, names);

  private static InvestigationView view(String status) {
    boolean closed = "CLOSED".equals(status);
    return new InvestigationView(
        INVESTIGATION,
        status,
        OPENED,
        closed ? CLOSED : null,
        closed ? OFFICER : null,
        closed ? OUTCOME : null,
        new InvestigationView.Assessment(
            ASSESSMENT,
            TRANSFER,
            SENDER,
            90,
            "BLOCK",
            OPENED,
            new BigDecimal("1500.00"),
            "THB",
            List.of(
                new InvestigationView.RuleHit("TRANSFER_AMOUNT", 87),
                new InvestigationView.RuleHit("NEW_RECIPIENT", 1))));
  }

  @BeforeEach
  void setUp() {
    when(names.of(List.of(SENDER)))
        .thenReturn(Map.of(SENDER, new LegalNameView("Somchai", "Jaidee")));
  }

  @Test
  void theListPassesTheFilterAndKeepsTheOrderAndPaging() {
    InvestigationSummaryView item =
        new InvestigationSummaryView(
            INVESTIGATION, "OPEN", OPENED, null, 90, new BigDecimal("1500.00"), "THB");
    when(investigations.list(Optional.of("OPEN"), 1, 10))
        .thenReturn(new InvestigationPage(List.of(item), 1, 10, 11, 2));

    InvestigationReviewPage page = service.list("OPEN", 1, 10);

    assertThat(page.page()).isEqualTo(1);
    assertThat(page.size()).isEqualTo(10);
    assertThat(page.totalElements()).isEqualTo(11);
    assertThat(page.totalPages()).isEqualTo(2);
    assertThat(page.items())
        .containsExactly(
            new InvestigationReviewSummary(
                INVESTIGATION, "OPEN", OPENED, null, 90, new BigDecimal("1500.00"), "THB"));
    assertThat(page.items().getFirst().toString())
        .isEqualTo("InvestigationReviewSummary[investigationId=" + INVESTIGATION + "]");
  }

  @Test
  void noStatusListsEveryInvestigation() {
    when(investigations.list(Optional.empty(), 0, 20))
        .thenReturn(new InvestigationPage(List.of(), 0, 20, 0, 0));

    assertThat(service.list(null, 0, 20).items()).isEmpty();
    verify(investigations).list(Optional.empty(), 0, 20);
  }

  @Test
  void theDetailAddsTheTransferAndTheSendersLegalName() {
    when(investigations.get(INVESTIGATION)).thenReturn(view("OPEN"));
    when(transfers.find(TRANSFER))
        .thenReturn(Optional.of(new TransferReferenceView(TRANSFER, "TRF-1", "BLOCKED")));

    InvestigationReviewDetail detail = service.get(INVESTIGATION);

    assertThat(detail.investigation())
        .isEqualTo(
            new InvestigationReviewDetail.Investigation(
                INVESTIGATION, "OPEN", OPENED, null, null, null));
    InvestigationReviewDetail.Assessment assessment = detail.assessment();
    assertThat(assessment.assessmentId()).isEqualTo(ASSESSMENT);
    assertThat(assessment.transferId()).isEqualTo(TRANSFER);
    assertThat(assessment.score()).isEqualTo(90);
    assertThat(assessment.decision()).isEqualTo("BLOCK");
    assertThat(assessment.assessedAt()).isEqualTo(OPENED);
    assertThat(assessment.amount()).isEqualByComparingTo("1500.00");
    assertThat(assessment.currency()).isEqualTo("THB");
    assertThat(assessment.rules())
        .containsExactly(
            new InvestigationReviewDetail.RuleHit("TRANSFER_AMOUNT", 87),
            new InvestigationReviewDetail.RuleHit("NEW_RECIPIENT", 1));
    assertThat(detail.transfer())
        .isEqualTo(new InvestigationReviewDetail.Transfer(TRANSFER, "TRF-1", "BLOCKED"));
    assertThat(detail.sender())
        .isEqualTo(new InvestigationReviewDetail.Sender(SENDER, "Somchai", "Jaidee"));
  }

  /** An orphan assessment (doc 06 MVP-ADR-24 Q4) has no transfer row: the transfer is null. */
  @Test
  void anOrphanAssessmentHasNoTransfer() {
    when(investigations.get(INVESTIGATION)).thenReturn(view("OPEN"));
    when(transfers.find(TRANSFER)).thenReturn(Optional.empty());

    InvestigationReviewDetail detail = service.get(INVESTIGATION);

    assertThat(detail.transfer()).isNull();
    assertThat(detail.sender().customerId()).isEqualTo(SENDER);
  }

  @Test
  void aCloseRunsFirstThenTheDetailIsReadAsCommitted() throws Exception {
    InetAddress ip = InetAddress.getByName("203.0.113.9");
    when(investigations.get(INVESTIGATION)).thenReturn(view("CLOSED"));
    when(transfers.find(TRANSFER)).thenReturn(Optional.empty());

    InvestigationReviewDetail detail = service.close(OFFICER, INVESTIGATION, OUTCOME, ip);

    InOrder order = inOrder(investigations);
    order.verify(investigations).close(OFFICER, INVESTIGATION, OUTCOME, ip);
    order.verify(investigations).get(INVESTIGATION);
    assertThat(detail.investigation())
        .isEqualTo(
            new InvestigationReviewDetail.Investigation(
                INVESTIGATION, "CLOSED", OPENED, CLOSED, OFFICER, OUTCOME));
  }

  @Test
  void aRefusedCloseReadsNothing() {
    doThrow(new ApiException(ErrorCode.INVALID_INVESTIGATION_STATE, "no"))
        .when(investigations)
        .close(OFFICER, INVESTIGATION, OUTCOME, null);

    assertThatThrownBy(() -> service.close(OFFICER, INVESTIGATION, OUTCOME, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.INVALID_INVESTIGATION_STATE));
    verify(investigations, never()).get(any());
  }

  /** No outcome or name in any log line. */
  @Test
  void toStringKeepsIdsAndStatusOnly() {
    when(investigations.get(INVESTIGATION)).thenReturn(view("CLOSED"));
    when(transfers.find(TRANSFER)).thenReturn(Optional.empty());

    InvestigationReviewDetail detail = service.get(INVESTIGATION);

    assertThat(detail.toString())
        .isEqualTo(
            "InvestigationReviewDetail[Investigation[id=" + INVESTIGATION + ", status=CLOSED]]")
        .doesNotContain(OUTCOME, "Somchai", "Jaidee");
    assertThat(detail.sender().toString()).isEqualTo("Sender[customerId=" + SENDER + "]");
    assertThat(detail.assessment().toString())
        .isEqualTo("Assessment[assessmentId=" + ASSESSMENT + "]");
    assertThat(detail.assessment().rules().getFirst().toString()).isEqualTo("RuleHit[…]");
  }
}
