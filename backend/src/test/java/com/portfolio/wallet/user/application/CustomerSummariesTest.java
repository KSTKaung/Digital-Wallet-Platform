package com.portfolio.wallet.user.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.auth.application.ContactDetails;
import com.portfolio.wallet.auth.application.UserContacts;
import com.portfolio.wallet.user.persistence.CustomerRepository;
import com.portfolio.wallet.user.persistence.CustomerRow;
import com.portfolio.wallet.user.persistence.KycApplicationRepository;
import com.portfolio.wallet.user.persistence.KycApplicationRow;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * {@link CustomerSummaries} (MVP-ADR-29 B-Q2): the masked email, the masked legal name (null before
 * approval) and the KYC status as {@code GET /kyc/status} reports it.
 */
class CustomerSummariesTest {

  private static final UUID ID = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-12-22T03:00:00Z");

  private final UserContacts contacts = mock(UserContacts.class);
  private final CustomerRepository customers = mock(CustomerRepository.class);
  private final KycApplicationRepository applications = mock(KycApplicationRepository.class);
  private final CustomerSummaries summaries =
      new CustomerSummaries(contacts, customers, applications);

  private static CustomerRow profile(String firstName, String lastName) {
    return new CustomerRow(ID, firstName, lastName, null, null, NOW, NOW);
  }

  private static KycApplicationRow application(String status) {
    return new KycApplicationRow(
        UUID.randomUUID(),
        ID,
        "BASIC",
        "ID_CARD",
        "AB1234567",
        "Somchai",
        "Jaidee",
        null,
        null,
        status,
        null,
        null,
        null,
        null,
        NOW,
        NOW);
  }

  @BeforeEach
  void setUp() {
    when(contacts.find(ID))
        .thenReturn(Optional.of(new ContactDetails("somchai@example.com", "+66812345678")));
    when(customers.find(ID)).thenReturn(Optional.of(profile("Somchai", "Jaidee")));
    when(applications.findCurrent(ID)).thenReturn(Optional.of(application("APPROVED")));
  }

  @Test
  void anApprovedCustomerIsMasked() {
    CustomerSummaryView view = summaries.find(ID).orElseThrow();

    assertThat(view.maskedEmail()).isEqualTo("s***@example.com");
    assertThat(view.maskedLegalName()).isEqualTo("Somchai J.");
    assertThat(view.kycStatus()).isEqualTo("APPROVED");
    assertThat(view.toString()).doesNotContain("s***", "Somchai");
  }

  @ParameterizedTest
  @CsvSource({"a@x.co, a***@x.co", "ab@example.com, a***@example.com"})
  void aShortLocalPartKeepsOnlyItsFirstCharacter(String email, String masked) {
    when(contacts.find(ID)).thenReturn(Optional.of(new ContactDetails(email, "+66812345678")));

    assertThat(summaries.find(ID).orElseThrow().maskedEmail()).isEqualTo(masked);
  }

  @Test
  void aLastNameStartingWithAnApostropheGivesItsFirstLetter() {
    when(customers.find(ID)).thenReturn(Optional.of(profile("Ann", "'Brien")));

    assertThat(summaries.find(ID).orElseThrow().maskedLegalName()).isEqualTo("Ann B.");
  }

  @Test
  void beforeApprovalThereIsNoLegalName() {
    when(customers.find(ID)).thenReturn(Optional.of(profile(null, null)));
    when(applications.findCurrent(ID)).thenReturn(Optional.of(application("PENDING_REVIEW")));

    CustomerSummaryView view = summaries.find(ID).orElseThrow();

    assertThat(view.maskedLegalName()).isNull();
    assertThat(view.kycStatus()).isEqualTo("PENDING_REVIEW");
  }

  @Test
  void aCustomerWithoutAProfileOrApplicationHasNoNameAndKycStatusNone() {
    when(customers.find(ID)).thenReturn(Optional.empty());
    when(applications.findCurrent(ID)).thenReturn(Optional.empty());

    CustomerSummaryView view = summaries.find(ID).orElseThrow();

    assertThat(view.maskedLegalName()).isNull();
    assertThat(view.kycStatus()).isEqualTo(KycStatusView.NONE);
  }

  @Test
  void anUnknownAccountIsEmpty() {
    UUID unknown = UUID.randomUUID();
    when(contacts.find(unknown)).thenReturn(Optional.empty());

    assertThat(summaries.find(unknown)).isEmpty();
    verifyNoInteractions(customers, applications);
  }
}
