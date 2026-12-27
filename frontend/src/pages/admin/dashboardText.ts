// The staff Dashboard (documentations/08 §4H.11, B9-Q2): counts from the queue reads that exist.
// Every figure is a server answer, never estimated.

import type { AdminReconciliation } from '../../api/adminDashboard';
import type { TransferReviewSummary } from '../../api/admin';
import { isOverdue } from './transferReviewText';

/** How many held transfers the Dashboard reads: the server's page maximum (doc 02 §1.5). */
export const HELD_TRANSFER_SAMPLE_SIZE = 100;

/** How many held transfers the "Next to review" list shows. */
export const NEXT_TO_REVIEW_COUNT = 5;

export interface OverdueCount {
  count: number;
  /** True when every item read is overdue and more exist: the count is a lower bound. */
  atLeast: boolean;
}

/**
 * Overdue transfers among `items`, at `now` (when the answer arrived). The queue is sorted by the
 * soonest deadline, so the overdue transfers come first and the count is exact unless every item
 * read is overdue and the queue holds more than were read.
 */
export function countOverdue(
  items: readonly TransferReviewSummary[],
  totalElements: number,
  now: number,
): OverdueCount {
  const count = items.filter((item) => isOverdue(item.reviewExpiresAt, now)).length;
  return { count, atLeast: count > 0 && count === items.length && totalElements > items.length };
}

/** "1 application" / "3 applications". */
export function counted(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? singular : plural}`;
}

export function overdueText({ count, atLeast }: OverdueCount): string {
  if (count === 0) {
    return 'None overdue';
  }
  const figure = count.toLocaleString('en-US');
  return atLeast ? `${figure} or more overdue` : `${figure} overdue`;
}

export const DASHBOARD_TITLE = 'Dashboard';

export const NOTHING_WAITING = 'Nothing waiting.';

export const DASHBOARD_SNAPSHOT_NOTE =
  'The figures are as of the time shown. Refresh, or come back to this window, to update them.';

// ADMIN figures (documentations/06 MVP-ADR-30; doc 08 §4S): server counts and exact sums.

export const ADMIN_FIGURES_NOTE =
  'Counts and totals from one reading of the service. Today is the current day in Bangkok time.';

/** P18-Q3: each outcome with its own label, never one "failed" total. */
export const NOT_COMPLETED_LABELS = {
  transfersRejected: 'Rejected by staff',
  transfersExpired: 'Expired without a decision',
  transfersCancelled: 'Cancelled by the sender',
  riskBlocks: 'Refused by a risk block',
} as const;

export const MOVEMENT_LABELS = {
  deposits: 'Deposits',
  withdrawals: 'Withdrawals',
  transfers: 'Transfers',
} as const;

export const NO_RECONCILIATION_RUN =
  'No reconciliation run has finished since the service started. The first run starts a few minutes after a start, then every hour.';

export const RECONCILIATION_NOTE =
  'This is the last run since the service started. The details of each mismatch are in the service log.';

/** "Completed: no mismatches" / "Completed: 3 mismatches" / "Did not complete". */
export function reconciliationOutcome(run: AdminReconciliation): string {
  if (!run.completed) {
    return 'Did not complete';
  }
  return run.mismatches === 0
    ? 'Completed: no mismatches'
    : `Completed: ${counted(run.mismatches, 'mismatch', 'mismatches')}`;
}

/**
 * The checks with mismatches, in check order (1–5, then SUM). A check this screen does not know
 * yet sorts after the numbered checks and before SUM, by name, so the order never depends on the
 * order of the response.
 */
export function mismatchesByCheck(run: AdminReconciliation): { check: string; count: number }[] {
  const rank = (check: string) => (check === 'SUM' ? 2 : /^\d+$/.test(check) ? 0 : 1);
  return Object.entries(run.mismatchesByCheck ?? {})
    .map(([check, count]) => ({ check, count }))
    .sort(
      (a, b) =>
        rank(a.check) - rank(b.check) ||
        Number(a.check) - Number(b.check) ||
        a.check.localeCompare(b.check),
    );
}

export function checkLabel(check: string): string {
  return check === 'SUM' ? 'Ledger total (debits equal credits)' : `Check ${check}`;
}
