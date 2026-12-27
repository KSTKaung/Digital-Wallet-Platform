package com.portfolio.wallet.admin.application;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.stereotype.Component;

/**
 * The outcome of this instance's last reconciliation run, kept in memory only (documentations/06
 * MVP-ADR-30; doc 08 §4S P18-Q4): empty until the first run after start, and lost on a restart.
 * Each instance keeps its own, as each runs its own reconciliation (MVP-ADR-06: one instance in the
 * MVP). Counts per check only, never identifiers.
 */
@Component
public class LastReconciliation {

  /**
   * One run.
   *
   * @param finishedAt when the run ended, by the application clock
   * @param completed whether every read and comparison finished; {@code false} after a failure
   * @param mismatchesByCheck mismatches per check ({@code 1}–{@code 5}, {@code SUM}); empty for a
   *     clean or a failed run
   */
  public record Run(Instant finishedAt, boolean completed, Map<String, Long> mismatchesByCheck) {

    public Run {
      Objects.requireNonNull(finishedAt, "finishedAt");
      mismatchesByCheck =
          Map.copyOf(Objects.requireNonNull(mismatchesByCheck, "mismatchesByCheck"));
    }

    public long mismatches() {
      return mismatchesByCheck.values().stream().mapToLong(Long::longValue).sum();
    }
  }

  private final Clock clock;
  private final AtomicReference<Run> last = new AtomicReference<>();

  public LastReconciliation(Clock clock) {
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** Records a run that just ended. */
  void record(ReconciliationReport report) {
    last.set(new Run(clock.instant(), report.completed(), report.countsByCheck()));
  }

  /** The last run, if one ended since this instance started. */
  public Optional<Run> last() {
    return Optional.ofNullable(last.get());
  }
}
