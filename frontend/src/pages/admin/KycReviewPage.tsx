import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { getKycApplication, type KycReviewDetail } from '../../api/admin';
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
import { countryName } from '../../format/country';
import { formatCalendarDate } from '../../format/dateTime';
import { DOCUMENT_OPTIONS, LEVEL_OPTIONS, optionLabel } from '../kyc/kycText';
import type { DecisionFact } from './DecisionFacts';
import { KycDecision, type KycDecisionKind } from './KycDecision';
import {
  APPROVED_MESSAGE,
  KYC_APPLICATION_NOT_FOUND_MESSAGE,
  REJECTED_MESSAGE,
  reviewStatusLabel,
  reviewStatusTone,
} from './kycReviewText';

/**
 * `/admin/kyc/:id` (COMPLIANCE_OFFICER): one submitted application (doc 02 §2.7), with the legal
 * name in full, the document reference masked by the server and the date of birth and country as
 * copied at submit. A missing id and a draft are the same `404` and get one message. Approve and
 * Reject are offered only while `PENDING_REVIEW` (UI only: the server decides). Refreshed by a
 * button and on window focus (D7). Laid out as a status card, then one card per group of fields
 * (documentations/08 §4H.10 B8-Q3); Copy only for the internal ids (B8-Q4).
 */
export function KycReviewPage() {
  const { id = '' } = useParams();
  return (
    <section aria-labelledby="kyc-review-heading" className="mx-auto max-w-2xl space-y-4">
      <h1 id="kyc-review-heading" className="text-xl font-semibold">
        KYC application
      </h1>
      <KycReview key={id} id={id} />
      <p>
        <Link to="/admin/kyc" className={LINK_CLASSES}>
          Back to KYC reviews
        </Link>
      </p>
    </section>
  );
}

/** Stable, so ErrorNotice does not refocus on every re-render. */
const NOT_FOUND_ERROR: DescribedError = { message: KYC_APPLICATION_NOT_FOUND_MESSAGE };

/** A `404`, or a `400` for an id that is not an application id: the same "not found". */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

type Notice = { kind: KycDecisionKind } | { kind: 'stale' | 'refused'; error: DescribedError };

function KycReview({ id }: { id: string }) {
  const fetcher = useCallback((signal: AbortSignal) => getKycApplication(id, signal), [id]);
  const { load, refreshing, refreshError, reload, retry, setData } = useLoad(fetcher);
  const [notice, setNotice] = useState<Notice | null>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useFocusOn(doneRef, notice?.kind === 'approved' || notice?.kind === 'rejected' ? notice : null);

  const onStart = useCallback(() => setNotice(null), []);
  const onDecided = useCallback(
    (result: KycReviewDetail, decision: KycDecisionKind) => {
      setData(result);
      setNotice({ kind: decision });
    },
    [setData],
  );
  const onStale = useCallback(
    (error: DescribedError) => {
      setNotice({ kind: 'stale', error });
      reload();
    },
    [reload],
  );

  // A 403 changed nothing, so the detail on screen is still current: no reload.
  const onRefused = useCallback(
    (error: DescribedError) => setNotice({ kind: 'refused', error }),
    [],
  );

  if (load.kind === 'loading') {
    return <LoadingSkeleton label="Loading the application…" />;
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

  const application = load.data;
  return (
    <div className="space-y-4">
      <Card as="div" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusChip tone={reviewStatusTone(application.status)}>
            {reviewStatusLabel(application.status)}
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
            what="application"
            overrides={STAFF_ERROR_OVERRIDES}
          />
        )}
        {(notice?.kind === 'approved' || notice?.kind === 'rejected') && (
          <Notice
            tone="success"
            ref={doneRef}
            tabIndex={-1}
            className="focus:outline-2 focus:outline-offset-2 focus:outline-primary-600"
          >
            <p className="font-medium">
              {notice.kind === 'approved' ? APPROVED_MESSAGE : REJECTED_MESSAGE}
            </p>
          </Notice>
        )}
        {(notice?.kind === 'stale' || notice?.kind === 'refused') && (
          <ErrorNotice error={notice.error} />
        )}
      </Card>
      <ApplicationDetails application={application} />
      {application.status === 'PENDING_REVIEW' && application.id !== undefined && (
        <KycDecision
          id={application.id}
          facts={kycDecisionFacts(application)}
          onStart={onStart}
          onDecided={onDecided}
          onStale={onStale}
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

/** A titled card holding one group of fields. */
function FieldCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={id}>
      <CardHeader title={title} id={id} />
      <dl className="space-y-2 text-sm">{children}</dl>
    </Card>
  );
}

/** An internal id with a Copy button (B8-Q4), for example for the audit log's Resource ID filter. */
function CopyableId({ value, label }: { value: string | undefined; label: string }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="break-all">{value ?? '—'}</span>
      <CopyButton value={value} label={label} />
    </span>
  );
}

/** What the KYC confirmations repeat (B12-Q4). */
function kycDecisionFacts(application: KycReviewDetail): DecisionFact[] {
  const legalName = [application.firstName, application.lastName].filter(Boolean).join(' ');
  return [
    { term: 'Legal name', value: legalName || '—' },
    {
      term: 'Verification level',
      value: optionLabel(LEVEL_OPTIONS, application.verificationLevel),
    },
    { term: 'Document type', value: optionLabel(DOCUMENT_OPTIONS, application.documentType) },
  ];
}

function ApplicationDetails({ application }: { application: KycReviewDetail }) {
  const legalName = [application.firstName, application.lastName].filter(Boolean).join(' ');
  return (
    <>
      <FieldCard id="kyc-review-applicant" title="Applicant">
        <Row term="Legal name">{legalName || '—'}</Row>
        <Row term="Date of birth (at submission)">
          {formatCalendarDate(application.dateOfBirth) ?? '—'}
        </Row>
        <Row term="Country (at submission)">{countryName(application.countryCode) ?? '—'}</Row>
      </FieldCard>
      <FieldCard id="kyc-review-document" title="Document">
        <Row term="Verification level">
          {optionLabel(LEVEL_OPTIONS, application.verificationLevel)}
        </Row>
        <Row term="Document type">{optionLabel(DOCUMENT_OPTIONS, application.documentType)}</Row>
        <Row term="Document reference (masked)">
          <span className="font-mono">{application.documentReference ?? '—'}</span>
        </Row>
      </FieldCard>
      <FieldCard id="kyc-review-review" title="Review">
        <Row term="Submitted">
          <BangkokTime value={application.submittedAt} />
        </Row>
        <Row term="Decided">
          <BangkokTime value={application.decidedAt} fallback="Not decided yet" />
        </Row>
        {application.rejectionReason && (
          <Row term="Rejection reason">
            <span className="whitespace-pre-wrap">{application.rejectionReason}</span>
          </Row>
        )}
        <Row term="Reviewer ID">
          <span className="break-all">{application.reviewerId ?? '—'}</span>
        </Row>
      </FieldCard>
      <FieldCard id="kyc-review-identifiers" title="Identifiers">
        <Row term="Customer ID">
          <CopyableId value={application.customerId} label="customer ID" />
        </Row>
        <Row term="Application ID">
          <CopyableId value={application.id} label="application ID" />
        </Row>
        <Row term="Created">
          <BangkokTime value={application.createdAt} />
        </Row>
        <Row term="Last updated">
          <BangkokTime value={application.updatedAt} />
        </Row>
      </FieldCard>
    </>
  );
}
