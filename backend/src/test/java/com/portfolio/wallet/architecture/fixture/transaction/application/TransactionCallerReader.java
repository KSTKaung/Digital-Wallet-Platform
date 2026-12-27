package com.portfolio.wallet.architecture.fixture.transaction.application;

import com.portfolio.wallet.architecture.fixture.admin.application.KycDecisions;
import com.portfolio.wallet.architecture.fixture.wallet.domain.Wallet;

/**
 * Fixture: the history module reaching past its sources, into {@code admin.application} and into
 * the wallet module's domain; {@code transactionReadsOnlyWalletLedgerAndTransfer} must catch both.
 */
public class TransactionCallerReader {

  KycDecisions decisions;
  Wallet wallet;
}
