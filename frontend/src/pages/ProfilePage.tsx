import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { getProfile, updateProfile, type CustomerProfile } from '../api/customer';
import { describeError, validationErrorField, type DescribedError } from '../api/errorMessages';
import { getKycStatus } from '../api/kyc';
import { Button } from '../components/Button';
import { Card, CardHeader } from '../components/Card';
import { useRefetchOnFocus } from '../components/dataHooks';
import { ErrorNotice, InfoNotice } from '../components/ErrorNotice';
import { useFocusFirstInvalid, useSubmitGuard } from '../components/formHooks';
import { RefreshIcon } from '../components/icons';
import { Notice } from '../components/Notice';
import { RefreshFailed } from '../components/RefreshFailed';
import { RequiredLegend } from '../components/RequiredLegend';
import { LoadingSkeleton } from '../components/Skeleton';
import { LINK_CLASSES, SubmitButton } from '../components/SubmitButton';
import { TextField } from '../components/TextField';
import { UnsavedChangesGuard } from '../components/UnsavedChangesGuard';
import { countryName, typedCountryName } from '../format/country';
import { bangkokToday, formatCalendarDate } from '../format/dateTime';
import { FORM_CLASSES } from './auth/AuthPage';
import { collectErrors } from './auth/validation';

type Field = 'dateOfBirth' | 'countryCode';

export const PROFILE_SAVED_MESSAGE = 'Profile saved.';
export const PROFILE_LOCKED_MESSAGE =
  'Your date of birth and country cannot be changed while your KYC application is under review or after it is approved.';
export const COUNTRY_HINT = 'The 2-letter ISO country code, for example TH for Thailand.';

/** KYC statuses from which the server refuses a profile change (409 INVALID_KYC_STATE). */
const LOCKING_STATUSES: ReadonlySet<string> = new Set(['PENDING_REVIEW', 'APPROVED']);

function dateOfBirthError(value: string, today: string): string | undefined {
  if (value === '') {
    return 'Enter your date of birth.';
  }
  if (formatCalendarDate(value) === null) {
    return 'Enter a real date.';
  }
  // A hint only: the server applies the same rule with its own clock (MVP-ADR-10).
  return value > today ? 'Date of birth cannot be in the future.' : undefined;
}

function countryCodeError(value: string): string | undefined {
  if (value === '') {
    return 'Enter your country code.';
  }
  return /^[A-Z]{2}$/.test(value) ? undefined : 'Enter 2 letters, for example TH.';
}

interface View {
  profile: CustomerProfile;
  /** The KYC status last read; undefined when it never could be read. */
  kycStatus: string | undefined;
}

type Load =
  { kind: 'loading' } | { kind: 'error'; error: DescribedError } | { kind: 'loaded'; view: View };

/** The profile and the KYC status together; a failed status read is not a failed page. */
async function fetchView(signal: AbortSignal) {
  const [profile, status] = await Promise.allSettled([getProfile(signal), getKycStatus(signal)]);
  if (profile.status === 'rejected') {
    throw profile.reason;
  }
  return {
    profile: profile.value,
    statusError: status.status === 'rejected' ? { reason: status.reason as unknown } : null,
    kycStatus: status.status === 'fulfilled' ? status.value.status : undefined,
  };
}

/**
 * The customer's profile (doc 02 §2.2): masked email and phone, the legal name from an approved
 * KYC application, and the date of birth and country, which KYC needs before a submit.
 *
 * The server decides whether they may change (locked from submit until a rejection, 409
 * INVALID_KYC_STATE). To save the customer a refused save, the form is replaced by the lock
 * message while GET /kyc/status says PENDING_REVIEW or APPROVED; for every other status, an
 * unknown one, or a status that could not be read, the form stays and the 409 stays the authority.
 *
 * Both reads are repeated by the Refresh button and when the window regains focus (no polling,
 * documentations/08 §4D D7). A refetch updates the details card; the form takes new values from it
 * only while the customer has not edited the fields (see ProfileForm).
 */
export function ProfilePage() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  // Why the KYC status could not be read (the profile was), as { reason }.
  const [statusError, setStatusError] = useState<{ reason: unknown } | null>(null);
  // The server refused a save with 409 INVALID_KYC_STATE: kept on the page, the lock card follows.
  const [lockError, setLockError] = useState<DescribedError | null>(null);
  // The read in flight, so a save can cancel it: it may have been answered before the save.
  const inFlight = useRef<AbortController | null>(null);
  // Whether a profile is on screen, read by the async callbacks (a failed refresh keeps it).
  const hasData = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    inFlight.current = controller;
    fetchView(controller.signal)
      .then(({ profile, kycStatus, statusError: failed }) => {
        if (controller.signal.aborted) {
          return;
        }
        hasData.current = true;
        // A status that could not be read is undefined, never the last one read: the form is
        // shown and the server's 409 decides (documentations/08 §4H.6 B4-Q2).
        setLoad({ kind: 'loaded', view: { profile, kycStatus } });
        setStatusError(failed);
        setRefreshError(null);
        setRefreshing(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRefreshing(false);
        if (hasData.current) {
          setRefreshError(error);
        } else {
          setLoad({ kind: 'error', error: describeError(error) });
        }
      });
    return () => controller.abort();
  }, [version]);

  const reload = useCallback(() => {
    setRefreshing(true);
    setVersion((n) => n + 1);
  }, []);

  const retry = useCallback(() => {
    hasData.current = false;
    setLoad({ kind: 'loading' });
    setRefreshing(false);
    setVersion((n) => n + 1);
  }, []);

  useRefetchOnFocus(reload, load.kind === 'loaded');

  const onSaved = useCallback((profile: CustomerProfile) => {
    inFlight.current?.abort();
    setRefreshing(false);
    setRefreshError(null);
    setLockError(null);
    setLoad((prev) =>
      prev.kind === 'loaded' ? { kind: 'loaded', view: { ...prev.view, profile } } : prev,
    );
  }, []);

  // The server says the profile is locked (the status here was stale): keep its explanation on
  // the page and read both again, so the lock card replaces the form at once.
  const onLocked = useCallback(
    (error: DescribedError) => {
      setLockError(error);
      reload();
    },
    [reload],
  );

  return (
    <section aria-labelledby="profile-heading" className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="profile-heading" className="text-xl font-semibold text-slate-900">
          Profile
        </h1>
        {load.kind === 'loaded' && (
          <Button
            variant="secondary"
            size="sm"
            busy={refreshing}
            busyText="Refreshing…"
            onClick={reload}
          >
            <RefreshIcon className="h-4 w-4" />
            Refresh
          </Button>
        )}
      </div>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading your profile…" lines={5} />}
      {load.kind === 'error' && (
        <ErrorNotice error={load.error}>
          <Button variant="secondary" size="sm" className="mt-2" onClick={retry}>
            Try again
          </Button>
        </ErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          {lockError && <ErrorNotice error={lockError} />}
          {refreshError !== null && <RefreshFailed error={refreshError} what="profile" />}
          {statusError !== null && <RefreshFailed error={statusError.reason} what="KYC status" />}
          <ProfileDetails profile={load.view.profile} />
          {load.view.kycStatus !== undefined && LOCKING_STATUSES.has(load.view.kycStatus) ? (
            <LockedCard />
          ) : (
            <ProfileForm profile={load.view.profile} onSaved={onSaved} onLocked={onLocked} />
          )}
        </>
      )}
    </section>
  );
}

function ProfileDetails({ profile }: { profile: CustomerProfile }) {
  const legalName = [profile.firstName, profile.lastName].filter(Boolean).join(' ');
  return (
    <Card aria-labelledby="profile-details-heading">
      <CardHeader title="Your details" id="profile-details-heading" />
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium">Email</dt>
        <dd>{profile.email ?? '—'}</dd>
        <dt className="font-medium">Mobile number</dt>
        <dd>{profile.phoneNumber ?? '—'}</dd>
        <dt className="font-medium">Legal name</dt>
        <dd>{legalName || 'Not set yet. It is taken from your approved KYC application.'}</dd>
        <dt className="font-medium">Date of birth</dt>
        <dd>{formatCalendarDate(profile.dateOfBirth) ?? 'Not set'}</dd>
        <dt className="font-medium">Country</dt>
        <dd>{countryName(profile.countryCode) ?? 'Not set'}</dd>
      </dl>
    </Card>
  );
}

/** The date of birth and country are shown above; while KYC holds them, nothing can be edited. */
function LockedCard() {
  return (
    <Card aria-labelledby="profile-edit-heading">
      <CardHeader title="Date of birth and country" id="profile-edit-heading" />
      <Notice tone="info">
        <p>{PROFILE_LOCKED_MESSAGE}</p>
        <p>
          <Link to="/kyc" className={LINK_CLASSES}>
            See your KYC status
          </Link>
        </p>
      </Notice>
    </Card>
  );
}

function ProfileForm({
  profile,
  onSaved,
  onLocked,
}: {
  profile: CustomerProfile;
  onSaved: (profile: CustomerProfile) => void;
  onLocked: (error: DescribedError) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const legendId = useId();
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const { busy, run } = useSubmitGuard();
  const serverDateOfBirth = profile.dateOfBirth ?? '';
  const serverCountryCode = profile.countryCode ?? '';
  const [dateOfBirth, setDateOfBirth] = useState(serverDateOfBirth);
  const [countryCode, setCountryCode] = useState(serverCountryCode);
  // The values the fields were last initialised from. A field is edited ("dirty") while it
  // differs from this. A refetch that brings other values re-initialises the fields only when
  // none is edited; otherwise the customer's text stays and only this baseline moves.
  const [baseline, setBaseline] = useState({
    dateOfBirth: serverDateOfBirth,
    countryCode: serverCountryCode,
  });
  if (baseline.dateOfBirth !== serverDateOfBirth || baseline.countryCode !== serverCountryCode) {
    setBaseline({ dateOfBirth: serverDateOfBirth, countryCode: serverCountryCode });
    if (dateOfBirth === baseline.dateOfBirth && countryCode === baseline.countryCode) {
      setDateOfBirth(serverDateOfBirth);
      setCountryCode(serverCountryCode);
    }
  }
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<DescribedError | null>(null);
  const [saved, setSaved] = useState(false);
  const today = bangkokToday();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      setSaved(false);
      const country = countryCode.trim().toUpperCase();
      setCountryCode(country);
      const errors = collectErrors<Field>({
        dateOfBirth: dateOfBirthError(dateOfBirth, today),
        countryCode: countryCodeError(country),
      });
      setFieldErrors(errors ?? {});
      setError(null);
      if (errors) {
        focusFirstInvalid();
        return;
      }
      try {
        const updated = await updateProfile({ dateOfBirth, countryCode: country });
        onSaved(updated);
        setSaved(true);
      } catch (caught) {
        const described = describeError(caught, { INVALID_KYC_STATE: PROFILE_LOCKED_MESSAGE });
        if (caught instanceof ApiError && caught.errorCode === 'INVALID_KYC_STATE') {
          onLocked(described);
          return;
        }
        const field = validationErrorField(caught);
        if (field === 'dateOfBirth' || field === 'countryCode') {
          setFieldErrors({ [field]: described.message });
          focusFirstInvalid();
        }
        setError(described);
      }
    });
  };

  // Unsent input (B11-Q4): a field that differs from the values it was last initialised from.
  const dirty = dateOfBirth !== baseline.dateOfBirth || countryCode !== baseline.countryCode;

  return (
    <Card aria-labelledby="profile-edit-heading">
      <UnsavedChangesGuard dirty={dirty} />
      <CardHeader
        title="Date of birth and country"
        id="profile-edit-heading"
        description={
          <>
            Both are needed before you submit your{' '}
            <Link to="/kyc" className={LINK_CLASSES}>
              KYC application
            </Link>
            . You cannot change them while it is under review or after it is approved.
          </>
        }
      />
      <div className="space-y-4">
        {saved && <InfoNotice>{PROFILE_SAVED_MESSAGE}</InfoNotice>}
        {error && <ErrorNotice error={error} />}
        <form
          ref={formRef}
          noValidate
          onSubmit={onSubmit}
          aria-labelledby="profile-edit-heading"
          aria-describedby={legendId}
          className={FORM_CLASSES}
        >
          <RequiredLegend id={legendId} />
          <TextField
            label="Date of birth"
            name="dateOfBirth"
            type="date"
            autoComplete="bday"
            value={dateOfBirth}
            onChange={setDateOfBirth}
            max={today}
            error={fieldErrors.dateOfBirth}
            required
          />
          <TextField
            label="Country code"
            name="countryCode"
            autoComplete="country"
            value={countryCode}
            onChange={setCountryCode}
            maxLength={2}
            hint={COUNTRY_HINT}
            error={fieldErrors.countryCode}
            inputClassName="max-w-24 uppercase"
            trailing={
              // Always rendered, so the polite live region exists before its text changes. The
              // text appears only for a known 2-letter code, not on every keystroke.
              <span aria-live="polite" className="self-center text-sm font-medium text-slate-800">
                {typedCountryName(countryCode)}
              </span>
            }
            required
          />
          <SubmitButton busy={busy} busyText="Saving…">
            Save
          </SubmitButton>
        </form>
      </div>
    </Card>
  );
}
