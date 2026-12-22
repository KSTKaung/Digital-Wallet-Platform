package com.portfolio.wallet.admin.application;

import java.time.Instant;
import java.util.UUID;

/**
 * What an ADMIN sees of a customer found by the search or read again by id (documentations/06
 * MVP-ADR-29 B-Q2). Masked throughout: never a balance, phone, date of birth, full name or full
 * wallet number.
 *
 * @param maskedLegalName null before KYC approval
 * @param accountStatus {@code ACTIVE}, {@code FROZEN} or {@code SUSPENDED}; never {@code
 *     PENDING_VERIFICATION}, which is not found (B-Q3)
 * @param kycStatus {@code NONE}, {@code DRAFT}, {@code PENDING_REVIEW}, {@code APPROVED} or {@code
 *     REJECTED}
 * @param wallet null when the customer has no wallet ("No wallet")
 */
public record CustomerSearchSummary(
    UUID customerId,
    String maskedEmail,
    String maskedLegalName,
    String accountStatus,
    String kycStatus,
    Wallet wallet) {

  /**
   * @param maskedWalletNumber {@code *******} and the last 4 digits
   * @param status {@code ACTIVE}, {@code FROZEN} or {@code CLOSED}
   */
  public record Wallet(String maskedWalletNumber, String status, String tier, Instant createdAt) {}

  @Override
  public String toString() {
    return "CustomerSearchSummary[customerId=" + customerId + "]";
  }
}
