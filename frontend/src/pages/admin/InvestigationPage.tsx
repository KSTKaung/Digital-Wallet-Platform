import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { STAFF_ERROR_OVERRIDES, type DescribedError } from '../../api/errorMessages';
import { getInvestigation, type InvestigationDetail } from '../../api/investigations';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { CopyButton } from '../../components/CopyButton';
import { useLoad } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn } from '../../components/formHooks';
import { Notice as NoticeBox } from '../../components/Notice';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES } from '../../components/SubmitButton';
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
import { formatRiskScore } from './riskScore';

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
  const doneRef = useRef<HTMLDivElement>(null);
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
    return <LoadingSkeleton label="Loading the investigation…" />;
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

  const detail = load.data;
  const open = detail.investigation?.status === 'OPEN';
  return (
    <div className="space-y-4">
      <Card as="div" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusChip tone={investigationStatusTone(detail.investigation?.status)}>
            {investigationStatusLabel(detail.investigation?.status)}
          </StatusChip>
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
            what="investigation"
            overrides={STAFF_ERROR_OVERRIDES}
          />
        )}
        {notice?.kind === 'done' && (
          <NoticeBox
            tone="success"
            ref={doneRef}
            tabIndex={-1}
            className="focus:outline-2 focus:outline-offset-2 focus:outline-primary-600"
          >
            <p className="font-medium">{CLOSED_INVESTIGATION_MESSAGE}</p>
          </NoticeBox>
        )}
        {notice?.kind === 'stale' && <ErrorNotice error={notice.error} />}
      </Card>
      <InvestigationSection detail={detail} />
      <AssessmentSection detail={detail} />
      <TransferSection detail={detail} />
      <SenderSection detail={detail} />
      {/* The close form comes after everything the outcome is based on (spec 06 R10). */}
      {open && (
        <InvestigationClose
          investigationId={investigationId}
          onClosed={onClosed}
          onRefused={onRefused}
          onNotFound={onNotFound}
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

/** A titled card holding one group of fields. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} className="space-y-3">
      <CardHeader title={title} id={id} />
      {children}
    </Card>
  );
}

/** An internal id or reference with a Copy button (B10-Q2, as B8-Q4). */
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
      <CopyButton value={value ?? undefined} label={label} />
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
          <Copyable value={investigation?.id} label="investigation ID" />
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
        <Row term="Score">
          <span className="tabular-nums">{formatRiskScore(assessment?.score)}</span>
        </Row>
        <Row term="Decision">
          <Code code={assessment?.decision} label={riskDecisionLabel(assessment?.decision)} />
        </Row>
        <Row term="Amount">
          <span className="tabular-nums">
            {formatMoney(assessment?.amount, assessment?.currency)}
          </span>
        </Row>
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

function TransferSection({ detail }: { detail: InvestigationDetail }) {
  const transfer = detail.transfer;
  return (
    <Section id="investigation-transfer" title="Transfer">
      {transfer ? (
        <dl className="space-y-2 text-sm">
          <Row term="Reference">
            <Copyable value={transfer.reference} label="reference" mono />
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
          <Copyable value={sender?.customerId} label="sender's customer ID" />
        </Row>
      </dl>
    </Section>
  );
}
