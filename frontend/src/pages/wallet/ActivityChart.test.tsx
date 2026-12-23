import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  NOT_COVERED,
  niceMax,
  PARTIAL_FOOTNOTE,
  type Coverage,
  type MonthActivity,
} from './activity';
import { ActivityChart } from './ActivityChart';

function month(
  key: string,
  shortLabel: string,
  moneyIn: bigint,
  moneyOut: bigint,
  coverage: Coverage = 'full',
): MonthActivity {
  return { key, shortLabel, longLabel: `${shortLabel} 2026`, moneyIn, moneyOut, coverage };
}

const MONTHS = [
  month('2026-07', 'Jul', 0n, 0n, 'none'),
  month('2026-08', 'Aug', 0n, 0n, 'none'),
  month('2026-09', 'Sep', 500000n, 0n, 'partial'),
  month('2026-10', 'Oct', 1000000n, 250000n),
  month('2026-11', 'Nov', 0n, 0n),
  month('2026-12', 'Dec', 12345n, 99n),
];

function plot() {
  return screen.getByTestId('activity-plot');
}

describe('niceMax', () => {
  it('rounds up to 1, 2, 2.5 or 5 times a power of ten', () => {
    expect(niceMax(0)).toBe(0);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(10)).toBe(10);
    expect(niceMax(10000)).toBe(10000);
    expect(niceMax(10000.3)).toBe(20000);
    expect(niceMax(2400)).toBe(2500);
    expect(niceMax(41000)).toBe(50000);
    expect(niceMax(0.5)).toBe(0.5);
  });
});

describe('ActivityChart', () => {
  it('draws a bar per non-zero value, scaled to a round maximum', () => {
    const { container } = render(<ActivityChart months={MONTHS} />);

    // Sep in; Oct in and out; Dec in and out. Nov has no bars; Jul and Aug are not covered.
    expect(container.querySelectorAll('path[data-series="in"]')).toHaveLength(3);
    expect(container.querySelectorAll('path[data-series="out"]')).toHaveLength(2);
    const october = container.querySelector('[data-month="2026-10"]');
    const bar = october?.querySelector('path[data-series="in"]');
    // 10,000.00 is the largest value and the axis maximum: a full-height bar from the baseline.
    expect(bar?.getAttribute('d')).toMatch(/^M\d+,160 V4 /);
    // A tiny amount is still visible (at least 2px).
    const decemberOut = container.querySelector('[data-month="2026-12"] path[data-series="out"]');
    expect(decemberOut?.getAttribute('d')).toMatch(/^M\d+,160 V15[89]/);
    expect(within(plot()).getByText('10K')).toBeInTheDocument();
    expect(within(plot()).getByText('5K')).toBeInTheDocument();
  });

  it('labels a 2.5-step axis exactly (1.25K, never a rounded 1.3K)', () => {
    render(
      <ActivityChart
        months={[month('2026-12', 'Dec', 240000n, 0n)].concat(
          MONTHS.slice(0, 5).map((m) => ({ ...m, moneyIn: 0n, moneyOut: 0n })),
        )}
      />,
    );
    expect(within(plot()).getByText('2.5K')).toBeInTheDocument();
    expect(within(plot()).getByText('1.25K')).toBeInTheDocument();
  });

  it('marks months the history does not reach and the partly covered month', () => {
    render(<ActivityChart months={MONTHS} />);

    expect(within(plot()).getAllByText(NOT_COVERED)).toHaveLength(2);
    expect(within(plot()).getByText('Sep*')).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(PARTIAL_FOOTNOTE.replace(/[.;]/g, '.'))),
    ).toBeInTheDocument();
    expect(screen.getByText(/Based on your last 100 completed transactions/)).toBeInTheDocument();
  });

  it('has a legend naming both series, and hides the drawing from assistive technology', () => {
    render(<ActivityChart months={MONTHS} />);

    const legend = within(screen.getByRole('list', { name: 'Legend' }));
    expect(legend.getByText('Money in')).toBeInTheDocument();
    expect(legend.getByText('Money out')).toBeInTheDocument();
    expect(plot()).toHaveAttribute('aria-hidden', 'true');
  });

  it('offers the same figures as a table', () => {
    render(<ActivityChart months={MONTHS} />);

    fireEvent.click(screen.getByText('Show the figures'));
    const table = within(screen.getByRole('table', { name: 'Money in and money out by month' }));
    expect(
      within(table.getByRole('row', { name: /Jul 2026/ })).getByText(NOT_COVERED),
    ).toBeVisible();
    const september = within(table.getByRole('row', { name: /Sep 2026/ }));
    expect(september.getByText('at least 5,000.00 THB')).toBeVisible();
    const october = within(table.getByRole('row', { name: /Oct 2026/ }));
    expect(october.getByText('10,000.00 THB')).toBeVisible();
    expect(october.getByText('2,500.00 THB')).toBeVisible();
    expect(
      within(table.getByRole('row', { name: /Dec 2026/ })).getByText('0.99 THB'),
    ).toBeVisible();
  });

  it('shows a month’s figures on hover', () => {
    const { container } = render(<ActivityChart months={MONTHS} />);
    const october = container.querySelector('[data-month="2026-10"]') as HTMLElement;

    fireEvent.mouseEnter(october);
    expect(within(october).getByText('Money in: 10,000.00 THB')).toBeInTheDocument();
    expect(within(october).getByText('Money out: 2,500.00 THB')).toBeInTheDocument();

    fireEvent.mouseLeave(october);
    expect(within(october).queryByText(/Money in:/)).not.toBeInTheDocument();

    const july = container.querySelector('[data-month="2026-07"]') as HTMLElement;
    fireEvent.mouseEnter(july);
    expect(within(july).getAllByText(NOT_COVERED)).toHaveLength(2);
  });

  it('draws no bars and a single zero line when every amount is zero', () => {
    const { container } = render(
      <ActivityChart months={MONTHS.map((m) => ({ ...m, moneyIn: 0n, moneyOut: 0n }))} />,
    );
    expect(container.querySelectorAll('path')).toHaveLength(0);
    expect(within(plot()).getByText('0')).toBeInTheDocument();
  });
});
