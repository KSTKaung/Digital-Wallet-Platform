import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { STAFF_ERROR_OVERRIDES, type DescribedError } from '../../api/errorMessages';
import { getInvestigation, type InvestigationDetail } from '../../api/investigations';
import { BangkokTime } from '../../components/BangkokTime';
import { useLoad } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { RefreshFailed } from '../../components/RefreshFailed';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES, SECONDARY_BUTTON_CLASSES } from '../../components/SubmitButton';
import { formatMoney } from '../../format/money';
import { TransferStatusChip } from '../transfer/TransferParts';
import { InvestigationClose } from './InvestigationClose';
import {
  CLOSED_INVESTIGATION_MESSAGE,
  INVESTIGATION_NOT_FOUND_MESSAGE,
  investigationStatusLabel,
  investigationStatusTone,
  NO_TRANSFER_MESSAGE,
} from './investigationText';
import { riskDecisionLabel, ruleLabel } from './transferReviewText';

/**
 * `/admin/investigations/:investigationId` (COMPLIANCE_OFFICER): the investigation, its risk
 * assessment with the rules that fired, the transfer (when there is one) and the sender's legal
 * name (doc 02 §2.7). A missing or malformed id gets one "not found" message. The close form is
 * offered only while `OPEN` (UI only: the server decides). Refreshed by a button and on window
 * focus (D7).
 */
export function InvestigationPage() {
  const { investigationId = '' } = useParams();
  return (
    <section aria-labelledby="investigation-heading" className="mx-auto max-w-3xl space-y-4">
      <h1 id="investigation-heading" className="text-xl font-semibold">
        Investigation
      </h1>
      <Investigation key={investigationId} investigationId={investigationId} />
      <p>
        <Link to="/admin/investigations" className={LINK_CLASSES}>
          Back to investigations
        </Link>
      </p>
    </section>
  );
}

/** Stable, so ErrorNotice does not refocus on every re-render. */
const NOT_FOUND_ERROR: DescribedError = { message: INVESTIGATION_NOT_FOUND_MESSAGE };

/** A `404`, or a `400` for an id that is not a UUID: the same "not found". */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

type Notice = { kind: 'done' } | { kind: 'stale'; error: DescribedError };

function Investigation({ investigationId }: { investigationId: string }) {
  const fetcher = useCallback(
    (signal: AbortSignal) => getInvestigation(investigationId, signal),
    [investigationId],
  );
  const { load, refreshing, refreshError, reload, retry, setData } = useLoad(fetcher);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [gone, setGone] = useState(false);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useFocusOn(doneRef, notice?.kind === 'done' ? notice : null);

  const onClosed = useCallback(
    (detail: InvestigationDetail) => {
      setData(detail);
      setNotice({ kind: 'done' });
    },
    [setData],
  );
  const onRefused = useCallback(
    (error: DescribedError) => {
      // Closed meanwhile: show why and load the current state.
      setNotice({ kind: 'stale', error });
      reload();
    },
    [reload],
  );
  const onNotFound = useCallback(() => setGone(true), []);

  if (gone) {
    return <ErrorNotice error={NOT_FOUND_ERROR} />;
  }
  if (load.kind === 'loading') {
    return (
      <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
        Loading the investigation…
      </p>
    );
  }
  if (load.kind === 'error') {
    if (isNotFound(load.error)) {
      return <ErrorNotice error={NOT_FOUND_ERROR} />;
    }
    return (
      <LoadErrorNotice error={load.error} overrides={STAFF_ERROR_OVERRIDES}>
        <button type="button" onClick={retry} className={`${SECONDARY_BUTTON_CLASSES} mt-2`}>
          Try again
        </button>
      </LoadErrorNotice>
    );
  }

  const detail = load.data;
  const open = detail.investigation?.status === 'OPEN';
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusChip tone={investigationStatusTone(detail.investigation?.status)}>
          {investigationStatusLabel(detail.investigation?.status)}
        </StatusChip>
        <button
          type="button"
          onClick={reload}
          disabled={refreshing}
          aria-busy={refreshing}
          className={SECONDARY_BUTTON_CLASSES}
        >
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {refreshError && (
        <RefreshFailed
          error={refreshError.error}
          what="investigation"
          overrides={STAFF_ERROR_OVERRIDES}
        />
      )}
      {notice?.kind === 'done' && (
        <p
          ref={doneRef}
          role="status"
          tabIndex={-1}
          className="rounded-md border border-blue-300 bg-blue-50 p-3 font-medium text-blue-950 focus:outline-2 focus:outline-offset-2 focus:outline-blue-600 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100"
        >
          {CLOSED_INVESTIGATION_MESSAGE}
        </p>
      )}
      {notice?.kind === 'stale' && <ErrorNotice error={notice.error} />}
      <InvestigationSection detail={detail} />
      {open && (
        <InvestigationClose
          investigationId={investigationId}
          onClosed={onClosed}
          onRefused={onRefused}
          onNotFound={onNotFound}
        />
      )}
      <AssessmentSection detail={detail} />
      <TransferSection detail={detail} />
      <SenderSection detail={detail} />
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
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-lg font-medium">
        {title}
      </h2>
      {children}
    </section>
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
      {label} <span className="font-mono text-slate-600 dark:text-slate-400">({code})</span>
    </>
  );
}

function InvestigationSection({ detail }: { detail: InvestigationDetail }) {
  const investigation = detail.investigation;
  return (
    <Section id="investigation-summary" title="Investigation details">
      <dl className="space-y-2 text-sm">
        <Row term="Opened">
          <BangkokTime value={investigation?.openedAt} />
        </Row>
        <Row term="Closed">
          <BangkokTime value={investigation?.closedAt} fallback="Not closed" />
        </Row>
        <Row term="Closed by">
          <span className="break-all">{investigation?.closedBy ?? '—'}</span>
        </Row>
        <Row term="Outcome (staff only)">
          {investigation?.outcome ? (
            <span className="whitespace-pre-wrap">{investigation.outcome}</span>
          ) : (
            '—'
          )}
        </Row>
        <Row term="Investigation ID">
          <span className="break-all">{investigation?.id ?? '—'}</span>
        </Row>
      </dl>
    </Section>
  );
}

function AssessmentSection({ detail }: { detail: InvestigationDetail }) {
  const assessment = detail.assessment;
  const rules = assessment?.rules ?? [];
  return (
    <Section id="investigation-assessment" title="Risk assessment">
      <dl className="space-y-2 text-sm">
        <Row term="Score">{assessment?.score ?? '—'}</Row>
        <Row term="Decision">
          <Code code={assessment?.decision} label={riskDecisionLabel(assessment?.decision)} />
        </Row>
        <Row term="Amount">{formatMoney(assessment?.amount, assessment?.currency)}</Row>
        <Row term="Assessed">
          <BangkokTime value={assessment?.assessedAt} />
        </Row>
      </dl>
      {rules.length === 0 ? (
        <p className="text-sm">No rules were triggered.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Triggered rules</caption>
            <thead>
              <tr className="border-b border-slate-300 dark:border-slate-600">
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
                  className="border-b border-slate-200 last:border-0 dark:border-slate-700"
                >
                  <td className="py-2 pr-4">
                    <Code code={rule.code} label={ruleLabel(rule.code)} />
                  </td>
                  <td className="py-2 pr-4 text-right">{rule.weight ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function TransferSection({ detail }: { detail: InvestigationDetail }) {
  const transfer = detail.transfer;
  return (
    <Section id="investigation-transfer" title="Transfer">
      {transfer ? (
        <dl className="space-y-2 text-sm">
          <Row term="Reference">
            <span className="font-mono break-all">{transfer.reference ?? '—'}</span>
          </Row>
          <Row term="Status">
            <TransferStatusChip status={transfer.status} />
          </Row>
          <Row term="Transfer ID">
            <span className="break-all">{transfer.transferId ?? '—'}</span>
          </Row>
        </dl>
      ) : (
        <p className="text-sm">{NO_TRANSFER_MESSAGE}</p>
      )}
    </Section>
  );
}

function SenderSection({ detail }: { detail: InvestigationDetail }) {
  const sender = detail.sender;
  const legalName = [sender?.firstName, sender?.lastName].filter(Boolean).join(' ');
  return (
    <Section id="investigation-sender" title="Sender">
      <dl className="space-y-2 text-sm">
        <Row term="Legal name">{legalName || '—'}</Row>
        <Row term="Customer ID">
          <span className="break-all">{sender?.customerId ?? '—'}</span>
        </Row>
      </dl>
    </Section>
  );
}
