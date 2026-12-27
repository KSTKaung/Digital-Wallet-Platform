package com.portfolio.wallet.risk.application;

import com.portfolio.wallet.risk.persistence.RiskDashboardRepository;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the risk module (documentations/06 MVP-ADR-30): counts only,
 * never a score or a rule. Joins the caller's transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class RiskDashboardReads {

  private final RiskDashboardRepository repository;

  public RiskDashboardReads(RiskDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** Investigations in {@code OPEN}. */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public long openInvestigations() {
    return repository.openInvestigations();
  }
}
