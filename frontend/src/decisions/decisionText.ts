import type { TransferOutcome } from './decisionWatch';

/** Texts of the in-session decision notices (B13-Q3). Never a reason, score or rule. */
export const KYC_APPROVED_NOTICE = 'Your KYC application was approved. Your wallet is ready.';

export function transferDecidedNotice(outcome: TransferOutcome, reference: string | null): string {
  const transfer = reference ? `Your transfer ${reference}` : 'Your transfer';
  switch (outcome) {
    case 'COMPLETED':
      return `${transfer} was approved and sent.`;
    case 'REJECTED':
      return `${transfer} was rejected after review. The held amount is back in your available balance.`;
    case 'EXPIRED':
      return `${transfer} was not reviewed in time and expired. The held amount is back in your available balance.`;
  }
}
