import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  listKycApplications,
  listTransferReviews,
  type TransferReviewSummary,
} from '../../api/admin';
import {
  getAdminDashboard,
  type AdminDashboard,
  type AdminReconciliation,
} from '../../api/adminDashboard';
import { STAFF_ERROR_OVERRIDES } from '../../api/errorMessages';
import { listInvestigations } from '../../api/investigations';
import { useAuth } from '../../auth/authContext';
import { BangkokTime } from '../../components/BangkokTime';
import { Button } from '../../components/Button';
import { Card, CardHeader } from '../../components/Card';
import { RefreshButton } from '../../components/RefreshButton';
import { useLoad } from '../../components/dataHooks';
import { LoadErrorNotice } from '../../components/ErrorNotice';
import { HealthStatus } from '../../components/HealthStatus';
import { RefreshFailed } from '../../components/RefreshFailed';
import { LoadingSkeleton } from '../../components/Skeleton';
import { StatusChip } from '../../components/StatusChip';
import { LINK_CLASSES } from '../../components/SubmitButton';
import { formatMoney } from '../../format/money';
import {
  ADMIN_FIGURES_NOTE,
  checkLabel,
  counted,
  countOverdue,
  DASHBOARD_SNAPSHOT_NOTE,
  DASHBOARD_TITLE,
  HELD_TRANSFER_SAMPLE_SIZE,
  mismatchesByCheck,
  MOVEMENT_LABELS,
  NEXT_TO_REVIEW_COUNT,
  NO_RECONCILIATION_RUN,
  NOT_COMPLETED_LABELS,
  NOTHING_WAITING,
  overdueText,
  RECONCILIATION_NOTE,
  reconciliationOutcome,
} from './dashboardText';
import { ADMIN_ROLES, COMPLIANCE_ROLES, STAFF_NAV_ITEMS } from './staffNav';
import { isOverdue, OVERDUE_LABEL } from './transferReviewText';

/**
 * `/admin` (both staff roles): the staff landing page (documentations/08 §4H.11). One section per
 * staff role the user holds. COMPLIANCE_OFFICER: counts from the three queue reads; ADMIN: the
 * figures of GET /admin/dashboard (MVP-ADR-30; gap G2) and the task cards; no audit-log read, as
 * every one writes an audit row (B9-Q3). Refreshed by a button and on window focus (D7), never polled.
 */
export function StaffDashboard() {
  const { hasRole } = useAuth();
  const compliance = COMPLIANCE_ROLES.some(hasRole);
  const admin = ADMIN_ROLES.some(hasRole);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{DASHBOARD_TITLE}</h1>
      {compliance && <ComplianceSection />}
      {admin && <AdminSection />}
      <HealthStatus />
    </div>
  );
}

/** A read's answer with the time it arrived (Date.now()), for the overdue count and "Updated". */
interface Timed<T> {
  value: T;
  checkedAt: number;
}

function timed<T>(read: (signal: AbortSignal) => Promise<T>) {
  return async (signal: AbortSignal): Promise<Timed<T>> => ({
    value: await read(signal),
    checkedAt: Date.now(),
  });
}

// Module constants, so useLoad gets stable fetchers. Each card has its own read: a slow or failed
// read never holds back or replaces another card's figure.
const readKyc = timed((signal) =>
  listKycApplications({ status: 'PENDING_REVIEW', page: 0, size: 1 }, signal),
);
const readTransfers = timed((signal) =>
  listTransferReviews({ page: 0, size: HELD_TRANSFER_SAMPLE_SIZE }, signal),
);
const readInvestigations = timed((signal) =>
  listInvestigations({ status: 'OPEN', page: 0, size: 1 }, signal),
);

type CardLoad<T> = ReturnType<typeof useLoad<Timed<T>>>;

function ComplianceSection() {
  const kyc = useLoad(readKyc);
  const transfers = useLoad(readTransfers);
  const investigations = useLoad(readInvestigations);
  const loads = [kyc, transfers, investigations];
  // The oldest figure on screen (a failed refresh keeps its earlier figure and time).
  const times = loads.flatMap((card) =>
    card.load.kind === 'loaded' ? [card.load.data.checkedAt] : [],
  );
  const asOf = times.length > 0 ? Math.min(...times) : null;
  const refreshAll = () => {
    for (const card of loads) {
      if (card.load.kind === 'error') {
        card.retry();
      } else if (card.load.kind === 'loaded') {
        card.reload();
      }
    }
  };

  return (
    <section aria-labelledby="dashboard-compliance-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="dashboard-compliance-heading" className="text-lg font-semibold text-slate-900">
            Reviews
          </h2>
          {asOf !== null && (
            <p className="text-sm text-slate-600">
              Updated <BangkokTime value={new Date(asOf).toISOString()} />.{' '}
              {DASHBOARD_SNAPSHOT_NOTE}
            </p>
          )}
        </div>
        {loads.some((card) => card.load.kind !== 'loading') && (
          <RefreshButton onClick={refreshAll} busy={loads.some((card) => card.refreshing)} />
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <FigureCard
          id="dashboard-kyc"
          title="Pending KYC"
          what="pending KYC figure"
          card={kyc}
          link={{ to: '/admin/kyc' }}
          render={({ value: kycPage }) => {
            const total = kycPage.page?.totalElements ?? 0;
            return (
              <>
                <Figure value={counted(total, 'application', 'applications')} detail="waiting" />
                {total === 0 ? (
                  <p className="text-sm text-slate-600">{NOTHING_WAITING}</p>
                ) : (
                  <p className="text-sm text-slate-700">
                    Oldest waiting since <BangkokTime value={kycPage.items?.[0]?.submittedAt} />
                  </p>
                )}
              </>
            );
          }}
        />
        <FigureCard
          id="dashboard-transfers"
          title="Held transfers"
          what="held transfer figures"
          card={transfers}
          link={{ to: '/admin/transfer-reviews' }}
          render={({ value: transferPage, checkedAt }) => {
            const items = transferPage.items ?? [];
            const total = transferPage.page?.totalElements ?? 0;
            const overdue = countOverdue(items, total, checkedAt);
            return (
              <>
                <Figure value={counted(total, 'transfer', 'transfers')} detail="held for review" />
                {total === 0 ? (
                  <p className="text-sm text-slate-600">{NOTHING_WAITING}</p>
                ) : (
                  <>
                    <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                      {overdue.count > 0 && <StatusChip tone="danger">{OVERDUE_LABEL}</StatusChip>}
                      <span className="tabular-nums">{overdueText(overdue)}</span>
                    </p>
                    <p className="text-sm text-slate-700">
                      Earliest deadline <BangkokTime value={items[0]?.reviewExpiresAt} />
                    </p>
                  </>
                )}
              </>
            );
          }}
        />
        <FigureCard
          id="dashboard-investigations"
          title="Open investigations"
          what="open investigation figure"
          card={investigations}
          link={{ to: '/admin/investigations' }}
          render={({ value: investigationPage }) => {
            const total = investigationPage.page?.totalElements ?? 0;
            return (
              <>
                <Figure value={counted(total, 'investigation', 'investigations')} detail="open" />
                {total === 0 && <p className="text-sm text-slate-600">{NOTHING_WAITING}</p>}
              </>
            );
          }}
        />
      </div>
      {transfers.load.kind === 'loaded' && (transfers.load.data.value.items?.length ?? 0) > 0 && (
        <NextToReview
          items={(transfers.load.data.value.items ?? []).slice(0, NEXT_TO_REVIEW_COUNT)}
          checkedAt={transfers.load.data.checkedAt}
        />
      )}
    </section>
  );
}

/**
 * One figure: a skeleton, then the figure; a failed first load shows the error with "Try again"
 * (focused, as every failed load); a failed refresh keeps the figure with a short line that does
 * not move the focus (RefreshFailed, as the other refreshable pages).
 */
function FigureCard<T>({
  id,
  title,
  what,
  card,
  link,
  render,
}: {
  id: string;
  title: string;
  /** For "The {what} could not be refreshed." */
  what: string;
  card: CardLoad<T>;
  link: { to: string };
  render: (answer: Timed<T>) => ReactNode;
}) {
  const headingId = `${id}-heading`;
  const { load, refreshError, retry } = card;
  return (
    <Card aria-labelledby={headingId} className="flex flex-col">
      <CardHeader id={headingId} title={title} headingLevel={3} />
      <div className="flex-1 space-y-2">
        {load.kind === 'loading' && <LoadingSkeleton label={`Loading the ${what}…`} />}
        {load.kind === 'error' && (
          <LoadErrorNotice error={load.error} overrides={STAFF_ERROR_OVERRIDES}>
            <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
              Try again
            </Button>
          </LoadErrorNotice>
        )}
        {load.kind === 'loaded' && (
          <>
            {refreshError && (
              <RefreshFailed
                error={refreshError.error}
                what={what}
                overrides={STAFF_ERROR_OVERRIDES}
              />
            )}
            {render(load.data)}
          </>
        )}
      </div>
      <p className="mt-4">
        <Link to={link.to} className={LINK_CLASSES}>
          {goToText(link.to)}
        </Link>
      </p>
    </Card>
  );
}

/** The count, large, with what it counts beside it. */
function Figure({ value, detail }: { value: string; detail: string }) {
  return (
    <p className="text-slate-900">
      <span className="text-3xl font-semibold tabular-nums">{value}</span>{' '}
      <span className="text-sm text-slate-600">{detail}</span>
    </p>
  );
}

function NextToReview({ items, checkedAt }: { items: TransferReviewSummary[]; checkedAt: number }) {
  return (
    <Card aria-labelledby="dashboard-next-heading">
      <CardHeader
        id="dashboard-next-heading"
        title="Next to review"
        headingLevel={3}
        description="Held transfers with the soonest review deadline first."
      />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            The next held transfers to review, soonest deadline first
          </caption>
          <thead>
            <tr className="border-b border-slate-300 text-slate-600">
              <th scope="col" className="py-2 pr-4 font-medium">
                Reference
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Review deadline
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={item.transferId ?? index}
                className="border-b border-slate-200 align-top last:border-0"
              >
                <td className="py-2 pr-4 font-mono break-all">{item.reference ?? '—'}</td>
                <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                  {formatMoney(item.amount, item.currency)}
                </td>
                <td className="py-2 pr-4">
                  <BangkokTime value={item.reviewExpiresAt} />
                  {isOverdue(item.reviewExpiresAt, checkedAt) && (
                    <span className="ml-2">
                      <StatusChip tone="danger">{OVERDUE_LABEL}</StatusChip>
                    </span>
                  )}
                </td>
                <td className="py-2">
                  {item.transferId !== undefined && (
                    <Link
                      to={`/admin/transfer-reviews/${encodeURIComponent(item.transferId)}`}
                      className={LINK_CLASSES}
                    >
                      Review <span className="sr-only">transfer {item.reference ?? ''}</span>
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const readAdminFigures = timed((signal) => getAdminDashboard(signal));

/**
 * ADMIN (documentations/06 MVP-ADR-30; doc 08 §4S): the figures of one server read, in one
 * snapshot, so one load for the section: a skeleton, then the cards; a failed first load shows one
 * error with "Try again"; a failed refresh keeps the figures with a RefreshFailed line. The task
 * cards stay below.
 */
function AdminSection() {
  const figures = useLoad(readAdminFigures);
  const { load, refreshError, retry, reload, refreshing } = figures;

  return (
    <section aria-labelledby="dashboard-admin-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="dashboard-admin-heading" className="text-lg font-semibold text-slate-900">
            Administration
          </h2>
          {load.kind === 'loaded' && (
            <p className="text-sm text-slate-600">
              Updated <BangkokTime value={load.data.value.asOf} />. {ADMIN_FIGURES_NOTE}
            </p>
          )}
        </div>
        {load.kind === 'loaded' && <RefreshButton onClick={reload} busy={refreshing} />}
      </div>
      {load.kind === 'loading' && <LoadingSkeleton label="Loading the administration figures…" />}
      {load.kind === 'error' && (
        <LoadErrorNotice error={load.error} overrides={STAFF_ERROR_OVERRIDES}>
          <Button variant="secondary" size="sm" onClick={retry} className="mt-2">
            Try again
          </Button>
        </LoadErrorNotice>
      )}
      {load.kind === 'loaded' && (
        <>
          {refreshError && (
            <RefreshFailed
              error={refreshError.error}
              what="administration figures"
              overrides={STAFF_ERROR_OVERRIDES}
            />
          )}
          <AdminFigures figures={load.data.value} />
        </>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <TaskCard
          id="dashboard-wallets"
          title="Wallet management"
          text="Find a customer by exact email or wallet number, see the wallet's status, and freeze or unfreeze it with a reason."
          link={{ to: '/admin/customers' }}
        />
        <TaskCard
          id="dashboard-audit"
          title="Audit log"
          text="Search the administration and security events of a period of up to 31 days."
          link={{ to: '/admin/audit-log' }}
        />
      </div>
    </section>
  );
}

function count(value: number): string {
  return value.toLocaleString('en-US');
}

/** Label and figure pairs, figures right-aligned. */
function Counts({ rows }: { rows: readonly { label: string; value: number }[] }) {
  return (
    <dl className="divide-y divide-slate-200 text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex justify-between gap-4 py-1.5">
          <dt className="text-slate-700">{row.label}</dt>
          <dd className="font-medium text-slate-900 tabular-nums">{count(row.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatCard({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <Card aria-labelledby={headingId} className="flex flex-col">
      <CardHeader id={headingId} title={title} headingLevel={3} description={description} />
      <div className="flex-1 space-y-3">{children}</div>
    </Card>
  );
}

function AdminFigures({ figures }: { figures: AdminDashboard }) {
  const { customers, wallets, today, attention, reconciliation } = figures;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <StatCard id="dashboard-customers" title="Customers">
        <Figure value={count(customers.active)} detail="active customer accounts" />
        <Counts
          rows={[
            { label: 'Waiting for email verification', value: customers.pendingVerification },
            { label: 'Frozen accounts', value: customers.frozen },
            { label: 'Suspended accounts', value: customers.suspended },
            { label: 'Active wallets', value: wallets.active },
            { label: 'Frozen wallets', value: wallets.frozen },
          ]}
        />
      </StatCard>
      <StatCard
        id="dashboard-today"
        title="Today's completed movements"
        description={`Posted to the ledger on ${figures.businessDay} (Bangkok time).`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Completed movements today, by type</caption>
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Type
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Count
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(MOVEMENT_LABELS) as (keyof typeof MOVEMENT_LABELS)[]).map((type) => (
                <tr key={type} className="border-b border-slate-200 last:border-0">
                  <th scope="row" className="py-2 pr-4 font-normal text-slate-700">
                    {MOVEMENT_LABELS[type]}
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">{count(today[type].count)}</td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(today[type].amount, figures.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </StatCard>
      <StatCard
        id="dashboard-not-completed"
        title="Transfers not completed today"
        description="Each outcome separately; none of these moved money."
      >
        <Counts
          rows={(Object.keys(NOT_COMPLETED_LABELS) as (keyof typeof NOT_COMPLETED_LABELS)[]).map(
            (key) => ({ label: NOT_COMPLETED_LABELS[key], value: today[key] }),
          )}
        />
      </StatCard>
      <StatCard
        id="dashboard-waiting"
        title="Waiting now"
        description="Reviews and investigations are decided by compliance officers."
      >
        <Counts
          rows={[
            { label: 'KYC applications to review', value: attention.pendingKyc },
            { label: 'Held transfers to review', value: attention.heldTransfers },
            { label: 'Open investigations', value: attention.openInvestigations },
            { label: 'Emails that could not be sent', value: attention.failedEmails },
          ]}
        />
      </StatCard>
      <StatCard id="dashboard-reconciliation" title="Reconciliation">
        {reconciliation ? (
          <ReconciliationRun run={reconciliation} />
        ) : (
          <p className="text-sm text-slate-700">{NO_RECONCILIATION_RUN}</p>
        )}
      </StatCard>
    </div>
  );
}

function ReconciliationRun({ run }: { run: AdminReconciliation }) {
  const checks = mismatchesByCheck(run);
  const tone = !run.completed || run.mismatches > 0 ? 'danger' : 'success';
  return (
    <>
      <p className="text-sm text-slate-700">
        Last run finished <BangkokTime value={run.finishedAt} />
      </p>
      <p>
        <StatusChip tone={tone}>{reconciliationOutcome(run)}</StatusChip>
      </p>
      {checks.length > 0 && (
        <Counts
          rows={checks.map(({ check, count }) => ({ label: checkLabel(check), value: count }))}
        />
      )}
      <p className="text-sm text-slate-600">{RECONCILIATION_NOTE}</p>
    </>
  );
}

/** "Go to {nav label}": the link reads as the navigation item it opens (spec 07 F16, B14-Q4). */
function goToText(to: string): string {
  const label = STAFF_NAV_ITEMS.find((item) => item.to === to)?.label;
  if (label === undefined) {
    throw new Error(`No staff navigation item for ${to}`);
  }
  return `Go to ${label}`;
}

function TaskCard({
  id,
  title,
  text,
  link,
}: {
  id: string;
  title: string;
  text: string;
  link: { to: string };
}) {
  const headingId = `${id}-heading`;
  return (
    <Card aria-labelledby={headingId} className="flex flex-col">
      <CardHeader id={headingId} title={title} headingLevel={3} />
      <p className="flex-1 text-sm text-slate-700">{text}</p>
      <p className="mt-4">
        <Link to={link.to} className={LINK_CLASSES}>
          {goToText(link.to)}
        </Link>
      </p>
    </Card>
  );
}
