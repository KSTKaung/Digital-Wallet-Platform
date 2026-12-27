package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The last run kept for the admin dashboard (documentations/06 MVP-ADR-30; doc 08 §4S P18-Q4). */
class LastReconciliationTest {

  private static final Instant NOW = Instant.parse("2026-12-27T05:00:00Z");

  private final LastReconciliation last = new LastReconciliation(Clock.fixed(NOW, ZoneOffset.UTC));

  @Test
  void emptyUntilTheFirstRunThenTheLatestOnly() {
    assertThat(last.last()).isEmpty();

    last.record(ReconciliationReport.failed());
    assertThat(last.last()).hasValueSatisfying(run -> assertThat(run.completed()).isFalse());

    last.record(new ReconciliationReport(true, List.of(), Map.of()));
    assertThat(last.last())
        .hasValueSatisfying(
            run -> {
              assertThat(run.completed()).isTrue();
              assertThat(run.finishedAt()).isEqualTo(NOW);
              assertThat(run.mismatchesByCheck()).isEmpty();
              assertThat(run.mismatches()).isZero();
            });
  }

  @Test
  void aRunSumsItsChecksAndKeepsACopy() {
    LastReconciliation.Run run =
        new LastReconciliation.Run(NOW, true, new java.util.HashMap<>(Map.of("1", 2L, "SUM", 1L)));

    assertThat(run.mismatches()).isEqualTo(3);
    assertThatThrownBy(() -> run.mismatchesByCheck().put("2", 1L))
        .isInstanceOf(UnsupportedOperationException.class);
  }
}
