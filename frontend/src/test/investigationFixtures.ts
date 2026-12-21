// Staff investigation fixtures shaped like InvestigationSummaryResponse and
// InvestigationDetailResponse.
import type { InvestigationDetail, InvestigationSummary } from '../api/investigations';

export const INVESTIGATION_ID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
export const CLOSED_INVESTIGATION_ID = '6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c';
export const ASSESSMENT_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
export const BLOCKED_TRANSFER_ID = '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1e';
export const INVESTIGATION_SENDER_ID = '0a1b2c3d-4e5f-4a6b-8c7d-8e9f00112233';
export const OFFICER_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f';

export const OPEN_ITEM: InvestigationSummary = {
  investigationId: INVESTIGATION_ID,
  status: 'OPEN',
  openedAt: '2026-12-20T03:00:00Z',
  closedAt: null,
  score: 90,
  amount: 250000,
  currency: 'THB',
};

export const CLOSED_ITEM: InvestigationSummary = {
  investigationId: CLOSED_INVESTIGATION_ID,
  status: 'CLOSED',
  openedAt: '2026-12-18T03:00:00Z',
  closedAt: '2026-12-19T05:30:00Z',
  score: 85,
  amount: 1234.5,
  currency: 'THB',
};

export const OPEN_DETAIL: InvestigationDetail = {
  investigation: {
    id: INVESTIGATION_ID,
    status: 'OPEN',
    openedAt: '2026-12-20T03:00:00Z',
    closedAt: null,
    closedBy: null,
    outcome: null,
  },
  assessment: {
    assessmentId: ASSESSMENT_ID,
    transferId: BLOCKED_TRANSFER_ID,
    score: 90,
    decision: 'BLOCK',
    assessedAt: '2026-12-20T02:59:00Z',
    amount: 250000,
    currency: 'THB',
    rules: [
      { code: 'TRANSFER_AMOUNT', weight: 50 },
      { code: 'NEW_RECIPIENT', weight: 40 },
    ],
  },
  transfer: {
    transferId: BLOCKED_TRANSFER_ID,
    reference: 'TRF-20261220-0007',
    status: 'REJECTED',
  },
  sender: {
    customerId: INVESTIGATION_SENDER_ID,
    firstName: 'Somchai',
    lastName: 'Jaidee',
  },
};

export const OPEN_DETAIL_NO_TRANSFER: InvestigationDetail = { ...OPEN_DETAIL, transfer: null };

export const CLOSED_DETAIL: InvestigationDetail = {
  ...OPEN_DETAIL,
  investigation: {
    ...OPEN_DETAIL.investigation,
    status: 'CLOSED',
    closedAt: '2026-12-21T04:00:00Z',
    closedBy: OFFICER_ID,
    outcome: 'Confirmed fraud; customer contacted.',
  },
};
