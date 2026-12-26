import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/Button';
import { Notice } from '../components/Notice';
import { LINK_CLASSES } from '../components/SubmitButton';
import { KYC_APPROVED_NOTICE, transferDecidedNotice } from './decisionText';
import {
  dismissDecisionNotice,
  getDecisionNotices,
  subscribeToDecisions,
  type DecisionNotice,
} from './decisionWatch';

/**
 * The decisions this session has seen happen (B13-Q3): polite status notices, never toasts (a
 * money result is never a toast, U8), each until it is dismissed. Shown on the Overview and the
 * Transfers tab; a dismissal hides it on both.
 */
export function DecisionNotices({ kinds }: { kinds?: readonly DecisionNotice['kind'][] }) {
  const all = useSyncExternalStore(subscribeToDecisions, getDecisionNotices);
  const shown = kinds ? all.filter((notice) => kinds.includes(notice.kind)) : all;
  if (shown.length === 0) {
    return null;
  }
  return (
    <div className="space-y-2">
      {shown.map((notice) => (
        <Notice key={notice.key} tone={tone(notice)}>
          <p className="font-medium">{text(notice)}</p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {notice.kind === 'transfer' && (
              <Link
                to={`/transfers/${encodeURIComponent(notice.transferId)}`}
                className={LINK_CLASSES}
              >
                Open the transfer
              </Link>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => dismissDecisionNotice(notice.key)}
              aria-label={`Dismiss: ${text(notice)}`}
            >
              Dismiss
            </Button>
          </div>
        </Notice>
      ))}
    </div>
  );
}

function text(notice: DecisionNotice): string {
  return notice.kind === 'kycApproved'
    ? KYC_APPROVED_NOTICE
    : transferDecidedNotice(notice.outcome, notice.reference);
}

function tone(notice: DecisionNotice) {
  return notice.kind === 'kycApproved' || notice.outcome === 'COMPLETED' ? 'success' : 'info';
}
