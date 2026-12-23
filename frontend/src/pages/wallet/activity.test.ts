import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_SAMPLE_SIZE,
  bangkokMonthKey,
  historyComplete,
  monthlyActivity,
  satangToDecimal,
  toSatang,
  type ActivityItem,
} from './activity';

const NOW = new Date('2026-12-23T05:00:00Z');

function item(type: string, amount: number | string, postedAt: string): ActivityItem {
  return { type, amount, postedAt };
}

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

describe('bangkokMonthKey', () => {
  it('uses the Bangkok calendar month (UTC+7)', () => {
    expect(bangkokMonthKey('2026-11-30T16:59:59Z')).toBe('2026-11');
    expect(bangkokMonthKey('2026-11-30T17:00:00Z')).toBe('2026-12');
    expect(bangkokMonthKey('2026-12-31T17:00:00Z')).toBe('2027-01');
    expect(bangkokMonthKey('not a date')).toBeNull();
    expect(bangkokMonthKey(null)).toBeNull();
  });
});

describe('monthlyActivity', () => {
  it('returns the last six Bangkok months, oldest first, across a year boundary', () => {
    const months = monthlyActivity([], true, new Date('2027-02-10T00:00:00Z'));
    expect(months.map((m) => m.key)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(months[3]).toMatchObject({ shortLabel: 'Dec', longLabel: 'December 2026' });
    expect(months.every((m) => m.coverage === 'full' && m.moneyIn === 0n)).toBe(true);
  });

  it('adds money in and money out exactly by type', () => {
    const months = monthlyActivity(
      [
        item('DEPOSIT', 0.1, '2026-12-20T00:00:00Z'),
        item('TRANSFER_IN', 0.2, '2026-12-19T00:00:00Z'),
        item('WITHDRAWAL', 100, '2026-12-18T00:00:00Z'),
        item('TRANSFER_OUT', '50.25', '2026-12-17T00:00:00Z'),
        item('SOMETHING_ELSE', 999, '2026-12-16T00:00:00Z'),
        item('DEPOSIT', 'bad', '2026-12-15T00:00:00Z'),
        { amount: 5, postedAt: '2026-12-14T00:00:00Z' },
        item('DEPOSIT', 5, 'not a date'),
        item('DEPOSIT', 1000, '2026-01-01T00:00:00Z'),
      ],
      true,
      NOW,
    );
    const december = months[5];
    expect(december?.moneyIn).toBe(30n);
    expect(december?.moneyOut).toBe(15025n);
    expect(satangToDecimal(december?.moneyIn ?? 0n)).toBe('0.30');
  });

  it('puts an item in the Bangkok month of its time', () => {
    const months = monthlyActivity(
      [item('DEPOSIT', 1, '2026-11-30T17:00:00Z'), item('DEPOSIT', 2, '2026-11-30T16:59:59Z')],
      true,
      NOW,
    );
    expect(months[5]?.moneyIn).toBe(100n);
    expect(months[4]?.moneyIn).toBe(200n);
  });

  it('marks the oldest loaded month partial and older months not covered when history is longer', () => {
    const months = monthlyActivity(
      [item('DEPOSIT', 1, '2026-12-01T00:00:00Z'), item('DEPOSIT', 1, '2026-10-05T00:00:00Z')],
      false,
      NOW,
    );
    expect(months.map((m) => m.coverage)).toEqual([
      'none',
      'none',
      'none',
      'partial',
      'full',
      'full',
    ]);
  });

  it('marks every month full when the items are the whole history', () => {
    const months = monthlyActivity([item('DEPOSIT', 1, '2026-10-05T00:00:00Z')], true, NOW);
    expect(months.every((m) => m.coverage === 'full')).toBe(true);
  });

  it('marks the current month partial when all loaded items are in it', () => {
    const months = monthlyActivity([item('DEPOSIT', 1, '2026-12-05T00:00:00Z')], false, NOW);
    expect(months[5]?.coverage).toBe('partial');
    expect(months[4]?.coverage).toBe('none');
  });
});

describe('historyComplete', () => {
  it('uses the page total when there is one', () => {
    expect(historyComplete(100, 100)).toBe(true);
    expect(historyComplete(100, 150)).toBe(false);
    expect(historyComplete(0, 0)).toBe(true);
  });

  it('without a total, trusts only a page shorter than the sample', () => {
    expect(historyComplete(ACTIVITY_SAMPLE_SIZE, undefined)).toBe(false);
    expect(historyComplete(ACTIVITY_SAMPLE_SIZE - 1, undefined)).toBe(true);
  });
});

describe('monthlyActivity coverage edges', () => {
  it('works across a year boundary', () => {
    const months = monthlyActivity(
      [item('DEPOSIT', 1, '2027-01-10T00:00:00Z'), item('DEPOSIT', 1, '2026-11-10T00:00:00Z')],
      false,
      new Date('2027-02-10T00:00:00Z'),
    );
    expect(months.map((m) => `${m.key} ${m.coverage}`)).toEqual([
      '2026-09 none',
      '2026-10 none',
      '2026-11 partial',
      '2026-12 full',
      '2027-01 full',
      '2027-02 full',
    ]);
  });

  it('ignores an unreadable date when finding the oldest loaded month', () => {
    const months = monthlyActivity(
      [item('DEPOSIT', 1, '2026-12-01T00:00:00Z'), item('DEPOSIT', 1, 'garbage')],
      false,
      NOW,
    );
    expect(months[5]?.coverage).toBe('partial');
    expect(months[4]?.coverage).toBe('none');
  });

  it('marks every month not covered when all items are newer than the client clock', () => {
    const months = monthlyActivity([item('DEPOSIT', 1, '2027-01-02T00:00:00Z')], false, NOW);
    expect(months.every((m) => m.coverage === 'none')).toBe(true);
  });
});
