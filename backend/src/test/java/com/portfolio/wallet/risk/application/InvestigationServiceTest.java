package com.portfolio.wallet.risk.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.audit.application.ActorType;
import com.portfolio.wallet.audit.application.AuditEntry;
import com.portfolio.wallet.audit.application.AuditResult;
import com.portfolio.wallet.audit.application.AuditService;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.risk.persistence.InvestigationRepository;
import com.portfolio.wallet.risk.persistence.InvestigationRepository.InvestigationRow;
import com.portfolio.wallet.risk.persistence.InvestigationRepository.SummaryRow;
import com.portfolio.wallet.risk.persistence.RiskAssessmentRepository;
import com.portfolio.wallet.risk.persistence.RiskAssessmentRepository.RuleHitRow;
import java.math.BigDecimal;
import java.net.InetAddress;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;

/** The investigation list, detail and close (doc 08 §4J, §4F F2; doc 06 MVP-ADR-24 Q13). */
class InvestigationServiceTest {

  private static final Instant OPENED = Instant.parse("2026-12-20T03:00:00Z");
  private static final Instant CLOSED = Instant.parse("2026-12-21T04:00:00Z");
  private static final String OUTCOME = "Reviewed with the sender; no fraud found";

  private final InvestigationRepository investigations = mock(InvestigationRepository.class);
  private final RiskAssessmentRepository assessments = mock(RiskAssessmentRepository.class);
  private final AuditService audit = mock(AuditService.class);
  private final InvestigationService service =
      new InvestigationService(investigations, assessments, audit);

  private final UUID officer = UUID.randomUUID();
  private final UUID id = UUID.randomUUID();

  // List ----------------------------------------------------------------------------------------

  @Test
  void listsEveryStatusWhenNoneIsGiven() {
    SummaryRow row = new SummaryRow(id, "OPEN", OPENED, null, 90, new BigDecimal("1500.0"), "THB");
    when(investigations.count(null)).thenReturn(41L);
    when(investigations.page(null, 20, 40L)).thenReturn(List.of(row));

    InvestigationPage page = service.list(Optional.empty(), 2, 20);

    assertThat(page.page()).isEqualTo(2);
    assertThat(page.size()).isEqualTo(20);
    assertThat(page.totalElements()).isEqualTo(41);
    assertThat(page.totalPages()).isEqualTo(3);
    InvestigationSummaryView item = page.items().getFirst();
    assertThat(item.investigationId()).isEqualTo(id);
    assertThat(item.status()).isEqualTo("OPEN");
    assertThat(item.openedAt()).isEqualTo(OPENED);
    assertThat(item.closedAt()).isNull();
    assertThat(item.score()).isEqualTo(90);
    assertThat(item.amount()).isEqualByComparingTo("1500.00");
    assertThat(item.amount().scale()).isEqualTo(2);
    assertThat(item.currency()).isEqualTo("THB");
    assertThat(item.toString()).isEqualTo("InvestigationSummaryView[investigationId=" + id + "]");
  }

  @ParameterizedTest
  @ValueSource(strings = {"OPEN", "CLOSED"})
  void filtersByStatus(String status) {
    when(investigations.count(status)).thenReturn(0L);
    when(investigations.page(status, 100, 0L)).thenReturn(List.of());

    InvestigationPage page = service.list(Optional.of(status), 0, 100);

    assertThat(page.items()).isEmpty();
    assertThat(page.totalPages()).isZero();
    verify(investigations).page(status, 100, 0L);
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "open", "PENDING", "OPEN ", "ALL"})
  void anotherStatusIsAValidationErrorNamingTheParameter(String status) {
    assertThatThrownBy(() -> service.list(Optional.of(status), 0, 20))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
              assertThat(e.getMessage()).isEqualTo("status: must be OPEN or CLOSED");
            });
    verifyNoInteractions(investigations);
  }

  @Test
  void pageAndSizeAreBounded() {
    assertThatThrownBy(() -> service.list(Optional.empty(), -1, 20))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> assertThat(e.getMessage()).isEqualTo("page: must be at least 0"));
    for (int size : new int[] {0, 101}) {
      assertThatThrownBy(() -> service.list(Optional.empty(), 0, size))
          .isInstanceOfSatisfying(
              ApiException.class,
              e -> {
                assertThat(e.errorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
                assertThat(e.getMessage()).isEqualTo("size: must be between 1 and 100");
              });
    }
    verify(investigations, never()).page(any(), anyInt(), anyLong());
  }

  // Detail --------------------------------------------------------------------------------------

  @Test
  void theDetailCarriesTheAssessmentAndItsRules() {
    UUID assessment = UUID.randomUUID();
    UUID transfer = UUID.randomUUID();
    UUID customer = UUID.randomUUID();
    when(investigations.find(id))
        .thenReturn(
            Optional.of(
                new InvestigationRow(
                    id,
                    "CLOSED",
                    OPENED,
                    CLOSED,
                    officer,
                    OUTCOME,
                    assessment,
                    transfer,
                    customer,
                    90,
                    "BLOCK",
                    OPENED,
                    new BigDecimal("1500"),
                    "THB")));
    when(assessments.findRuleHits(assessment))
        .thenReturn(
            List.of(new RuleHitRow("TRANSFER_AMOUNT", 87), new RuleHitRow("NEW_RECIPIENT", 1)));

    InvestigationView view = service.get(id);

    assertThat(view.investigationId()).isEqualTo(id);
    assertThat(view.status()).isEqualTo("CLOSED");
    assertThat(view.openedAt()).isEqualTo(OPENED);
    assertThat(view.closedAt()).isEqualTo(CLOSED);
    assertThat(view.closedBy()).isEqualTo(officer);
    assertThat(view.outcome()).isEqualTo(OUTCOME);
    InvestigationView.Assessment a = view.assessment();
    assertThat(a.assessmentId()).isEqualTo(assessment);
    assertThat(a.transferId()).isEqualTo(transfer);
    assertThat(a.customerId()).isEqualTo(customer);
    assertThat(a.score()).isEqualTo(90);
    assertThat(a.decision()).isEqualTo("BLOCK");
    assertThat(a.amount()).isEqualByComparingTo("1500.00");
    assertThat(a.amount().scale()).isEqualTo(2);
    assertThat(a.rules())
        .extracting(InvestigationView.RuleHit::code, InvestigationView.RuleHit::weight)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("TRANSFER_AMOUNT", 87),
            org.assertj.core.groups.Tuple.tuple("NEW_RECIPIENT", 1));
    // No outcome, score or rule in any log line.
    assertThat(view.toString())
        .isEqualTo("InvestigationView[investigationId=" + id + ", status=CLOSED]")
        .doesNotContain(OUTCOME);
    assertThat(a.toString()).isEqualTo("Assessment[assessmentId=" + assessment + "]");
    assertThat(a.rules().getFirst().toString()).isEqualTo("RuleHit[…]");
  }

  @Test
  void anUnknownIdIsTheGenericNotFound() {
    when(investigations.find(id)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.get(id))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.NOT_FOUND));
  }

  // Close ---------------------------------------------------------------------------------------

  @Test
  void aCloseStoresTheNormalisedOutcomeAndWritesOneAuditRowWithoutTheText() throws Exception {
    InetAddress ip = InetAddress.getByName("203.0.113.9");
    when(investigations.close(id, officer, OUTCOME)).thenReturn(true);

    service.close(officer, id, "  " + OUTCOME + "\n", ip);

    verify(investigations).close(id, officer, OUTCOME);
    verify(investigations, never()).exists(any());
    ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
    verify(audit).record(entry.capture());
    AuditEntry recorded = entry.getValue();
    assertThat(recorded.action()).isEqualTo("INVESTIGATION_CLOSE");
    assertThat(recorded.resource()).isEqualTo("INVESTIGATION");
    assertThat(recorded.resourceId()).isEqualTo(id.toString());
    assertThat(recorded.result()).isEqualTo(AuditResult.SUCCESS);
    assertThat(recorded.actorType()).isEqualTo(ActorType.STAFF);
    assertThat(recorded.actorId()).isEqualTo(officer);
    assertThat(recorded.clientIp()).isEqualTo(ip);
    assertThat(recorded.oldValue()).isEqualTo(Map.of("status", "OPEN"));
    assertThat(recorded.newValue()).isEqualTo(Map.of("status", "CLOSED"));
    assertThat(recorded.toString()).doesNotContain(OUTCOME);
  }

  @Test
  void aCloseOfAnInvestigationThatIsNoLongerOpenIs409AndNotAudited() {
    when(investigations.close(id, officer, OUTCOME)).thenReturn(false);
    when(investigations.exists(id)).thenReturn(true);

    assertThatThrownBy(() -> service.close(officer, id, OUTCOME, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.INVALID_INVESTIGATION_STATE);
              assertThat(e.errorCode().status().value()).isEqualTo(409);
              assertThat(e.getMessage()).isEqualTo("The investigation is no longer OPEN");
            });
    verifyNoInteractions(audit);
  }

  @Test
  void aCloseOfAnUnknownIdIsTheGenericNotFoundAndNotAudited() {
    when(investigations.close(id, officer, OUTCOME)).thenReturn(false);
    when(investigations.exists(id)).thenReturn(false);

    assertThatThrownBy(() -> service.close(officer, id, OUTCOME, null))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    verifyNoInteractions(audit);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(
      strings = {
        "",
        "   ",
        "...!?",
        "closed\u0000here",
        "closed​here",
        "closed‮here",
      })
  void anInvalidOutcomeIsAValidationErrorNamingTheFieldAndChangesNothing(String outcome) {
    assertThatThrownBy(() -> service.close(officer, id, outcome, null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
              assertThat(e.getMessage()).startsWith("outcome: ");
              if (outcome != null && !outcome.isBlank()) {
                assertThat(e.getMessage()).doesNotContain(outcome.strip());
              }
            });
    verify(investigations, never()).close(any(), any(), anyString());
    verifyNoInteractions(audit);
  }

  @Test
  void theOutcomeHasAtMost500Characters() {
    String longest = "a".repeat(500);
    when(investigations.close(id, officer, longest)).thenReturn(true);

    service.close(officer, id, longest, null);

    assertThatThrownBy(() -> service.close(officer, id, "a".repeat(501), null))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
              assertThat(e.getMessage()).isEqualTo("outcome: must have at most 500 characters");
            });
    verify(investigations).close(id, officer, longest);
  }

  /** Characters are counted as PostgreSQL counts {@code varchar}: in code points. */
  @Test
  void theLimitCountsCodePoints() {
    String emoji = "😀".repeat(499) + "a";
    when(investigations.close(id, officer, emoji)).thenReturn(true);

    service.close(officer, id, emoji, null);

    verify(investigations).close(id, officer, emoji);
  }
}
