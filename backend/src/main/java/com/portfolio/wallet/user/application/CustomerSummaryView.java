package com.portfolio.wallet.user.application;

/**
 * The customer part of the staff customer search summary (documentations/06 MVP-ADR-29 B-Q2). Only
 * masked values: never the full email, the full legal name, the phone or the date of birth.
 *
 * @param maskedEmail the first character, {@code ***}, {@code @} and the domain
 * @param maskedLegalName the first name and the initial of the last name (MVP-ADR-20); null before
 *     KYC approval
 * @param kycStatus {@code NONE} without an application (as {@code GET /kyc/status}), otherwise the
 *     reported application's {@code DRAFT}, {@code PENDING_REVIEW}, {@code APPROVED} or {@code
 *     REJECTED}
 */
public record CustomerSummaryView(String maskedEmail, String maskedLegalName, String kycStatus) {

  @Override
  public String toString() {
    return "CustomerSummaryView[kycStatus=" + kycStatus + "]";
  }
}
