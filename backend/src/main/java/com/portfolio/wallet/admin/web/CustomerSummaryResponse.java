package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.CustomerSearchSummary;
import com.portfolio.wallet.common.web.KnownValues;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * The customer summary of {@code POST /admin/customers/search} and {@code GET
 * /admin/customers/{customerId}/wallet} (documentations/06 MVP-ADR-29 B-Q2). Masked: never a
 * balance, phone, date of birth, full name or full wallet number. Every field is listed here, so
 * nothing reaches the response by accident.
 */
record CustomerSummaryResponse(
    UUID customerId,
    @Schema(description = "The first character, ***, @ and the domain, e.g. s***@example.com")
        String maskedEmail,
    @Schema(
            nullable = true,
            description =
                "The first name and the initial of the last name, e.g. Somchai J.; null before"
                    + " KYC approval")
        String maskedLegalName,
    @KnownValues({"ACTIVE", "FROZEN", "SUSPENDED"}) String accountStatus,
    @KnownValues({"NONE", "DRAFT", "PENDING_REVIEW", "APPROVED", "REJECTED"}) String kycStatus,
    @Schema(nullable = true, description = "The customer's wallet; null when there is none")
        CustomerWalletSummary wallet) {

  record CustomerWalletSummary(
      @Schema(description = "******* and the last 4 digits") String maskedWalletNumber,
      @KnownValues({"ACTIVE", "FROZEN", "CLOSED"}) String status,
      @Schema(description = "BASIC or VERIFIED") String tier,
      Instant createdAt) {}

  static CustomerSummaryResponse from(CustomerSearchSummary summary) {
    CustomerSearchSummary.Wallet wallet = summary.wallet();
    return new CustomerSummaryResponse(
        summary.customerId(),
        summary.maskedEmail(),
        summary.maskedLegalName(),
        summary.accountStatus(),
        summary.kycStatus(),
        wallet == null
            ? null
            : new CustomerWalletSummary(
                wallet.maskedWalletNumber(), wallet.status(), wallet.tier(), wallet.createdAt()));
  }

  @Override
  public String toString() {
    return "CustomerSummaryResponse[customerId=" + customerId + "]";
  }
}
