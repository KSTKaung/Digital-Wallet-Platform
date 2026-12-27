package com.portfolio.wallet.wallet.application;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.wallet.persistence.MoneyMovementDetailRow;
import com.portfolio.wallet.wallet.persistence.MoneyMovementRepository;
import com.portfolio.wallet.wallet.persistence.MoneyMovementRepository.Table;
import java.math.RoundingMode;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads of the customer's own deposits and withdrawals (doc 08 §4P; doc 06 MVP-ADR-11 amendment of
 * 2026-12-27).
 *
 * <ul>
 *   <li>The detail is found by id <b>and</b> the caller's customer id, so another customer's
 *       movement, an unknown id, the other movement type's id and a caller without a wallet all
 *       give the same {@code 404 NOT_FOUND} (P15-Q6; MVP-ADR-19 "no existence disclosure").
 *   <li>A frozen wallet's movements stay readable: freezing refuses movements, not reads.
 *   <li>The history ({@code transaction} module) finds the ids of the records behind its items
 *       here, by reference, over the caller's own wallet (P15-Q2, P15-Q3).
 * </ul>
 *
 * <p>Read-only; no lock is taken and nothing is audited, like the other customer reads.
 */
@Service
public class MoneyMovementQueryService {

  private final MoneyMovementRepository movements;

  public MoneyMovementQueryService(MoneyMovementRepository movements) {
    this.movements = Objects.requireNonNull(movements, "movements");
  }

  /**
   * @throws ApiException the identical {@code NOT_FOUND} unless the deposit is the caller's
   */
  @Transactional(readOnly = true)
  public MoneyMovementDetailView deposit(UUID customerId, UUID depositId) {
    return detail(Table.DEPOSITS, customerId, depositId);
  }

  /**
   * @throws ApiException the identical {@code NOT_FOUND} unless the withdrawal is the caller's
   */
  @Transactional(readOnly = true)
  public MoneyMovementDetailView withdrawal(UUID customerId, UUID withdrawalId) {
    return detail(Table.WITHDRAWALS, customerId, withdrawalId);
  }

  /** The ids of the wallet's deposits with these references, keyed by reference. */
  @Transactional(readOnly = true)
  public Map<String, UUID> depositIds(UUID walletId, Collection<String> references) {
    return ids(Table.DEPOSITS, walletId, references);
  }

  /** The ids of the wallet's withdrawals with these references, keyed by reference. */
  @Transactional(readOnly = true)
  public Map<String, UUID> withdrawalIds(UUID walletId, Collection<String> references) {
    return ids(Table.WITHDRAWALS, walletId, references);
  }

  private MoneyMovementDetailView detail(Table table, UUID customerId, UUID id) {
    Objects.requireNonNull(customerId, "customerId");
    Objects.requireNonNull(id, "id");
    return movements
        .findDetail(table, customerId, id)
        .map(MoneyMovementQueryService::view)
        .orElseThrow(ApiException::notFound);
  }

  private Map<String, UUID> ids(Table table, UUID walletId, Collection<String> references) {
    Objects.requireNonNull(walletId, "walletId");
    Objects.requireNonNull(references, "references");
    return Map.copyOf(movements.findIdsByReference(table, walletId, references));
  }

  private static MoneyMovementDetailView view(MoneyMovementDetailRow row) {
    return new MoneyMovementDetailView(
        row.id(),
        row.walletNumber(),
        row.amount().setScale(2, RoundingMode.UNNECESSARY),
        row.currency(),
        row.status(),
        row.reference(),
        row.ledgerStatus(),
        row.note(),
        row.createdAt());
  }
}
