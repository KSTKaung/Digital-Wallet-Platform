package com.portfolio.wallet.wallet.application;

import com.portfolio.wallet.wallet.domain.WalletNumber;
import com.portfolio.wallet.wallet.persistence.WalletRepository;
import com.portfolio.wallet.wallet.persistence.WalletRow;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Read-only wallet lookups for the staff customer search and status read (documentations/06
 * MVP-ADR-29; doc 08 §4L.3 step 3). Unlike the customers' recipient lookup (MVP-ADR-20), a wallet
 * in <b>any</b> status is found, because staff look for frozen wallets to unfreeze them; and it is
 * neither limited nor audited here: the caller does both. The wallet number is matched exactly,
 * with the same two validation steps as the lookup (X2). Nothing is logged.
 */
@Service
public class WalletDirectory {

  private final WalletRepository wallets;

  public WalletDirectory(WalletRepository wallets) {
    this.wallets = Objects.requireNonNull(wallets, "wallets");
  }

  /**
   * The first validation step (X2): exactly 11 ASCII digits; says nothing about the check digit.
   */
  public static boolean hasValidNumberFormat(String walletNumber) {
    return WalletNumber.hasValidFormat(walletNumber);
  }

  /**
   * The wallet with exactly this number, in any status. A wrong check digit (the second validation
   * step, X2) cannot be a wallet: empty, without a query.
   *
   * @param walletNumber a number that passed {@link #hasValidNumberFormat}
   * @throws IllegalArgumentException if it did not
   */
  public Optional<WalletSummaryView> findByNumber(String walletNumber) {
    if (!hasValidNumberFormat(walletNumber)) {
      throw new IllegalArgumentException("check the wallet number format first");
    }
    if (!WalletNumber.hasValidCheckDigit(walletNumber)) {
      return Optional.empty();
    }
    return wallets.findByWalletNumber(walletNumber).map(WalletDirectory::view);
  }

  /** The customer's wallet in any status; empty before KYC approval (MVP-ADR-10). */
  public Optional<WalletSummaryView> findByCustomer(UUID customerId) {
    Objects.requireNonNull(customerId, "customerId");
    return wallets.findByCustomer(customerId).map(WalletDirectory::view);
  }

  private static WalletSummaryView view(WalletRow row) {
    return new WalletSummaryView(
        row.customerId(),
        WalletLookupService.masked(row.walletNumber()),
        row.status(),
        row.tier(),
        row.createdAt());
  }
}
