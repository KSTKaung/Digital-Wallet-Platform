import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { listTransactions, type Transaction } from '../../api/transactions';
import { BangkokTime } from '../../components/BangkokTime';
import { Button, buttonClasses } from '../../components/Button';
import { Card } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { useLoad, usePageParam } from '../../components/dataHooks';
import { Dialog } from '../../components/Dialog';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { SIMULATED_BANK_LABEL } from '../../components/MoneyReview';
import { LedgerStatusChip } from '../wallet/WalletChips';
import { SIMULATED_MONEY_NOTE } from '../wallet/walletText';
import { TransactionsLayout } from './TransactionsLayout';
import { signedAmount, transactionFlow, transactionTypeLabel } from './transactionText';

export const TRANSFER_ITEM_NOTE =
  'The other party and the status of this transfer are on the Transfers tab.';

/**
 * The Activity tab of the Transactions section (`/transactions`; doc 02 §2.4 "MVP history";
 * MVP-ADR-11; documentations/08 B7-Q1): the caller's completed movements from the ledger, newest
 * first. Before KYC approval the server answers an empty page. The page number is in `?page=`.
 * Each row opens a detail dialog with the item's own fields (B7-Q2; no detail endpoint, G3).
 * Refreshed by a button and on window focus (D7).
 */
export function TransactionsPage() {
  const [page, setPage] = usePageParam();
  const [moved, setMoved] = useState(false);

  return (
    <TransactionsLayout>
      <p className="text-slate-700">
        Completed deposits, withdrawals and transfers. Transfers that are held, cancelled or refused
        are listed under Transfers.
      </p>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      <TransactionList
        key={page}
        page={page}
        focusHeading={moved}
        onPage={(next) => {
          setMoved(true);
          setPage(next);
        }}
      />
    </TransactionsLayout>
  );
}

function TransactionList({
  page,
  focusHeading,
  onPage,
}: {
  page: number;
  focusHeading: boolean;
  onPage: (page: number) => void;
}) {
  const fetcher = useCallback(
    (signal: AbortSignal) => listTransactions({ page: page - 1 }, signal),
    [page],
  );
  const { load, refreshing, refreshError, reload, retry } = useLoad(fetcher);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, focusHeading);

  return (
    <Card aria-labelledby="transactions-list-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="transactions-list-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-slate-900 focus:outline-none"
        >
          Transactions, page {page}
        </h2>
        {load.kind === 'loaded' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={reload}
            busy={refreshing}
            busyText="Refreshing…"
          >
            Refresh
          </Button>
        )}
      </div>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading your history…" />}
      {load.kind === 'error' && (
        <LoadErrorNotice error={load.error}>
          <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          {refreshError && <RefreshFailed error={refreshError.error} what="history" />}
          <TransactionTable items={load.data.items ?? []} page={page} onPage={onPage} />
          <Pager
            label="History pages"
            page={page}
            totalPages={load.data.page?.totalPages ?? 0}
            onPage={onPage}
          />
        </>
      )}
    </Card>
  );
}

function flowLabel(item: Pick<Transaction, 'type'>): string {
  const flow = transactionFlow(item);
  if (flow === 'in') {
    return 'Money in';
  }
  return flow === 'out' ? 'Money out' : '—';
}

function TransactionTable({
  items,
  page,
  onPage,
}: {
  items: Transaction[];
  page: number;
  onPage: (page: number) => void;
}) {
  const [open, setOpen] = useState<Transaction | null>(null);

  if (items.length === 0) {
    return page > 1 ? (
      <div className="space-y-2">
        <p>There are no transactions on this page.</p>
        <Button variant="secondary" size="sm" onClick={() => onPage(1)}>
          Go to the first page
        </Button>
      </div>
    ) : (
      <p>No transactions yet.</p>
    );
  }
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Your transactions, newest first</caption>
          <thead>
            <tr className="border-b border-slate-300 text-slate-600">
              <th scope="col" className="py-2 pr-4 font-medium">
                Posted
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Type
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                In or out
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Reference
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Ledger
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={`${item.reference ?? ''}-${item.type ?? ''}-${index}`}
                className="border-b border-slate-200 align-top last:border-0"
              >
                <td className="py-2 pr-4">
                  <BangkokTime value={item.postedAt} />
                </td>
                <td className="py-2 pr-4">{transactionTypeLabel(item)}</td>
                <td className="py-2 pr-4">{flowLabel(item)}</td>
                <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                  {signedAmount(item)}
                </td>
                <td className="py-2 pr-4 break-all">{item.reference ?? '—'}</td>
                <td className="py-2 pr-4">
                  <LedgerStatusChip status={item.ledgerStatus} />
                </td>
                <td className="py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setOpen(item)}
                    aria-label={`Details of ${item.reference ?? 'this transaction'}`}
                  >
                    Details
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TransactionDetail item={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * One history item in a dialog (B7-Q2): only the fields the list already has. A deposit or a
 * withdrawal names the simulated bank by direction (B5-Q7); a transfer points to the Transfers tab
 * for its other party and status, as a history item carries no transfer id (G3).
 */
function TransactionDetail({ item, onClose }: { item: Transaction | null; onClose: () => void }) {
  const bank = item?.type === 'DEPOSIT' ? 'From' : item?.type === 'WITHDRAWAL' ? 'To' : null;
  const isTransfer = item?.type === 'TRANSFER_IN' || item?.type === 'TRANSFER_OUT';
  // Focus starts on Close, so an Enter or Space out of habit neither copies nor leaves the page.
  // A plain button: Button does not take a ref.
  const closeRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      title={item ? transactionTypeLabel(item) : 'Transaction'}
      initialFocusRef={closeRef}
      footer={
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className={buttonClasses({ variant: 'secondary' })}
        >
          Close
        </button>
      }
    >
      {item && (
        <div className="space-y-4">
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            <dt className="text-sm font-medium text-slate-600 sm:pt-1.5">Amount</dt>
            <dd className="text-2xl font-semibold text-slate-900 tabular-nums">
              {signedAmount(item)}
            </dd>
            <dt className="font-medium">In or out</dt>
            <dd>{flowLabel(item)}</dd>
            {bank && (
              <>
                <dt className="font-medium">{bank}</dt>
                <dd>{SIMULATED_BANK_LABEL}</dd>
              </>
            )}
            <dt className="font-medium">Posted</dt>
            <dd>
              <BangkokTime value={item.postedAt} />
            </dd>
            <dt className="font-medium">Reference</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <span className="break-all">{item.reference ?? '—'}</span>
              <CopyButton value={item.reference} label="reference" inline />
            </dd>
            <dt className="font-medium">Ledger</dt>
            <dd>
              <LedgerStatusChip status={item.ledgerStatus} />
            </dd>
          </dl>
          {isTransfer && (
            <p className="text-sm text-slate-700">
              {TRANSFER_ITEM_NOTE}{' '}
              <Link to="/transfers" className={LINK_CLASSES}>
                Go to Transfers
              </Link>
            </p>
          )}
          <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
        </div>
      )}
    </Dialog>
  );
}
