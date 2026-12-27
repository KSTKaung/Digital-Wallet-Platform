package com.portfolio.wallet.ledger.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.money.CurrencyMismatchException;
import com.portfolio.wallet.common.money.InvalidAmountException;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryCriteria;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryRepository;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryRow;
import com.portfolio.wallet.ledger.persistence.LedgerMonthTotalRow;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

/**
 * {@link LedgerHistoryService}: the customer account's entries for {@code GET /transactions}
 * (documentations/06 MVP-ADR-11 amendment; doc 07 D06).
 */
class LedgerHistoryServiceTest {

  private static final UUID WALLET = UUID.randomUUID();
  private static final UUID ACCOUNT = UUID.randomUUID();
  private static final Instant AT = Instant.parse("2026-11-14T03:00:00Z");

  private final LedgerHistoryRepository repository = mock(LedgerHistoryRepository.class);
  private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
  private final LedgerHistoryService service = new LedgerHistoryService(repository, transactions);

  {
    when(transactions.getTransaction(any())).thenAnswer(i -> new SimpleTransactionStatus());
  }

  private static LedgerHistoryRow row(String type, String side, String amount) {
    return new LedgerHistoryRow(
        "REF-" + type + side, type, side, new BigDecimal(amount), "THB", AT);
  }

  private void stored(long total, List<LedgerHistoryRow> rows) {
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.of(ACCOUNT));
    when(repository.countEntries(any())).thenReturn(total);
    when(repository.pageEntries(any(), anyInt(), anyLong())).thenReturn(rows);
  }

  @Test
  void eachEntryBecomesAnItemWithItsMovement() {
    stored(
        4,
        List.of(
            row("TRANSFER", "CREDIT", "40"),
            row("TRANSFER", "DEBIT", "100.5"),
            row("WITHDRAWAL", "DEBIT", "20.00"),
            row("DEPOSIT", "CREDIT", "1000.00")));

    LedgerHistoryPage page = service.customerHistory(WALLET, 0, 20);

    assertThat(page.items())
        .extracting(LedgerHistoryItem::movement)
        .containsExactly("TRANSFER_IN", "TRANSFER_OUT", "WITHDRAWAL", "DEPOSIT");
    LedgerHistoryItem first = page.items().getFirst();
    assertThat(first.reference()).isEqualTo("REF-TRANSFERCREDIT");
    assertThat(first.amount()).isEqualTo(new BigDecimal("40.00"));
    assertThat(first.currency()).isEqualTo("THB");
    assertThat(first.postedAt()).isEqualTo(AT);
    assertThat(page.items().get(1).amount()).isEqualTo(new BigDecimal("100.50"));
    assertThat(page.totalElements()).isEqualTo(4);
    assertThat(page.totalPages()).isEqualTo(1);
    assertThat(page.page()).isZero();
    assertThat(page.size()).isEqualTo(20);
  }

  @Test
  void theCountThePageAndTheAccountShareOneReadOnlyRepeatableReadSnapshot() {
    stored(0, List.of());

    service.customerHistory(WALLET, 0, 5);

    ArgumentCaptor<TransactionDefinition> definition =
        ArgumentCaptor.forClass(TransactionDefinition.class);
    verify(transactions).getTransaction(definition.capture());
    assertThat(definition.getValue().isReadOnly()).isTrue();
    assertThat(definition.getValue().getIsolationLevel())
        .isEqualTo(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    verify(transactions).commit(any());
  }

  @Test
  void theOffsetIsPageTimesSizeAndTotalPagesRoundsUp() {
    stored(201, List.of());

    LedgerHistoryPage page = service.customerHistory(WALLET, 3, 50);

    verify(repository).pageEntries(LedgerHistoryCriteria.all(ACCOUNT), 50, 150L);
    assertThat(page.totalPages()).isEqualTo(5);
    assertThat(page.items()).isEmpty();
  }

  /** A large page number does not overflow the offset. */
  @Test
  void theOffsetIsComputedInLong() {
    stored(0, List.of());

    service.customerHistory(WALLET, Integer.MAX_VALUE, 100);

    verify(repository)
        .pageEntries(LedgerHistoryCriteria.all(ACCOUNT), 100, (long) Integer.MAX_VALUE * 100);
  }

  @Test
  void aWalletWithoutAnAccountIsAnInternalError() {
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.customerHistory(WALLET, 0, 20))
        .isInstanceOf(IllegalStateException.class);
    verify(repository, never()).countEntries(any());
  }

  @Test
  void anEntryNoMvpPostingProducesIsNeverShown() {
    stored(1, List.of(row("DEPOSIT", "DEBIT", "1.00")));

    assertThatThrownBy(() -> service.customerHistory(WALLET, 0, 20))
        .isInstanceOf(IllegalStateException.class)
        .hasCauseInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void anUnknownTransactionTypeIsNeverShown() {
    stored(1, List.of(row("REVERSAL", "DEBIT", "1.00")));

    assertThatThrownBy(() -> service.customerHistory(WALLET, 0, 20))
        .isInstanceOf(IllegalStateException.class);
  }

  /** MVP-ADR-21: never rounded, THB only; V2 makes both unreachable. */
  @Test
  void amountsAreNeverRoundedAndOnlyThb() {
    assertThatThrownBy(() -> LedgerHistoryService.item(row("DEPOSIT", "CREDIT", "1.005")))
        .isInstanceOf(InvalidAmountException.class);
    assertThatThrownBy(
            () ->
                LedgerHistoryService.item(
                    new LedgerHistoryRow(
                        "R", "DEPOSIT", "CREDIT", new BigDecimal("1.00"), "USD", AT)))
        .isInstanceOf(CurrencyMismatchException.class);
  }

  @Test
  void pageAndSizeAreChecked() {
    assertThatIllegalArgumentException().isThrownBy(() -> service.customerHistory(WALLET, -1, 20));
    assertThatIllegalArgumentException().isThrownBy(() -> service.customerHistory(WALLET, 0, 0));
    verifyNoInteractions(repository, transactions);
  }

  private static final ZoneId BANGKOK = ZoneId.of("Asia/Bangkok");
  private static final Instant FROM = Instant.parse("2026-11-30T17:00:00Z");
  private static final Instant TO = Instant.parse("2026-12-27T17:00:00Z");

  /** doc 08 §4R P17-Q2: movement names become the posting kinds they come from. */
  @Test
  void theFilterBecomesTheCriteriaOfTheCountAndThePage() {
    stored(0, List.of());
    LedgerHistoryFilter filter =
        new LedgerHistoryFilter(Set.of("DEPOSIT", "TRANSFER_OUT", "TRANSFER_IN"), FROM, TO);

    service.customerHistory(WALLET, filter, 1, 10);

    LedgerHistoryCriteria expected =
        new LedgerHistoryCriteria(
            ACCOUNT, Set.of("DEPOSIT:CREDIT", "TRANSFER:DEBIT", "TRANSFER:CREDIT"), FROM, TO);
    verify(repository).countEntries(expected);
    verify(repository).pageEntries(expected, 10, 10L);
  }

  @Test
  void anUnknownMovementOrAnEmptyRangeIsRefusedBeforeAnyRead() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                service.customerHistory(
                    WALLET, new LedgerHistoryFilter(Set.of("REVERSAL"), null, null), 0, 20));
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                service.customerHistory(WALLET, new LedgerHistoryFilter(Set.of(), TO, TO), 0, 20));
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                service.customerHistory(
                    WALLET, new LedgerHistoryFilter(Set.of(), TO, FROM), 0, 20));
    verifyNoInteractions(repository, transactions);
  }

  private static LedgerMonthTotalRow total(int bucket, String type, String side, String sum) {
    return new LedgerMonthTotalRow(bucket, type, side, "THB", new BigDecimal(sum));
  }

  /** P17-Q5: every month present, oldest first; in = credits, out = debits; exact, scale 2. */
  @Test
  void monthlyTotalsCoverEveryMonthWithExactInAndOut() {
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.of(ACCOUNT));
    when(repository.monthTotals(any(), any()))
        .thenReturn(
            List.of(
                total(1, "DEPOSIT", "CREDIT", "1000.00"),
                total(1, "TRANSFER", "CREDIT", "0.10"),
                total(1, "TRANSFER", "DEBIT", "100.5"),
                total(5, "WITHDRAWAL", "DEBIT", "20.00"),
                total(5, "TRANSFER", "DEBIT", "0.01")));

    List<LedgerMonthTotals> months =
        service.customerMonthlyTotals(WALLET, BANGKOK, YearMonth.of(2026, 7), 6);

    verify(repository)
        .monthTotals(
            ACCOUNT,
            List.of(
                Instant.parse("2026-06-30T17:00:00Z"),
                Instant.parse("2026-07-31T17:00:00Z"),
                Instant.parse("2026-08-31T17:00:00Z"),
                Instant.parse("2026-09-30T17:00:00Z"),
                Instant.parse("2026-10-31T17:00:00Z"),
                Instant.parse("2026-11-30T17:00:00Z"),
                Instant.parse("2026-12-31T17:00:00Z")));
    assertThat(months)
        .extracting(LedgerMonthTotals::month)
        .containsExactly(
            YearMonth.of(2026, 7),
            YearMonth.of(2026, 8),
            YearMonth.of(2026, 9),
            YearMonth.of(2026, 10),
            YearMonth.of(2026, 11),
            YearMonth.of(2026, 12));
    assertThat(months.get(0).moneyIn()).isEqualTo(new BigDecimal("0.00"));
    assertThat(months.get(0).moneyOut()).isEqualTo(new BigDecimal("0.00"));
    assertThat(months.get(1).moneyIn()).isEqualTo(new BigDecimal("1000.10"));
    assertThat(months.get(1).moneyOut()).isEqualTo(new BigDecimal("100.50"));
    assertThat(months.get(5).moneyIn()).isEqualTo(new BigDecimal("0.00"));
    assertThat(months.get(5).moneyOut()).isEqualTo(new BigDecimal("20.01"));
  }

  @Test
  void monthlyTotalsFailClosedOnAnEntryNoMvpPostingProduces() {
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.of(ACCOUNT));
    when(repository.monthTotals(any(), any()))
        .thenReturn(List.of(total(0, "DEPOSIT", "DEBIT", "1.00")));

    assertThatThrownBy(
            () -> service.customerMonthlyTotals(WALLET, BANGKOK, YearMonth.of(2026, 12), 1))
        .isInstanceOf(IllegalStateException.class);
  }

  /** A bucket outside the requested months is refused, never dropped. */
  @ParameterizedTest
  @ValueSource(ints = {-1, 1})
  void monthlyTotalsFailClosedOnABucketOutsideTheMonths(int bucket) {
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.of(ACCOUNT));
    when(repository.monthTotals(any(), any()))
        .thenReturn(List.of(total(bucket, "DEPOSIT", "CREDIT", "1.00")));

    assertThatThrownBy(
            () -> service.customerMonthlyTotals(WALLET, BANGKOK, YearMonth.of(2026, 12), 1))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void monthlyTotalsNeedAnAccountAndAtLeastOneMonth() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> service.customerMonthlyTotals(WALLET, BANGKOK, YearMonth.of(2026, 1), 0));
    when(repository.findCustomerAccountId(WALLET)).thenReturn(Optional.empty());
    assertThatThrownBy(
            () -> service.customerMonthlyTotals(WALLET, BANGKOK, YearMonth.of(2026, 1), 1))
        .isInstanceOf(IllegalStateException.class);
    verify(repository, never()).monthTotals(any(), any());
  }
}
