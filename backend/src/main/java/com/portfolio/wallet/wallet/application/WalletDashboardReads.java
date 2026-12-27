package com.portfolio.wallet.wallet.application;

import com.portfolio.wallet.wallet.persistence.WalletDashboardRepository;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the wallet module (documentations/06 MVP-ADR-30): counts
 * only. Joins the caller's transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class WalletDashboardReads {

  private final WalletDashboardRepository repository;

  public WalletDashboardReads(WalletDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** Wallets per status ({@code ACTIVE}, {@code FROZEN}). */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public Map<String, Long> walletsByStatus() {
    return Map.copyOf(repository.walletsByStatus());
  }
}
