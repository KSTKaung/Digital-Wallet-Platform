package com.portfolio.wallet.transaction.application;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.ledger.application.LedgerHistoryItem;
import com.portfolio.wallet.ledger.application.LedgerHistoryPage;
import com.portfolio.wallet.ledger.application.LedgerHistoryService;
import com.portfolio.wallet.transfer.application.TransferQueryService;
import com.portfolio.wallet.wallet.application.MoneyMovementQueryService;
import com.portfolio.wallet.wallet.application.WalletQueryService;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * The customer's history, {@code GET /transactions} (documentations/02 §1.5, §2.4 "MVP history";
 * doc 06 MVP-ADR-11 amendment; doc 07 D06; doc 08 §4C.2 Q14, §4C.4 criterion 17).
 *
 * <p>Read from the ledger through {@link LedgerHistoryService}, over the caller's own customer
 * account: the caller is the JWT subject, its wallet is resolved by the wallet module, and no
 * request parameter can name another account, so another customer's entries cannot be reached.
 * Completed movements only: held, rejected, cancelled, expired and blocked transfers post nothing
 * and are listed by {@code GET /transfers} (MVP-ADR-24 "History").
 *
 * <p><b>Decided by the owner (2026-11-14, PR 5b step 11):</b>
 *
 * <ul>
 *   <li>before KYC approval the caller has no wallet and therefore no ledger account; the history
 *       is then {@code 200} with an empty page, as {@code GET /transfers} answers;
 *   <li>a frozen wallet's history is served unchanged: freezing refuses movements, not reads;
 *   <li>{@code postedAt} is the posting transaction's start time (the entry's database {@code
 *       now()}), a few milliseconds before its commit;
 *   <li>items carry no {@code limit_date};
 *   <li>an entry that no MVP posting produces makes the request fail with {@code 500} rather than
 *       be shown ({@link LedgerHistoryService}).
 * </ul>
 *
 * <p><b>Movement ids (owner, 2026-12-27; doc 08 §4P P15-Q2, P15-Q3, P15-Q5):</b> each item carries
 * the id of the deposit, withdrawal or transfer behind it, found by reference with one query per
 * kind and page: deposits and withdrawals on the caller's wallet through the wallet module,
 * transfers the caller may see through the transfer module. The ledger keeps only the reference. A
 * record committed with its posting is always found; one that is not (integrity drift, which
 * reconciliation reports) gives a null id and a WARN log naming the reference only, and the history
 * is still served.
 *
 * <p>Read-only; no lock is taken, and no D14 timeouts, like the other customer reads. End-to-end
 * tests: {@code transfer.web.TransactionHistoryIT}.
 */
@Service
public class TransactionHistoryService {

  /** doc 02 §1.5: size 1–100. */
  public static final int MAX_PAGE_SIZE = 100;

  /** Every item is a committed posting (MVP-ADR-03). */
  static final String POSTED = "POSTED";

  // The ledger's movement names (LedgerHistoryItem.movement).
  private static final String DEPOSIT = "DEPOSIT";
  private static final String WITHDRAWAL = "WITHDRAWAL";
  private static final String TRANSFER_IN = "TRANSFER_IN";
  private static final String TRANSFER_OUT = "TRANSFER_OUT";

  static final String INVALID_PAGE = "page: must be at least 0";
  static final String INVALID_SIZE = "size: must be between 1 and 100";

  private static final Logger log = LoggerFactory.getLogger(TransactionHistoryService.class);

  private final WalletQueryService wallets;
  private final LedgerHistoryService ledger;
  private final MoneyMovementQueryService movements;
  private final TransferQueryService transfers;

  public TransactionHistoryService(
      WalletQueryService wallets,
      LedgerHistoryService ledger,
      MoneyMovementQueryService movements,
      TransferQueryService transfers) {
    this.wallets = Objects.requireNonNull(wallets, "wallets");
    this.ledger = Objects.requireNonNull(ledger, "ledger");
    this.movements = Objects.requireNonNull(movements, "movements");
    this.transfers = Objects.requireNonNull(transfers, "transfers");
  }

  /**
   * The caller's completed movements, newest first.
   *
   * @param page from 0
   * @param size 1–100
   * @throws ApiException {@code VALIDATION_ERROR} for a page or size out of range
   */
  public TransactionPage list(UUID caller, int page, int size) {
    Objects.requireNonNull(caller, "caller");
    if (page < 0) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, INVALID_PAGE);
    }
    if (size < 1 || size > MAX_PAGE_SIZE) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, INVALID_SIZE);
    }
    Optional<UUID> wallet = wallets.findWalletId(caller);
    if (wallet.isEmpty()) {
      return new TransactionPage(List.of(), page, size, 0, 0);
    }
    LedgerHistoryPage read = ledger.customerHistory(wallet.get(), page, size);
    Map<String, UUID> ids = movementIds(caller, wallet.get(), read.items());
    return new TransactionPage(
        read.items().stream().map(item -> view(item, ids)).toList(),
        read.page(),
        read.size(),
        read.totalElements(),
        read.totalPages());
  }

  /** The record id behind each item's reference; one query per kind present on the page. */
  private Map<String, UUID> movementIds(UUID caller, UUID walletId, List<LedgerHistoryItem> items) {
    Set<String> deposits = references(items, DEPOSIT);
    Set<String> withdrawals = references(items, WITHDRAWAL);
    Set<String> transferRefs = references(items, TRANSFER_IN, TRANSFER_OUT);
    Map<String, UUID> ids = new HashMap<>();
    if (!deposits.isEmpty()) {
      ids.putAll(movements.depositIds(walletId, deposits));
    }
    if (!withdrawals.isEmpty()) {
      ids.putAll(movements.withdrawalIds(walletId, withdrawals));
    }
    if (!transferRefs.isEmpty()) {
      ids.putAll(transfers.visibleIds(caller, transferRefs));
    }
    return ids;
  }

  private static Set<String> references(List<LedgerHistoryItem> items, String... movements) {
    Set<String> kinds = Set.of(movements);
    return items.stream()
        .filter(item -> kinds.contains(item.movement()))
        .map(LedgerHistoryItem::reference)
        .collect(Collectors.toSet());
  }

  private static TransactionView view(LedgerHistoryItem item, Map<String, UUID> ids) {
    UUID movementId = ids.get(item.reference());
    if (movementId == null) {
      log.warn(
          "TRANSACTION_RECORD_MISSING: no {} record for ledger reference {}",
          item.movement(),
          item.reference());
    }
    return new TransactionView(
        item.reference(),
        item.movement(),
        item.amount(),
        item.currency(),
        item.postedAt(),
        POSTED,
        movementId);
  }
}
