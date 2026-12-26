import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import type { DescribedError } from '../../api/errorMessages';
import { getTransfer, type Transfer } from '../../api/transfers';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { useLoad } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { CheckIcon } from '../../components/icons';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { formatMoney } from '../../format/money';
import { SIMULATED_MONEY_NOTE } from '../wallet/walletText';
import { CancelTransfer } from './CancelTransfer';
import { TransferLedger, TransferStatusChip } from './TransferParts';
import {
  counterpartyText,
  directionLabel,
  HELD_FOR_REVIEW_NOTE,
  REFUSED_DETAIL_SUPPORT_HINT,
  REFUSED_NO_MONEY_NOTE,
  rejectionReasonText,
  signedTransferAmount,
  TRANSFER_NOT_FOUND_MESSAGE,
} from './transferText';

export const RECEIPT_TITLE = 'Transfer receipt';
export const DETAILS_TITLE = 'Transfer details';
export const YOU = 'You';

/**
 * One transfer (`/transfers/:id`; the transfer id in the URL is not sensitive). A completed
 * transfer is shown as a receipt that can be printed; any other status as its details
 * (documentations/08 §4H.9 B7-Q3). A missing transfer and one the caller may not see are the same
 * `404` and get one message. A held transfer the caller sent can be cancelled. Refreshed by a
 * button and on window focus (D7).
 */
export function TransferDetailPage() {
  const { id = '' } = useParams();
  return (
    <section aria-labelledby="transfer-detail-heading" className="mx-auto max-w-xl space-y-4">
      <TransferDetail key={id} id={id} />
      <p className="print:hidden">
        <Link to="/transfers" className={LINK_CLASSES}>
          Back to your transfers
        </Link>
      </p>
    </section>
  );
}

/** Stable, so ErrorNotice does not refocus on every re-render. */
const NOT_FOUND_ERROR: DescribedError = { message: TRANSFER_NOT_FOUND_MESSAGE };

/** A `404`, or a `400` for an id that is not a transfer id: the same "not found". */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

function Heading({ title }: { title: string }) {
  return (
    <h1 id="transfer-detail-heading" className="text-xl font-semibold">
      {title}
    </h1>
  );
}

function TransferDetail({ id }: { id: string }) {
  const fetcher = useCallback((signal: AbortSignal) => getTransfer(id, signal), [id]);
  const { load, refreshing, refreshError, reload, retry, setData } = useLoad(fetcher);
  const completed = load.kind === 'loaded' && load.data.status === 'COMPLETED';

  // The heading row is the first child in every state, so the h1 that RouteFocus focused while
  // loading stays mounted (and focused) when the transfer arrives; only its text changes.
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Heading title={completed ? RECEIPT_TITLE : DETAILS_TITLE} />
      {load.kind === 'loaded' && (
        <div className="flex flex-wrap gap-2 print:hidden">
          {completed && (
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              Print receipt
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={reload}
            busy={refreshing}
            busyText="Refreshing…"
          >
            Refresh
          </Button>
        </div>
      )}
    </div>
  );

  if (load.kind === 'loading') {
    return (
      <>
        {header}
        <LoadingSkeleton label="Loading the transfer…" />
      </>
    );
  }
  if (load.kind === 'error') {
    return (
      <>
        {header}
        {isNotFound(load.error) ? (
          <ErrorNotice error={NOT_FOUND_ERROR} />
        ) : (
          <LoadErrorNotice error={load.error}>
            <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
              Try again
            </Button>
          </LoadErrorNotice>
        )}
      </>
    );
  }

  const transfer = load.data;
  return (
    <>
      {header}
      {refreshError && <RefreshFailed error={refreshError.error} what="transfer" />}
      <Card as="div" className="space-y-4 print:border-slate-400 print:shadow-none">
        <Receipt transfer={transfer} />
        <CancelTransfer
          transfer={transfer}
          onCancelled={setData}
          onStale={reload}
          headingLevel={2}
        />
        <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      </Card>
    </>
  );
}

/** Every customer-visible field of the transfer, as a receipt: amount first, then the parties. */
function Receipt({ transfer }: { transfer: Transfer }) {
  const sent = transfer.direction === 'SENT';
  const received = transfer.direction === 'RECEIVED';
  const other = counterpartyText(transfer.counterparty);
  const rejection =
    transfer.status === 'REJECTED' ? rejectionReasonText(transfer.rejectionReason) : null;
  return (
    <>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {transfer.status === 'COMPLETED' && <CheckIcon className="h-5 w-5 text-success-700" />}
          <TransferStatusChip status={transfer.status} />
        </div>
        {/* Signed only when the money moved: a held or unsuccessful transfer debited nothing. */}
        <p className="text-3xl font-semibold text-slate-900 tabular-nums">
          {transfer.status === 'COMPLETED'
            ? signedTransferAmount(transfer)
            : formatMoney(transfer.amount, transfer.currency)}
        </p>
      </div>
      {transfer.status === 'PENDING_REVIEW' && sent && (
        <p>
          {HELD_FOR_REVIEW_NOTE} Review deadline: <BangkokTime value={transfer.reviewExpiresAt} />.
        </p>
      )}
      {transfer.status === 'BLOCKED' && sent && (
        <div className="space-y-1">
          <p>{REFUSED_NO_MONEY_NOTE}</p>
          <p>{REFUSED_DETAIL_SUPPORT_HINT}</p>
        </div>
      )}
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
        {rejection && (
          <>
            <dt className="font-medium">Reason</dt>
            <dd>{rejection}</dd>
          </>
        )}
        <dt className="font-medium">Direction</dt>
        <dd>{directionLabel(transfer.direction)}</dd>
        <dt className="font-medium">From</dt>
        <dd>{sent ? YOU : received ? other : '—'}</dd>
        <dt className="font-medium">To</dt>
        <dd>{received ? YOU : sent ? other : '—'}</dd>
        <dt className="font-medium">Reference</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <span className="break-all">{transfer.reference ?? '—'}</span>
          <CopyButton value={transfer.reference} label="reference" />
        </dd>
        <dt className="font-medium">Created</dt>
        <dd>
          <BangkokTime value={transfer.createdAt} />
        </dd>
        {transfer.status === 'PENDING_REVIEW' && (
          <>
            <dt className="font-medium">Review deadline</dt>
            <dd>
              <BangkokTime value={transfer.reviewExpiresAt} />
            </dd>
          </>
        )}
        <dt className="font-medium">Ledger</dt>
        <dd>
          <TransferLedger status={transfer.ledgerStatus} />
        </dd>
      </dl>
    </>
  );
}
