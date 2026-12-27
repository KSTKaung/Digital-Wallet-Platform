package com.portfolio.wallet.user.application;

import com.portfolio.wallet.user.persistence.KycDashboardRepository;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the user module (documentations/06 MVP-ADR-30): a count only.
 * Joins the caller's transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class KycDashboardReads {

  private final KycDashboardRepository repository;

  public KycDashboardReads(KycDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** KYC applications in {@code PENDING_REVIEW}. */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public long pendingReview() {
    return repository.pendingReview();
  }
}
