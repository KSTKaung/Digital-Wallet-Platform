package com.portfolio.wallet.admin.web;

/**
 * The one OpenAPI tag of the staff endpoints (design spec 07 D-22; documentations/08 §4T): every
 * {@code admin.web} controller names it, so the description cannot drift between them.
 */
final class AdminTag {

  static final String NAME = "Admin";

  static final String DESCRIPTION =
      "Staff: KYC decisions, transfer reviews, investigations, customer search and wallet"
          + " status, the audit log and the dashboard";

  private AdminTag() {}
}
