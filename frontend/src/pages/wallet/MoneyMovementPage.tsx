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
import { deposit, withdraw, type MoneyMovement } from '../../api/wallet';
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
import { moneySteps } from './moneySteps';
import { useWalletOverview } from './useWalletOverview';
import { LedgerStatusChip } from './WalletChips';
import { OperationLimits } from './WalletLimitsView';
import { WalletNotActive } from './WalletNotActive';
import {
  movementStatusLabel,
  NOTE_MAX_LENGTH,
  noteError,
  notActiveExplanation,
  SIMULATED_MONEY_NOTE,
} from './walletText';

export type MovementKind = 'deposit' | 'withdrawal';

export const FROZEN_HINT = 'Only our staff can unfreeze a wallet; contact support.';

/** After a network error or a 5xx: the movement may have happened (the key is kept). */
export const MOVEMENT_UNKNOWN_OUTCOME_MESSAGE =
  'We could not confirm whether this went through. Check your transaction history before trying again. While you stay on this page, confirming the same details again is safe.';

const STEP_LABELS = ['Details', 'Review', 'Done'] as const;

const TEXT: Readonly<
  Record<
    MovementKind,
    {
      title: string;
      intro: string;
      confirmTitle: string;
      confirmButton: string;
      busy: string;
      resultTitle: string;
      again: string;
      stepsLabel: string;
    }
  >
> = {
  deposit: {
    title: 'Deposit',
    intro: 'Add simulated money to your wallet. No bank or card is charged.',
    confirmTitle: 'Confirm your deposit',
    confirmButton: 'Confirm deposit',
    busy: 'Depositing…',
    resultTitle: 'Deposit completed',
    again: 'Make another deposit',
    stepsLabel: 'Deposit steps',
  },
  withdrawal: {
    title: 'Withdrawal',
    intro: 'Take simulated money out of your wallet. Nothing is paid to a bank.',
    confirmTitle: 'Confirm your withdrawal',
    confirmButton: 'Confirm withdrawal',
    busy: 'Withdrawing…',
    resultTitle: 'Withdrawal completed',
    again: 'Make another withdrawal',
    stepsLabel: 'Withdrawal steps',
  },
};

/** What the confirm step sends: the canonical amount text and, for a deposit, the note. */
interface Draft {
  amount: string;
  reference?: string;
}

/** A server `VALIDATION_ERROR` that names a form field: shown on that field, not in a notice. */
type FieldName = 'amount' | 'note';
interface FieldError {
  field: FieldName;
  message: string;
}

type Step =
  | { kind: 'form'; fieldError?: FieldError }
  | { kind: 'confirm'; draft: Draft }
  | { kind: 'done'; result: MoneyMovement };

const STEP_INDEX: Readonly<Record<Step['kind'], number>> = { form: 0, confirm: 1, done: 3 };

/**
 * Simulated deposit or withdrawal (doc 02 §2.3; doc 06 MVP-ADR-13): form → review → result.
 * The browser checks the amount format only; minimum, limits and balance are the server's
 * (D8). The page holds the Idempotency-Key bound to the draft (doc 02 §1.4, §7 rule 3; see
 * api/idempotency.ts): coming back to confirm exactly the same draft reuses it.
 */
export function MoneyMovementPage({ kind }: { kind: MovementKind }) {
  const text = TEXT[kind];
  const { load, reload, retry } = useWalletOverview();
  const idempotency = useDraftIdempotencyKey();
  const [step, setStep] = useState<Step>({ kind: 'form' });
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  // Focus moves to a step's heading only after the customer moved between steps.
  const [moved, setMoved] = useState(false);
  // The draft may have been sent (an unknown outcome): the page itself then points elsewhere, and
  // leaving is never "unsent input" (UI-B11 review M2). Any step change starts afresh.
  const [maybeSent, setMaybeSent] = useState(false);

  const goTo = (next: Step) => {
    setMoved(true);
    setMaybeSent(false);
    setStep(next);
  };

  // Like Transfer: a wallet that is not active (also after a 409 WALLET_FROZEN and the reload that
  // follows) replaces the steps with the explanation and a way back.
  const walletStatus = load.kind === 'loaded' ? load.overview.wallet.status : undefined;
  const active = load.kind === 'loaded' && notActiveExplanation(walletStatus) === null;
  // Unsent input (B11-Q4): an amount or note on the form, or a draft waiting for confirmation.
  const dirty =
    active &&
    step.kind !== 'done' &&
    !maybeSent &&
    (amountInput.trim() !== '' || noteInput.trim() !== '');

  return (
    <section aria-labelledby={`${kind}-heading`} className="mx-auto max-w-4xl space-y-5">
      <UnsavedChangesGuard dirty={dirty} />
      <h1 id={`${kind}-heading`} className="text-xl font-semibold text-slate-900">
        {text.title}
      </h1>
      <p className="text-slate-700">{text.intro}</p>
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
          <Card aria-labelledby={`${kind}-wallet-heading`} className="space-y-2 lg:order-2">
            <h2 id={`${kind}-wallet-heading`} className="text-lg font-semibold text-slate-900">
              Your wallet
            </h2>
            <p>
              <span className="font-medium">Available balance:</span>{' '}
              <span className="text-lg font-semibold tabular-nums">
                {formatMoney(load.overview.wallet.availableBalance, load.overview.wallet.currency)}
              </span>
            </p>
            <h3 className="font-medium">{text.title} limits</h3>
            <OperationLimits
              operation={kind}
              limits={load.overview.limits}
              error={load.overview.limitsError}
            />
          </Card>
          <div className="space-y-5 lg:order-1">
            <WalletNotActive status={walletStatus} />
            {active && (
              <Card as="div" padding="none" className="p-4">
                <Stepper
                  label={text.stepsLabel}
                  steps={moneySteps(STEP_LABELS, STEP_INDEX[step.kind])}
                />
              </Card>
            )}
            {active && step.kind === 'form' && (
              <FormStep
                kind={kind}
                amount={amountInput}
                note={noteInput}
                onAmount={setAmountInput}
                onNote={setNoteInput}
                focusHeading={moved}
                fieldError={step.fieldError}
                onReview={(draft) => {
                  idempotency.open(draftFingerprint(kind, draft.amount, draft.reference));
                  goTo({ kind: 'confirm', draft });
                }}
              />
            )}
            {active && step.kind === 'confirm' && idempotency.key !== null && (
              <ConfirmStep
                kind={kind}
                draft={step.draft}
                idempotencyKey={idempotency.key}
                onKeySpent={idempotency.renew}
                onEdit={() => goTo({ kind: 'form' })}
                onFieldError={(fieldError) => goTo({ kind: 'form', fieldError })}
                onDone={(result) => {
                  goTo({ kind: 'done', result });
                  setAmountInput('');
                  setNoteInput('');
                  reload();
                }}
                onWalletChanged={reload}
                onMaybeSent={() => setMaybeSent(true)}
              />
            )}
            {step.kind === 'done' && (
              <ResultStep kind={kind} result={step.result} onAgain={() => goTo({ kind: 'form' })} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function FormStep({
  kind,
  amount,
  note,
  onAmount,
  onNote,
  focusHeading,
  fieldError,
  onReview,
}: {
  kind: MovementKind;
  amount: string;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  focusHeading: boolean;
  fieldError: FieldError | undefined;
  onReview: (draft: Draft) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const legendId = useId();
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const [errors, setErrors] = useState<{ amount?: string; note?: string }>(() =>
    fieldError ? { [fieldError.field]: fieldError.message } : {},
  );
  // Coming back from a server field error, the marked field takes the focus, not the heading.
  useFocusOn(headingRef, focusHeading && !fieldError);
  useEffect(() => {
    if (fieldError) {
      focusFirstInvalid();
    }
  }, [fieldError, focusFirstInvalid]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = checkAmount(amount);
    const trimmedNote = note.trim();
    const next = {
      amount: checked.ok ? undefined : checked.error,
      note: kind === 'deposit' ? noteError(trimmedNote) : undefined,
    };
    setErrors(next);
    if (!checked.ok || next.note) {
      focusFirstInvalid();
      return;
    }
    onReview(
      kind === 'deposit' && trimmedNote !== ''
        ? { amount: checked.amount, reference: trimmedNote }
        : { amount: checked.amount },
    );
  };

  return (
    <Card aria-labelledby={`${kind}-form-heading`} className="space-y-3">
      <h2
        id={`${kind}-form-heading`}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900 focus:outline-none"
      >
        Amount
      </h2>
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        aria-labelledby={`${kind}-heading`}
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
        {kind === 'deposit' && (
          <TextField
            label="Note (optional)"
            name="reference"
            autoComplete="off"
            value={note}
            onChange={onNote}
            maxLength={NOTE_MAX_LENGTH}
            hint={`For your own records, up to ${NOTE_MAX_LENGTH} characters. Our reference number is created when the deposit is made.`}
            error={errors.note}
          />
        )}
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
 * The review step. It sends the page's key for this draft on every attempt: a double click is
 * refused while a request is in flight, and a retry after a network error, a 5xx or a 429 reuses
 * the key, so the server runs the movement at most once; so does coming back through "Edit" (or
 * Escape) with the same draft. After a success, a stored refusal or IDEMPOTENCY_KEY_REUSED the page
 * renews the key (onKeySpent) for the next attempt. A `VALIDATION_ERROR` naming the amount or the
 * note returns to the form with that field marked; the key is kept, as nothing was stored.
 */
function ConfirmStep({
  kind,
  draft,
  idempotencyKey,
  onKeySpent,
  onEdit,
  onFieldError,
  onDone,
  onWalletChanged,
  onMaybeSent,
}: {
  kind: MovementKind;
  draft: Draft;
  idempotencyKey: string;
  onKeySpent: () => void;
  onEdit: () => void;
  onFieldError: (error: FieldError) => void;
  onDone: (result: MoneyMovement) => void;
  onWalletChanged: () => void;
  onMaybeSent: () => void;
}) {
  const text = TEXT[kind];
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
        const result =
          kind === 'deposit'
            ? await deposit(
                { amount: draft.amount, currency: CURRENCY, reference: draft.reference },
                idempotencyKey,
              )
            : await withdraw({ amount: draft.amount, currency: CURRENCY }, idempotencyKey);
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
        const named = serverFieldError<FieldName>(
          caught,
          kind === 'deposit' ? { amount: 'amount', reference: 'note' } : { amount: 'amount' },
        );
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
          described: describeError(caught),
          code: caught instanceof ApiError ? caught.errorCode : undefined,
          unknownOutcome: isUnknownOutcome(caught),
        });
        if (isUnknownOutcome(caught)) {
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

  return (
    <Card aria-labelledby={`${kind}-confirm-heading`} className="space-y-4">
      <h2
        id={`${kind}-confirm-heading`}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900 focus:outline-none"
      >
        {text.confirmTitle}
      </h2>
      <MoneyReview amount={draft.amount} bank={kind === 'deposit' ? 'from' : 'to'}>
        {draft.reference !== undefined && (
          <>
            <dt className="font-medium">Note</dt>
            <dd className="break-words">{draft.reference}</dd>
          </>
        )}
      </MoneyReview>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      {error && (
        <ErrorNotice error={error.described}>
          {error.code === 'WALLET_FROZEN' && <p className="text-sm">{FROZEN_HINT}</p>}
        </ErrorNotice>
      )}
      {error?.unknownOutcome && (
        <InfoNotice>
          <p>{MOVEMENT_UNKNOWN_OUTCOME_MESSAGE}</p>
          <p className="mt-1">
            <Link to="/transactions" className={LINK_CLASSES}>
              Open your transaction history
            </Link>
          </p>
        </InfoNotice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={confirm} disabled={waiting || frozen} busy={busy} busyText={text.busy}>
          {waiting ? `Wait ${waitSeconds} s` : text.confirmButton}
        </Button>
        <Button variant="secondary" onClick={onEdit} disabled={busy}>
          Edit
        </Button>
      </div>
    </Card>
  );
}

function ResultStep({
  kind,
  result,
  onAgain,
}: {
  kind: MovementKind;
  result: MoneyMovement;
  onAgain: () => void;
}) {
  const text = TEXT[kind];
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOn(headingRef, true);

  return (
    <Card aria-labelledby={`${kind}-result-heading`} tone="success" className="space-y-4">
      <h2
        id={`${kind}-result-heading`}
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-lg font-semibold text-slate-900 focus:outline-none"
      >
        <CheckIcon className="h-5 w-5 text-success-700" />
        {text.resultTitle}
      </h2>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium">Amount</dt>
        <dd className="font-semibold tabular-nums">{formatMoney(result.amount, CURRENCY)}</dd>
        <dt className="font-medium">Reference</dt>
        <dd className="break-all">{result.reference ?? '—'}</dd>
        <dt className="font-medium">Status</dt>
        <dd>{movementStatusLabel(result.status)}</dd>
        <dt className="font-medium">Ledger</dt>
        <dd>
          <LedgerStatusChip status={result.ledgerStatus} />
        </dd>
      </dl>
      <p className="text-sm text-slate-700">{SIMULATED_MONEY_NOTE}</p>
      <div className="flex flex-wrap gap-2">
        <Link to="/wallet" className={PRIMARY_BUTTON_CLASSES}>
          Back to your wallet
        </Link>
        <button type="button" onClick={onAgain} className={SECONDARY_BUTTON_CLASSES}>
          {text.again}
        </button>
      </div>
    </Card>
  );
}
