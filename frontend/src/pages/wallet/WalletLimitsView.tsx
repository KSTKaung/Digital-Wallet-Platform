import type { DescribedError } from '../../api/errorMessages';
import type { WalletLimits } from '../../api/wallet';
import { formatCalendarDate } from '../../format/dateTime';
import { formatMoney } from '../../format/money';

export type LimitOperation = 'transfer' | 'deposit' | 'withdrawal';

type AmountKey = keyof Omit<WalletLimits, 'currency' | 'limitDate'>;

interface OperationKeys {
  label: string;
  min: AmountKey;
  single: AmountKey;
  daily: AmountKey;
  used: AmountKey;
  remaining: AmountKey;
  /** Only transfers hold an amount for review (MVP-ADR-24). */
  reserved?: AmountKey;
}

const KEYS: Readonly<Record<LimitOperation, OperationKeys>> = {
  transfer: {
    label: 'Transfer',
    min: 'minTransfer',
    single: 'singleTransfer',
    daily: 'dailyTransfer',
    used: 'usedTransfer',
    remaining: 'remainingTransfer',
    reserved: 'reservedTransfer',
  },
  deposit: {
    label: 'Deposit',
    min: 'minDeposit',
    single: 'singleDeposit',
    daily: 'dailyDeposit',
    used: 'usedDeposit',
    remaining: 'remainingDeposit',
  },
  withdrawal: {
    label: 'Withdrawal',
    min: 'minWithdrawal',
    single: 'singleWithdrawal',
    daily: 'dailyWithdrawal',
    used: 'usedWithdrawal',
    remaining: 'remainingWithdrawal',
  },
};

/** The amount held for review today; 0 for an operation that does not hold. */
function heldToday(limits: WalletLimits, keys: OperationKeys): number {
  return keys.reserved ? limits[keys.reserved] : 0;
}

/**
 * Used today as the server counts it against the daily limit: completed movements plus the
 * transfers held for review (B15-Q3). Added in whole satang, so 0.1 + 0.2 stays 0.30.
 */
function usedToday(limits: WalletLimits, keys: OperationKeys): number {
  return (Math.round(limits[keys.used] * 100) + Math.round(heldToday(limits, keys) * 100)) / 100;
}

/** "Used today" with, on Transfer, the part held for review. */
function UsedToday({ limits, keys }: { limits: WalletLimits; keys: OperationKeys }) {
  const held = heldToday(limits, keys);
  return (
    <>
      {formatMoney(usedToday(limits, keys), limits.currency)}
      {held > 0 && (
        <span className="block text-xs text-slate-600">
          includes {formatMoney(held, limits.currency)} held for review
        </span>
      )}
    </>
  );
}

/**
 * Which day "today" is: the server's Bangkok day (MVP-ADR-22), not the browser's. Held transfers
 * are named only where they count: the whole table (no `operation`) and Transfer.
 */
function TodayNote({ limits, operation }: { limits: WalletLimits; operation?: LimitOperation }) {
  const day = formatCalendarDate(limits.limitDate);
  return (
    <p className="text-sm text-slate-600">
      {operation === undefined || operation === 'transfer'
        ? 'Used today counts completed movements and transfers held for review'
        : `Used today counts completed ${operation === 'deposit' ? 'deposits' : 'withdrawals'}`}
      {day ? ` on ${day} (Bangkok)` : ''}. Left today is what the daily limit still allows.
    </p>
  );
}

export const LIMITS_NOTE =
  'Daily limits count per Bangkok calendar day and reset at midnight Bangkok time. The server checks every request against them.';

function LimitsUnavailable({ error }: { error: DescribedError | null }) {
  return (
    <p className="text-sm text-slate-700">
      Your limits could not be loaded.{error ? ` ${error.message}` : ''}
      {error?.correlationId && (
        <>
          {' '}
          Reference: <span className="font-mono">{error.correlationId}</span>
        </>
      )}
    </p>
  );
}

/** Every operation's limits in one table (dashboard). Information only (D8). */
export function LimitsTable({
  limits,
  error,
}: {
  limits: WalletLimits | null;
  error: DescribedError | null;
}) {
  if (!limits) {
    return <LimitsUnavailable error={error} />;
  }
  const operations: LimitOperation[] = ['deposit', 'withdrawal', 'transfer'];
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Your limits</caption>
          <thead>
            <tr className="border-b border-slate-300">
              <th scope="col" className="py-2 pr-4 font-medium">
                Operation
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Minimum
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Per transaction
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Per day
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Used today
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Left today
              </th>
            </tr>
          </thead>
          <tbody>
            {operations.map((operation) => {
              const keys = KEYS[operation];
              return (
                <tr key={operation} className="border-b border-slate-200 last:border-0">
                  <th scope="row" className="py-2 pr-4 font-medium">
                    {keys.label}
                  </th>
                  <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(limits[keys.min], limits.currency)}
                  </td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(limits[keys.single], limits.currency)}
                  </td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(limits[keys.daily], limits.currency)}
                  </td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                    <UsedToday limits={limits} keys={keys} />
                  </td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(limits[keys.remaining], limits.currency)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TodayNote limits={limits} />
      <p className="text-sm text-slate-600">{LIMITS_NOTE}</p>
    </>
  );
}

/** One operation's limits (deposit, withdrawal and transfer pages). Information only (D8). */
export function OperationLimits({
  operation,
  limits,
  error,
}: {
  operation: LimitOperation;
  limits: WalletLimits | null;
  error: DescribedError | null;
}) {
  if (!limits) {
    return <LimitsUnavailable error={error} />;
  }
  const keys = KEYS[operation];
  return (
    <>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="font-medium">Minimum</dt>
        <dd className="tabular-nums">{formatMoney(limits[keys.min], limits.currency)}</dd>
        <dt className="font-medium">Per transaction</dt>
        <dd className="tabular-nums">{formatMoney(limits[keys.single], limits.currency)}</dd>
        <dt className="font-medium">Per day</dt>
        <dd className="tabular-nums">{formatMoney(limits[keys.daily], limits.currency)}</dd>
        <dt className="font-medium">Used today</dt>
        <dd className="tabular-nums">
          <UsedToday limits={limits} keys={keys} />
        </dd>
        <dt className="font-medium">Left today</dt>
        <dd className="tabular-nums">{formatMoney(limits[keys.remaining], limits.currency)}</dd>
      </dl>
      <TodayNote limits={limits} operation={operation} />
      <p className="text-sm text-slate-600">{LIMITS_NOTE}</p>
    </>
  );
}
