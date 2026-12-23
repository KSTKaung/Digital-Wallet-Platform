import { useRef, useState, type KeyboardEvent } from 'react';
import { describeError, isKycRequired, type DescribedError } from '../../api/errorMessages';
import { freezeWallet, type Wallet } from '../../api/wallet';
import { BangkokTime } from '../../components/BangkokTime';
import { Button, buttonClasses, ButtonLink } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { ErrorNotice } from '../../components/ErrorNotice';
import { useFocusOn, useSubmitGuard } from '../../components/formHooks';
import { CopyIcon } from '../../components/icons';
import { KycRequiredNotice } from '../../components/KycRequiredNotice';
import { LoadingSkeleton } from '../../components/Skeleton';
import { Notice } from '../../components/Notice';
import { useToast } from '../../components/Toast';
import { formatMoney } from '../../format/money';
import { useWalletOverview } from './useWalletOverview';
import { WalletStatusChip } from './WalletChips';
import { LimitsTable } from './WalletLimitsView';
import { canMoveMoney, notActiveExplanation, SIMULATED_MONEY_NOTE, tierLabel } from './walletText';

export const FREEZE_WARNING =
  'A frozen wallet cannot move money: no deposits, withdrawals or transfers. You cannot unfreeze it yourself; only our staff can, so you will need to contact support.';
export const FROZEN_DONE_MESSAGE = 'Your wallet is now frozen.';
export const WALLET_NUMBER_COPIED = 'Wallet number copied.';
export const WALLET_NUMBER_NOT_COPIED = 'The wallet number could not be copied.';

/**
 * The customer's wallet on My Wallet (`/wallet`; doc 02 §2.3; doc 05 §5.2; documentations/08
 * §4H.8 B6-Q1): balance, number (with Copy, B6-Q7), status, tier, creation time in Bangkok time,
 * limits as information, the deposit, withdrawal and transfer entry points and the self-service
 * freeze. Before KYC approval the KYC notice is shown instead. Refreshed by a button and on window
 * focus (documentations/08 §4D D7).
 */
export function WalletDashboard() {
  const { load, refreshing, refreshError, reload, retry, patchWallet } = useWalletOverview();

  return (
    <div className="space-y-6">
      <Card aria-labelledby="wallet-heading">
        <CardHeader
          id="wallet-heading"
          title="Wallet details"
          actions={
            load.kind === 'loaded' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={reload}
                busy={refreshing}
                busyText="Refreshing…"
              >
                Refresh
              </Button>
            )
          }
        />
        <div className="space-y-4">
          {load.kind === 'loading' && <LoadingSkeleton label="Loading your wallet…" />}
          {load.kind === 'kycRequired' && <KycRequiredNotice />}
          {load.kind === 'error' && (
            <ErrorNotice error={load.error}>
              <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
                Try again
              </Button>
            </ErrorNotice>
          )}
          {load.kind === 'loaded' && (
            <>
              <WalletDetails wallet={load.overview.wallet} />
              {refreshError && (
                <p className="text-sm font-medium text-danger-700">
                  The wallet could not be refreshed. {refreshError.message}
                  {refreshError.correlationId && ` Reference: ${refreshError.correlationId}`}
                </p>
              )}
              <MoneyActions status={load.overview.wallet.status} />
              <FreezeSection
                status={load.overview.wallet.status}
                onFrozen={(status) => {
                  patchWallet({ status });
                  reload();
                }}
                onNoWallet={reload}
              />
            </>
          )}
        </div>
      </Card>
      {load.kind === 'loaded' && (
        <Card aria-labelledby="limits-heading">
          <CardHeader id="limits-heading" title="Limits" />
          <LimitsTable limits={load.overview.limits} error={load.overview.limitsError} />
        </Card>
      )}
    </div>
  );
}

function WalletDetails({ wallet }: { wallet: Wallet }) {
  return (
    <>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="text-sm font-medium text-slate-600 sm:pt-1.5">Available balance</dt>
        <dd className="text-3xl font-semibold text-slate-900 tabular-nums">
          {formatMoney(wallet.availableBalance, wallet.currency)}
        </dd>
        <dt className="font-medium">Reserved</dt>
        <dd className="tabular-nums">
          {formatMoney(wallet.reservedBalance, wallet.currency)}{' '}
          <span className="text-sm text-slate-600">(held for transfers under review)</span>
        </dd>
        <dt className="font-medium">Wallet number</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums">{wallet.walletNumber ?? '—'}</span>
          <CopyWalletNumber value={wallet.walletNumber} />
        </dd>
        <dt className="font-medium">Status</dt>
        <dd>
          <WalletStatusChip status={wallet.status} />
        </dd>
        <dt className="font-medium">Tier</dt>
        <dd>{tierLabel(wallet.tier)}</dd>
        <dt className="font-medium">Created</dt>
        <dd>
          <BangkokTime value={wallet.createdAt} />
        </dd>
      </dl>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
    </>
  );
}

function clipboardAvailable(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';
}

/**
 * Copies the wallet number (spec 06 R19; B6-Q7) and says so in a toast, which is not a money
 * result (U8). Not shown when the browser offers no clipboard (e.g. an insecure origin).
 */
function CopyWalletNumber({ value }: { value: string | undefined }) {
  const toast = useToast();
  if (!value || !clipboardAvailable()) {
    return null;
  }
  const copy = () => {
    navigator.clipboard.writeText(value).then(
      () => toast.show({ tone: 'success', message: WALLET_NUMBER_COPIED }),
      () => toast.show({ tone: 'danger', message: WALLET_NUMBER_NOT_COPIED }),
    );
  };
  return (
    <Button variant="ghost" size="sm" onClick={copy} aria-label="Copy wallet number">
      <CopyIcon className="h-4 w-4" />
      Copy
    </Button>
  );
}

/** Deposit, withdraw and transfer entry points; for a wallet that is not active, why they are missing. */
export function MoneyActions({ status }: { status: string | undefined }) {
  const explanation = notActiveExplanation(status);
  if (explanation !== null) {
    return (
      <Notice tone="warning">
        <p>{explanation}</p>
      </Notice>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <ButtonLink to="/deposit">Deposit</ButtonLink>
      <ButtonLink to="/withdraw">Withdraw</ButtonLink>
      <ButtonLink to="/transfer">Transfer</ButtonLink>
    </div>
  );
}

/**
 * Self-service freeze with an inline confirm step (Escape or "Cancel" closes it and returns focus
 * to the Freeze button). The session continues; only staff unfreeze. A repeated freeze changes
 * nothing on the server, and the button is guarded against a double click.
 */
function FreezeSection({
  status,
  onFrozen,
  onNoWallet,
}: {
  status: string | undefined;
  onFrozen: (status: string | undefined) => void;
  onNoWallet: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<DescribedError | null>(null);
  const [frozenNow, setFrozenNow] = useState(false);
  const [returnFocus, setReturnFocus] = useState(0);
  const { busy, run } = useSubmitGuard();
  const confirmHeadingRef = useRef<HTMLHeadingElement>(null);
  const freezeButtonRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useFocusOn(confirmHeadingRef, confirming);
  useFocusOn(freezeButtonRef, returnFocus);
  useFocusOn(doneRef, frozenNow);

  if (frozenNow && status === 'FROZEN') {
    return (
      <p
        ref={doneRef}
        role="status"
        tabIndex={-1}
        className="rounded-md border border-l-4 border-primary-600 bg-primary-50 p-3 font-medium text-slate-900 focus:outline-2 focus:outline-offset-2 focus:outline-primary-600"
      >
        {FROZEN_DONE_MESSAGE}
      </p>
    );
  }
  if (!canMoveMoney(status)) {
    return null;
  }

  const cancel = () => {
    if (busy) {
      return;
    }
    setConfirming(false);
    setError(null);
    setReturnFocus((n) => n + 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  };

  const confirm = () =>
    void run(async () => {
      setError(null);
      try {
        const result = await freezeWallet();
        setConfirming(false);
        setFrozenNow(true);
        onFrozen(result?.status ?? 'FROZEN');
      } catch (caught) {
        if (isKycRequired(caught)) {
          onNoWallet();
          return;
        }
        setError(describeError(caught));
      }
    });

  if (!confirming) {
    return (
      <div className="border-t border-slate-200 pt-4">
        <button
          ref={freezeButtonRef}
          type="button"
          onClick={() => setConfirming(true)}
          className={buttonClasses({ variant: 'secondary' })}
        >
          Freeze wallet
        </button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="freeze-confirm-heading"
      onKeyDown={onKeyDown}
      className="space-y-3 rounded-md border border-l-4 border-warning-500 bg-warning-50 p-4 text-slate-900"
    >
      <h3
        id="freeze-confirm-heading"
        ref={confirmHeadingRef}
        tabIndex={-1}
        className="font-semibold text-warning-800 focus:outline-none"
      >
        Freeze your wallet?
      </h3>
      <p>{FREEZE_WARNING}</p>
      {error && <ErrorNotice error={error} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" onClick={confirm} busy={busy} busyText="Freezing…">
          Yes, freeze my wallet
        </Button>
        <Button variant="secondary" onClick={cancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
