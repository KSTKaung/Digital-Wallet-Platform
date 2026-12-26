// Wallet API bodies shared by the dashboard and money-movement tests (doc 02 §2.3 shapes).

export const ACTIVE_WALLET = {
  walletNumber: '12345678903',
  status: 'ACTIVE',
  tier: 'BASIC',
  availableBalance: 1500.5,
  reservedBalance: 200,
  currency: 'THB',
  createdAt: '2026-11-19T10:30:00Z',
};

export const FROZEN_WALLET = { ...ACTIVE_WALLET, status: 'FROZEN' };

/**
 * The MVP-ADR-18 values for a BASIC wallet, with some of today's usage (UI-B15): 999.99 transferred
 * and 1,300.00 held for review, 500.00 withdrawn, 2,000.00 deposited.
 */
export const LIMITS = {
  dailyTransfer: 100000,
  dailyWithdrawal: 50000,
  dailyDeposit: 200000,
  singleTransfer: 50000,
  singleWithdrawal: 30000,
  singleDeposit: 100000,
  minTransfer: 1,
  minWithdrawal: 100,
  minDeposit: 100,
  currency: 'THB',
  usedTransfer: 999.99,
  usedWithdrawal: 500,
  usedDeposit: 2000,
  reservedTransfer: 1300,
  remainingTransfer: 97700.01,
  remainingWithdrawal: 49500,
  remainingDeposit: 198000,
  limitDate: '2026-12-27',
};
