import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { getProfile } from '../../api/customer';
import { describeError, validationErrorField, type DescribedError } from '../../api/errorMessages';
import {
  createApplication,
  getApplication,
  getKycStatus,
  submitApplication,
  updateApplication,
  type KycApplication,
  type KycApplicationRequest,
  type KycStatusResponse,
} from '../../api/kyc';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useRefetchOnFocus } from '../../components/dataHooks';
import { ErrorNotice, InfoNotice } from '../../components/ErrorNotice';
import { useFocusOn, useSubmitGuard } from '../../components/formHooks';
import { RefreshIcon } from '../../components/icons';
import { LoadingSkeleton } from '../../components/Skeleton';
import { Stepper } from '../../components/Stepper';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { KycApplicationForm } from './KycApplicationForm';
import { kycSteps, STEPPER_LABEL, type ProfileReady } from './kycSteps';
import {
  DOCUMENT_OPTIONS,
  LEVEL_OPTIONS,
  optionLabel as label,
  statusLabel,
  statusTone,
} from './kycText';

export const ALREADY_ACTIVE_MESSAGE =
  'You already have an active KYC application. The latest status is shown below.';
export const NOT_CHANGEABLE_MESSAGE =
  'This application can no longer be changed: it has already been submitted or decided. The latest status is shown below.';
export const APPLICATION_GONE_MESSAGE =
  'We could not find this application. The latest status is shown below.';
export const DRAFT_SAVED_MESSAGE = 'Draft saved. Check it, then submit it for review.';
export const SUBMITTED_MESSAGE = 'Application submitted for review.';
/** Defensive: the server documents an id for every status but NONE (doc 02 §2.2). */
export const DETAILS_UNAVAILABLE_MESSAGE =
  'The details of your application cannot be shown right now. Refresh the status or try again later.';
export const DETAILS_LOAD_FAILED_MESSAGE = 'The details of your application could not be loaded.';

/** Statuses that describe an application whose details GET /kyc/applications/{id} returns. */
const STATUSES_WITH_DETAILS: ReadonlySet<string> = new Set([
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
]);

interface View {
  status: KycStatusResponse;
  /** Detail of the application /kyc/status reports (its `applicationId`). */
  application: KycApplication | null;
  /** Why the detail could not be loaded; the status is still shown. */
  detailError: DescribedError | null;
  /** Step 1 of the stepper: has the profile a date of birth and a country? null = not read. */
  profileReady: ProfileReady;
}

type Load =
  { kind: 'loading' } | { kind: 'error'; error: DescribedError } | { kind: 'loaded'; view: View };

/** Only the stepper's step 1 needs the profile: a failed read is "unknown", never an error. */
async function readProfileReady(signal: AbortSignal): Promise<ProfileReady> {
  try {
    const profile = await getProfile(signal);
    return Boolean(profile.dateOfBirth) && Boolean(profile.countryCode);
  } catch {
    return null;
  }
}

/** The status, then the detail of the application it reports (documentations/08 §4D D11). */
async function fetchStatusAndDetail(signal: AbortSignal): Promise<Omit<View, 'profileReady'>> {
  const status = await getKycStatus(signal);
  const id = status.applicationId ?? null;
  if (id === null || status.status === undefined || !STATUSES_WITH_DETAILS.has(status.status)) {
    return { status, application: null, detailError: null };
  }
  try {
    return { status, application: await getApplication(id, signal), detailError: null };
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    const described = describeError(error);
    return {
      status,
      application: null,
      detailError: { ...described, message: `${DETAILS_LOAD_FAILED_MESSAGE} ${described.message}` },
    };
  }
}

/**
 * KYC for the customer (doc 02 §2.2; doc 06 MVP-ADR-10; doc 05 §5.1 steps 4–6). The status comes
 * from GET /kyc/status, refreshed by a button and when the window regains focus (no polling,
 * documentations/08 §4D D7). The application it reports (`applicationId`, D11) is loaded from
 * GET /kyc/applications/{id} for its details, so a draft or a rejection reason is reachable after a
 * reload. GET /customers/me is read alongside it, without blocking it, for the stepper's first step (see kycSteps). The server
 * decides every transition; a refused one reloads the status. KYC content stays in component
 * state and the masked reference is shown as returned.
 */
export function KycPage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<DescribedError | null>(null);
  const [conflict, setConflict] = useState<DescribedError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const statusHeadingRef = useRef<HTMLHeadingElement>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  useFocusOn(statusHeadingRef, focusKey);
  // The status load in flight, so a mutation answer can cancel it (see applyApplication).
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    inFlight.current = controller;
    // The profile only feeds step 1 of the stepper, so it never blocks the status: the page is
    // shown when the status is read, and step 1 says "Unknown" (also the text while the profile
    // is still being read, or when the read failed) until the profile read settles. The same
    // abort controller cancels both reads.
    let profileReady: ProfileReady | undefined;
    void readProfileReady(controller.signal).then((ready) => {
      if (controller.signal.aborted) {
        return;
      }
      profileReady = ready;
      setLoad((prev) =>
        prev.kind === 'loaded'
          ? { kind: 'loaded', view: { ...prev.view, profileReady: ready } }
          : prev,
      );
    });
    fetchStatusAndDetail(controller.signal)
      .then((rest) => {
        if (controller.signal.aborted) {
          return;
        }
        setLoad((prev) => ({
          kind: 'loaded',
          view: {
            ...rest,
            // The profile read of this load if it has settled, else the last one (a refresh).
            profileReady:
              profileReady !== undefined
                ? profileReady
                : prev.kind === 'loaded'
                  ? prev.view.profileReady
                  : null,
          },
        }));
        setRefreshError(null);
        setRefreshing(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        const described = describeError(error);
        setRefreshing(false);
        setRefreshError(described);
        setLoad((prev) => (prev.kind === 'loaded' ? prev : { kind: 'error', error: described }));
      });
    return () => controller.abort();
  }, [version]);

  // A refused transition closes the confirm dialog, which hands focus back to its opener; this
  // effect runs after that, so the explanation is what the user lands on.
  useEffect(() => {
    if (conflict) {
      conflictRef.current?.querySelector<HTMLElement>('[role="alert"]')?.focus();
    }
  }, [conflict]);

  const reload = useCallback(() => {
    setRefreshing(true);
    setVersion((n) => n + 1);
  }, []);

  useRefetchOnFocus(reload, load.kind === 'loaded');

  /**
   * A successful create, edit or submit: the response is the application's new state, and the
   * application /kyc/status reports from now on, so the next refetch loads the same id. A status
   * load still in flight (focus refetch, Refresh) is aborted: it may have been answered before
   * the change and would put the older state (and its buttons) back on screen.
   */
  const applyApplication = useCallback((application: KycApplication, message: string) => {
    inFlight.current?.abort();
    setRefreshing(false);
    setConflict(null);
    setNotice(message);
    setLoad((prev) =>
      prev.kind !== 'loaded'
        ? prev
        : {
            kind: 'loaded',
            view: {
              status: {
                ...prev.view.status,
                status: application.status,
                applicationId: application.id,
                verificationLevel: application.verificationLevel,
              },
              application,
              detailError: null,
              profileReady: prev.view.profileReady,
            },
          },
    );
    setFocusKey((n) => n + 1);
  }, []);

  /**
   * A refused transition (another tab, a staff decision, a stale page): show why and reload the
   * status. Returns false for any other error, which the form shows itself.
   */
  const handleConflict = useCallback(
    (error: unknown): boolean => {
      if (!(error instanceof ApiError)) {
        return false;
      }
      let message: string;
      if (error.errorCode === 'KYC_ALREADY_ACTIVE') {
        message = ALREADY_ACTIVE_MESSAGE;
      } else if (error.errorCode === 'INVALID_KYC_STATE') {
        message = NOT_CHANGEABLE_MESSAGE;
      } else if (error.status === 404) {
        message = APPLICATION_GONE_MESSAGE;
      } else {
        return false;
      }
      setNotice(null);
      setConflict(describeError(error, { [error.errorCode]: message }));
      reload();
      return true;
    },
    [reload],
  );

  const create = useCallback(
    async (request: KycApplicationRequest) => {
      try {
        applyApplication(await createApplication(request), DRAFT_SAVED_MESSAGE);
      } catch (error) {
        if (!handleConflict(error)) {
          throw error;
        }
      }
    },
    [applyApplication, handleConflict],
  );

  const steps =
    load.kind === 'loaded' ? kycSteps(load.view.status.status, load.view.profileReady) : null;

  return (
    <section aria-labelledby="kyc-heading" className="mx-auto max-w-2xl space-y-4">
      <h1 id="kyc-heading" className="text-xl font-semibold text-slate-900">
        KYC verification
      </h1>
      <p className="text-slate-700">
        Your wallet is created when your KYC application is approved. This demo asks for a document
        type and reference only, with no upload and no selfie. It is a basic review, not an identity
        check: use a made-up document reference.
      </p>
      {steps && (
        <Card aria-labelledby="kyc-progress-heading">
          <h2 id="kyc-progress-heading" className="sr-only">
            Your progress
          </h2>
          <Stepper label={STEPPER_LABEL} steps={steps} />
        </Card>
      )}
      <div ref={conflictRef}>{conflict && <ErrorNotice error={conflict} />}</div>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading your KYC status…" lines={4} />}
      {load.kind === 'error' && (
        <ErrorNotice error={load.error}>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() => {
              setLoad({ kind: 'loading' });
              reload();
            }}
          >
            Try again
          </Button>
        </ErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          <StatusPanel
            status={load.view.status}
            refreshing={refreshing}
            refreshError={refreshError}
            onRefresh={reload}
            headingRef={statusHeadingRef}
          />
          {notice && <InfoNotice>{notice}</InfoNotice>}
          <StatusBody
            view={load.view}
            refreshing={refreshing}
            onRetry={reload}
            create={create}
            applyApplication={applyApplication}
            handleConflict={handleConflict}
          />
        </>
      )}
    </section>
  );
}

function StatusPanel({
  status,
  refreshing,
  refreshError,
  onRefresh,
  headingRef,
}: {
  status: KycStatusResponse;
  refreshing: boolean;
  refreshError: DescribedError | null;
  onRefresh: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <Card aria-labelledby="kyc-status-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="kyc-status-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-slate-900 focus:outline-none"
        >
          Current status
        </h2>
        <Button
          variant="secondary"
          size="sm"
          busy={refreshing}
          busyText="Refreshing…"
          onClick={onRefresh}
        >
          <RefreshIcon className="h-4 w-4" />
          Refresh status
        </Button>
      </div>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium">Status</dt>
        <dd>
          <StatusChip tone={statusTone(status.status)}>{statusLabel(status.status)}</StatusChip>
        </dd>
        {status.verificationLevel && (
          <>
            <dt className="font-medium">Verification level</dt>
            <dd>{label(LEVEL_OPTIONS, status.verificationLevel)}</dd>
          </>
        )}
        <dt className="font-medium">Wallet</dt>
        <dd>{status.walletCreated ? 'Created' : 'Not created yet'}</dd>
      </dl>
      {refreshError && (
        <p className="text-sm font-medium text-danger-700">
          The status could not be refreshed. {refreshError.message}
          {refreshError.correlationId && ` Reference: ${refreshError.correlationId}`}
        </p>
      )}
    </Card>
  );
}

interface BodyProps {
  view: View;
  refreshing: boolean;
  onRetry: () => void;
  create: (request: KycApplicationRequest) => Promise<void>;
  applyApplication: (application: KycApplication, message: string) => void;
  handleConflict: (error: unknown) => boolean;
}

function StatusBody({
  view,
  refreshing,
  onRetry,
  create,
  applyApplication,
  handleConflict,
}: BodyProps) {
  const { status, application } = view;
  const missing = <MissingDetails view={view} refreshing={refreshing} onRetry={onRetry} />;
  switch (status.status) {
    case 'NONE':
      return (
        <Panel id="kyc-apply" title="Apply">
          <p>Fill in your details and save them as a draft. You submit the draft in a next step.</p>
          <KycApplicationForm
            headingId="kyc-apply-heading"
            submitLabel="Save draft"
            busyText="Saving…"
            save={create}
          />
        </Panel>
      );
    case 'DRAFT':
      return application?.id ? (
        <DraftSection
          key={application.id}
          id={application.id}
          application={application}
          applyApplication={applyApplication}
          handleConflict={handleConflict}
        />
      ) : (
        <Panel id="kyc-draft" title="Your draft application">
          {missing}
        </Panel>
      );
    case 'PENDING_REVIEW':
      return (
        <Panel id="kyc-pending" title="Waiting for review">
          <p>
            Your application is with our compliance team. You will get an email when a decision is
            made. Your date of birth and country cannot change until then.
          </p>
          {application ? <ApplicationDetails application={application} /> : missing}
        </Panel>
      );
    case 'APPROVED':
      return (
        <Panel id="kyc-approved" title="Approved">
          {status.walletCreated ? (
            <p>
              Your KYC application is approved and your wallet has been created.{' '}
              <Link to="/" className={LINK_CLASSES}>
                Go to your wallet
              </Link>
            </p>
          ) : (
            <p>
              Your KYC application is approved. Your wallet is not shown yet: refresh in a moment.
            </p>
          )}
          {application ? <ApplicationDetails application={application} /> : missing}
        </Panel>
      );
    case 'REJECTED':
      return (
        <>
          <Panel id="kyc-rejected" title="Not approved">
            <p>Your KYC application was not approved.</p>
            {application ? (
              <>
                <p>
                  <span className="font-medium">Reason:</span>{' '}
                  {application.rejectionReason ?? 'No reason was given.'}
                </p>
                <ApplicationDetails application={application} />
              </>
            ) : (
              missing
            )}
            <p>
              You can apply again. Your date of birth and country can be corrected in your{' '}
              <Link to="/profile" className={LINK_CLASSES}>
                profile
              </Link>
              .
            </p>
          </Panel>
          <Panel id="kyc-reapply" title="Apply again">
            <KycApplicationForm
              headingId="kyc-reapply-heading"
              submitLabel="Save draft"
              busyText="Saving…"
              save={create}
            />
          </Panel>
        </>
      );
    default:
      return (
        <Panel id="kyc-other" title="Status">
          <p>Your application status is {status.status ?? 'unknown'}.</p>
        </Panel>
      );
  }
}

/** The detail could not be loaded (with a retry), or the status unexpectedly carried no id. */
function MissingDetails({
  view,
  refreshing,
  onRetry,
}: {
  view: View;
  refreshing: boolean;
  onRetry: () => void;
}) {
  if (view.detailError === null) {
    return <p>{DETAILS_UNAVAILABLE_MESSAGE}</p>;
  }
  return (
    <ErrorNotice error={view.detailError}>
      <Button
        variant="secondary"
        size="sm"
        className="mt-2"
        busy={refreshing}
        busyText="Trying again…"
        onClick={onRetry}
      >
        Try again
      </Button>
    </ErrorNotice>
  );
}

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={`${id}-heading`}>
      <div className="space-y-3">
        <h2 id={`${id}-heading`} className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        {children}
      </div>
    </Card>
  );
}

function ApplicationDetails({ application }: { application: KycApplication }) {
  const name = [application.firstName, application.lastName].filter(Boolean).join(' ');
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-md border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[auto_1fr]">
      <dt className="font-medium">Verification level</dt>
      <dd>{label(LEVEL_OPTIONS, application.verificationLevel)}</dd>
      <dt className="font-medium">Document type</dt>
      <dd>{label(DOCUMENT_OPTIONS, application.documentType)}</dd>
      <dt className="font-medium">Document reference</dt>
      <dd>{application.documentReference ?? '—'}</dd>
      <dt className="font-medium">Legal name</dt>
      <dd>{name || '—'}</dd>
      <dt className="font-medium">Created</dt>
      <dd>
        <BangkokTime value={application.createdAt} />
      </dd>
      {application.submittedAt && (
        <>
          <dt className="font-medium">Submitted</dt>
          <dd>
            <BangkokTime value={application.submittedAt} />
          </dd>
        </>
      )}
      {application.decidedAt && (
        <>
          <dt className="font-medium">Decided</dt>
          <dd>
            <BangkokTime value={application.decidedAt} />
          </dd>
        </>
      )}
    </dl>
  );
}

type DraftMode = 'view' | 'edit' | 'confirm';

export const SUBMIT_CONFIRM_TITLE = 'Submit your application?';

function DraftSection({
  id,
  application,
  applyApplication,
  handleConflict,
}: {
  id: string;
  application: KycApplication;
  applyApplication: BodyProps['applyApplication'];
  handleConflict: BodyProps['handleConflict'];
}) {
  const [mode, setMode] = useState<DraftMode>('view');
  const [submitError, setSubmitError] = useState<{
    error: DescribedError;
    needsProfile: boolean;
  } | null>(null);
  const { busy, run } = useSubmitGuard();
  const headingId = useId();

  const save = async (request: KycApplicationRequest) => {
    try {
      const updated = await updateApplication(id, request);
      setMode('view');
      applyApplication(updated, DRAFT_SAVED_MESSAGE);
    } catch (error) {
      if (!handleConflict(error)) {
        throw error;
      }
    }
  };

  const submit = () =>
    void run(async () => {
      setSubmitError(null);
      try {
        applyApplication(await submitApplication(id), SUBMITTED_MESSAGE);
      } catch (error) {
        if (handleConflict(error)) {
          setMode('view');
          return;
        }
        const field = validationErrorField(error);
        setSubmitError({
          error: describeError(error),
          needsProfile: field === 'dateOfBirth' || field === 'countryCode',
        });
      }
    });

  // Closing the dialog (Not yet, Escape) hands focus back to "Submit for review", which opened it.
  const cancelConfirm = () => {
    if (!busy) {
      setSubmitError(null);
      setMode('view');
    }
  };

  return (
    <Card aria-labelledby={headingId}>
      <div className="space-y-3">
        <h2 id={headingId} className="text-lg font-semibold text-slate-900">
          Your draft application
        </h2>
        {mode === 'edit' ? (
          <KycApplicationForm
            key="edit"
            headingId={headingId}
            editing
            initial={{
              verificationLevel:
                application.verificationLevel as KycApplicationRequest['verificationLevel'],
              documentType: application.documentType as KycApplicationRequest['documentType'],
              firstName: application.firstName,
              lastName: application.lastName,
            }}
            submitLabel="Save changes"
            busyText="Saving…"
            save={save}
            onCancel={() => setMode('view')}
          />
        ) : (
          <>
            <ApplicationDetails application={application} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setMode('edit')}>
                Edit draft
              </Button>
              <Button onClick={() => setMode('confirm')}>Submit for review</Button>
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={mode === 'confirm'}
        title={SUBMIT_CONFIRM_TITLE}
        confirmLabel="Yes, submit"
        busyText="Submitting…"
        cancelLabel="Not yet"
        busy={busy}
        error={submitError?.error}
        errorChildren={
          submitError?.needsProfile && (
            <p>
              <Link to="/profile" className={LINK_CLASSES}>
                Update your profile
              </Link>
            </p>
          )
        }
        onConfirm={submit}
        onCancel={cancelConfirm}
      >
        <p>
          After you submit, the application cannot be changed, and your date of birth and country
          are locked until a decision is made. Both must already be saved in your profile.
        </p>
      </ConfirmDialog>
    </Card>
  );
}
