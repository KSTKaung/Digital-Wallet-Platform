import { useState } from 'react';
import { formatMoney } from '../../format/money';
import {
  ACTIVITY_SAMPLE_SIZE,
  NOT_COVERED,
  niceMax,
  PARTIAL_FOOTNOTE,
  satangToDecimal,
  SERIES,
  type MonthActivity,
} from './activity';

// Hand-written SVG (documentations/08 §4H.2 U3; B6-Q3); colours and the axis maximum in activity.ts.

/** Plot height in px; each month column draws its own SVG at this height (no scaling). */
const PLOT_HEIGHT = 160;
/** Each column's SVG is this wide (two 10px bars, a 2px surface gap, air on both sides). */
const COLUMN_WIDTH = 28;
const BAR_WIDTH = 10;
const BAR_GAP = 2;
const RADIUS = 4;

// Two fraction digits, so a 2.5-step axis labels its middle line 1.25K, never a rounded 1.3K.
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

function money(satang: bigint): string {
  return formatMoney(satangToDecimal(satang));
}

/** A bar growing from the baseline: square at the bottom, 4px rounded at the data end. */
function barPath(x: number, height: number): string {
  const top = PLOT_HEIGHT - height;
  const r = Math.min(RADIUS, height / 2, BAR_WIDTH / 2);
  return [
    `M${x},${PLOT_HEIGHT}`,
    `V${top + r}`,
    `Q${x},${top} ${x + r},${top}`,
    `H${x + BAR_WIDTH - r}`,
    `Q${x + BAR_WIDTH},${top} ${x + BAR_WIDTH},${top + r}`,
    `V${PLOT_HEIGHT}`,
    'Z',
  ].join(' ');
}

function barHeight(satang: bigint, max: number): number {
  if (satang <= 0n || max <= 0) {
    return 0;
  }
  // Geometry only; the figures shown are always the exact satang sums.
  return Math.max(2, (Number(satang) / 100 / max) * PLOT_HEIGHT);
}

/**
 * Money in and money out per month as grouped columns on one axis. A month the loaded items do
 * not reach shows "Not covered" (never a zero bar); a partly covered month is marked with an
 * asterisk and a footnote. Hovering a month shows its figures; "Show the figures" opens the same
 * figures as a table, for keyboard and screen-reader users and for print.
 */
export function ActivityChart({ months }: { months: readonly MonthActivity[] }) {
  const [active, setActive] = useState<string | null>(null);
  const covered = months.filter((m) => m.coverage !== 'none');
  const largest = covered.reduce((max, m) => {
    const value = m.moneyIn > m.moneyOut ? m.moneyIn : m.moneyOut;
    return value > max ? value : max;
  }, 0n);
  const max = niceMax(Number(largest) / 100);
  const hasPartial = months.some((m) => m.coverage === 'partial');
  const ticks = max > 0 ? [max, max / 2, 0] : [0];

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700" aria-label="Legend">
        {Object.values(SERIES).map((series) => (
          <li key={series.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: series.color }}
            />
            {series.label}
          </li>
        ))}
      </ul>

      <div className="flex gap-2" aria-hidden="true" data-testid="activity-plot">
        <div className="relative w-10 shrink-0 text-right text-xs text-slate-600 tabular-nums">
          <div className="relative" style={{ height: PLOT_HEIGHT }}>
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: max > 0 ? PLOT_HEIGHT - (tick / max) * PLOT_HEIGHT : PLOT_HEIGHT }}
              >
                {COMPACT.format(tick)}
              </span>
            ))}
          </div>
        </div>
        <div className="relative min-w-0 flex-1">
          <div
            className="pointer-events-none absolute inset-x-0 top-0"
            style={{ height: PLOT_HEIGHT }}
          >
            {ticks.map((tick) => (
              <div
                key={tick}
                className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-slate-400' : 'border-slate-200'}`}
                style={{ top: max > 0 ? PLOT_HEIGHT - (tick / max) * PLOT_HEIGHT : PLOT_HEIGHT }}
              />
            ))}
          </div>
          <div
            className="relative grid"
            style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}
          >
            {months.map((month, index) => (
              <MonthColumn
                key={month.key}
                month={month}
                max={max}
                active={active === month.key}
                align={index === 0 ? 'start' : index === months.length - 1 ? 'end' : 'center'}
                onEnter={() => setActive(month.key)}
                onLeave={() => setActive((current) => (current === month.key ? null : current))}
              />
            ))}
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-600">
        Amounts in THB. Based on your last {ACTIVITY_SAMPLE_SIZE} completed transactions.
        {hasPartial && ` * ${PARTIAL_FOOTNOTE}`}
      </p>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-primary-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
          Show the figures
        </summary>
        <table className="mt-2 w-full text-left text-sm">
          <caption className="sr-only">Money in and money out by month</caption>
          <thead>
            <tr className="border-b border-slate-200 text-slate-600">
              <th scope="col" className="py-1 pr-4 font-medium">
                Month
              </th>
              <th scope="col" className="py-1 pr-4 text-right font-medium">
                {SERIES.moneyIn.label}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {SERIES.moneyOut.label}
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.key} className="border-b border-slate-100 last:border-0">
                <th scope="row" className="py-1 pr-4 font-normal">
                  {month.longLabel}
                </th>
                {month.coverage === 'none' ? (
                  <td colSpan={2} className="py-1 text-right text-slate-600">
                    {NOT_COVERED}
                  </td>
                ) : (
                  <>
                    <td className="py-1 pr-4 text-right tabular-nums">
                      {month.coverage === 'partial' && 'at least '}
                      {money(month.moneyIn)}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {month.coverage === 'partial' && 'at least '}
                      {money(month.moneyOut)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function MonthColumn({
  month,
  max,
  active,
  align,
  onEnter,
  onLeave,
}: {
  month: MonthActivity;
  max: number;
  active: boolean;
  align: 'start' | 'center' | 'end';
  onEnter: () => void;
  onLeave: () => void;
}) {
  const left = (COLUMN_WIDTH - (2 * BAR_WIDTH + BAR_GAP)) / 2;
  const inHeight = barHeight(month.moneyIn, max);
  const outHeight = barHeight(month.moneyOut, max);
  const position =
    align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2';

  return (
    <div
      className={`relative flex flex-col items-center ${active ? 'bg-slate-50' : ''}`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      data-month={month.key}
    >
      <div className="relative flex w-full justify-center" style={{ height: PLOT_HEIGHT }}>
        {month.coverage === 'none' ? (
          <span className="self-end pb-1 text-center text-[11px] leading-tight text-slate-500">
            {NOT_COVERED}
          </span>
        ) : (
          <svg
            width={COLUMN_WIDTH}
            height={PLOT_HEIGHT}
            viewBox={`0 0 ${COLUMN_WIDTH} ${PLOT_HEIGHT}`}
            className="overflow-visible"
          >
            {inHeight > 0 && (
              <path d={barPath(left, inHeight)} fill={SERIES.moneyIn.color} data-series="in" />
            )}
            {outHeight > 0 && (
              <path
                d={barPath(left + BAR_WIDTH + BAR_GAP, outHeight)}
                fill={SERIES.moneyOut.color}
                data-series="out"
              />
            )}
          </svg>
        )}
      </div>
      <span className="mt-1 text-xs text-slate-600">
        {month.shortLabel}
        {month.coverage === 'partial' && '*'}
      </span>
      {active && (
        <div
          className={`absolute bottom-full z-10 mb-1 w-max max-w-56 rounded-md border border-slate-200 bg-white p-2 text-xs shadow-card ${position}`}
        >
          <p className="font-semibold text-slate-900">{month.longLabel}</p>
          {month.coverage === 'none' ? (
            <p className="text-slate-600">{NOT_COVERED}</p>
          ) : (
            <>
              <p className="text-slate-700 tabular-nums">
                {SERIES.moneyIn.label}: {month.coverage === 'partial' && 'at least '}
                {money(month.moneyIn)}
              </p>
              <p className="text-slate-700 tabular-nums">
                {SERIES.moneyOut.label}: {month.coverage === 'partial' && 'at least '}
                {money(month.moneyOut)}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
