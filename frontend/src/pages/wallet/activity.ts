// Customer activity figures for the Overview (documentations/08 §4H.8; U5, B6-Q3, B6-Q4): money in
// and money out per Bangkok calendar month (MVP-ADR-22), computed from the newest completed
// history items the Overview loads (at most 100, the server's page maximum). Sums are exact: every
// amount is turned into whole satang (integer arithmetic on its decimal text), never added as a
// floating-point number, and never rounded.

import { BUSINESS_TIME_ZONE } from '../../format/dateTime';

/** The history page the Overview reads: the server's maximum page size (doc 02 §1.5). */
export const ACTIVITY_SAMPLE_SIZE = 100;

/** Months shown in the activity chart, the current Bangkok month included (B6-Q3). */
export const ACTIVITY_MONTHS = 6;

export interface ActivityItem {
  type?: string;
  amount?: number | string;
  postedAt?: string;
}

/**
 * How much of a month the loaded items cover. `full`: every completed movement of the month is in
 * the items. `partial`: the oldest loaded item is in this month, so older movements of the same
 * month may be missing ("at least"). `none`: the month is older than every loaded item, so nothing
 * is known about it ("Not covered", never 0).
 */
export type Coverage = 'full' | 'partial' | 'none';

export interface MonthActivity {
  /** "2026-12" */
  key: string;
  /** "Dec" */
  shortLabel: string;
  /** "December 2026" */
  longLabel: string;
  /** Whole satang. */
  moneyIn: bigint;
  moneyOut: bigint;
  coverage: Coverage;
}

const IN_TYPES: ReadonlySet<string> = new Set(['DEPOSIT', 'TRANSFER_IN']);
const OUT_TYPES: ReadonlySet<string> = new Set(['WITHDRAWAL', 'TRANSFER_OUT']);

const MONTH_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
});

const SHORT_MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });
const LONG_MONTH = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** The Bangkok calendar month of an instant as "YYYY-MM", or null if unreadable. */
export function bangkokMonthKey(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  let year = '';
  let month = '';
  for (const part of MONTH_PARTS.formatToParts(date)) {
    if (part.type === 'year') year = part.value;
    if (part.type === 'month') month = part.value;
  }
  return `${year}-${month}`;
}

/** "2026-12" → "2026-11" (steps back `count` months). */
function previousMonthKey(key: string, count: number): string {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const index = year * 12 + (month - 1) - count;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

function monthLabels(key: string): { shortLabel: string; longLabel: string } {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(year, month - 1, 1));
  return { shortLabel: SHORT_MONTH.format(date), longLabel: LONG_MONTH.format(date) };
}

const DECIMAL = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * An amount of the API (a JSON number with at most two decimals, doc 02 §2.3, or decimal text) as
 * whole satang; null when it is not a non-negative amount with at most two decimals. A number is
 * read from its shortest decimal text (`String(0.1)` is "0.1"), so no float arithmetic is done.
 */
export function toSatang(value: number | string | null | undefined): bigint | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null;
  }
  const text = typeof value === 'number' ? String(value) : value.trim();
  const match = DECIMAL.exec(text);
  if (!match) {
    return null;
  }
  const [, integer = '0', fraction = ''] = match;
  return BigInt(integer) * 100n + BigInt(fraction.padEnd(2, '0'));
}

/**
 * Whether `itemCount` loaded items are the whole history. With the page total, they are when it is
 * no larger; without it (never expected, the API always sends it), only a page shorter than the
 * sample is known to be complete, so a missing total never turns an unknown month into 0.
 */
export function historyComplete(itemCount: number, totalElements: number | undefined): boolean {
  if (typeof totalElements === 'number') {
    return totalElements <= itemCount;
  }
  return itemCount < ACTIVITY_SAMPLE_SIZE;
}

/** Whole satang as decimal text with two decimals: 123456n → "1234.56" (for formatMoney). */
export function satangToDecimal(satang: bigint): string {
  const negative = satang < 0n;
  const abs = negative ? -satang : satang;
  const fraction = String(abs % 100n).padStart(2, '0');
  return `${negative ? '-' : ''}${abs / 100n}.${fraction}`;
}

/**
 * Money in and money out for the last `months` Bangkok months, oldest first, ending with the
 * month of `now`. `items` are the newest completed history items, newest first; `complete` says
 * they are the customer's whole history (no older item exists), so every month is fully covered.
 * Items of an unknown type or with an unreadable amount or time are left out of the sums.
 */
export function monthlyActivity(
  items: readonly ActivityItem[],
  complete: boolean,
  now: Date = new Date(),
  months: number = ACTIVITY_MONTHS,
): MonthActivity[] {
  const currentKey = bangkokMonthKey(now) ?? '';
  const keys = Array.from({ length: months }, (_, i) =>
    previousMonthKey(currentKey, months - 1 - i),
  );

  // The month of the oldest loaded item: older movements of that month may not be loaded.
  let oldestKey: string | null = null;
  for (const item of items) {
    const key = bangkokMonthKey(item.postedAt);
    if (key !== null && (oldestKey === null || key < oldestKey)) {
      oldestKey = key;
    }
  }

  const totals = new Map<string, { moneyIn: bigint; moneyOut: bigint }>(
    keys.map((key) => [key, { moneyIn: 0n, moneyOut: 0n }]),
  );
  for (const item of items) {
    const key = bangkokMonthKey(item.postedAt);
    const entry = key === null ? undefined : totals.get(key);
    const satang = toSatang(item.amount);
    if (!entry || satang === null || !item.type) {
      continue;
    }
    if (IN_TYPES.has(item.type)) {
      entry.moneyIn += satang;
    } else if (OUT_TYPES.has(item.type)) {
      entry.moneyOut += satang;
    }
  }

  return keys.map((key) => {
    const entry = totals.get(key) ?? { moneyIn: 0n, moneyOut: 0n };
    let coverage: Coverage = 'full';
    if (!complete && oldestKey !== null) {
      if (key < oldestKey) {
        coverage = 'none';
      } else if (key === oldestKey) {
        coverage = 'partial';
      }
    }
    return { key, ...monthLabels(key), ...entry, coverage };
  });
}

// The chart series (documentations/08 §4H.2 U3; B6-Q3). Two categorical series in fixed order,
// slots 1 and 2 of the dataviz reference palette, validated on the white surface (CVD ΔE 26.6,
// normal ΔE 35.2). Money out is below 3:1 against white, so the figures are also offered as a
// table ("Show the figures"); the legend names both series. Status green and red are not used.
export const SERIES = {
  moneyIn: { label: 'Money in', color: '#257de0' },
  moneyOut: { label: 'Money out', color: '#f47230' },
} as const;

/** A round axis maximum at or above `value` (baht): 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(value: number): number {
  if (!(value > 0)) {
    return 0;
  }
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (value <= step * power) {
      return step * power;
    }
  }
  return 10 * power;
}

/** A month the loaded items do not reach (B6-Q3), and the note for a partly covered month. */
export const NOT_COVERED = 'Not covered';
export const PARTIAL_FOOTNOTE = `Only part of this month is in your last ${ACTIVITY_SAMPLE_SIZE} transactions; its figures are at least these.`;
