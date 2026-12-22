package com.portfolio.wallet.auth.application;

import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.auth.domain.UserStatus;
import java.util.UUID;

/**
 * An account as other modules may see it (MVP-ADR-29): its id, role and status, never its email,
 * phone or credential.
 *
 * @param role {@code CUSTOMER}, {@code ADMIN} or {@code COMPLIANCE_OFFICER}
 * @param status {@code PENDING_VERIFICATION}, {@code ACTIVE}, {@code FROZEN} or {@code SUSPENDED}
 */
public record AccountView(UUID id, String role, String status) {

  /** Whether the account is a customer's, not a staff member's. */
  public boolean isCustomer() {
    return Role.CUSTOMER.name().equals(role);
  }

  /** Whether the account has not been verified yet (registration without the OTP). */
  public boolean isPendingVerification() {
    return UserStatus.PENDING_VERIFICATION.name().equals(status);
  }
}
