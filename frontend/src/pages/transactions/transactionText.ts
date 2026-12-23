// Wording for history items, shared by the History page and the Overview (doc 02 §2.4 "MVP
// history"; MVP-ADR-11).

import type { Transaction } from '../../api/transactions';
import { formatMoney } from '../../format/money';

/** The documented item types: a label and the side of the entry. */
export const TRANSACTION_TYPE_TEXT: Readonly<
  Record<string, { label: string; flow: 'in' | 'out' }>
> = {
  DEPOSIT: { label: 'Deposit', flow: 'in' },
  WITHDRAWAL: { label: 'Withdrawal', flow: 'out' },
  TRANSFER_IN: { label: 'Transfer received', flow: 'in' },
  TRANSFER_OUT: { label: 'Transfer sent', flow: 'out' },
};

/** The item's type label; an unknown type is shown as sent. */
export function transactionTypeLabel(item: Pick<Transaction, 'type'>): string {
  return (item.type && TRANSACTION_TYPE_TEXT[item.type]?.label) ?? item.type ?? 'Unknown';
}

export function transactionFlow(item: Pick<Transaction, 'type'>): 'in' | 'out' | undefined {
  return item.type ? TRANSACTION_TYPE_TEXT[item.type]?.flow : undefined;
}

/** "+150.00 THB" for money in, "−150.00 THB" for money out; unknown types without a sign. */
export function signedAmount(item: Pick<Transaction, 'type' | 'amount' | 'currency'>): string {
  const money = formatMoney(item.amount, item.currency);
  const flow = transactionFlow(item);
  if (flow === 'in') {
    return `+${money}`;
  }
  return flow === 'out' ? `−${money}` : money;
}
