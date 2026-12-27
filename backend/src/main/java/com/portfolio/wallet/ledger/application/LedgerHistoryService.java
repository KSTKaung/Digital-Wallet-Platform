package com.portfolio.wallet.ledger.application;

import com.portfolio.wallet.common.money.Money;
import com.portfolio.wallet.ledger.domain.AccountMovement;
import com.portfolio.wallet.ledger.domain.EntryType;
import com.portfolio.wallet.ledger.domain.TransactionType;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryCriteria;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryRepository;
import com.portfolio.wallet.ledger.persistence.LedgerHistoryRow;
import com.portfolio.wallet.ledger.persistence.LedgerMonthTotalRow;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Pages over a wallet's customer account: the source of {@code GET /transactions}
 * (documentations/06 MVP-ADR-11 amendment; doc 07 D06; doc 08 §4C.3 "paging of a customer account's
 * transactions").
 *
 * <p>Every entry is a completed movement: entries exist only in committed postings, and held,
 * rejected, cancelled, expired and blocked transfers post nothing (MVP-ADR-24 "History"). Each
 * entry of the account is one item; the MVP postings put at most one entry per transaction on a
 * customer account (a transfer to oneself is refused).
 *
 * <p>Read-only; no lock is taken. The account id, the count and the page are read in one read-only
 * {@code REPEATABLE READ} transaction, so {@code totalElements} matches the items (as {@code GET
 * /transfers}).
 *
 * <p><b>Filters and monthly totals (owner, 2026-12-27; doc 08 §4R P17-Q2…Q5):</b> a page may keep
 * only some movements and a {@code [from, to)} range of posting instants; the totals sum the
 * entries per calendar month of the zone the caller gives. Both map every entry through {@link
 * AccountMovement#of}, so an entry no MVP posting produces still fails the read instead of being
 * counted or hidden. A movement filter selects only the MVP pairs, so such an entry fails the
 * unfiltered reads, as before.
 */
@Service
public class LedgerHistoryService {

  private final LedgerHistoryRepository history;
  private final TransactionTemplate snapshot;

  public LedgerHistoryService(
      LedgerHistoryRepository history, PlatformTransactionManager transactionManager) {
    this.history = Objects.requireNonNull(history, "history");
    this.snapshot = new TransactionTemplate(transactionManager);
    this.snapshot.setReadOnly(true);
    this.snapshot.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
  }

  /**
   * The wallet's customer-account entries, newest first, then by entry id.
   *
   * @param walletId the wallet whose account is read; the caller has established that it is the
   *     customer's own
   * @param page from 0
   * @param size at least 1; the caller enforces the API's upper bound
   * @throws IllegalArgumentException for a negative page or a size below 1
   * @throws IllegalStateException if the wallet has no customer account (they are created together,
   *     MVP-ADR-10), or an entry is not one of the MVP postings
   */
  public LedgerHistoryPage customerHistory(UUID walletId, int page, int size) {
    return customerHistory(walletId, LedgerHistoryFilter.NONE, page, size);
  }

  /**
   * The wallet's customer-account entries that the filter keeps, newest first, then by entry id;
   * {@code totalElements} counts the kept entries.
   *
   * @throws IllegalArgumentException also for an unknown movement name, or a range whose {@code
   *     from} is not before its {@code to}
   */
  public LedgerHistoryPage customerHistory(
      UUID walletId, LedgerHistoryFilter filter, int page, int size) {
    Objects.requireNonNull(walletId, "walletId");
    Objects.requireNonNull(filter, "filter");
    Set<String> kinds = kinds(filter.movements());
    requireRange(filter.from(), filter.to());
    if (page < 0) {
      throw new IllegalArgumentException("page must be at least 0");
    }
    if (size < 1) {
      throw new IllegalArgumentException("size must be at least 1");
    }
    Snapshot read =
        Objects.requireNonNull(
            snapshot.execute(
                status -> {
                  UUID account =
                      history
                          .findCustomerAccountId(walletId)
                          .orElseThrow(
                              () -> new IllegalStateException("wallet without a ledger account"));
                  LedgerHistoryCriteria criteria =
                      new LedgerHistoryCriteria(account, kinds, filter.from(), filter.to());
                  return new Snapshot(
                      history.countEntries(criteria),
                      history.pageEntries(criteria, size, (long) page * size));
                }));
    long total = read.total();
    long totalPages = (total + size - 1) / size;
    List<LedgerHistoryItem> items = read.rows().stream().map(LedgerHistoryService::item).toList();
    return new LedgerHistoryPage(items, page, size, total, totalPages);
  }

  /**
   * Money in and money out of the wallet's customer account per calendar month of {@code zone}, for
   * {@code months} consecutive months starting with {@code first}, oldest first; a month without
   * entries is {@code 0.00} and {@code 0.00}.
   *
   * @throws IllegalArgumentException for fewer than one month
   * @throws IllegalStateException if the wallet has no customer account, or an entry is not one of
   *     the MVP postings
   */
  public List<LedgerMonthTotals> customerMonthlyTotals(
      UUID walletId, ZoneId zone, YearMonth first, int months) {
    Objects.requireNonNull(walletId, "walletId");
    Objects.requireNonNull(zone, "zone");
    Objects.requireNonNull(first, "first");
    if (months < 1) {
      throw new IllegalArgumentException("months must be at least 1");
    }
    List<Instant> bounds = new ArrayList<>(months + 1);
    for (int i = 0; i <= months; i++) {
      bounds.add(first.plusMonths(i).atDay(1).atStartOfDay(zone).toInstant());
    }
    List<LedgerMonthTotalRow> rows =
        Objects.requireNonNull(
            snapshot.execute(
                status -> {
                  UUID account =
                      history
                          .findCustomerAccountId(walletId)
                          .orElseThrow(
                              () -> new IllegalStateException("wallet without a ledger account"));
                  return history.monthTotals(account, bounds);
                }));
    Money[][] sums = new Money[months][];
    for (LedgerMonthTotalRow row : rows) {
      AccountMovement movement = movement(row.transactionType(), row.entryType());
      if (row.bucket() < 0 || row.bucket() >= months) {
        throw new IllegalStateException("monthly total outside the requested months");
      }
      Money amount = Money.of(row.total(), Currency.getInstance(row.currency()));
      if (sums[row.bucket()] == null) {
        sums[row.bucket()] = new Money[] {zero(), zero()};
      }
      Money[] inOut = sums[row.bucket()];
      int side = movement.isMoneyIn() ? 0 : 1;
      inOut[side] = inOut[side].plus(amount);
    }
    List<LedgerMonthTotals> result = new ArrayList<>(months);
    for (int i = 0; i < months; i++) {
      YearMonth month = first.plusMonths(i);
      Money[] inOut = sums[i] == null ? new Money[] {zero(), zero()} : sums[i];
      result.add(new LedgerMonthTotals(month, inOut[0].amount(), inOut[1].amount()));
    }
    return List.copyOf(result);
  }

  private static Money zero() {
    return Money.zero(Money.THB);
  }

  /** The {@code transaction_type:entry_type} pairs of the movement names. */
  private static Set<String> kinds(Set<String> movements) {
    Set<String> kinds = new LinkedHashSet<>();
    for (String name : movements) {
      AccountMovement movement = AccountMovement.valueOf(Objects.requireNonNull(name, "movement"));
      kinds.add(movement.transactionType().name() + ":" + movement.entryType().name());
    }
    return kinds;
  }

  private static void requireRange(Instant from, Instant to) {
    if (from != null && to != null && !from.isBefore(to)) {
      throw new IllegalArgumentException("from must be before to");
    }
  }

  private static AccountMovement movement(String transactionType, String entryType) {
    try {
      return AccountMovement.of(
          TransactionType.valueOf(transactionType), EntryType.valueOf(entryType));
    } catch (IllegalArgumentException e) {
      // V2's checks and the posting templates make this unreachable; never count such an entry.
      throw new IllegalStateException("ledger entry is not an MVP posting", e);
    }
  }

  static LedgerHistoryItem item(LedgerHistoryRow row) {
    // Never show an entry that is not an MVP posting.
    AccountMovement movement = movement(row.transactionType(), row.entryType());
    // Money.of: scale 2 and THB, without rounding (MVP-ADR-21).
    Money amount = Money.of(row.amount(), Currency.getInstance(row.currency()));
    return new LedgerHistoryItem(
        row.reference(),
        movement.name(),
        amount.amount(),
        amount.currency().getCurrencyCode(),
        row.createdAt());
  }

  /**
   * The count and the page of one snapshot; a class, not a record, so no public accessor returns a
   * persistence type (ArchUnit {@code applicationApisHidePersistence}).
   */
  private static final class Snapshot {

    private final long total;
    private final List<LedgerHistoryRow> rows;

    Snapshot(long total, List<LedgerHistoryRow> rows) {
      this.total = total;
      this.rows = rows;
    }

    long total() {
      return total;
    }

    List<LedgerHistoryRow> rows() {
      return rows;
    }
  }
}
