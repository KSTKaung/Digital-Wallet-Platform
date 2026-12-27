// A GET /api/v1/admin/dashboard answer (documentations/06 MVP-ADR-30) for the staff Dashboard tests.

import type { AdminDashboard } from '../api/adminDashboard';

export const FIGURES: AdminDashboard = {
  asOf: '2026-12-27T05:00:00Z',
  businessDay: '2026-12-27',
  currency: 'THB',
  customers: { pendingVerification: 2, active: 1234, frozen: 1, suspended: 0 },
  wallets: { active: 1100, frozen: 3 },
  today: {
    deposits: { count: 12, amount: 15000.5 },
    withdrawals: { count: 2, amount: 300 },
    transfers: { count: 7, amount: 0.01 },
    transfersRejected: 1,
    transfersExpired: 2,
    transfersCancelled: 3,
    riskBlocks: 4,
  },
  attention: { pendingKyc: 5, heldTransfers: 6, openInvestigations: 7, failedEmails: 8 },
  reconciliation: {
    finishedAt: '2026-12-27T04:30:00Z',
    completed: true,
    mismatches: 3,
    mismatchesByCheck: { SUM: 1, '2': 2 },
  },
};
