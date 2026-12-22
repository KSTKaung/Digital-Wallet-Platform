package com.portfolio.wallet.audit.application;

import java.util.List;

/**
 * The audit actions each staff role may read (documentations/06 MVP-ADR-28, F5; doc 08 §4K). Every
 * staff read is limited to its caller's category on the server, whatever the filters. An action in
 * neither list is shown to nobody; a new action needs an entry in MVP-ADR-28 and here.
 */
public enum AuditCategory {

  /** Accounts, sessions, access refusals, wallet freeze and unfreeze, email failures. */
  ADMIN(
      List.of(
          "WALLET_FREEZE",
          "WALLET_UNFREEZE",
          "STAFF_BOOTSTRAP",
          "LOGIN",
          "LOGIN_LOCKOUT",
          "LOGOUT",
          "SESSION_REVOKED",
          "TOKEN_REFRESH",
          "ACCESS_DENIED",
          "CSRF_REFUSED",
          "EMAIL_SEND_FAILED",
          "CUSTOMER_SEARCH",
          "CUSTOMER_WALLET_READ",
          "AUDIT_LOG_READ",
          "REGISTER",
          "OTP_ISSUE",
          "OTP_VERIFY",
          "PASSWORD_RESET_REQUEST",
          "PASSWORD_RESET",
          "PASSWORD_CHANGE")),

  /** KYC, profiles, wallet opening, risk, money movements, lookups and investigations. */
  COMPLIANCE_OFFICER(
      List.of(
          "KYC_APPLICATION_CREATE",
          "KYC_APPLICATION_UPDATE",
          "KYC_APPLICATION_SUBMIT",
          "KYC_APPLICATION_APPROVE",
          "KYC_APPLICATION_REJECT",
          "CUSTOMER_PROFILE_UPDATE",
          "WALLET_CREATE",
          "RISK_DECISION",
          "TRANSFER",
          "TRANSFER_REVIEW",
          "DEPOSIT",
          "WITHDRAWAL",
          "WALLET_LOOKUP",
          "INVESTIGATION_CLOSE"));

  private final List<String> actions;

  AuditCategory(List<String> actions) {
    this.actions = List.copyOf(actions);
  }

  /** The actions of this category, in a fixed order. */
  public List<String> actions() {
    return actions;
  }

  /** Whether {@code action} is in this category; null is in none. */
  public boolean contains(String action) {
    return action != null && actions.contains(action);
  }
}
