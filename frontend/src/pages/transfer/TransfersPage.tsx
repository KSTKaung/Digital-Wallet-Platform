import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { listTransfers, type Transfer } from '../../api/transfers';
import { BangkokTime } from '../../components/BangkokTime';
import { RefreshButton } from '../../components/RefreshButton';
import { useLoad, usePageParam } from '../../components/dataHooks';
import { EmptyState } from '../../components/EmptyState';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingSkeleton } from '../../components/Skeleton';
import { DecisionNotices } from '../../decisions/DecisionNotices';
import { TransactionsLayout } from '../transactions/TransactionsLayout';
import { TransferLedger, TransferStatusChip } from './TransferParts';
import {
  counterpartyPrefix,
  counterpartyText,
  directionLabel,
  rejectionReasonText,
  signedTransferAmount,
} from './transferText';

/**
 * The Transfers tab of the Transactions section (documentations/08 B7-Q1): the caller's transfers, newest first (doc 02 §2.4): sent ones in every status, received ones
 * once completed. The page number is in `?page=` (not sensitive). Refreshed by a button and on
 * window focus (D7).
 */
export function TransfersPage() {
  const [page, setPage] = usePageParam();
  const [moved, setMoved] = useState(false);

  return (
    <TransactionsLayout
      actions={
        <Link to="/transfer" className={LINK_CLASSES}>
          Make a transfer
        </Link>
      }
    >
      <p className="text-slate-700">
        Transfers you sent, in every status, and transfers you received once completed.
      </p>
      <DecisionNotices kinds={['transfer']} />
      <TransferList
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

function TransferList({
  page,
  focusHeading,
  onPage,
}: {
  page: number;
  focusHeading: boolean;
  onPage: (page: number) => void;
}) {
  const fetcher = useCallback(
    (signal: AbortSignal) => listTransfers({ page: page - 1 }, signal),
    [page],
  );
  const { load, refreshing, refreshError, reload, retry } = useLoad(fetcher);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, focusHeading);

  return (
    <Card aria-labelledby="transfers-list-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="transfers-list-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-slate-900 focus:outline-none"
        >
          Your transfers, page {page}
        </h2>
        {load.kind === 'loaded' && <RefreshButton onClick={reload} busy={refreshing} />}
      </div>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading your transfers…" />}
      {load.kind === 'error' && (
        <LoadErrorNotice error={load.error}>
          <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          {refreshError && <RefreshFailed error={refreshError.error} what="transfers" />}
          <TransferTable items={load.data.items ?? []} page={page} onPage={onPage} />
          <Pager
            label="Transfer pages"
            page={page}
            totalPages={load.data.page?.totalPages ?? 0}
            onPage={onPage}
          />
        </>
      )}
    </Card>
  );
}

function TransferTable({
  items,
  page,
  onPage,
}: {
  items: Transfer[];
  page: number;
  onPage: (page: number) => void;
}) {
  // A list page's empty state is an EmptyState (spec 07 F20, B14-Q5).
  if (items.length === 0) {
    return page > 1 ? (
      <EmptyState
        title="There are no transfers on this page."
        action={
          <Button variant="secondary" size="sm" onClick={() => onPage(1)}>
            Go to the first page
          </Button>
        }
      />
    ) : (
      <EmptyState title="No transfers yet." />
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Your transfers, newest first</caption>
        <thead>
          <tr className="border-b border-slate-300 text-slate-600">
            <th scope="col" className="py-2 pr-4 font-medium">
              Created
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Direction
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Other party
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Amount
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Status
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
          {items.map((transfer, index) => {
            const rejection =
              transfer.status === 'REJECTED' ? rejectionReasonText(transfer.rejectionReason) : null;
            return (
              <tr
                key={transfer.id ?? index}
                className="border-b border-slate-200 align-top last:border-0"
              >
                <td className="py-2 pr-4">
                  <BangkokTime value={transfer.createdAt} />
                </td>
                <td className="py-2 pr-4">{directionLabel(transfer.direction)}</td>
                <td className="py-2 pr-4">
                  <span className="sr-only">{counterpartyPrefix(transfer.direction)}:</span>{' '}
                  {counterpartyText(transfer.counterparty)}
                </td>
                <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                  {signedTransferAmount(transfer)}
                </td>
                <td className="py-2 pr-4">
                  <TransferStatusChip status={transfer.status} />
                  {rejection && <p className="mt-1">{rejection}</p>}
                </td>
                <td className="py-2 pr-4">
                  <TransferLedger status={transfer.ledgerStatus} />
                </td>
                <td className="py-2">
                  {transfer.id !== undefined && (
                    <Link
                      to={`/transfers/${encodeURIComponent(transfer.id)}`}
                      className={LINK_CLASSES}
                    >
                      Details{' '}
                      <span className="sr-only">of transfer {transfer.reference ?? ''}</span>
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
