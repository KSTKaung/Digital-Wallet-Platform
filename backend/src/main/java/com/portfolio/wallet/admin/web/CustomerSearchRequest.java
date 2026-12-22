package com.portfolio.wallet.admin.web;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Body of {@code POST /admin/customers/search} (documentations/06 MVP-ADR-29 B-Q1): exactly one of
 * the two fields. Without Bean Validation on purpose: every request that reaches the service counts
 * toward the limit, a {@code 400} included (B-Q5), so the service validates after counting. {@link
 * #toString()} leaves both terms out.
 */
record CustomerSearchRequest(
    @Schema(
            nullable = true,
            maxLength = 254,
            description =
                "The customer's exact email, matched case-insensitively; leading and trailing"
                    + " whitespace is ignored. Give either email or walletNumber, not both.")
        String email,
    @Schema(
            nullable = true,
            pattern = "^[0-9]{11}$",
            description =
                "The exact 11-digit wallet number with its check digit; a wallet in any status is"
                    + " found. Give either email or walletNumber, not both.")
        String walletNumber) {

  @Override
  public String toString() {
    return "CustomerSearchRequest[]";
  }
}
