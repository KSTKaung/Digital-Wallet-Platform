import { useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import { listTransactions, type TransactionPage } from '../../api/transactions';
import { getTransfer } from '../../api/transfers';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { useLoad, type Load } from '../../components/dataHooks';
import { ErrorNotice, LoadErrorNotice } from '../../components/ErrorNotice';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { DecisionNotices } from '../../decisions/DecisionNotices';
import { heldTransferIds } from '../../decisions/decisionWatch';
import { formatMoney } from '../../format/money';
import { signedAmount, transactionTypeLabel } from '../transactions/transactionText';
import {
  ACTIVITY_SAMPLE_SIZE,
  historyComplete,
  NOT_COVERED,
  SERIES,
  monthlyActivity,
  satangToDecimal,
  type MonthActivity,
} from './activity';
import { ActivityChart } from './ActivityChart';
import { KycStatusNotice } from './KycStatusNotice';
import { useWalletOverview } from './useWalletOverview';
import { WalletStatusChip } from './WalletChips';
import { MoneyActions } from './WalletDashboard';
import { SIMULATED_MONEY_NOTE } from './walletText';

/** Latest transactions listed on the Overview. */
export const LATEST_COUNT = 5;

export const AT_LEAST_NOTE = `Your last ${ACTIVITY_SAMPLE_SIZE} transactions do not reach the start of this month, so these are at least the amounts.`;

const fetchActivity = (signal: AbortSignal) =>
  listTransactions({ page: 0, size: ACTIVITY_SAMPLE_SIZE }, signal);

/**
 * Reads again each sent transfer this session saw held, so a decision shows as a notice (B13-Q3).
 * No request while none is known. A failed read changes nothing: the notice is only a courtesy.
 */
const fetchHeldTransfers = (signal: AbortSignal) =>
  Promise.all(heldTransferIds().map((id) => getTransfer(id, signal).catch(() => null)));

/**
 * The customer Overview at `/` (documentations/08 §4H.8): the balance with the money actions,
 * this month's money in and out, the activity chart and the latest transactions. The wallet and
 * the history are two reads: a failed history read never hides the balance (B6-Q5). Refresh and
 * window focus reload both (D7). Details, limits and the freeze are on My Wallet (B6-Q1).
 */
export function OverviewDashboard() {
  const wallet = useWalletOverview({ withLimits: false });
  const history = useLoad<TransactionPage>(fetchActivity);
  const { reload: reloadHeld } = useLoad(fetchHeldTransfers);
  const { reload: reloadWallet } = wallet;
  const { reload: reloadHistory } = history;
  const refresh = useCallback(() => {
    reloadWallet();
    reloadHistory();
    reloadHeld();
  }, [reloadWallet, reloadHistory, reloadHeld]);
  const refreshing = wallet.refreshing || history.refreshing;
  const load = wallet.load;

  return (
    <div className="space-y-6">
      <DecisionNotices />
      <Card aria-labelledby="balance-heading">
        <CardHeader
          id="balance-heading"
          title="Balance"
          actions={
            load.kind === 'loaded' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={refresh}
                busy={refreshing}
                busyText="Refreshing…"
              >
                Refresh
              </Button>
            )
          }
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
                <p className="text-sm font-medium text-danger-700">
                  The wallet could not be refreshed. {wallet.refreshError.message}
                  {wallet.refreshError.correlationId &&
                    ` Reference: ${wallet.refreshError.correlationId}`}
                </p>
              )}
              <MoneyActions status={load.overview.wallet.status} />
              <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
            </>
          )}
        </div>
      </Card>

      {load.kind === 'loaded' && (
        <ActivitySections
          history={history.load}
          refreshError={history.refreshError?.error}
          onRetry={history.retry}
        />
      )}
    </div>
  );
}

function ActivitySections({
  history,
  refreshError,
  onRetry,
}: {
  history: Load<TransactionPage>;
  refreshError: unknown;
  onRetry: () => void;
}) {
  const data = history.kind === 'loaded' ? history.data : null;
  const months = useMemo(() => {
    if (data === null) {
      return null;
    }
    const items = data.items ?? [];
    return monthlyActivity(items, historyComplete(items.length, data.page?.totalElements));
  }, [data]);

  if (history.kind === 'loading') {
    return (
      <Card aria-labelledby="activity-loading-heading">
        <CardHeader id="activity-loading-heading" title="Activity" />
        <LoadingSkeleton label="Loading your activity…" />
      </Card>
    );
  }
  if (history.kind === 'error') {
    return (
      <Card aria-labelledby="activity-error-heading">
        <CardHeader id="activity-error-heading" title="Activity" />
        <LoadErrorNotice error={history.error}>
          <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      </Card>
    );
  }

  const items = history.data.items ?? [];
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
          {months && <ActivityChart months={months} />}
        </Card>
      </div>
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
        {items.length === 0 ? (
          <p className="text-slate-700">No transactions yet.</p>
        ) : (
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
        )}
      </Card>
    </>
  );
}

function ThisMonth({ month }: { month: MonthActivity }) {
  const partial = month.coverage === 'partial';
  // Only when the client's clock is behind every loaded item: nothing is known about this month.
  const unknown = month.coverage === 'none';
  const prefix = partial ? 'at least ' : '';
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
              {unknown ? (
                <span className="text-base font-medium text-slate-600">{NOT_COVERED}</span>
              ) : (
                <>
                  {partial && <span className="text-sm font-medium text-slate-600">{prefix}</span>}
                  {formatMoney(satangToDecimal(month[key]))}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {partial && <p className="mt-3 text-sm text-slate-600">{AT_LEAST_NOTE}</p>}
    </Card>
  );
}
