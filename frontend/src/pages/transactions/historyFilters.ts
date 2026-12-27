// The Activity tab's filters (documentations/08 §4R P17-Q2, P17-Q3, P17-Q7): kept in the URL
// (`?type=&from=&to=`) so a reload or a shared link keeps them, and sent to the server, which
// filters every completed movement; nothing is filtered in the browser.

import type { TransactionFilters, TransactionType } from '../../api/transactions';

/** The Type choice: all, one direction, or one item type. */
export type TypeChoice = '' | 'in' | 'out' | TransactionType;

export const TYPE_OPTIONS: readonly { value: TypeChoice; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'in', label: 'Money in' },
  { value: 'out', label: 'Money out' },
  { value: 'DEPOSIT', label: 'Deposits' },
  { value: 'WITHDRAWAL', label: 'Withdrawals' },
  { value: 'TRANSFER_IN', label: 'Transfers received' },
  { value: 'TRANSFER_OUT', label: 'Transfers sent' },
];

const TYPES_OF: Readonly<Record<Exclude<TypeChoice, ''>, readonly TransactionType[]>> = {
  in: ['DEPOSIT', 'TRANSFER_IN'],
  out: ['WITHDRAWAL', 'TRANSFER_OUT'],
  DEPOSIT: ['DEPOSIT'],
  WITHDRAWAL: ['WITHDRAWAL'],
  TRANSFER_IN: ['TRANSFER_IN'],
  TRANSFER_OUT: ['TRANSFER_OUT'],
};

export interface HistoryFilters {
  type: TypeChoice;
  /** "YYYY-MM-DD" or "" */
  from: string;
  to: string;
}

export const NO_FILTERS: HistoryFilters = { type: '', from: '', to: '' };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day of the years 0001–9999, the days the server accepts. */
export function isDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1 || month < 1 || month > 12 || day < 1) {
    return false;
  }
  // Day 0 of the next month is the last day of this one; UTC avoids any local-time shift.
  const lastDay = new Date(Date.UTC(2000, month, 0)).getUTCDate();
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= (month === 2 ? (leap ? 29 : 28) : lastDay);
}

function isTypeChoice(value: string): value is Exclude<TypeChoice, ''> {
  return Object.hasOwn(TYPES_OF, value);
}

/**
 * The filters in the URL; an unknown or malformed value is ignored, like a bad `?page=`, and so is a
 * From after To, so a link the server would refuse never leaves the list on an error.
 */
export function readFilters(params: URLSearchParams): HistoryFilters {
  const type = params.get('type') ?? '';
  const rawFrom = params.get('from') ?? '';
  const rawTo = params.get('to') ?? '';
  const from = isDay(rawFrom) ? rawFrom : '';
  const to = isDay(rawTo) ? rawTo : '';
  const ordered = !from || !to || from <= to;
  return {
    type: isTypeChoice(type) ? type : '',
    from: ordered ? from : '',
    to: ordered ? to : '',
  };
}

/** The URL with the filters set, empty ones removed, and the page reset to the first. */
export function writeFilters(current: URLSearchParams, filters: HistoryFilters): URLSearchParams {
  const updated = new URLSearchParams(current);
  updated.delete('page');
  for (const key of ['type', 'from', 'to'] as const) {
    if (filters[key]) {
      updated.set(key, filters[key]);
    } else {
      updated.delete(key);
    }
  }
  return updated;
}

export function hasFilters(filters: HistoryFilters): boolean {
  return filters.type !== '' || filters.from !== '' || filters.to !== '';
}

/** What the server is asked for. */
export function toQuery(filters: HistoryFilters): TransactionFilters {
  return {
    types: filters.type === '' ? [] : TYPES_OF[filters.type],
    from: filters.from || undefined,
    to: filters.to || undefined,
  };
}

/** The server's rule, checked first so the form can say it at the field (P17-Q3). */
export const FROM_AFTER_TO = 'From must be on or before To.';

export function filterErrors(filters: HistoryFilters): { from?: string } {
  return filters.from && filters.to && filters.from > filters.to ? { from: FROM_AFTER_TO } : {};
}
