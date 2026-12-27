package com.portfolio.wallet.transaction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNullPointerException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.ledger.application.LedgerHistoryItem;
import com.portfolio.wallet.ledger.application.LedgerHistoryPage;
import com.portfolio.wallet.ledger.application.LedgerHistoryService;
import com.portfolio.wallet.transfer.application.TransferQueryService;
import com.portfolio.wallet.wallet.application.MoneyMovementQueryService;
import com.portfolio.wallet.wallet.application.WalletQueryService;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * {@link TransactionHistoryService}: {@code GET /transactions} over the caller's own ledger account
 * (documentations/02 §1.5, §2.4; doc 06 MVP-ADR-11 amendment; doc 08 §4C.4 criterion 17).
 */
@ExtendWith(OutputCaptureExtension.class)
class TransactionHistoryServiceTest {

  private static final UUID CALLER = UUID.randomUUID();
  private static final UUID WALLET = UUID.randomUUID();
  private static final Instant AT = Instant.parse("2026-11-14T03:00:00Z");

  private final WalletQueryService wallets = mock(WalletQueryService.class);
  private final LedgerHistoryService ledger = mock(LedgerHistoryService.class);
  private final MoneyMovementQueryService movements = mock(MoneyMovementQueryService.class);
  private final TransferQueryService transfers = mock(TransferQueryService.class);
  private final TransactionHistoryService service =
      new TransactionHistoryService(wallets, ledger, movements, transfers);

  private static final UUID TRANSFER_ID = UUID.randomUUID();
  private static final UUID DEPOSIT_ID = UUID.randomUUID();
  private static final UUID WITHDRAWAL_ID = UUID.randomUUID();

  @Test
  void theCallersLedgerItemsBecomePostedHistoryItems() {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.of(WALLET));
    LedgerHistoryItem in =
        new LedgerHistoryItem("TRF-1", "TRANSFER_IN", new BigDecimal("40.00"), "THB", AT);
    LedgerHistoryItem deposit =
        new LedgerHistoryItem("DEP-1", "DEPOSIT", new BigDecimal("1000.00"), "THB", AT);
    when(ledger.customerHistory(WALLET, 1, 2))
        .thenReturn(new LedgerHistoryPage(List.of(in, deposit), 1, 2, 5, 3));
    when(transfers.visibleIds(CALLER, Set.of("TRF-1"))).thenReturn(Map.of("TRF-1", TRANSFER_ID));
    when(movements.depositIds(WALLET, Set.of("DEP-1"))).thenReturn(Map.of("DEP-1", DEPOSIT_ID));

    TransactionPage page = service.list(CALLER, 1, 2);

    assertThat(page.items())
        .containsExactly(
            new TransactionView(
                "TRF-1", "TRANSFER_IN", new BigDecimal("40.00"), "THB", AT, "POSTED", TRANSFER_ID),
            new TransactionView(
                "DEP-1", "DEPOSIT", new BigDecimal("1000.00"), "THB", AT, "POSTED", DEPOSIT_ID));
    // No withdrawal on the page, so no withdrawal lookup.
    verify(movements, never()).withdrawalIds(any(), any());
    assertThat(page.page()).isEqualTo(1);
    assertThat(page.size()).isEqualTo(2);
    assertThat(page.totalElements()).isEqualTo(5);
    assertThat(page.totalPages()).isEqualTo(3);
  }

  /** No wallet before KYC approval, so no ledger account: an empty page, no ledger read. */
  @Test
  void beforeKycApprovalTheHistoryIsEmpty() {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.empty());

    TransactionPage page = service.list(CALLER, 2, 10);

    assertThat(page.items()).isEmpty();
    assertThat(page.page()).isEqualTo(2);
    assertThat(page.size()).isEqualTo(10);
    assertThat(page.totalElements()).isZero();
    assertThat(page.totalPages()).isZero();
    verifyNoInteractions(ledger, movements, transfers);
  }

  /** Each kind is looked up once per page, with every reference of that kind (P15-Q2, P15-Q3). */
  @Test
  void eachKindIsLookedUpOncePerPage() {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.of(WALLET));
    List<LedgerHistoryItem> items =
        List.of(
            new LedgerHistoryItem("WDR-1", "WITHDRAWAL", new BigDecimal("5.00"), "THB", AT),
            new LedgerHistoryItem("TRF-1", "TRANSFER_OUT", new BigDecimal("6.00"), "THB", AT),
            new LedgerHistoryItem("TRF-2", "TRANSFER_IN", new BigDecimal("7.00"), "THB", AT),
            new LedgerHistoryItem("WDR-2", "WITHDRAWAL", new BigDecimal("8.00"), "THB", AT));
    when(ledger.customerHistory(WALLET, 0, 20))
        .thenReturn(new LedgerHistoryPage(items, 0, 20, 4, 1));
    UUID second = UUID.randomUUID();
    when(movements.withdrawalIds(WALLET, Set.of("WDR-1", "WDR-2")))
        .thenReturn(Map.of("WDR-1", WITHDRAWAL_ID, "WDR-2", second));
    when(transfers.visibleIds(CALLER, Set.of("TRF-1", "TRF-2")))
        .thenReturn(Map.of("TRF-1", TRANSFER_ID, "TRF-2", DEPOSIT_ID));

    assertThat(service.list(CALLER, 0, 20).items())
        .extracting(TransactionView::movementId)
        .containsExactly(WITHDRAWAL_ID, TRANSFER_ID, DEPOSIT_ID, second);
    verify(movements, never()).depositIds(any(), any());
  }

  /** A record not found gives a null id and a WARN naming the reference only (P15-Q5). */
  @Test
  void aMissingRecordGivesANullIdAndAWarning(CapturedOutput output) {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.of(WALLET));
    when(ledger.customerHistory(WALLET, 0, 20))
        .thenReturn(
            new LedgerHistoryPage(
                List.of(
                    new LedgerHistoryItem("DEP-9", "DEPOSIT", new BigDecimal("1.00"), "THB", AT)),
                0,
                20,
                1,
                1));
    when(movements.depositIds(WALLET, Set.of("DEP-9"))).thenReturn(Map.of());

    assertThat(service.list(CALLER, 0, 20).items())
        .singleElement()
        .satisfies(
            item -> {
              assertThat(item.reference()).isEqualTo("DEP-9");
              assertThat(item.movementId()).isNull();
            });
    assertThat(output)
        .contains("TRANSACTION_RECORD_MISSING: no DEPOSIT record for ledger reference DEP-9");
  }

  /** An empty page asks no module for ids. */
  @Test
  void anEmptyPageLooksNothingUp() {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.of(WALLET));
    when(ledger.customerHistory(WALLET, 3, 20))
        .thenReturn(new LedgerHistoryPage(List.of(), 3, 20, 2, 1));

    assertThat(service.list(CALLER, 3, 20).items()).isEmpty();
    verifyNoInteractions(movements, transfers);
  }

  @ParameterizedTest
  @CsvSource({"-1, 20, page", "0, 0, size", "0, 101, size", "0, -5, size"})
  void pageAndSizeOutOfRangeAreValidationErrors(int page, int size, String field) {
    assertThatThrownBy(() -> service.list(CALLER, page, size))
        .isInstanceOf(ApiException.class)
        .hasMessageStartingWith(field + ":")
        .extracting(e -> ((ApiException) e).errorCode())
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
    verifyNoInteractions(wallets, ledger, movements, transfers);
  }

  @Test
  void theBoundsOneAndOneHundredAreAccepted() {
    when(wallets.findWalletId(CALLER)).thenReturn(Optional.of(WALLET));
    when(ledger.customerHistory(eq(WALLET), anyInt(), anyInt()))
        .thenAnswer(
            i -> new LedgerHistoryPage(List.of(), i.getArgument(1), i.getArgument(2), 0, 0));

    assertThat(service.list(CALLER, 0, 1).size()).isEqualTo(1);
    assertThat(service.list(CALLER, 0, 100).size()).isEqualTo(100);
    verify(ledger).customerHistory(WALLET, 0, 100);
  }

  @Test
  void theCallerIsRequired() {
    assertThatNullPointerException().isThrownBy(() -> service.list(null, 0, 20));
    verify(wallets, never()).findWalletId(any());
  }
}
