import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listTransactions, type Transaction } from '../../api/transactions';
import { getMovement, type MovementKind } from '../../api/wallet';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { RefreshButton } from '../../components/RefreshButton';
import { SelectField } from '../../components/SelectField';
import { TextField } from '../../components/TextField';
import { useLoad, usePageParam } from '../../components/dataHooks';
import { Dialog } from '../../components/Dialog';
import { EmptyState } from '../../components/EmptyState';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Pager } from '../../components/Pager';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { SIMULATED_BANK_LABEL } from '../../components/MoneyReview';
import { LedgerStatusChip } from '../wallet/WalletChips';
import { movementStatusLabel, SIMULATED_MONEY_NOTE } from '../wallet/walletText';
import { TransactionsLayout } from './TransactionsLayout';
import {
  filterErrors,
  hasFilters,
  NO_FILTERS,
  readFilters,
  toQuery,
  TYPE_OPTIONS,
  writeFilters,
  type HistoryFilters,
} from './historyFilters';
import { signedAmount, transactionFlow, transactionTypeLabel } from './transactionText';

export const TRANSFER_ITEM_NOTE =
  'The other party and the status of this transfer are on the Transfers tab.';
export const TRANSFER_RECEIPT_NOTE =
  'The other party, the description and the status of this transfer are on its own page.';

/**
 * The Activity tab of the Transactions section (`/transactions`; doc 02 §2.4 "MVP history";
 * MVP-ADR-11; documentations/08 B7-Q1): the caller's completed movements from the ledger, newest
 * first. Before KYC approval the server answers an empty page. The page number is in `?page=`; the
 * filters (type, From and To, Bangkok days) in `?type=&from=&to=`, applied by the server (§4R).
 * Each row opens a detail dialog (B7-Q2): the item's own fields, and through its `movementId` the
 * deposit's or withdrawal's own record or a link to the transfer's page (§4P, G3).
 * Refreshed by a button and on window focus (D7).
 */
export function TransactionsPage() {
  const [page, setPage] = usePageParam();
  const [params, setParams] = useSearchParams();
  const [moved, setMoved] = useState(false);
  const filters = readFilters(params);
  const filterKey = `${filters.type}|${filters.from}|${filters.to}`;
  const applyFilters = useCallback(
    (next: HistoryFilters) => {
      setMoved(false);
      setParams((current) => writeFilters(current, next));
    },
    [setParams],
  );

  return (
    <TransactionsLayout>
      <p className="text-slate-700">
        Completed deposits, withdrawals and transfers. Transfers that are held, cancelled or refused
        are listed under Transfers.
      </p>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      <HistoryFilterForm key={filterKey} applied={filters} onApply={applyFilters} />
      <TransactionList
        key={`${page}|${filterKey}`}
        page={page}
        filters={filters}
        onClearFilters={() => applyFilters(NO_FILTERS)}
        focusHeading={moved}
        onPage={(next) => {
          setMoved(true);
          setPage(next);
        }}
      />
    </TransactionsLayout>
  );
}

/**
 * Type, From and To. Apply sends them to the URL (the list reloads from the server, page 1);
 * Clear removes them. A From after To is said at the field before any request (P17-Q3).
 */
function HistoryFilterForm({
  applied,
  onApply,
}: {
  applied: HistoryFilters;
  onApply: (filters: HistoryFilters) => void;
}) {
  const [draft, setDraft] = useState<HistoryFilters>(applied);
  const [errors, setErrors] = useState<{ from?: string }>({});
  const hintId = useId();
  const update = (key: keyof HistoryFilters, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors({});
  };
  const apply = (event: FormEvent) => {
    event.preventDefault();
    const invalid = filterErrors(draft);
    setErrors(invalid);
    if (invalid.from === undefined) {
      onApply(draft);
    }
  };

  return (
    <Card as="div">
      <form
        onSubmit={apply}
        noValidate
        aria-label="Transaction filters"
        aria-describedby={hintId}
        className="space-y-4"
      >
        <p id={hintId} className="text-sm text-slate-600">
          All filters are optional. Days are Bangkok calendar days, From and To included.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField
            label="Type"
            name="type"
            value={draft.type}
            onChange={(value) => update('type', value)}
            options={TYPE_OPTIONS}
          />
          <TextField
            label="From"
            name="from"
            type="date"
            autoComplete="off"
            value={draft.from}
            onChange={(value) => update('from', value)}
            error={errors.from}
          />
          <TextField
            label="To"
            name="to"
            type="date"
            autoComplete="off"
            value={draft.to}
            onChange={(value) => update('to', value)}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Apply</Button>
          {(hasFilters(applied) || hasFilters(draft)) && (
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(NO_FILTERS);
                setErrors({});
                onApply(NO_FILTERS);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function TransactionList({
  page,
  filters,
  onClearFilters,
  focusHeading,
  onPage,
}: {
  page: number;
  filters: HistoryFilters;
  onClearFilters: () => void;
  focusHeading: boolean;
  onPage: (page: number) => void;
}) {
  const { type, from, to } = filters;
  const fetcher = useCallback(
    (signal: AbortSignal) =>
      listTransactions({ page: page - 1 }, signal, toQuery({ type, from, to })),
    [page, type, from, to],
  );
  const filtered = hasFilters(filters);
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
        {load.kind === 'loaded' && <RefreshButton onClick={reload} busy={refreshing} />}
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
          <TransactionTable
            items={load.data.items ?? []}
            page={page}
            onPage={onPage}
            filtered={filtered}
            onClearFilters={onClearFilters}
          />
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
  filtered,
  onClearFilters,
}: {
  items: Transaction[];
  page: number;
  onPage: (page: number) => void;
  filtered: boolean;
  onClearFilters: () => void;
}) {
  const [open, setOpen] = useState<Transaction | null>(null);

  // A list page's empty state is an EmptyState (spec 07 F20, B14-Q5).
  if (items.length === 0) {
    return page > 1 ? (
      <EmptyState
        title="There are no transactions on this page."
        action={
          <Button variant="secondary" size="sm" onClick={() => onPage(1)}>
            Go to the first page
          </Button>
        }
      />
    ) : filtered ? (
      <EmptyState
        title="No transactions match these filters."
        action={
          <Button variant="secondary" size="sm" onClick={onClearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
      <EmptyState title="No transactions yet." />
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
                <td className="py-2 pr-4 font-mono break-all">{item.reference ?? '—'}</td>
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
 * One history item in a dialog (B7-Q2). A deposit or a withdrawal names the simulated bank by
 * direction (B5-Q7) and loads its own record by `movementId` (wallet number, status, the deposit's
 * note; §4P P15-Q7); the item's fields stay on screen while it loads or if it fails. A transfer
 * links to its own page (`/transfers/:id`), or to the Transfers tab when the item has no
 * `movementId` (the record was not found, P15-Q5).
 */
function TransactionDetail({ item, onClose }: { item: Transaction | null; onClose: () => void }) {
  const bank = item?.type === 'DEPOSIT' ? 'From' : item?.type === 'WITHDRAWAL' ? 'To' : null;
  const isTransfer = item?.type === 'TRANSFER_IN' || item?.type === 'TRANSFER_OUT';
  const movementId = item?.movementId ?? null;
  const kind: MovementKind | null =
    item?.type === 'DEPOSIT' || item?.type === 'WITHDRAWAL' ? item.type : null;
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
        <Button ref={closeRef} variant="secondary" onClick={onClose}>
          Close
        </Button>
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
              <span className="font-mono break-all">{item.reference ?? '—'}</span>
              <CopyButton value={item.reference} label="reference" inline />
            </dd>
            <dt className="font-medium">Ledger</dt>
            <dd>
              <LedgerStatusChip status={item.ledgerStatus} />
            </dd>
          </dl>
          {kind && movementId && <MovementRecord key={movementId} kind={kind} id={movementId} />}
          {isTransfer &&
            (movementId ? (
              <p className="text-sm text-slate-700">
                {TRANSFER_RECEIPT_NOTE}{' '}
                <Link to={`/transfers/${encodeURIComponent(movementId)}`} className={LINK_CLASSES}>
                  View transfer
                </Link>
              </p>
            ) : (
              <p className="text-sm text-slate-700">
                {TRANSFER_ITEM_NOTE}{' '}
                <Link to="/transfers" className={LINK_CLASSES}>
                  Go to Transfers
                </Link>
              </p>
            ))}
          <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
        </div>
      )}
    </Dialog>
  );
}

/**
 * The deposit's or withdrawal's own record (`GET /wallet/deposits/{id}` or
 * `/wallet/withdrawals/{id}`, §4P): the wallet it moved, its status and, for a deposit, the note
 * the customer typed. Rendered as text, never as markup.
 */
function MovementRecord({ kind, id }: { kind: MovementKind; id: string }) {
  const fetcher = useCallback((signal: AbortSignal) => getMovement(kind, id, signal), [kind, id]);
  const { load, retry } = useLoad(fetcher);

  if (load.kind === 'loading') {
    return <LoadingSkeleton label="Loading the details…" lines={2} />;
  }
  if (load.kind === 'error') {
    return (
      <LoadErrorNotice error={load.error}>
        <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
          Try again
        </Button>
      </LoadErrorNotice>
    );
  }
  const record = load.data;
  return (
    <dl
      aria-label="Record details"
      className="grid grid-cols-1 gap-x-4 gap-y-2 border-t border-slate-200 pt-3 sm:grid-cols-[auto_1fr]"
    >
      <dt className="font-medium">Wallet</dt>
      <dd className="font-mono">{record.walletNumber ?? '—'}</dd>
      <dt className="font-medium">Status</dt>
      <dd>{movementStatusLabel(record.status)}</dd>
      {kind === 'DEPOSIT' && (
        <>
          <dt className="font-medium">Note</dt>
          <dd className="break-words whitespace-pre-wrap">{record.note ?? 'No note'}</dd>
        </>
      )}
    </dl>
  );
}
