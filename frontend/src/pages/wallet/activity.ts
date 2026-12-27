// Customer activity figures for the Overview (documentations/08 §4H.8; U5, B6-Q3, B6-Q4; §4R
// P17-Q5): money in and money out per Bangkok calendar month (MVP-ADR-22), summed by the server
// over every completed movement (`GET /transactions/monthly-totals`). Amounts are handled as whole
// satang (integer arithmetic on their decimal text), never as floating-point numbers, and never
// rounded.

import type { MonthlyTotals } from '../../api/transactions';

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
}

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

const SHORT_MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });
const LONG_MONTH = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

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

/** Whole satang as decimal text with two decimals: 123456n → "1234.56" (for formatMoney). */
export function satangToDecimal(satang: bigint): string {
  const negative = satang < 0n;
  const abs = negative ? -satang : satang;
  const fraction = String(abs % 100n).padStart(2, '0');
  return `${negative ? '-' : ''}${abs / 100n}.${fraction}`;
}

/**
 * The months of the server's totals, oldest first, as the server sends them. Null when a month or
 * an amount cannot be read, so the Overview never shows a figure it did not receive.
 */
export function monthsFromTotals(totals: MonthlyTotals | null | undefined): MonthActivity[] | null {
  const months = totals?.months;
  if (!Array.isArray(months)) {
    return null;
  }
  const result: MonthActivity[] = [];
  for (const month of months) {
    const key = month.month ?? '';
    const moneyIn = toSatang(month.moneyIn);
    const moneyOut = toSatang(month.moneyOut);
    if (!MONTH_KEY.test(key) || moneyIn === null || moneyOut === null) {
      return null;
    }
    result.push({ key, ...monthLabels(key), moneyIn, moneyOut });
  }
  return result;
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
