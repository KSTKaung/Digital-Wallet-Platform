import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  freezeCustomerWallet,
  getCustomerWalletSummary,
  searchCustomer,
  unfreezeCustomerWallet,
  WALLET_STATUS_REASON_MAX_LENGTH,
  type CustomerSummary,
} from '../../api/admin';
import { ApiError } from '../../api/client';
import {
  describeError,
  STAFF_ERROR_OVERRIDES,
  validationErrorField,
  waitSeconds,
  type DescribedError,
  type ErrorOverrides,
} from '../../api/errorMessages';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorNotice } from '../../components/ErrorNotice';
import { RefreshButton } from '../../components/RefreshButton';
import { useFocusFirstInvalid, useFocusOn, useSubmitGuard } from '../../components/formHooks';
import { Notice } from '../../components/Notice';
import { RefreshFailed } from '../../components/RefreshFailed';
import { RequiredLegend } from '../../components/RequiredLegend';
import { StatusChip } from '../../components/StatusChip';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { useRateLimitWait } from '../../components/useRateLimitWait';
import {
  accountStatusLabel,
  accountStatusTone,
  ACTION_BUTTONS,
  actionFor,
  BUSY_BUTTONS,
  CONFIRM_BUTTONS,
  CONFIRM_HEADINGS,
  CONFIRM_REPEAT_NOTES,
  CONFIRM_WARNINGS,
  CUSTOMER_GONE_MESSAGE,
  CUSTOMER_WALLET_INTRO,
  CUSTOMER_WALLET_NOT_FOUND_MESSAGE,
  kycStatusLabel,
  NO_LEGAL_NAME_MESSAGE,
  NO_WALLET_MESSAGE,
  REREAD_FAILED_NOTE,
  resultMessage,
  SEARCH_AGAIN_MESSAGE,
  SEARCH_HINTS,
  SEARCH_MODE_OPTIONS,
  SEARCH_NOT_FOUND_MESSAGE,
  searchRateLimitMessage,
  searchTermError,
  searchTermToSend,
  tierLabel,
  WALLET_STATUS_REASON_FORMAT_HINT,
  WALLET_STATUS_REASON_HINT,
  walletStatusLabel,
  walletStatusReasonError,
  walletStatusTone,
  type SearchMode,
  type WalletStatusAction,
} from './customerWalletText';
import { staffReasonLength } from './staffReason';

const OVERRIDES: ErrorOverrides = {
  ...STAFF_ERROR_OVERRIDES,
  NOT_FOUND: CUSTOMER_WALLET_NOT_FOUND_MESSAGE,
};

const QUOTE_CLASSES =
  'rounded-md border border-slate-300 bg-white p-3 break-words whitespace-pre-wrap text-slate-900';

/** What the search area shows besides the form: a neutral message or an error. */
type Outcome = { kind: 'info'; message: string } | { kind: 'error'; error: DescribedError } | null;

/**
 * `/admin/customers` (ADMIN): search one customer by exact email or wallet number, read the
 * masked summary and its wallet, and freeze or unfreeze the wallet with a required reason (doc 02
 * §2.7; doc 06 MVP-ADR-29; documentations/08 §4L). The browser decides nothing: it refuses input
 * that cannot be valid, and the server answers every search and every change.
 *
 * The search term and the reason stay in component state: never in the URL, in storage or in the
 * console. The customer id comes from the search result and is used only in the request path of the
 * wallet actions. Each action asks for confirmation; after a `200` the summary is read again, and
 * the notice states the status the server returned, never that this request changed it (a repeat is
 * also `200`). No Idempotency-Key: a repeat changes nothing.
 */
export function CustomerWalletPage() {
  const [mode, setMode] = useState<SearchMode>('email');
  const [term, setTerm] = useState('');
  const [termError, setTermError] = useState<string | undefined>(undefined);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [stale, setStale] = useState(false);

  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>(undefined);
  const [confirming, setConfirming] = useState<WalletStatusAction | null>(null);
  const [dialogError, setDialogError] = useState<DescribedError | null>(null);
  const [result, setResult] = useState<string | null>(null);
  // U17: a manual Refresh of the summary; a failure keeps the summary on screen.
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<{ error: unknown } | null>(null);
  // A browser moves the focus off a button that becomes disabled, so Refresh gets it back.
  const refreshFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const target = refreshFocus.current;
    if (refreshing || !target) {
      return;
    }
    refreshFocus.current = null;
    const active = document.activeElement;
    if (target.isConnected && (active === null || active === document.body)) {
      target.focus();
    }
  }, [refreshing]);

  // A 429 with Retry-After: the end time is fixed once; the remaining seconds are derived from it.
  const [limit, setLimit] = useState<{ endsAt: number; initial: number } | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [limitDone, setLimitDone] = useState(false);

  const [summaryFocus, setSummaryFocus] = useState(0);
  const [resultFocus, setResultFocus] = useState(0);
  const [reasonFocus, setReasonFocus] = useState(0);

  // The latest search or re-read; an older response is ignored (the controls are also disabled).
  const latest = useRef(0);
  const search = useSubmitGuard();
  const change = useSubmitGuard();
  const wait = useRateLimitWait();

  const searchFormRef = useRef<HTMLFormElement>(null);
  const reasonFormRef = useRef<HTMLFormElement>(null);
  const summaryHeadingRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const focusFirstInvalidTerm = useFocusFirstInvalid(searchFormRef);
  const focusFirstInvalidReason = useFocusFirstInvalid(reasonFormRef);
  const searchLegendId = useId();
  const reasonLegendId = useId();

  // In the commit that renders the target (layout effects), so no test or user sees it unfocused.
  // The dialog's cleanup then finds the focus outside it and leaves it there (Dialog.tsx).
  useFocusOn(summaryHeadingRef, summaryFocus);
  useFocusOn(resultRef, resultFocus);
  useFocusOn(reasonRef, reasonFocus);

  const limitEndsAt = limit?.endsAt;
  useEffect(() => {
    if (limitEndsAt === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const left = Math.ceil((limitEndsAt - Date.now()) / 1000);
      if (left <= 0) {
        setLimit(null);
        setLimitDone(true);
        return;
      }
      setRemaining(left);
      // Wake when the whole seconds left change, from the end time, so a late tick self-corrects.
      timer = setTimeout(tick, Math.max(1, limitEndsAt - (left - 1) * 1000 - Date.now()));
    };
    tick();
    return () => clearTimeout(timer);
  }, [limitEndsAt]);

  const clearCustomer = () => {
    setSummary(null);
    setStale(false);
    setReason('');
    setReasonError(undefined);
    setConfirming(null);
    setDialogError(null);
    setResult(null);
    setRefreshError(null);
  };

  const changeMode = (next: SearchMode) => {
    setMode(next);
    setTerm('');
    setTermError(undefined);
    setOutcome(null);
  };

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (change.busy || limit !== null) {
      return;
    }
    const invalid = searchTermError(mode, term);
    setTermError(invalid);
    if (invalid) {
      focusFirstInvalidTerm();
      return;
    }
    void search.run(async () => {
      const mine = ++latest.current;
      setOutcome(null);
      setLimitDone(false);
      clearCustomer();
      const sent = searchTermToSend(mode, term);
      try {
        const found = await searchCustomer(
          mode === 'email' ? { email: sent } : { walletNumber: sent },
        );
        if (mine !== latest.current) return;
        setSummary(found);
        setSummaryFocus((n) => n + 1);
      } catch (caught) {
        if (mine !== latest.current) return;
        handleSearchError(caught);
      }
    });
  };

  const handleSearchError = (caught: unknown) => {
    if (caught instanceof ApiError && caught.status === 404) {
      setOutcome({ kind: 'info', message: SEARCH_NOT_FOUND_MESSAGE });
      return;
    }
    const field = validationErrorField(caught);
    if (field === 'email' || field === 'walletNumber') {
      setTermError(describeError(caught).message);
      focusFirstInvalidTerm();
      return;
    }
    if (
      caught instanceof ApiError &&
      caught.status === 429 &&
      caught.retryAfterSeconds !== undefined
    ) {
      const seconds = Math.max(1, Math.ceil(caught.retryAfterSeconds));
      setLimit({ endsAt: Date.now() + caught.retryAfterSeconds * 1000, initial: seconds });
      setRemaining(seconds);
      return;
    }
    if (caught instanceof ApiError && caught.status === 429) {
      const base = describeError(caught);
      setOutcome({
        kind: 'error',
        error: {
          ...base,
          message: searchRateLimitMessage(caught.retryAfterSeconds),
        },
      });
      return;
    }
    setOutcome({ kind: 'error', error: describeError(caught, OVERRIDES) });
  };

  const review = (action: WalletStatusAction) => {
    const invalid = walletStatusReasonError(reason);
    setReasonError(invalid);
    setResult(null);
    if (invalid) {
      focusFirstInvalidReason();
      return;
    }
    setDialogError(null);
    setConfirming(action);
  };

  const cancel = () => {
    if (!change.busy) {
      setConfirming(null);
      setDialogError(null);
    }
  };

  /** Reads the summary again (a 404 clears the customer); an answer that is not the latest is dropped. */
  const reread = async (customerId: string, notice: string | null): Promise<void> => {
    const mine = ++latest.current;
    setRefreshError(null);
    try {
      const fresh = await getCustomerWalletSummary(customerId);
      if (mine !== latest.current) return;
      setSummary(fresh);
      setStale(false);
      setResult(notice);
      setResultFocus((n) => n + 1);
    } catch (caught) {
      if (mine !== latest.current) return;
      if (caught instanceof ApiError && caught.status === 404) {
        clearCustomer();
        setOutcome({ kind: 'info', message: CUSTOMER_GONE_MESSAGE });
        return;
      }
      setStale(true);
      setResult(notice);
      setOutcome({ kind: 'error', error: describeError(caught, STAFF_ERROR_OVERRIDES) });
    }
  };

  /**
   * Reads the summary again on request (U17). It shares the action guard, so it never overlaps a
   * freeze, an unfreeze or another read. Each read is audited (CUSTOMER_WALLET_READ), so there is
   * no refresh on window focus. A failure keeps the summary with a RefreshFailed line.
   */
  const refreshSummary = () => {
    if (!summary || search.busy) {
      return;
    }
    const customerId = summary.customerId;
    const active = document.activeElement;
    refreshFocus.current = active instanceof HTMLButtonElement ? active : null;
    void change.run(async () => {
      const mine = ++latest.current;
      setRefreshing(true);
      try {
        const fresh = await getCustomerWalletSummary(customerId);
        if (mine !== latest.current) return;
        setSummary(fresh);
        setRefreshError(null);
        // An earlier result may no longer match what the fresh summary shows.
        setResult(null);
      } catch (caught) {
        if (mine !== latest.current) return;
        if (caught instanceof ApiError && caught.status === 404) {
          clearCustomer();
          setOutcome({ kind: 'info', message: CUSTOMER_GONE_MESSAGE });
          // Refresh leaves with the card: the focus goes to the search field to search again.
          refreshFocus.current =
            searchFormRef.current?.querySelector<HTMLElement>(
              'input[name="email"], input[name="walletNumber"]',
            ) ?? null;
          return;
        }
        setRefreshError({ error: caught });
      } finally {
        setRefreshing(false);
      }
    });
  };

  const confirm = () =>
    void change.run(async () => {
      if (!confirming || !summary) {
        return;
      }
      const action = confirming;
      const customerId = summary.customerId;
      setDialogError(null);
      let status: string | undefined;
      try {
        const response =
          action === 'freeze'
            ? await freezeCustomerWallet(customerId, reason)
            : await unfreezeCustomerWallet(customerId, reason);
        status = response.status;
      } catch (caught) {
        if (validationErrorField(caught) === 'reason') {
          setConfirming(null);
          setReasonError(describeError(caught).message);
          setReasonFocus((n) => n + 1);
          return;
        }
        if (caught instanceof ApiError && caught.status === 404) {
          clearCustomer();
          setOutcome({ kind: 'info', message: CUSTOMER_WALLET_NOT_FOUND_MESSAGE });
          return;
        }
        wait.startFrom(caught);
        setDialogError(describeError(caught, OVERRIDES));
        return;
      }
      setConfirming(null);
      setReason('');
      setOutcome(null);
      await reread(customerId, resultMessage(action, status));
    });

  const wallet = summary?.wallet ?? null;
  const action = stale ? undefined : actionFor(wallet?.status);

  return (
    <section aria-labelledby="customer-wallet-heading" className="mx-auto max-w-2xl space-y-4">
      <h1 id="customer-wallet-heading" className="text-xl font-semibold">
        Wallet management
      </h1>
      <p>{CUSTOMER_WALLET_INTRO}</p>

      <Card as="div" className="space-y-4">
        <form
          ref={searchFormRef}
          noValidate
          onSubmit={onSearch}
          aria-label="Find a customer"
          aria-describedby={searchLegendId}
          className="space-y-4"
        >
          <RequiredLegend id={searchLegendId} />
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-slate-900">Search by</legend>
            <div className="flex flex-wrap gap-4">
              {SEARCH_MODE_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-base">
                  <input
                    type="radio"
                    name="searchMode"
                    value={option.value}
                    checked={mode === option.value}
                    onChange={() => changeMode(option.value)}
                    disabled={search.busy || change.busy}
                    className="h-4 w-4 accent-primary-600"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <TextField
            key={mode}
            label={mode === 'email' ? 'Customer email' : 'Customer wallet number'}
            name={mode}
            type="text"
            value={term}
            onChange={setTerm}
            autoComplete="off"
            inputMode={mode === 'email' ? 'email' : 'numeric'}
            hint={SEARCH_HINTS[mode]}
            error={termError}
            required
          />
          <Button
            type="submit"
            busy={search.busy}
            busyText="Searching…"
            disabled={change.busy || limit !== null}
          >
            Search
          </Button>
        </form>
      </Card>

      <div role="status">
        {limit && (
          <Notice tone="warning" role="none">
            <p aria-hidden="true">{searchRateLimitMessage(remaining)}</p>
            <p className="sr-only">
              Too many searches. You can search again in {waitSeconds(limit.initial)}.
            </p>
          </Notice>
        )}
        {limitDone && !limit && (
          <Notice tone="info" role="none">
            <p>{SEARCH_AGAIN_MESSAGE}</p>
          </Notice>
        )}
      </div>
      {outcome?.kind === 'info' && (
        <Notice tone="info">
          <p>{outcome.message}</p>
        </Notice>
      )}
      {outcome?.kind === 'error' && <ErrorNotice error={outcome.error} />}

      {result && (
        <Notice
          tone="success"
          ref={resultRef}
          tabIndex={-1}
          className="focus:outline-2 focus:outline-offset-2 focus:outline-primary-600"
        >
          <p className="font-medium">{result}</p>
        </Notice>
      )}
      {stale && summary && (
        <Notice tone="warning">
          <p>{REREAD_FAILED_NOTE}</p>
          <Button
            variant="secondary"
            size="sm"
            busy={change.busy}
            onClick={() =>
              void change.run(async () => {
                setOutcome(null);
                await reread(summary.customerId, result);
              })
            }
          >
            Reload details
          </Button>
        </Notice>
      )}

      {summary && (
        <Card aria-labelledby="customer-summary-heading">
          <CardHeader
            title="Customer"
            id="customer-summary-heading"
            actions={
              !stale && (
                <RefreshButton
                  onClick={refreshSummary}
                  busy={refreshing}
                  disabled={search.busy || change.busy}
                />
              )
            }
          />
          {refreshError && (
            <div className="mb-3">
              <RefreshFailed
                error={refreshError.error}
                what="customer details"
                overrides={STAFF_ERROR_OVERRIDES}
              />
            </div>
          )}
          <SummaryDetails summary={summary} headingRef={summaryHeadingRef} />
          {action && (
            <form
              ref={reasonFormRef}
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                // Enter in the one-line reason (B11-Q2) acts as the action button.
                if (!change.busy && confirming === null) {
                  review(action);
                }
              }}
              aria-label="Change wallet status"
              aria-describedby={reasonLegendId}
              className="mt-4 space-y-3 border-t border-slate-200 pt-4"
            >
              <RequiredLegend id={reasonLegendId} />
              <TextAreaField
                ref={reasonRef}
                label="Reason"
                name="reason"
                value={reason}
                onChange={setReason}
                hint={
                  <>
                    <p className="font-medium">{WALLET_STATUS_REASON_HINT}</p>
                    <p>{WALLET_STATUS_REASON_FORMAT_HINT}</p>
                  </>
                }
                error={reasonError}
                required
                singleLine
                counter={{ max: WALLET_STATUS_REASON_MAX_LENGTH, count: staffReasonLength }}
              />
              <Button
                variant={action === 'freeze' ? 'danger' : 'primary'}
                disabled={change.busy || confirming !== null}
                onClick={() => review(action)}
              >
                {ACTION_BUTTONS[action]}
              </Button>
            </form>
          )}
        </Card>
      )}

      <UnsavedChangesGuard
        dirty={summary !== null && action !== undefined && reason.trim() !== ''}
      />
      <ConfirmDialog
        open={confirming !== null}
        title={confirming ? CONFIRM_HEADINGS[confirming] : ''}
        confirmLabel={confirming ? wait.label(CONFIRM_BUTTONS[confirming]) : ''}
        confirmDisabled={wait.waiting}
        busyText={confirming ? BUSY_BUTTONS[confirming] : undefined}
        tone={confirming === 'freeze' ? 'danger' : 'primary'}
        busy={change.busy}
        error={dialogError}
        onConfirm={confirm}
        onCancel={cancel}
      >
        {confirming && (
          <>
            <p>{CONFIRM_WARNINGS[confirming]}</p>
            <p className="mt-2">{CONFIRM_REPEAT_NOTES[confirming]}</p>
            <dl className="mt-2 space-y-2">
              <div>
                <dt className="font-medium">Customer (masked)</dt>
                <dd className="break-words">{summary?.maskedLegalName ?? NO_LEGAL_NAME_MESSAGE}</dd>
              </div>
              <div>
                <dt className="font-medium">Email (masked)</dt>
                <dd className="break-words">{summary?.maskedEmail ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-medium">Wallet</dt>
                <dd className="font-mono">{wallet?.maskedWalletNumber}</dd>
              </div>
              <div>
                <dt className="font-medium">Your reason (staff only)</dt>
                <dd className={QUOTE_CLASSES}>{reason}</dd>
              </div>
            </dl>
          </>
        )}
      </ConfirmDialog>
    </section>
  );
}

function SummaryDetails({
  summary,
  headingRef,
}: {
  summary: CustomerSummary;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { wallet } = summary;
  return (
    <div className="space-y-4">
      {/* Under the card's h2 "Customer"; the wallet is this customer's h4 (spec 07 F22, B14-Q6). */}
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="text-base font-semibold break-words focus:outline-none"
      >
        {summary.maskedLegalName ?? NO_LEGAL_NAME_MESSAGE}
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="font-medium">Email</dt>
        <dd className="break-all">{summary.maskedEmail}</dd>
        <dt className="font-medium">Account status</dt>
        <dd>
          <StatusChip tone={accountStatusTone(summary.accountStatus)}>
            {accountStatusLabel(summary.accountStatus)}
          </StatusChip>
        </dd>
        <dt className="font-medium">KYC status</dt>
        <dd>{kycStatusLabel(summary.kycStatus)}</dd>
      </dl>
      <section aria-labelledby="customer-wallet-section-heading" className="space-y-2">
        <h4 id="customer-wallet-section-heading" className="text-base font-semibold">
          Wallet
        </h4>
        {wallet ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="font-medium">Wallet number</dt>
            <dd className="font-mono">{wallet.maskedWalletNumber}</dd>
            <dt className="font-medium">Wallet status</dt>
            <dd>
              <StatusChip tone={walletStatusTone(wallet.status)}>
                {walletStatusLabel(wallet.status)}
              </StatusChip>
            </dd>
            <dt className="font-medium">Tier</dt>
            <dd>{tierLabel(wallet.tier)}</dd>
            <dt className="font-medium">Created</dt>
            <dd>
              <BangkokTime value={wallet.createdAt} />
            </dd>
          </dl>
        ) : (
          <p>{NO_WALLET_MESSAGE}</p>
        )}
      </section>
    </div>
  );
}
