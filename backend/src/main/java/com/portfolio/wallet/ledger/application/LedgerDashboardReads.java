package com.portfolio.wallet.ledger.application;

import com.portfolio.wallet.common.money.Money;
import com.portfolio.wallet.ledger.domain.TransactionType;
import com.portfolio.wallet.ledger.persistence.LedgerDashboardRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collections;
import java.util.Currency;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the admin dashboard reads from the ledger (documentations/06 MVP-ADR-30): completed
 * movements per type in a time range, counted and summed exactly (MVP-ADR-21). Joins the caller's
 * transaction ({@link Propagation#MANDATORY}).
 */
@Service
public class LedgerDashboardReads {

  private final LedgerDashboardRepository repository;

  public LedgerDashboardReads(LedgerDashboardRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** The posted transactions of one type: how many, and their exact THB total. */
  public record Activity(long count, BigDecimal amount) {

    public Activity {
      Objects.requireNonNull(amount, "amount");
      if (count < 0) {
        throw new IllegalArgumentException("count must not be negative");
      }
    }
  }

  /**
   * Every MVP type ({@code DEPOSIT}, {@code WITHDRAWAL}, {@code TRANSFER}) posted in {@code [from,
   * to)}, zero and {@code 0.00} for a type with none.
   *
   * @throws IllegalArgumentException if {@code from} is not before {@code to}
   * @throws IllegalStateException for a type or currency the MVP never posts (fail closed)
   */
  @Transactional(propagation = Propagation.MANDATORY, readOnly = true)
  public Map<String, Activity> activity(Instant from, Instant to) {
    Objects.requireNonNull(from, "from");
    Objects.requireNonNull(to, "to");
    if (!from.isBefore(to)) {
      throw new IllegalArgumentException("from must be before to");
    }
    Map<TransactionType, Activity> byType = new EnumMap<>(TransactionType.class);
    for (TransactionType type : TransactionType.values()) {
      byType.put(type, new Activity(0, Money.zero(Money.THB).amount()));
    }
    for (LedgerDashboardRepository.ActivityRow row : repository.activity(from, to)) {
      TransactionType type;
      try {
        type = TransactionType.valueOf(row.transactionType());
      } catch (IllegalArgumentException e) {
        throw new IllegalStateException("ledger transaction type the MVP never posts", e);
      }
      if (!Money.THB.equals(Currency.getInstance(row.currency()))) {
        throw new IllegalStateException("ledger currency the MVP never posts");
      }
      Money amount = Money.of(row.amount(), Money.THB);
      byType.put(type, new Activity(row.count(), amount.amount()));
    }
    Map<String, Activity> result = new LinkedHashMap<>();
    byType.forEach((type, activity) -> result.put(type.name(), activity));
    return Collections.unmodifiableMap(result);
  }
}
