package com.portfolio.wallet.wallet.application;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.time.BusinessTimeProperties;
import com.portfolio.wallet.wallet.domain.BusinessDay;
import com.portfolio.wallet.wallet.domain.LimitPolicy;
import com.portfolio.wallet.wallet.domain.Operation;
import com.portfolio.wallet.wallet.domain.OperationLimits;
import com.portfolio.wallet.wallet.domain.Tier;
import com.portfolio.wallet.wallet.domain.Wallet;
import com.portfolio.wallet.wallet.persistence.DailyLimitUsageRepository;
import com.portfolio.wallet.wallet.persistence.DailyLimitUsageRow;
import com.portfolio.wallet.wallet.persistence.WalletRepository;
import com.portfolio.wallet.wallet.persistence.WalletRow;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The customer's own wallet reads (documentations/02 §2.3). The customer id is always the JWT
 * subject, so there is no other customer's wallet to ask for. A wallet exists only after KYC
 * approval; before it every read is {@code 404 WALLET_NOT_FOUND} (MVP-ADR-10). Each read goes to
 * the database: nothing is cached, so a balance is never stale.
 */
@Service
public class WalletQueryService {

  static final String NOT_FOUND = "Wallet not found";

  private static final BigDecimal NONE = BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);

  private final WalletRepository wallets;
  private final DailyLimitUsageRepository usages;
  private final LimitPolicy limits;
  private final BusinessDay businessDay;
  private final Clock clock;

  public WalletQueryService(
      WalletRepository wallets,
      DailyLimitUsageRepository usages,
      LimitPolicy limits,
      BusinessTimeProperties businessTime,
      Clock clock) {
    this.wallets = wallets;
    this.usages = usages;
    this.limits = limits;
    this.businessDay = new BusinessDay(businessTime.businessZone());
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public WalletView wallet(UUID customerId) {
    WalletRow row = find(customerId);
    Wallet wallet = WalletRows.toDomain(row);
    return new WalletView(
        wallet.walletNumber().value(),
        wallet.status().name(),
        wallet.tier().name(),
        wallet.availableBalance().amount(),
        wallet.reservedBalance().amount(),
        wallet.currency().getCurrencyCode(),
        row.createdAt());
  }

  @Transactional(readOnly = true)
  public WalletBalanceView balance(UUID customerId) {
    Wallet wallet = WalletRows.toDomain(find(customerId));
    return new WalletBalanceView(
        wallet.availableBalance().amount(),
        wallet.reservedBalance().amount(),
        wallet.currency().getCurrencyCode());
  }

  @Transactional(readOnly = true)
  public WalletStatusView status(UUID customerId) {
    return new WalletStatusView(WalletRows.toDomain(find(customerId)).status().name());
  }

  /**
   * The configured limits for the wallet's tier, read at call time (MVP-ADR-18), and today's usage
   * of each daily limit (UI-B15, R13 / G5). Today is the business day of the money services' own
   * clock and zone (MVP-ADR-22), and the remainder subtracts what they subtract: used and reserved
   * ({@code LimitPolicy}). The usage rows are read without a lock, so a movement in flight can make
   * the figures a moment old: information only (D8); the money transaction decides.
   */
  @Transactional(readOnly = true)
  public WalletLimitsView limits(UUID customerId) {
    WalletRow row = find(customerId);
    Tier tier = WalletRows.toDomain(row).tier();
    OperationLimits transfer = limits.limitsFor(Operation.TRANSFER);
    OperationLimits withdrawal = limits.limitsFor(Operation.WITHDRAWAL);
    OperationLimits deposit = limits.limitsFor(Operation.DEPOSIT);
    LocalDate today = businessDay.today(clock);
    DailyLimitUsageRow transferUsage = usage(row, Operation.TRANSFER, today);
    DailyLimitUsageRow withdrawalUsage = usage(row, Operation.WITHDRAWAL, today);
    DailyLimitUsageRow depositUsage = usage(row, Operation.DEPOSIT, today);
    return new WalletLimitsView(
        transfer.dailyLimit(tier).amount(),
        withdrawal.dailyLimit(tier).amount(),
        deposit.dailyLimit(tier).amount(),
        transfer.maximumPerTransaction().amount(),
        withdrawal.maximumPerTransaction().amount(),
        deposit.maximumPerTransaction().amount(),
        transfer.minimum().amount(),
        withdrawal.minimum().amount(),
        deposit.minimum().amount(),
        transfer.minimum().currency().getCurrencyCode(),
        transferUsage.used(),
        withdrawalUsage.used(),
        depositUsage.used(),
        transferUsage.reserved(),
        remaining(transfer.dailyLimit(tier).amount(), transferUsage),
        remaining(withdrawal.dailyLimit(tier).amount(), withdrawalUsage),
        remaining(deposit.dailyLimit(tier).amount(), depositUsage),
        today);
  }

  /** The day's row, or nothing used and nothing reserved when there is none. Scale 2. */
  private DailyLimitUsageRow usage(WalletRow row, Operation operation, LocalDate day) {
    return usages
        .find(row.id(), operation.name(), day)
        .map(
            found ->
                new DailyLimitUsageRow(
                    found.used().setScale(2, RoundingMode.UNNECESSARY),
                    found.reserved().setScale(2, RoundingMode.UNNECESSARY),
                    found.version()))
        .orElse(new DailyLimitUsageRow(NONE, NONE, 0));
  }

  /** Daily limit − used − reserved, floored at 0 (a limit lowered after use; B15-Q2). */
  private static BigDecimal remaining(BigDecimal dailyLimit, DailyLimitUsageRow usage) {
    BigDecimal left = dailyLimit.subtract(usage.used()).subtract(usage.reserved());
    return left.signum() < 0 ? NONE : left.setScale(2, RoundingMode.UNNECESSARY);
  }

  /**
   * The customer's wallet id, in any status, for another module's read of the customer's own data
   * ({@code GET /transactions}, MVP-ADR-11). Empty before KYC approval (MVP-ADR-10).
   */
  @Transactional(readOnly = true)
  public Optional<UUID> findWalletId(UUID customerId) {
    return wallets.findByCustomer(customerId).map(WalletRow::id);
  }

  private WalletRow find(UUID customerId) {
    return wallets
        .findByCustomer(customerId)
        .orElseThrow(() -> new ApiException(ErrorCode.WALLET_NOT_FOUND, NOT_FOUND));
  }
}
