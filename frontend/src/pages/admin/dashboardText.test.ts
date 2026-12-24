import { describe, expect, it } from 'vitest';
import type { TransferReviewSummary } from '../../api/admin';
import { PENDING_ITEM } from '../../test/transferReviewFixtures';
import { counted, countOverdue, overdueText } from './dashboardText';

const NOW = Date.parse('2026-12-24T00:00:00Z');
const item = (reviewExpiresAt: string): TransferReviewSummary => ({
  ...PENDING_ITEM,
  reviewExpiresAt,
});
const PAST = item('2026-12-23T00:00:00Z');
const FUTURE = item('2026-12-25T00:00:00Z');

describe('countOverdue', () => {
  it('counts none when no deadline has passed', () => {
    expect(countOverdue([FUTURE, FUTURE], 2, NOW)).toEqual({ count: 0, atLeast: false });
  });

  it('counts the overdue items exactly when some are not overdue', () => {
    expect(countOverdue([PAST, PAST, FUTURE], 250, NOW)).toEqual({ count: 2, atLeast: false });
  });

  it('is exact when every item is overdue and none are left unread', () => {
    expect(countOverdue([PAST, PAST], 2, NOW)).toEqual({ count: 2, atLeast: false });
  });

  it('is a lower bound when every item read is overdue and more exist', () => {
    const items = Array.from({ length: 100 }, () => PAST);
    expect(countOverdue(items, 130, NOW)).toEqual({ count: 100, atLeast: true });
  });

  it('counts a deadline equal to now as overdue, as the queue does', () => {
    expect(countOverdue([item('2026-12-24T00:00:00Z')], 1, NOW).count).toBe(1);
  });

  it('ignores an empty deadline', () => {
    expect(countOverdue([item('')], 1, NOW)).toEqual({ count: 0, atLeast: false });
  });
});

describe('texts', () => {
  it('counts with singular and plural and a thousands separator', () => {
    expect(counted(0, 'transfer', 'transfers')).toBe('0 transfers');
    expect(counted(1, 'transfer', 'transfers')).toBe('1 transfer');
    expect(counted(1234, 'transfer', 'transfers')).toBe('1,234 transfers');
  });

  it('says how many are overdue', () => {
    expect(overdueText({ count: 0, atLeast: false })).toBe('None overdue');
    expect(overdueText({ count: 3, atLeast: false })).toBe('3 overdue');
    expect(overdueText({ count: 100, atLeast: true })).toBe('100 or more overdue');
  });
});
