// The customer's history, read from the ledger (doc 02 §2.4 "MVP history"; doc 06 MVP-ADR-11):
// completed movements only, newest first. Before KYC approval it is `200` with an empty page.
// Optional filters and the monthly totals: documentations/08 §4R (P17-Q2…Q6).

import { apiRequest } from './client';
import { pageQueryString, type PageQuery } from './paging';
import type { ResponseBodyOf } from './types';

export type TransactionPage = ResponseBodyOf<'/api/v1/transactions', 'get'>;
export type Transaction = TransactionPage['items'][number];
export type MonthlyTotals = ResponseBodyOf<'/api/v1/transactions/monthly-totals', 'get'>;

/** The documented item types; anything else is shown as sent. */
export const TRANSACTION_TYPES = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/**
 * The server-side filters: the types to keep (none means all), and inclusive Bangkok business days
 * ("YYYY-MM-DD") of `postedAt`. The server checks every value.
 */
export interface TransactionFilters {
  types?: readonly TransactionType[];
  from?: string;
  to?: string;
}

/** "?page=0&size=20&type=DEPOSIT&type=TRANSFER_IN&from=2026-12-01&to=2026-12-27" */
export function transactionQueryString(query: PageQuery, filters: TransactionFilters = {}): string {
  const params = new URLSearchParams(pageQueryString(query).slice(1));
  for (const type of filters.types ?? []) {
    params.append('type', type);
  }
  if (filters.from) {
    params.set('from', filters.from);
  }
  if (filters.to) {
    params.set('to', filters.to);
  }
  return `?${params.toString()}`;
}

export function listTransactions(
  query: PageQuery,
  signal?: AbortSignal,
  filters?: TransactionFilters,
): Promise<TransactionPage> {
  return apiRequest<TransactionPage>(
    `/api/v1/transactions${transactionQueryString(query, filters)}`,
    { signal },
  );
}

/** The months the Overview shows, the current Bangkok month included (B6-Q3). */
export const TOTALS_MONTHS = 6;

/**
 * Money in and money out per Bangkok month, `months` months ending with the current one, oldest
 * first, every month present (P17-Q5); every month is 0.00 before KYC approval (P17-Q6).
 */
export function getMonthlyTotals(
  months: number = TOTALS_MONTHS,
  signal?: AbortSignal,
): Promise<MonthlyTotals> {
  return apiRequest<MonthlyTotals>(
    `/api/v1/transactions/monthly-totals?${new URLSearchParams({ months: String(months) }).toString()}`,
    { signal },
  );
}
