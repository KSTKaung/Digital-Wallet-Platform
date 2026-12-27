import { useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import {
  getMonthlyTotals,
  listTransactions,
  type MonthlyTotals,
  type TransactionPage,
} from '../../api/transactions';
import { getTransfer } from '../../api/transfers';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { RefreshButton } from '../../components/RefreshButton';
import { useLoad, type Load } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { DecisionNotices } from '../../decisions/DecisionNotices';
import { heldTransferIds } from '../../decisions/decisionWatch';
import { formatMoney } from '../../format/money';
import { signedAmount, transactionTypeLabel } from '../transactions/transactionText';
import { monthsFromTotals, satangToDecimal, SERIES, type MonthActivity } from './activity';
import { ActivityChart } from './ActivityChart';
import { KycStatusNotice } from './KycStatusNotice';
import { useWalletOverview } from './useWalletOverview';
import { WalletStatusChip } from './WalletChips';
import { MoneyActions } from './WalletDashboard';
import { SIMULATED_MONEY_NOTE } from './walletText';

/** Latest transactions listed on the Overview. */
export const LATEST_COUNT = 5;

/** Shown if the server's totals cannot be read; a figure that was not received is never shown. */
export const TOTALS_UNREADABLE = 'Your monthly figures could not be read. Try again later.';

const fetchLatest = (signal: AbortSignal) =>
  listTransactions({ page: 0, size: LATEST_COUNT }, signal);

// Exact sums over every completed movement (documentations/08 §4R P17-Q5; test plan PI-08).
const fetchTotals = (signal: AbortSignal) => getMonthlyTotals(undefined, signal);

/**
 * Reads again each sent transfer this session saw held, so a decision shows as a notice (B13-Q3).
 * No request while none is known. A failed read changes nothing: the notice is only a courtesy.
 */
const fetchHeldTransfers = (signal: AbortSignal) =>
  Promise.all(heldTransferIds().map((id) => getTransfer(id, signal).catch(() => null)));

/**
 * The customer Overview at `/` (documentations/08 §4H.8): the balance with the money actions,
 * this month's money in and out, the activity chart and the latest transactions. The wallet, the
 * monthly totals (§4R) and the latest items are separate reads: a failed read never hides the
 * others (B6-Q5). Refresh and window focus reload all of them (D7). Details, limits and the freeze are on My Wallet (B6-Q1).
 */
export function OverviewDashboard() {
  const wallet = useWalletOverview({ withLimits: false });
  const latest = useLoad<TransactionPage>(fetchLatest);
  const totals = useLoad<MonthlyTotals>(fetchTotals);
  const { reload: reloadHeld } = useLoad(fetchHeldTransfers);
  const { reload: reloadWallet } = wallet;
  const { reload: reloadLatest } = latest;
  const { reload: reloadTotals } = totals;
  const refresh = useCallback(() => {
    reloadWallet();
    reloadTotals();
    reloadLatest();
    reloadHeld();
  }, [reloadWallet, reloadTotals, reloadLatest, reloadHeld]);
  const refreshing = wallet.refreshing || totals.refreshing || latest.refreshing;
  const load = wallet.load;

  return (
    <div className="space-y-6">
      <DecisionNotices />
      <Card aria-labelledby="balance-heading">
        <CardHeader
          id="balance-heading"
          title="Balance"
          actions={load.kind === 'loaded' && <RefreshButton onClick={refresh} busy={refreshing} />}
        />
        <div className="space-y-4">
          {load.kind === 'loading' && <LoadingSkeleton label="Loading your wallet…" lines={2} />}
          {load.kind === 'kycRequired' && <KycStatusNotice onWalletCreated={reloadWallet} />}
          {load.kind === 'error' && (
            <ErrorNotice error={load.error}>
              <Button variant="secondary" size="sm" onClick={wallet.retry} className="mt-2">
                Try again
              </Button>
            </ErrorNotice>
          )}
          {load.kind === 'loaded' && (
            <>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-600">Available balance</p>
                <p className="text-4xl font-semibold text-slate-900 tabular-nums">
                  {formatMoney(
                    load.overview.wallet.availableBalance,
                    load.overview.wallet.currency,
                  )}
                </p>
                <p className="text-sm text-slate-600 tabular-nums">
                  Reserved{' '}
                  {formatMoney(load.overview.wallet.reservedBalance, load.overview.wallet.currency)}{' '}
                  (held for transfers under review)
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <WalletStatusChip status={load.overview.wallet.status} />
                  <Link to="/wallet" className={`text-sm ${LINK_CLASSES}`}>
                    View wallet details
                  </Link>
                </div>
              </div>
              {wallet.refreshError && (
                <RefreshFailed described={wallet.refreshError} what="wallet" />
              )}
              <MoneyActions status={load.overview.wallet.status} />
              <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
            </>
          )}
        </div>
      </Card>

      {load.kind === 'loaded' && (
        <>
          <ActivitySections
            totals={totals.load}
            refreshError={totals.refreshError?.error}
            onRetry={totals.retry}
          />
          <LatestTransactions
            latest={latest.load}
            refreshError={latest.refreshError?.error}
            onRetry={latest.retry}
          />
        </>
      )}
    </div>
  );
}

function ActivitySections({
  totals,
  refreshError,
  onRetry,
}: {
  totals: Load<MonthlyTotals>;
  refreshError: unknown;
  onRetry: () => void;
}) {
  const data = totals.kind === 'loaded' ? totals.data : null;
  const months = useMemo(() => (data === null ? null : monthsFromTotals(data)), [data]);

  if (totals.kind === 'loading') {
    return (
      <Card aria-labelledby="activity-loading-heading">
        <CardHeader id="activity-loading-heading" title="Activity" />
        <LoadingSkeleton label="Loading your activity…" />
      </Card>
    );
  }
  if (totals.kind === 'error') {
    return (
      <Card aria-labelledby="activity-error-heading">
        <CardHeader id="activity-error-heading" title="Activity" />
        <LoadErrorNotice error={totals.error}>
          <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      </Card>
    );
  }

  const thisMonth = months?.[months.length - 1];
  return (
    <>
      {refreshError !== undefined && <RefreshFailed error={refreshError} what="activity" />}
      <div className="grid gap-6 lg:grid-cols-3">
        {thisMonth && <ThisMonth month={thisMonth} />}
        <Card aria-labelledby="activity-heading" className="lg:col-span-2">
          <CardHeader
            id="activity-heading"
            title="Activity"
            description="Last 6 months (Bangkok time)"
          />
          {months ? (
            <ActivityChart months={months} />
          ) : (
            <p className="text-slate-700">{TOTALS_UNREADABLE}</p>
          )}
        </Card>
      </div>
    </>
  );
}

function LatestTransactions({
  latest,
  refreshError,
  onRetry,
}: {
  latest: Load<TransactionPage>;
  refreshError: unknown;
  onRetry: () => void;
}) {
  return (
    <Card aria-labelledby="latest-heading">
      <CardHeader
        id="latest-heading"
        title="Latest transactions"
        actions={
          <Link to="/transactions" className={`text-sm ${LINK_CLASSES}`}>
            See all transactions
          </Link>
        }
      />
      {latest.kind === 'loading' && <LoadingSkeleton label="Loading your latest transactions…" />}
      {latest.kind === 'error' && (
        <LoadErrorNotice error={latest.error}>
          <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      )}
      {latest.kind === 'loaded' && (
        <>
          {refreshError !== undefined && (
            <RefreshFailed error={refreshError} what="latest transactions" />
          )}
          <LatestList items={latest.data.items ?? []} />
        </>
      )}
    </Card>
  );
}

function LatestList({ items }: { items: TransactionPage['items'] }) {
  if (items.length === 0) {
    return <p className="text-slate-700">No transactions yet.</p>;
  }
  return (
    <ul className="divide-y divide-slate-200">
      {items.slice(0, LATEST_COUNT).map((item, index) => (
        <li
          key={`${item.reference ?? ''}-${item.type ?? ''}-${index}`}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
        >
          <div className="min-w-0">
            <p className="font-medium text-slate-900">{transactionTypeLabel(item)}</p>
            <p className="text-sm text-slate-600">
              <BangkokTime value={item.postedAt} />
            </p>
          </div>
          <p className="font-medium whitespace-nowrap text-slate-900 tabular-nums">
            {signedAmount(item)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function ThisMonth({ month }: { month: MonthActivity }) {
  return (
    <Card aria-labelledby="this-month-heading">
      <CardHeader id="this-month-heading" title="This month" description={month.longLabel} />
      <dl className="space-y-3">
        {(['moneyIn', 'moneyOut'] as const).map((key) => (
          <div key={key}>
            <dt className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: SERIES[key].color }}
              />
              {SERIES[key].label}
            </dt>
            <dd className="text-2xl font-semibold text-slate-900 tabular-nums">
              {formatMoney(satangToDecimal(month[key]))}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
