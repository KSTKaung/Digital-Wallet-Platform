import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import {
  getTransferReview,
  type TransferReviewDetail,
  type TransferReviewHistory,
} from '../../api/admin';
import { ApiError } from '../../api/client';
import { STAFF_ERROR_OVERRIDES, type DescribedError } from '../../api/errorMessages';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { useLoad } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Notice } from '../../components/Notice';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { formatMoney } from '../../format/money';
import { TransferLedger, TransferStatusChip } from '../transfer/TransferParts';
import type { DecisionFact } from './DecisionFacts';
import { TransferDecision, type RefusalKind, type TransferDecisionKind } from './TransferDecision';
import {
  decidedByLabel,
  decisionMessage,
  isOverdue,
  OVERDUE_LABEL,
  reasonCategoryLabel,
  rejectionCategoryLabel,
  requestedActionLabel,
  reviewActionLabel,
  riskDecisionLabel,
  ruleLabel,
  systemReasonLabel,
  TRANSFER_REVIEW_NOT_FOUND_MESSAGE,
} from './transferReviewText';
import { formatRiskScore } from './riskScore';

/**
 * `/admin/transfer-reviews/:transferId` (COMPLIANCE_OFFICER): any transfer that was ever held for
 * review (doc 02 §2.7 "As built"), with the risk score and rules, both parties' legal names and
 * masked wallet numbers, and the review history. A missing id, a transfer that was never held and
 * a malformed id get one "not found" message. Approve and Reject are offered only while
 * `PENDING_REVIEW` (UI only: the server decides). Refreshed by a button and on window focus (D7).
 * Laid out as a header card with the status and amount, then one card per section
 * (documentations/08 §4H.10 B8-Q3); Copy only for the reference and the internal ids (B8-Q4).
 */
export function TransferReviewPage() {
  const { transferId = '' } = useParams();
  return (
    <section aria-labelledby="transfer-review-heading" className="mx-auto max-w-3xl space-y-4">
      <h1 id="transfer-review-heading" className="text-xl font-semibold">
        Transfer review
      </h1>
      <TransferReview key={transferId} transferId={transferId} />
      <p>
        <Link to="/admin/transfer-reviews" className={LINK_CLASSES}>
          Back to transfer reviews
        </Link>
      </p>
    </section>
  );
}

/** Stable, so ErrorNotice does not refocus on every re-render. */
const NOT_FOUND_ERROR: DescribedError = { message: TRANSFER_REVIEW_NOT_FOUND_MESSAGE };

/** A `404`, or a `400` for an id that is not a transfer id: the same "not found". */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

/** `done`: a decision answered `200`; its message follows the returned status (decisionMessage). */
type Notice = { kind: 'done'; message: string } | { kind: RefusalKind; error: DescribedError };

interface Loaded {
  transfer: TransferReviewDetail;
  /** When the answer arrived (Date.now()). */
  checkedAt: number;
}

function TransferReview({ transferId }: { transferId: string }) {
  // With the time the answer arrived, for the overdue marker (the render stays pure).
  const fetcher = useCallback(
    async (signal: AbortSignal): Promise<Loaded> => {
      const transfer = await getTransferReview(transferId, signal);
      return { transfer, checkedAt: Date.now() };
    },
    [transferId],
  );
  const { load, refreshing, refreshError, reload, retry, setData } = useLoad(fetcher);
  const [notice, setNotice] = useState<Notice | null>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useFocusOn(doneRef, notice?.kind === 'done' ? notice : null);

  const onStart = useCallback(() => setNotice(null), []);
  const onDecided = useCallback(
    (result: TransferReviewDetail, decision: TransferDecisionKind) => {
      setData({ transfer: result, checkedAt: Date.now() });
      setNotice({ kind: 'done', message: decisionMessage(decision, result.status) });
    },
    [setData],
  );
  const onRefused = useCallback(
    (error: DescribedError, kind: RefusalKind) => {
      setNotice({ kind, error });
      // A 409 means the transfer changed (or a late decision has just expired it); a 403 changed
      // nothing, so the detail on screen is still current.
      if (kind === 'stale') {
        reload();
      }
    },
    [reload],
  );

  if (load.kind === 'loading') {
    return <LoadingSkeleton label="Loading the transfer…" />;
  }
  if (load.kind === 'error') {
    if (isNotFound(load.error)) {
      return <ErrorNotice error={NOT_FOUND_ERROR} />;
    }
    return (
      <LoadErrorNotice error={load.error} overrides={STAFF_ERROR_OVERRIDES}>
        <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
          Try again
        </Button>
      </LoadErrorNotice>
    );
  }

  const { transfer, checkedAt } = load.data;
  const overdue =
    transfer.status === 'PENDING_REVIEW' && isOverdue(transfer.reviewExpiresAt, checkedAt);
  return (
    <div className="space-y-4">
      <Card as="div" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <TransferStatusChip status={transfer.status} />
              {overdue && <StatusChip tone="danger">{OVERDUE_LABEL}</StatusChip>}
            </div>
            <p className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatMoney(transfer.amount, transfer.currency)}
            </p>
          </div>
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
        {refreshError && (
          <RefreshFailed
            error={refreshError.error}
            what="transfer"
            overrides={STAFF_ERROR_OVERRIDES}
          />
        )}
        {notice?.kind === 'done' && (
          <Notice
            tone="success"
            ref={doneRef}
            tabIndex={-1}
            className="focus:outline-2 focus:outline-offset-2 focus:outline-primary-600"
          >
            <p className="font-medium">{notice.message}</p>
          </Notice>
        )}
        {(notice?.kind === 'stale' || notice?.kind === 'party') && (
          <ErrorNotice error={notice.error} />
        )}
      </Card>
      <TransferSection transfer={transfer} overdue={overdue} />
      <RiskSection transfer={transfer} />
      <PartiesSection transfer={transfer} />
      <HistorySection history={transfer.history ?? []} />
      {/* The decision comes after everything it is based on (spec 06 R10). */}
      {transfer.status === 'PENDING_REVIEW' && transfer.transferId !== undefined && (
        <TransferDecision
          transferId={transfer.transferId}
          facts={transferDecisionFacts(transfer)}
          onStart={onStart}
          onDecided={onDecided}
          onRefused={onRefused}
        />
      )}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-3">
      <dt className="font-medium">{term}</dt>
      <dd className="break-words sm:col-span-2">{children}</dd>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} className="space-y-2">
      <CardHeader title={title} id={id} />
      {children}
    </Card>
  );
}

/** A reference or internal id with a Copy button (B8-Q4). */
function Copyable({
  value,
  label,
  mono = false,
}: {
  value: string | null | undefined;
  label: string;
  mono?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className={mono ? 'font-mono break-all' : 'break-all'}>{value ?? '—'}</span>
      <CopyButton value={value} label={label} />
    </span>
  );
}

/** A code as sent, with its plain label when it has one. */
function Code({ code, label }: { code: string | null | undefined; label: string }) {
  if (!code) {
    return <>—</>;
  }
  return label === code ? (
    <span className="font-mono">{code}</span>
  ) : (
    <>
      {label} <span className="font-mono text-slate-600">({code})</span>
    </>
  );
}

function TransferSection({
  transfer,
  overdue,
}: {
  transfer: TransferReviewDetail;
  overdue: boolean;
}) {
  return (
    <Section id="transfer-review-transfer" title="Transfer">
      <dl className="space-y-2 text-sm">
        <Row term="Status">
          <TransferStatusChip status={transfer.status} />
        </Row>
        <Row term="Reference">
          <Copyable value={transfer.reference} label="reference" mono />
        </Row>
        <Row term="Amount">
          <span className="tabular-nums">{formatMoney(transfer.amount, transfer.currency)}</span>
        </Row>
        <Row term="Created">
          <BangkokTime value={transfer.createdAt} />
        </Row>
        <Row term="Held">
          <BangkokTime value={transfer.heldAt} />
        </Row>
        <Row term="Review deadline">
          <BangkokTime value={transfer.reviewExpiresAt} />
          {overdue && (
            <span className="ml-2">
              <StatusChip tone="danger">{OVERDUE_LABEL}</StatusChip>
            </span>
          )}
        </Row>
        <Row term="Decided">
          <BangkokTime value={transfer.decidedAt} fallback="Not decided yet" />
        </Row>
        <Row term="Rejection category (customer sees)">
          <Code
            code={transfer.rejectionReasonCategory}
            label={rejectionCategoryLabel(transfer.rejectionReasonCategory)}
          />
        </Row>
        <Row term="Ledger">
          <TransferLedger status={transfer.ledgerStatus} />
        </Row>
        <Row term="Transfer ID">
          <Copyable value={transfer.transferId} label="transfer ID" />
        </Row>
      </dl>
    </Section>
  );
}

function RiskSection({ transfer }: { transfer: TransferReviewDetail }) {
  const risk = transfer.risk;
  const rules = risk?.rules ?? [];
  return (
    <Section id="transfer-review-risk" title="Risk assessment">
      <dl className="space-y-2 text-sm">
        <Row term="Score">
          <span className="tabular-nums">{formatRiskScore(risk?.score)}</span>
        </Row>
        <Row term="Decision">
          <Code code={risk?.decision} label={riskDecisionLabel(risk?.decision)} />
        </Row>
        <Row term="Assessed">
          <BangkokTime value={risk?.assessedAt} />
        </Row>
      </dl>
      {rules.length === 0 ? (
        <p className="text-sm">No rules were triggered.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Triggered rules, highest weight first</caption>
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Rule
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Weight
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule, index) => (
                <tr
                  key={`${rule.code ?? ''}-${index}`}
                  className="border-b border-slate-200 last:border-0"
                >
                  <td className="py-2 pr-4">
                    <Code code={rule.code} label={ruleLabel(rule.code)} />
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{rule.weight ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/** What the transfer confirmations repeat (B12-Q4). */
function transferDecisionFacts(transfer: TransferReviewDetail): DecisionFact[] {
  const name = (party: TransferReviewDetail['sender']) =>
    [party?.firstName, party?.lastName].filter(Boolean).join(' ') || '—';
  return [
    {
      term: 'Amount',
      value: (
        <span className="tabular-nums">{formatMoney(transfer.amount, transfer.currency)}</span>
      ),
    },
    { term: 'Reference', value: <span className="font-mono">{transfer.reference ?? '—'}</span> },
    { term: 'Sender', value: name(transfer.sender) },
    { term: 'Recipient', value: name(transfer.recipient) },
  ];
}

function PartiesSection({ transfer }: { transfer: TransferReviewDetail }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Party id="transfer-review-sender" title="Sender" party={transfer.sender} />
      <Party id="transfer-review-recipient" title="Recipient" party={transfer.recipient} />
    </div>
  );
}

function Party({
  id,
  title,
  party,
}: {
  id: string;
  title: string;
  party: TransferReviewDetail['sender'];
}) {
  const legalName = [party?.firstName, party?.lastName].filter(Boolean).join(' ');
  return (
    <Section id={id} title={title}>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="font-medium">Legal name</dt>
          <dd className="break-words">{legalName || '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">Wallet number (masked)</dt>
          <dd className="font-mono">{party?.maskedWalletNumber ?? '—'}</dd>
        </div>
        <div>
          <dt className="font-medium">Customer ID</dt>
          <dd>
            <Copyable value={party?.customerId} label={`${title.toLowerCase()}'s customer ID`} />
          </dd>
        </div>
      </dl>
    </Section>
  );
}

function HistorySection({ history }: { history: TransferReviewHistory[] }) {
  return (
    <Section id="transfer-review-history" title="Review history">
      {history.length === 0 ? (
        <p className="text-sm">Not decided yet: no review outcome is recorded.</p>
      ) : (
        <ol className="space-y-3">
          {history.map((entry, index) => (
            <li key={`${entry.recordedAt ?? ''}-${index}`}>
              <dl className="space-y-2 rounded-md border border-slate-200 p-3 text-sm">
                <Row term="Outcome">
                  <Code code={entry.action} label={reviewActionLabel(entry.action)} />
                </Row>
                <Row term="Decided by">
                  <Code code={entry.decidedBy} label={decidedByLabel(entry.decidedBy)} />
                </Row>
                <Row term="Requested action">
                  <Code
                    code={entry.requestedAction}
                    label={requestedActionLabel(entry.requestedAction)}
                  />
                </Row>
                <Row term="Actor ID">
                  <span className="break-all">{entry.actorUserId ?? '—'}</span>
                </Row>
                <Row term="Reason category">
                  <Code
                    code={entry.reasonCategory}
                    label={reasonCategoryLabel(entry.reasonCategory)}
                  />
                </Row>
                <Row term="Reviewer's reason (staff only)">
                  {entry.reason ? <span className="whitespace-pre-wrap">{entry.reason}</span> : '—'}
                </Row>
                <Row term="System reason">
                  <Code code={entry.systemReason} label={systemReasonLabel(entry.systemReason)} />
                </Row>
                <Row term="Recorded">
                  <BangkokTime value={entry.recordedAt} />
                </Row>
              </dl>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
