// The staff Dashboard (documentations/08 §4H.11, B9-Q2): counts from the queue reads that exist.
// Every figure is a server answer; aggregates the API does not offer are gap G2, never estimated.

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

export const ADMIN_METRICS_NOTE =
  'Customer and transaction totals are not available yet: the service offers no summary figures for administrators.';
