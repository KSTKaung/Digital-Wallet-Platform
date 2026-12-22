package com.portfolio.wallet.user.application;

import com.portfolio.wallet.auth.application.UserContacts;
import com.portfolio.wallet.user.domain.LegalName;
import com.portfolio.wallet.user.domain.Masking;
import com.portfolio.wallet.user.persistence.CustomerRepository;
import com.portfolio.wallet.user.persistence.KycApplicationRepository;
import com.portfolio.wallet.user.persistence.KycApplicationRow;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * The masked customer summary for the staff customer search (documentations/06 MVP-ADR-29 B-Q2; doc
 * 08 §4L.3 step 4). Only the {@code admin} module depends on this module (ArchUnit {@code
 * onlyAdminDependsOnUser}). The masks are the profile's ({@link Masking#email}) and the recipient
 * lookup's ({@link LegalName#masked}); the KYC status is the one {@code GET /kyc/status} reports.
 * Read-only, nothing is logged.
 */
@Service
public class CustomerSummaries {

  private final UserContacts contacts;
  private final CustomerRepository customers;
  private final KycApplicationRepository applications;

  public CustomerSummaries(
      UserContacts contacts, CustomerRepository customers, KycApplicationRepository applications) {
    this.contacts = Objects.requireNonNull(contacts, "contacts");
    this.customers = Objects.requireNonNull(customers, "customers");
    this.applications = Objects.requireNonNull(applications, "applications");
  }

  /**
   * @return empty if there is no account with this id. A customer without a profile row (the row is
   *     created on the first profile or KYC request) has no legal name and the KYC status {@code
   *     NONE}.
   */
  public Optional<CustomerSummaryView> find(UUID customerId) {
    Objects.requireNonNull(customerId, "customerId");
    return contacts
        .find(customerId)
        .map(
            contact ->
                new CustomerSummaryView(
                    Masking.email(contact.email()),
                    maskedLegalName(customerId),
                    applications
                        .findCurrent(customerId)
                        .map(KycApplicationRow::status)
                        .orElse(KycStatusView.NONE)));
  }

  // The legal name is copied to the profile on KYC approval (MVP-ADR-10): null before it.
  private String maskedLegalName(UUID customerId) {
    return customers
        .find(customerId)
        .filter(row -> row.firstName() != null && row.lastName() != null)
        .map(row -> new LegalName(row.firstName(), row.lastName()).masked())
        .orElse(null);
  }
}
