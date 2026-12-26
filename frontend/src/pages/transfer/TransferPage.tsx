import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { describeError, isKycRequired, type DescribedError } from '../../api/errorMessages';
import {
  draftFingerprint,
  isKeySpentError,
  isUnknownOutcome,
  useDraftIdempotencyKey,
} from '../../api/idempotency';
import { createTransfer, getTransfer, type Transfer } from '../../api/transfers';
import { lookupWallet } from '../../api/wallet';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ErrorNotice, InfoNotice } from '../../components/ErrorNotice';
import {
  useCountdown,
  useEscapeKey,
  useFocusFirstInvalid,
  useFocusOn,
  useSubmitGuard,
} from '../../components/formHooks';
import { CheckIcon } from '../../components/icons';
import { KycRequiredNotice } from '../../components/KycRequiredNotice';
import { MoneyReview } from '../../components/MoneyReview';
import { RequiredLegend } from '../../components/RequiredLegend';
import { LoadingSkeleton } from '../../components/Skeleton';
import { Stepper } from '../../components/Stepper';
import {
  LINK_CLASSES,
  PRIMARY_BUTTON_CLASSES,
  SECONDARY_BUTTON_CLASSES,
  SubmitButton,
} from '../../components/SubmitButton';
import { TextField } from '../../components/TextField';
import { UnsavedChangesGuard } from '../../components/UnsavedChangesGuard';
import { checkAmount, CURRENCY, formatMoney } from '../../format/money';
import { serverFieldError } from '../auth/serverFieldError';
import { FROZEN_HINT } from '../wallet/MoneyMovementPage';
import { moneySteps } from '../wallet/moneySteps';
import { useWalletOverview } from '../wallet/useWalletOverview';
import { OperationLimits } from '../wallet/WalletLimitsView';
import { WalletNotActive } from '../wallet/WalletNotActive';
import { notActiveExplanation, SIMULATED_MONEY_NOTE } from '../wallet/walletText';
import { CancelTransfer } from './CancelTransfer';
import { TransferSummary } from './TransferParts';
import {
  checkWalletNumber,
  DESCRIPTION_MAX_LENGTH,
  descriptionError,
  HELD_FOR_REVIEW_NOTE,
  REFUSED_NO_MONEY_NOTE,
  REFUSED_SUPPORT_HINT,
  REFUSED_SUPPORT_HINT_NO_REFERENCE,
  LOOKUP_RATE_LIMITED_MESSAGE,
  RECIPIENT_NOT_FOUND_MESSAGE,
} from './transferText';

/** The looked-up recipient. The full number stays in component state only, never in a URL. */
interface Recipient {
  walletNumber: string;
  maskedName?: string;
  maskedWalletNumber?: string;
}

/** What the confirm step sends: the canonical amount text and the description exactly as typed. */
interface Draft {
  recipient: Recipient;
  amount: string;
  description: string;
}

/** A server `VALIDATION_ERROR` that names a form field: shown on that field, not in a notice. */
type FieldName = 'amount' | 'description';
interface FieldError {
  field: FieldName;
  message: string;
}

type Step =
  | { kind: 'recipient' }
  | { kind: 'details'; recipient: Recipient; fieldError?: FieldError }
  | { kind: 'confirm'; draft: Draft }
  | { kind: 'done'; transfer: Transfer };

const STEP_LABELS = ['Recipient', 'Details', 'Review', 'Done'] as const;
const STEP_INDEX: Readonly<Record<Step['kind'], number>> = {
  recipient: 0,
  details: 1,
  confirm: 2,
  done: 4,
};

/** After a network error or a 5xx: the transfer may have been created (the key is kept). */
export const TRANSFER_UNKNOWN_OUTCOME_MESSAGE =
  'We could not confirm whether this transfer went through. Check your transfers before trying again. While you stay on this page, confirming the same details again is safe.';

/**
 * Transfer to another wallet (doc 02 §2.3 lookup, §2.4; doc 05 §5.2): recipient → amount →
 * confirm → result. The recipient's masked name and number are shown before confirming
 * (MVP-ADR-20). The browser checks formats only; eligibility, limits, balance and risk are the
 * server's (D8). The page holds the Idempotency-Key bound to the draft (doc 02 §1.4, §7 rule 3;
 * see api/idempotency.ts): coming back to confirm exactly the same draft reuses it.
 */
export function TransferPage() {
  const { load, reload, retry } = useWalletOverview();
  const idempotency = useDraftIdempotencyKey();
  const [step, setStep] = useState<Step>({ kind: 'recipient' });
  const [numberInput, setNumberInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  // Focus moves to a step's heading only after the customer moved between steps.
  const [moved, setMoved] = useState(false);
  // The draft may have been sent (an unknown outcome or a risk refusal): the page itself then points elsewhere, and
  // leaving is never "unsent input" (UI-B11 review M2). Any step change starts afresh.
  const [maybeSent, setMaybeSent] = useState(false);

  const goTo = (next: Step) => {
    setMoved(true);
    setMaybeSent(false);
    setStep(next);
  };

  const startAgain = () => {
    setNumberInput('');
    setAmountInput('');
    setDescriptionInput('');
    goTo({ kind: 'recipient' });
  };

  const walletStatus = load.kind === 'loaded' ? load.overview.wallet.status : undefined;
  const active = load.kind === 'loaded' && notActiveExplanation(walletStatus) === null;
  // Unsent input (B11-Q4): an amount or description entered, before the transfer is sent.
  const dirty =
    active &&
    step.kind !== 'done' &&
    !maybeSent &&
    (amountInput.trim() !== '' || descriptionInput.trim() !== '');

  return (
    <section aria-labelledby="transfer-heading" className="mx-auto max-w-4xl space-y-5">
      <UnsavedChangesGuard dirty={dirty} />
      <h1 id="transfer-heading" className="text-xl font-semibold text-slate-900">
        Transfer
      </h1>
      <p className="text-slate-700">Send simulated money to another wallet by its wallet number.</p>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading your wallet…" />}
      {load.kind === 'kycRequired' && <KycRequiredNotice />}
      {load.kind === 'error' && (
        <ErrorNotice error={load.error}>
          <button type="button" onClick={retry} className={`${SECONDARY_BUTTON_CLASSES} mt-2`}>
            Try again
          </button>
        </ErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <Card aria-labelledby="transfer-wallet-heading" className="space-y-2 lg:order-2">
            <h2 id="transfer-wallet-heading" className="text-lg font-semibold text-slate-900">
              Your wallet
            </h2>
            <p>
              <span className="font-medium">Available balance:</span>{' '}
              <span className="text-lg font-semibold tabular-nums">
                {formatMoney(load.overview.wallet.availableBalance, load.overview.wallet.currency)}
              </span>
            </p>
            <h3 className="font-medium">Transfer limits</h3>
            <OperationLimits
              operation="transfer"
              limits={load.overview.limits}
              error={load.overview.limitsError}
            />
          </Card>
          <div className="space-y-5 lg:order-1">
            <WalletNotActive status={walletStatus} />
            {active && (
              <Card as="div" padding="none" className="p-4">
                <Stepper
                  label="Transfer steps"
                  steps={moneySteps(STEP_LABELS, STEP_INDEX[step.kind])}
                />
              </Card>
            )}
            {active && step.kind === 'recipient' && (
              <RecipientStep
                value={numberInput}
                onChange={setNumberInput}
                focusHeading={moved}
                onFound={(recipient) => goTo({ kind: 'details', recipient })}
                onWalletChanged={reload}
              />
            )}
            {active && step.kind === 'details' && (
              <DetailsStep
                recipient={step.recipient}
                amount={amountInput}
                description={descriptionInput}
                onAmount={setAmountInput}
                onDescription={setDescriptionInput}
                fieldError={step.fieldError}
                onChangeRecipient={() => goTo({ kind: 'recipient' })}
                onReview={(draft) => {
                  idempotency.open(
                    draftFingerprint(draft.recipient.walletNumber, draft.amount, draft.description),
                  );
                  goTo({ kind: 'confirm', draft });
                }}
              />
            )}
            {active && step.kind === 'confirm' && idempotency.key !== null && (
              <ConfirmStep
                draft={step.draft}
                idempotencyKey={idempotency.key}
                onKeySpent={idempotency.renew}
                onEdit={() => goTo({ kind: 'details', recipient: step.draft.recipient })}
                onFieldError={(fieldError) =>
                  goTo({ kind: 'details', recipient: step.draft.recipient, fieldError })
                }
                onChangeRecipient={() => goTo({ kind: 'recipient' })}
                onDone={(transfer) => {
                  goTo({ kind: 'done', transfer });
                  setNumberInput('');
                  setAmountInput('');
                  setDescriptionInput('');
                  reload();
                }}
                onWalletChanged={reload}
                onMaybeSent={() => setMaybeSent(true)}
              />
            )}
            {step.kind === 'done' && (
              <ResultStep transfer={step.transfer} onAgain={startAgain} onChanged={reload} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Step 1: the wallet number. Only its format is checked here (exactly 11 digits); the server
 * answers one identical `404` for every wallet that cannot receive money, and this step shows one
 * message for it. On `429` the lookup waits for `Retry-After`.
 */
function RecipientStep({
  value,
  onChange,
  focusHeading,
  onFound,
  onWalletChanged,
}: {
  value: string;
  onChange: (value: string) => void;
  focusHeading: boolean;
  onFound: (recipient: Recipient) => void;
  onWalletChanged: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const legendId = useId();
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const { busy, run } = useSubmitGuard();
  const { seconds: waitSeconds, start: startWait } = useCountdown(0);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<{ described: DescribedError; code?: string } | null>(null);
  const [kycRequired, setKycRequired] = useState(false);
  useFocusOn(headingRef, focusHeading);

  if (kycRequired) {
    return <KycRequiredNotice />;
  }

  const waiting = waitSeconds > 0;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (waiting) {
      return;
    }
    const checked = checkWalletNumber(value);
    if (!checked.ok) {
      setFieldError(checked.error);
      setError(null);
      focusFirstInvalid();
      return;
    }
    setFieldError(undefined);
    void run(async () => {
      setError(null);
      try {
        const found = await lookupWallet(checked.walletNumber);
        onFound({
          walletNumber: checked.walletNumber,
          maskedName: found?.maskedName,
          maskedWalletNumber: found?.maskedWalletNumber,
        });
      } catch (caught) {
        if (isKycRequired(caught)) {
          setKycRequired(true);
          return;
        }
        if (caught instanceof ApiError) {
          if (caught.status === 429 || caught.status === 503) {
            startWait(caught.retryAfterSeconds ?? 0);
          }
          if (caught.errorCode === 'WALLET_FROZEN') {
            onWalletChanged();
          }
        }
        setError({
          described: describeError(caught, {
            NOT_FOUND: RECIPIENT_NOT_FOUND_MESSAGE,
            RATE_LIMITED: LOOKUP_RATE_LIMITED_MESSAGE,
          }),
          code: caught instanceof ApiError ? caught.errorCode : undefined,
        });
      }
    });
  };

  return (
    <Card aria-labelledby="transfer-recipient-heading" className="space-y-3">
      <h2
        id="transfer-recipient-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900 focus:outline-none"
      >
        Recipient
      </h2>
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        aria-labelledby="transfer-heading"
        aria-describedby={legendId}
        className="space-y-4"
      >
        <RequiredLegend id={legendId} />
        <TextField
          label="Recipient's wallet number"
          name="walletNumber"
          autoComplete="off"
          inputMode="numeric"
          value={value}
          onChange={onChange}
          hint="The 11-digit number shown on the recipient's wallet. We show their masked name so you can check it before you send."
          error={fieldError}
          required
        />
        {error && (
          <ErrorNotice error={error.described}>
            {error.code === 'WALLET_FROZEN' && <p className="text-sm">{FROZEN_HINT}</p>}
          </ErrorNotice>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy || waiting}
            aria-busy={busy}
            className={PRIMARY_BUTTON_CLASSES}
          >
            {busy ? 'Checking…' : waiting ? `Wait ${waitSeconds} s` : 'Find recipient'}
          </button>
          <Link to="/" className={SECONDARY_BUTTON_CLASSES}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}

function RecipientDetails({ recipient }: { recipient: Recipient }) {
  return (
    <>
      <dt className="font-medium">Recipient</dt>
      <dd>{recipient.maskedName ?? '—'}</dd>
      <dt className="font-medium">Wallet number</dt>
      <dd>{recipient.maskedWalletNumber ?? '—'}</dd>
    </>
  );
}

/** Step 2: the found recipient, then the amount and the optional description. */
function DetailsStep({
  recipient,
  amount,
  description,
  onAmount,
  onDescription,
  fieldError,
  onChangeRecipient,
  onReview,
}: {
  recipient: Recipient;
  amount: string;
  description: string;
  onAmount: (value: string) => void;
  onDescription: (value: string) => void;
  fieldError: FieldError | undefined;
  onChangeRecipient: () => void;
  onReview: (draft: Draft) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const legendId = useId();
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const [errors, setErrors] = useState<{ amount?: string; description?: string }>(() =>
    fieldError ? { [fieldError.field]: fieldError.message } : {},
  );
  // Coming back from a server field error, the marked field takes the focus, not the heading.
  useFocusOn(headingRef, !fieldError);
  useEffect(() => {
    if (fieldError) {
      focusFirstInvalid();
    }
  }, [fieldError, focusFirstInvalid]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = checkAmount(amount);
    const next = {
      amount: checked.ok ? undefined : checked.error,
      description: descriptionError(description),
    };
    setErrors(next);
    if (!checked.ok || next.description) {
      focusFirstInvalid();
      return;
    }
    onReview({ recipient, amount: checked.amount, description });
  };

  return (
    <Card aria-labelledby="transfer-details-heading" className="space-y-3">
      <h2
        id="transfer-details-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900 focus:outline-none"
      >
        Amount
      </h2>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[auto_1fr]">
        <RecipientDetails recipient={recipient} />
      </dl>
      <button type="button" onClick={onChangeRecipient} className={SECONDARY_BUTTON_CLASSES}>
        Change recipient
      </button>
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        aria-labelledby="transfer-heading"
        aria-describedby={legendId}
        className="space-y-4"
      >
        <RequiredLegend id={legendId} />
        <TextField
          label={`Amount (${CURRENCY})`}
          name="amount"
          autoComplete="off"
          inputMode="decimal"
          value={amount}
          onChange={onAmount}
          hint="Thai baht, digits only, with up to 2 decimal places, for example 150.50."
          error={errors.amount}
          required
        />
        <TextField
          label="Description (optional)"
          name="description"
          autoComplete="off"
          value={description}
          onChange={onDescription}
          hint={`For your own records, up to ${DESCRIPTION_MAX_LENGTH} characters, on one line. The recipient does not see it.`}
          error={errors.description}
        />
        <div className="flex flex-wrap gap-2">
          <SubmitButton busy={false} busyText="">
            Review
          </SubmitButton>
          <Link to="/" className={SECONDARY_BUTTON_CLASSES}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}

/**
 * Step 3. It sends the page's key for this draft on every attempt: a double click is refused
 * while a request is in flight, and a retry after a network error, a 5xx, a 429 or a 404 reuses
 * the key; so does coming back through "Edit" or "Change recipient" with exactly the same draft
 * (after an unknown outcome the transfer may exist, and the server replays it for that key).
 * After a success, a stored refusal, `RISK_BLOCKED` or `IDEMPOTENCY_KEY_REUSED` the page renews
 * the key (onKeySpent).
 */
function ConfirmStep({
  draft,
  idempotencyKey,
  onKeySpent,
  onEdit,
  onFieldError,
  onChangeRecipient,
  onDone,
  onWalletChanged,
  onMaybeSent,
}: {
  draft: Draft;
  idempotencyKey: string;
  onKeySpent: () => void;
  onEdit: () => void;
  onFieldError: (error: FieldError) => void;
  onChangeRecipient: () => void;
  onDone: (transfer: Transfer) => void;
  onWalletChanged: () => void;
  onMaybeSent: () => void;
}) {
  const { busy, run } = useSubmitGuard();
  const { seconds: waitSeconds, start: startWait } = useCountdown(0);
  const [error, setError] = useState<{
    described: DescribedError;
    code?: string;
    unknownOutcome: boolean;
  } | null>(null);
  const [kycRequired, setKycRequired] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, true);
  // Escape goes back to the details like [Edit]; it is ignored while a request is in flight.
  useEscapeKey(onEdit, busy || kycRequired);

  const confirm = () =>
    void run(async () => {
      setError(null);
      try {
        const result = await createTransfer(
          {
            receiverWalletNumber: draft.recipient.walletNumber,
            amount: draft.amount,
            currency: CURRENCY,
            description: draft.description,
          },
          idempotencyKey,
        );
        onKeySpent();
        onDone(result);
      } catch (caught) {
        if (isKeySpentError(caught)) {
          onKeySpent();
        }
        if (isKycRequired(caught)) {
          setKycRequired(true);
          return;
        }
        const named = serverFieldError<FieldName>(caught, {
          amount: 'amount',
          description: 'description',
        });
        if (named) {
          onFieldError(named);
          return;
        }
        if (caught instanceof ApiError) {
          if (caught.status === 429 || caught.status === 503) {
            startWait(caught.retryAfterSeconds ?? 0);
          }
          if (caught.errorCode === 'WALLET_FROZEN') {
            onWalletChanged();
          }
        }
        setError({
          described: describeError(caught, { NOT_FOUND: RECIPIENT_NOT_FOUND_MESSAGE }),
          code: caught instanceof ApiError ? caught.errorCode : undefined,
          unknownOutcome: isUnknownOutcome(caught),
        });
        if (
          isUnknownOutcome(caught) ||
          (caught instanceof ApiError && caught.errorCode === 'RISK_BLOCKED')
        ) {
          onMaybeSent();
        }
      }
    });

  if (kycRequired) {
    return <KycRequiredNotice />;
  }

  const waiting = waitSeconds > 0;
  // A frozen wallet refuses every new key too; only staff can change that (UI only, the server
  // decides). The reload that follows replaces the steps with the frozen explanation.
  const frozen = error?.code === 'WALLET_FROZEN';
  const recipientProblem = error?.code === 'NOT_FOUND' || error?.code === 'SELF_TRANSFER';

  return (
    <Card aria-labelledby="transfer-confirm-heading" className="space-y-4">
      <h2
        id="transfer-confirm-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900 focus:outline-none"
      >
        Confirm your transfer
      </h2>
      <p>Check the recipient's name and number before you confirm.</p>
      <MoneyReview amount={draft.amount}>
        <RecipientDetails recipient={draft.recipient} />
        {draft.description !== '' && (
          <>
            <dt className="font-medium">Description</dt>
            <dd className="break-words whitespace-pre-wrap">{draft.description}</dd>
          </>
        )}
      </MoneyReview>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      {error && (
        <ErrorNotice error={error.described}>
          {frozen && <p className="text-sm">{FROZEN_HINT}</p>}
          {error.code === 'RISK_BLOCKED' && (
            <>
              <p className="text-sm">{REFUSED_NO_MONEY_NOTE}</p>
              <p className="text-sm">
                {error.described.correlationId
                  ? REFUSED_SUPPORT_HINT
                  : REFUSED_SUPPORT_HINT_NO_REFERENCE}
              </p>
              <p className="text-sm">
                <Link to="/transfers" className={LINK_CLASSES}>
                  See your transfers
                </Link>
              </p>
            </>
          )}
        </ErrorNotice>
      )}
      {error?.unknownOutcome && (
        <InfoNotice>
          <p>{TRANSFER_UNKNOWN_OUTCOME_MESSAGE}</p>
          <p className="mt-1">
            <Link to="/transfers" className={LINK_CLASSES}>
              Open your transfers
            </Link>
          </p>
        </InfoNotice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={confirm} disabled={waiting || frozen} busy={busy} busyText="Sending…">
          {waiting ? `Wait ${waitSeconds} s` : 'Confirm transfer'}
        </Button>
        <Button variant="secondary" onClick={onEdit} disabled={busy}>
          Edit
        </Button>
        <Button
          variant={recipientProblem ? 'primary' : 'secondary'}
          onClick={onChangeRecipient}
          disabled={busy}
        >
          Change recipient
        </Button>
      </div>
    </Card>
  );
}

function resultTitle(status: string | undefined): string {
  switch (status) {
    case 'COMPLETED':
      return 'Transfer completed';
    case 'PENDING_REVIEW':
      return 'Transfer held for review';
    case 'CANCELLED':
      return 'Transfer cancelled';
    default:
      return 'Transfer submitted';
  }
}

/**
 * Step 4: `COMPLETED` (reference, masked counterparty, `ledgerStatus`) or `PENDING_REVIEW` (the
 * deadline in Bangkok time and a cancel action).
 */
function ResultStep({
  transfer: created,
  onAgain,
  onChanged,
}: {
  transfer: Transfer;
  onAgain: () => void;
  onChanged: () => void;
}) {
  const [transfer, setTransfer] = useState(created);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, true);
  const title = resultTitle(transfer.status);
  const held = transfer.status === 'PENDING_REVIEW';
  const tone = transfer.status === 'COMPLETED' ? 'success' : 'warning';

  const reloadTransfer = () => {
    onChanged();
    if (transfer.id === undefined) {
      return;
    }
    getTransfer(transfer.id).then(setTransfer, () => undefined);
  };

  return (
    <Card aria-labelledby="transfer-result-heading" tone={tone} className="space-y-4">
      <h2
        id="transfer-result-heading"
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-lg font-semibold text-slate-900 focus:outline-none"
      >
        {transfer.status === 'COMPLETED' && <CheckIcon className="h-5 w-5 text-success-700" />}
        {title}
      </h2>
      {held && (
        <p>
          {HELD_FOR_REVIEW_NOTE} Review deadline: <BangkokTime value={transfer.reviewExpiresAt} />.
        </p>
      )}
      <TransferSummary transfer={transfer} />
      <CancelTransfer
        transfer={transfer}
        onCancelled={(cancelled) => {
          setTransfer(cancelled);
          onChanged();
        }}
        onStale={reloadTransfer}
      />
      <p className="text-sm text-slate-700">{SIMULATED_MONEY_NOTE}</p>
      <div className="flex flex-wrap gap-2">
        {transfer.id !== undefined && (
          <Link
            to={`/transfers/${encodeURIComponent(transfer.id)}`}
            className={SECONDARY_BUTTON_CLASSES}
          >
            {transfer.status === 'COMPLETED' ? 'View receipt' : 'View transfer details'}
          </Link>
        )}
        <Link to="/wallet" className={PRIMARY_BUTTON_CLASSES}>
          Back to your wallet
        </Link>
        <button type="button" onClick={onAgain} className={SECONDARY_BUTTON_CLASSES}>
          Make another transfer
        </button>
      </div>
    </Card>
  );
}
