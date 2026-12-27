package com.portfolio.wallet.transfer.application;

import com.portfolio.wallet.transfer.persistence.TransferDashboardRepository;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the transfer module (documentations/06 MVP-ADR-30): counts
 * only. Joins the caller's transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class TransferDashboardReads {

  private final TransferDashboardRepository repository;

  public TransferDashboardReads(TransferDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** Transfers in {@code PENDING_REVIEW} now. */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public long held() {
    return repository.held();
  }

  /** Transfers refused by a risk block in {@code [from, to)} ({@code BLOCKED}). */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public long blocked(Instant from, Instant to) {
    requireRange(from, to);
    return repository.blocked(from, to);
  }

  /**
   * Transfers decided in {@code [from, to)} that ended without a posting, per status ({@code
   * REJECTED}, {@code EXPIRED}, {@code CANCELLED}); a status with none is absent.
   */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public Map<String, Long> endedWithoutPosting(Instant from, Instant to) {
    requireRange(from, to);
    return Map.copyOf(repository.endedWithoutPosting(from, to));
  }

  private static void requireRange(Instant from, Instant to) {
    Objects.requireNonNull(from, "from");
    Objects.requireNonNull(to, "to");
    if (!from.isBefore(to)) {
      throw new IllegalArgumentException("from must be before to");
    }
  }
}
