package com.portfolio.wallet.ledger.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Pins the history page's order (documentations/06 MVP-ADR-11 amendment: newest first, with a
 * deterministic tie-break). The backward scan of V2's {@code ix_ledger_entries_account_created}
 * already yields {@code id DESC} within a tie, so the end-to-end test alone cannot show that the
 * clause is there; {@code transfer.web.TransactionHistoryIT} also checks the order with index scans
 * disabled.
 */
class LedgerHistoryRepositoryTest {

  private final JdbcClient jdbc = mock(JdbcClient.class, RETURNS_DEEP_STUBS);
  private final LedgerHistoryRepository repository = new LedgerHistoryRepository(jdbc);

  @Test
  void thePageIsNewestFirstWithTheEntryIdAsTieBreakOnTheCallersAccountOnly() {
    repository.pageEntries(LedgerHistoryCriteria.all(UUID.randomUUID()), 20, 40);

    ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
    verify(jdbc).sql(sql.capture());
    String query = sql.getValue().replaceAll("\\s+", " ");
    assertThat(query)
        .contains("WHERE e.account_id = :account")
        .contains("ORDER BY e.created_at DESC, e.id DESC")
        .contains("LIMIT :limit OFFSET :offset")
        .doesNotContain("FOR UPDATE")
        .doesNotContain("FOR SHARE");
  }

  @Test
  void theCountIsOfTheSameAccountsEntries() {
    // The deep stub cannot produce a count; only the statement is of interest.
    catchThrowable(() -> repository.countEntries(LedgerHistoryCriteria.all(UUID.randomUUID())));

    ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
    verify(jdbc).sql(sql.capture());
    assertThat(sql.getValue())
        .isEqualTo("SELECT count(*) FROM ledger.ledger_entries e WHERE e.account_id = :account");
  }

  private String lastSql() {
    ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
    verify(jdbc).sql(sql.capture());
    return sql.getValue().replaceAll("\\s+", " ");
  }

  /** doc 08 §4R: the kinds and the half-open range are bound parameters, never SQL text. */
  @Test
  void filtersAddBoundConditionsAndTheCountJoinsOnlyForKinds() {
    LedgerHistoryCriteria criteria =
        new LedgerHistoryCriteria(
            UUID.randomUUID(),
            Set.of("DEPOSIT:CREDIT"),
            Instant.parse("2026-11-30T17:00:00Z"),
            Instant.parse("2026-12-27T17:00:00Z"));
    catchThrowable(() -> repository.countEntries(criteria));

    assertThat(lastSql())
        .isEqualTo(
            "SELECT count(*) FROM ledger.ledger_entries e JOIN ledger.financial_transactions t ON"
                + " t.id = e.transaction_id WHERE e.account_id = :account AND t.transaction_type"
                + " || ':' || e.entry_type IN (:kinds) AND e.created_at >= :from AND e.created_at"
                + " < :to");
  }

  @Test
  void aRangeAloneNeedsNoJoinInTheCount() {
    catchThrowable(
        () ->
            repository.countEntries(
                new LedgerHistoryCriteria(
                    UUID.randomUUID(), Set.of(), null, Instant.parse("2026-12-27T17:00:00Z"))));

    assertThat(lastSql())
        .isEqualTo(
            "SELECT count(*) FROM ledger.ledger_entries e WHERE e.account_id = :account AND"
                + " e.created_at < :to");
  }

  @Test
  void theFilteredPageKeepsTheOrderAndTheConditions() {
    repository.pageEntries(
        new LedgerHistoryCriteria(
            UUID.randomUUID(), Set.of(), Instant.parse("2026-11-30T17:00:00Z"), null),
        20,
        0);

    assertThat(lastSql())
        .contains("WHERE e.account_id = :account AND e.created_at >= :from ORDER BY")
        .contains("ORDER BY e.created_at DESC, e.id DESC LIMIT :limit OFFSET :offset");
  }

  /**
   * P17-Q5: grouped per bucket of the caller's bounds, type, side and currency, over [first, last);
   * no zone reaches PostgreSQL.
   */
  @Test
  void monthTotalsGroupByTheCallersBucketsTypeSideAndCurrency() {
    repository.monthTotals(
        UUID.randomUUID(),
        List.of(
            Instant.parse("2026-10-31T17:00:00Z"),
            Instant.parse("2026-11-30T17:00:00Z"),
            Instant.parse("2026-12-31T17:00:00Z")));

    assertThat(lastSql())
        .contains(
            "SELECT CASE WHEN e.created_at < :b1 THEN 0 WHEN e.created_at < :b2 THEN 1 END AS"
                + " bucket")
        .contains("sum(e.amount) AS total")
        .contains("WHERE e.account_id = :account AND e.created_at >= :b0 AND e.created_at < :b2")
        .contains("GROUP BY 1, 2, 3, 4")
        .doesNotContain("TIME ZONE")
        .doesNotContain("FOR UPDATE");
  }

  @Test
  void monthTotalsNeedAscendingBounds() {
    Instant at = Instant.parse("2026-11-30T17:00:00Z");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> repository.monthTotals(UUID.randomUUID(), List.of(at)));
    assertThatIllegalArgumentException()
        .isThrownBy(() -> repository.monthTotals(UUID.randomUUID(), List.of(at, at)));
  }
}
