package com.portfolio.wallet.admin.application;

import com.portfolio.wallet.admin.persistence.CustomerSearchAttemptRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Deletes customer search attempts that the window can no longer count (documentations/06
 * MVP-ADR-29: "Attempts older than the window are purged"; doc 08 §4L.4 AC 10), as {@code
 * LookupPurgeService} does for the wallet lookup. Every counted search has its audit row, which is
 * the lasting record. Batches of one short statement each; a failure is logged by exception class
 * only, and the next run tries again. The cut-off is the database's {@code statement_timestamp()},
 * the clock that stamps {@code attempted_at} (MVP-ADR-20 Y1).
 */
@Service
public class CustomerSearchPurgeService {

  private static final Logger log = LoggerFactory.getLogger(CustomerSearchPurgeService.class);
  private static final String TABLE = "admin.customer_search_attempts";

  private final CustomerSearchAttemptRepository attempts;
  private final CustomerSearchProperties properties;

  public CustomerSearchPurgeService(
      CustomerSearchAttemptRepository attempts, CustomerSearchProperties properties) {
    this.attempts = attempts;
    this.properties = properties;
  }

  /**
   * @return how many attempts were deleted
   */
  public int purgeExpired() {
    long retention = properties.window().toSeconds();
    int batchSize = properties.purge().batchSize();
    int total = 0;
    try {
      int deleted;
      do {
        deleted = attempts.deleteOlderThan(retention, batchSize);
        total += deleted;
      } while (deleted == batchSize);
    } catch (RuntimeException e) {
      log.warn("Purge failed: table={}, failure={}", TABLE, e.getClass().getSimpleName());
    }
    if (total > 0) {
      log.info("Purged expired rows: table={}, count={}", TABLE, total);
    }
    return total;
  }
}
