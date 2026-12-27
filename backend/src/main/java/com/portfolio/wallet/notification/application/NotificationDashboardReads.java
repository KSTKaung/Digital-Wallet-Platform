package com.portfolio.wallet.notification.application;

import com.portfolio.wallet.notification.persistence.NotificationDashboardRepository;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the notification module (documentations/06 MVP-ADR-30): a
 * count only. Joins the caller's transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class NotificationDashboardReads {

  private final NotificationDashboardRepository repository;

  public NotificationDashboardReads(NotificationDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** Emails in {@code FAILED} that the retention has not yet removed. */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public long failedEmails() {
    return repository.failed();
  }
}
