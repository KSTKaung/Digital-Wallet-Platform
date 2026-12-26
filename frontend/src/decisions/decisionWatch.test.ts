import { describe, expect, it } from 'vitest';
import { clearSession, setSession } from '../auth/tokenStore';
import { makeJwt } from '../test/http';
import { transferDecidedNotice } from './decisionText';
import {
  dismissDecisionNotice,
  getDecisionNotices,
  heldTransferIds,
  observeForSender,
  observeKycStatus,
  observeTransfer,
  observeWalletExists,
} from './decisionWatch';

const SENT = { id: 't1', reference: 'TRF-1', direction: 'SENT' };

describe('decisionWatch (B13-Q3)', () => {
  it.each(['COMPLETED', 'REJECTED', 'EXPIRED'])(
    'gives one notice when a held transfer is seen %s',
    (status) => {
      observeTransfer({ ...SENT, status: 'PENDING_REVIEW' });
      expect(heldTransferIds()).toEqual(['t1']);

      observeTransfer({ ...SENT, status });
      observeTransfer({ ...SENT, status });

      expect(getDecisionNotices()).toEqual([
        {
          key: 'transfer-t1',
          kind: 'transfer',
          transferId: 't1',
          reference: 'TRF-1',
          outcome: status,
        },
      ]);
      expect(heldTransferIds()).toEqual([]);
    },
  );

  it('gives no notice for a cancel, a transfer never seen held, or a received transfer', () => {
    observeTransfer({ ...SENT, status: 'PENDING_REVIEW' });
    observeTransfer({ ...SENT, status: 'CANCELLED' });
    observeTransfer({ id: 't2', reference: 'TRF-2', direction: 'SENT', status: 'COMPLETED' });
    observeTransfer({ id: 't3', direction: 'RECEIVED', status: 'PENDING_REVIEW' });
    observeTransfer({ id: 't3', direction: 'RECEIVED', status: 'COMPLETED' });

    expect(getDecisionNotices()).toEqual([]);
    expect(heldTransferIds()).toEqual([]);
  });

  it('announces a KYC approval only after seeing it under review, by status or by the wallet', () => {
    observeKycStatus('APPROVED');
    observeWalletExists();
    expect(getDecisionNotices()).toEqual([]);

    observeKycStatus('PENDING_REVIEW');
    observeWalletExists();
    observeKycStatus('APPROVED', true);
    expect(getDecisionNotices()).toEqual([{ key: 'kyc-approved', kind: 'kycApproved' }]);
  });

  it('says the wallet is ready only once it exists (review 5)', () => {
    observeKycStatus('PENDING_REVIEW');
    observeKycStatus('APPROVED', false);
    expect(getDecisionNotices()).toEqual([]);
    observeKycStatus('APPROVED', true);
    expect(getDecisionNotices()).toEqual([{ key: 'kyc-approved', kind: 'kycApproved' }]);
  });

  it('drops an answer that arrives after its sender signed out (security review L3)', async () => {
    setSession(makeJwt({ sub: 'c1', roles: ['CUSTOMER'], sid: 's1' }), 900);
    let answer!: (value: typeof SENT & { status: string }) => void;
    const late = observeForSender(
      new Promise<typeof SENT & { status: string }>((resolve) => {
        answer = resolve;
      }),
      observeTransfer,
    );
    clearSession();
    setSession(makeJwt({ sub: 'c2', roles: ['CUSTOMER'], sid: 's2' }), 900);
    answer({ ...SENT, status: 'PENDING_REVIEW' });
    await late;
    expect(heldTransferIds()).toEqual([]);

    // A refresh keeps the user, so it keeps the answer.
    const kept = observeForSender(
      Promise.resolve({ ...SENT, status: 'PENDING_REVIEW' }),
      observeTransfer,
    );
    setSession(makeJwt({ sub: 'c2', roles: ['CUSTOMER'], sid: 's2' }), 900);
    await kept;
    expect(heldTransferIds()).toEqual(['t1']);
  });

  it('forgets a review that ended another way', () => {
    observeKycStatus('PENDING_REVIEW');
    observeKycStatus('REJECTED');
    observeKycStatus('APPROVED');
    expect(getDecisionNotices()).toEqual([]);
  });

  it('dismisses a notice', () => {
    observeTransfer({ ...SENT, status: 'PENDING_REVIEW' });
    observeTransfer({ ...SENT, status: 'COMPLETED' });
    dismissDecisionNotice('transfer-t1');
    expect(getDecisionNotices()).toEqual([]);
  });

  it('forgets everything when the session ends, but not on a token refresh', () => {
    setSession(makeJwt({ sub: 'c1', roles: ['CUSTOMER'], sid: 's1' }), 900);
    observeTransfer({ ...SENT, status: 'PENDING_REVIEW' });
    observeKycStatus('PENDING_REVIEW');
    setSession(makeJwt({ sub: 'c1', roles: ['CUSTOMER'], sid: 's1' }), 900);
    expect(heldTransferIds()).toEqual(['t1']);

    observeTransfer({ ...SENT, status: 'COMPLETED' });
    clearSession();
    expect(getDecisionNotices()).toEqual([]);
    expect(heldTransferIds()).toEqual([]);
    observeKycStatus('APPROVED');
    expect(getDecisionNotices()).toEqual([]);
  });
});

describe('transferDecidedNotice', () => {
  it('names the reference and the outcome, and never a reason', () => {
    expect(transferDecidedNotice('COMPLETED', 'TRF-1')).toBe(
      'Your transfer TRF-1 was approved and sent.',
    );
    expect(transferDecidedNotice('REJECTED', 'TRF-1')).toBe(
      'Your transfer TRF-1 was rejected after review. The held amount is back in your available balance.',
    );
    expect(transferDecidedNotice('EXPIRED', null)).toBe(
      'Your transfer was not reviewed in time and expired. The held amount is back in your available balance.',
    );
  });
});
