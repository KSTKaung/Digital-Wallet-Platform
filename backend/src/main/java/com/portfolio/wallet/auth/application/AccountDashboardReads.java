package com.portfolio.wallet.auth.application;

import com.portfolio.wallet.auth.persistence.AccountDashboardRepository;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the auth module (documentations/06 MVP-ADR-30): counts only.
 * Joins the caller's transaction ({@link Propagation#MANDATORY}), so every dashboard figure comes
 * from one snapshot.
 */
@Service
public class AccountDashboardReads {

  private final AccountDashboardRepository repository;

  public AccountDashboardReads(AccountDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** Customer accounts per status ({@code PENDING_VERIFICATION}, {@code ACTIVE}, …). */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public Map<String, Long> customerAccountsByStatus() {
    return Map.copyOf(repository.customerAccountsByStatus());
  }
}
