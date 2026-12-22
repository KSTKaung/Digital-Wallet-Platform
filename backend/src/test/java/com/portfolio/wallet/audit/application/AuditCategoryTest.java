package com.portfolio.wallet.audit.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** The F5 map of documentations/06 MVP-ADR-28. */
class AuditCategoryTest {

  /**
   * Every action the application writes today (checked against every {@code AuditEntry.of} call:
   * auth, audit, notification, user, wallet, transfer, risk), plus this read's own row. A new
   * action must be added here and to one category of MVP-ADR-28.
   */
  static List<String> writtenActions() {
    return List.of(
        "LOGIN",
        "LOGIN_LOCKOUT",
        "LOGOUT",
        "SESSION_REVOKED",
        "TOKEN_REFRESH",
        "REGISTER",
        "OTP_ISSUE",
        "OTP_VERIFY",
        "PASSWORD_RESET_REQUEST",
        "PASSWORD_RESET",
        "PASSWORD_CHANGE",
        "STAFF_BOOTSTRAP",
        "ACCESS_DENIED",
        "CSRF_REFUSED",
        "EMAIL_SEND_FAILED",
        "WALLET_FREEZE",
        "WALLET_UNFREEZE",
        "WALLET_CREATE",
        "WALLET_LOOKUP",
        "KYC_APPLICATION_CREATE",
        "KYC_APPLICATION_UPDATE",
        "KYC_APPLICATION_SUBMIT",
        "KYC_APPLICATION_APPROVE",
        "KYC_APPLICATION_REJECT",
        "CUSTOMER_PROFILE_UPDATE",
        "RISK_DECISION",
        "TRANSFER",
        "TRANSFER_REVIEW",
        "DEPOSIT",
        "WITHDRAWAL",
        "INVESTIGATION_CLOSE",
        "AUDIT_LOG_READ");
  }

  @Test
  void theTwoCategoriesAreDisjoint() {
    Set<String> admin = new HashSet<>(AuditCategory.ADMIN.actions());
    admin.retainAll(AuditCategory.COMPLIANCE_OFFICER.actions());
    assertThat(admin).isEmpty();
  }

  @Test
  void noCategoryListsAnActionTwice() {
    for (AuditCategory category : AuditCategory.values()) {
      assertThat(category.actions()).doesNotHaveDuplicates();
    }
  }

  @ParameterizedTest
  @MethodSource("writtenActions")
  void everyWrittenActionIsInExactlyOneCategory(String action) {
    assertThat(Arrays.stream(AuditCategory.values()).filter(c -> c.contains(action))).hasSize(1);
  }

  @Test
  void theCategoriesAreTheDocumentedLists() {
    assertThat(AuditCategory.ADMIN.actions())
        .containsExactlyInAnyOrder(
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
            "PASSWORD_CHANGE");
    assertThat(AuditCategory.COMPLIANCE_OFFICER.actions())
        .containsExactlyInAnyOrder(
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
            "INVESTIGATION_CLOSE");
  }

  @Test
  void anUnknownActionIsInNoCategory() {
    for (AuditCategory category : AuditCategory.values()) {
      assertThat(category.contains("SOMETHING_NEW")).isFalse();
      assertThat(category.contains(null)).isFalse();
    }
  }
}
