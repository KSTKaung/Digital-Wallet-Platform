import { describe, expect, it } from 'vitest';
import { monthsFromTotals, satangToDecimal, toSatang } from './activity';

describe('toSatang', () => {
  it('reads numbers and decimal text exactly', () => {
    expect(toSatang(0.1)).toBe(10n);
    expect(toSatang(0.2)).toBe(20n);
    expect(toSatang(1500.5)).toBe(150050n);
    expect(toSatang('100.00')).toBe(10000n);
    expect(toSatang('7')).toBe(700n);
    expect(toSatang(123456789.99)).toBe(12345678999n);
    expect(toSatang('12345678901234567.89')).toBe(1234567890123456789n);
  });

  it('refuses what is not a non-negative amount with at most two decimals', () => {
    expect(toSatang(null)).toBeNull();
    expect(toSatang(undefined)).toBeNull();
    expect(toSatang(Number.NaN)).toBeNull();
    expect(toSatang(Number.POSITIVE_INFINITY)).toBeNull();
    expect(toSatang('-1.00')).toBeNull();
    expect(toSatang('1.234')).toBeNull();
    expect(toSatang('abc')).toBeNull();
    expect(toSatang(1e21)).toBeNull();
  });
});

describe('satangToDecimal', () => {
  it('writes two decimals', () => {
    expect(satangToDecimal(0n)).toBe('0.00');
    expect(satangToDecimal(5n)).toBe('0.05');
    expect(satangToDecimal(123456n)).toBe('1234.56');
    expect(satangToDecimal(-150n)).toBe('-1.50');
  });
});

describe('monthsFromTotals', () => {
  it('keeps the server months in order with exact satang and labels', () => {
    const months = monthsFromTotals({
      currency: 'THB',
      months: [
        { month: '2025-12', moneyIn: 0, moneyOut: 0 },
        { month: '2026-01', moneyIn: 1000.1, moneyOut: 0.01 },
        { month: '2026-02', moneyIn: 123456789.99, moneyOut: 7 },
      ],
    });

    expect(months).toEqual([
      { key: '2025-12', shortLabel: 'Dec', longLabel: 'December 2025', moneyIn: 0n, moneyOut: 0n },
      {
        key: '2026-01',
        shortLabel: 'Jan',
        longLabel: 'January 2026',
        moneyIn: 100010n,
        moneyOut: 1n,
      },
      {
        key: '2026-02',
        shortLabel: 'Feb',
        longLabel: 'February 2026',
        moneyIn: 12345678999n,
        moneyOut: 700n,
      },
    ]);
  });

  it('shows nothing it did not receive: an unreadable month or amount gives null', () => {
    expect(monthsFromTotals(null)).toBeNull();
    expect(monthsFromTotals(undefined)).toBeNull();
    expect(monthsFromTotals({ currency: 'THB' } as never)).toBeNull();
    expect(
      monthsFromTotals({
        currency: 'THB',
        months: [{ month: '2026-13', moneyIn: 1, moneyOut: 1 }],
      }),
    ).toBeNull();
    expect(
      monthsFromTotals({
        currency: 'THB',
        months: [{ month: '2026-12', moneyIn: -1, moneyOut: 1 }],
      }),
    ).toBeNull();
    expect(
      monthsFromTotals({
        currency: 'THB',
        months: [{ month: '2026-12', moneyIn: 1, moneyOut: 1.005 }],
      }),
    ).toBeNull();
    expect(monthsFromTotals({ currency: 'THB', months: [] })).toEqual([]);
  });
});
