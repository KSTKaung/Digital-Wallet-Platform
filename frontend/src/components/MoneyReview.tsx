import type { ReactNode } from 'react';
import { CURRENCY, formatMoney } from '../format/money';

/** The fixed funding line of a deposit or withdrawal review (UI-B5, U6): no bank or card to choose. */
export const SIMULATED_BANK_LABEL = 'Simulated bank (demo)';

/**
 * The body of a money review step: the amount large and in tabular figures, then, for a deposit
 * ("From") or a withdrawal ("To"), the fixed line "Simulated bank (demo)", then the detail rows
 * the page passes as `<dt>`/`<dd>` pairs. A transfer passes no `bank`: no bank is involved.
 * Display only: the amount is the canonical text the request will send.
 */
export function MoneyReview({
  amount,
  bank,
  children,
}: {
  amount: string;
  /** Direction of the simulated bank line; leave out for a wallet-to-wallet transfer. */
  bank?: 'from' | 'to';
  children?: ReactNode;
}) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
      <dt className="text-sm font-medium text-slate-600 sm:pt-2">Amount</dt>
      <dd className="text-3xl font-semibold text-slate-900 tabular-nums">
        {formatMoney(amount, CURRENCY)}
      </dd>
      {bank && (
        <>
          <dt className="font-medium">{bank === 'from' ? 'From' : 'To'}</dt>
          <dd>{SIMULATED_BANK_LABEL}</dd>
        </>
      )}
      {children}
    </dl>
  );
}
