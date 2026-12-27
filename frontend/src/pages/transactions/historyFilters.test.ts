import { describe, expect, it } from 'vitest';
import { transactionQueryString } from '../../api/transactions';
import {
  FROM_AFTER_TO,
  filterErrors,
  hasFilters,
  NO_FILTERS,
  readFilters,
  toQuery,
  writeFilters,
} from './historyFilters';

describe('history filters (documentations/08 §4R)', () => {
  it('reads the URL and ignores unknown or malformed values', () => {
    expect(readFilters(new URLSearchParams('type=in&from=2026-12-01&to=2026-12-27'))).toEqual({
      type: 'in',
      from: '2026-12-01',
      to: '2026-12-27',
    });
    expect(readFilters(new URLSearchParams('type=REFUND&from=yesterday&to=2026-1-1'))).toEqual(
      NO_FILTERS,
    );
    expect(readFilters(new URLSearchParams('type=constructor'))).toEqual(NO_FILTERS);
    expect(readFilters(new URLSearchParams(''))).toEqual(NO_FILTERS);
  });

  it('ignores days the server would refuse, so a link never leaves the list on an error', () => {
    for (const day of [
      '2026-02-29',
      '2026-02-30',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '0000-01-01',
      '2026-12-00',
    ]) {
      expect(readFilters(new URLSearchParams(`from=${day}`)).from, day).toBe('');
    }
    for (const day of ['2024-02-29', '2000-02-29', '0001-01-01', '9999-12-31', '2026-12-31']) {
      expect(readFilters(new URLSearchParams(`to=${day}`)).to, day).toBe(day);
    }
    expect(readFilters(new URLSearchParams('from=1900-02-29'))).toEqual(NO_FILTERS);
    // From after To is refused by the server, so both are ignored; the type is kept.
    expect(readFilters(new URLSearchParams('type=out&from=2026-12-28&to=2026-12-27'))).toEqual({
      ...NO_FILTERS,
      type: 'out',
    });
  });

  it('writes the filters, removes empty ones and resets the page', () => {
    const current = new URLSearchParams('page=3&type=out&from=2026-01-01&other=kept');
    expect(writeFilters(current, { type: 'DEPOSIT', from: '', to: '2026-12-27' }).toString()).toBe(
      'type=DEPOSIT&other=kept&to=2026-12-27',
    );
    expect(writeFilters(current, NO_FILTERS).toString()).toBe('other=kept');
  });

  it('asks the server for the types of a direction or of one type', () => {
    expect(toQuery({ type: 'in', from: '', to: '' })).toEqual({
      types: ['DEPOSIT', 'TRANSFER_IN'],
      from: undefined,
      to: undefined,
    });
    expect(toQuery({ type: 'out', from: '2026-12-01', to: '2026-12-01' }).types).toEqual([
      'WITHDRAWAL',
      'TRANSFER_OUT',
    ]);
    expect(toQuery({ type: 'TRANSFER_OUT', from: '', to: '' }).types).toEqual(['TRANSFER_OUT']);
    expect(toQuery(NO_FILTERS).types).toEqual([]);
  });

  it('builds the request query with repeated types', () => {
    expect(
      transactionQueryString(
        { page: 1 },
        { types: ['DEPOSIT', 'TRANSFER_IN'], from: '2026-12-01', to: '2026-12-27' },
      ),
    ).toBe('?page=1&size=20&type=DEPOSIT&type=TRANSFER_IN&from=2026-12-01&to=2026-12-27');
    expect(transactionQueryString({ page: 0 })).toBe('?page=0&size=20');
  });

  it('says a From after To at the field, as the server would refuse it', () => {
    expect(filterErrors({ type: '', from: '2026-12-28', to: '2026-12-27' })).toEqual({
      from: FROM_AFTER_TO,
    });
    expect(filterErrors({ type: '', from: '2026-12-27', to: '2026-12-27' })).toEqual({});
    expect(filterErrors({ type: '', from: '2026-12-28', to: '' })).toEqual({});
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ type: '', from: '', to: '2026-12-27' })).toBe(true);
  });
});
