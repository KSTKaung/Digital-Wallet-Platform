import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { formatBangkokDateTime } from '../../format/dateTime';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { FIGURES } from '../../test/adminDashboardFixtures';
import { OPEN_ITEM } from '../../test/investigationFixtures';
import { ADMIN, COMPLIANCE, PENDING_SUMMARY } from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import { page } from '../../test/transferFixtures';
import { OVERDUE_ITEM, PENDING_ITEM, TRANSFER_ID } from '../../test/transferReviewFixtures';

const KYC = '/api/v1/admin/kyc/applications';
const TRANSFERS = '/api/v1/admin/transfer-reviews';
const INVESTIGATIONS = '/api/v1/admin/investigations';
const BOTH = makeJwt({ sub: 'staff-b1', roles: ['ADMIN', 'COMPLIANCE_OFFICER'], sid: 'sb' });

const DASHBOARD = '/api/v1/admin/dashboard';

type Routes = Parameters<typeof stubFetch>[0];

function stubs(extra: Routes = {}) {
  return stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    [`GET ${KYC}`]: () => jsonResponse(200, page([PENDING_SUMMARY], 0, 3, 3)),
    [`GET ${TRANSFERS}`]: () => jsonResponse(200, page([OVERDUE_ITEM, PENDING_ITEM], 0, 2, 1)),
    [`GET ${INVESTIGATIONS}`]: () => jsonResponse(200, page([OPEN_ITEM], 0, 1, 1)),
    [`GET ${DASHBOARD}`]: () => jsonResponse(200, FIGURES),
    ...extra,
  });
}

function card(name: string) {
  return within(screen.getByRole('region', { name }));
}

function adminCalls(http: ReturnType<typeof stubFetch>) {
  return http.calls.filter((call) => call.path.startsWith('/api/v1/admin'));
}

describe('StaffDashboard (COMPLIANCE_OFFICER)', () => {
  it('shows the three counts from the queue reads, with links to the queues', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubs();
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    const kyc = card('Pending KYC');
    expect(await kyc.findByText('3 applications')).toBeInTheDocument();
    expect(kyc.getByText(/Oldest waiting since/)).toHaveTextContent(
      formatBangkokDateTime(PENDING_SUMMARY.submittedAt)!,
    );
    expect(kyc.getByRole('link', { name: 'Go to KYC reviews' })).toHaveAttribute(
      'href',
      '/admin/kyc',
    );

    const transfers = card('Held transfers');
    expect(transfers.getByText('2 transfers')).toBeInTheDocument();
    expect(transfers.getByText('1 overdue')).toBeInTheDocument();
    expect(transfers.getByText('Overdue')).toBeInTheDocument();
    expect(transfers.getByText(/Earliest deadline/)).toHaveTextContent(
      formatBangkokDateTime(OVERDUE_ITEM.reviewExpiresAt)!,
    );

    const investigations = card('Open investigations');
    expect(investigations.getByText('1 investigation')).toBeInTheDocument();
    expect(investigations.getByRole('link', { name: 'Go to Investigations' })).toHaveAttribute(
      'href',
      '/admin/investigations',
    );

    expect(http.callsTo('GET', KYC)[0]!.search).toBe('?page=0&size=1&status=PENDING_REVIEW');
    expect(http.callsTo('GET', TRANSFERS)[0]!.search).toBe('?page=0&size=100');
    expect(http.callsTo('GET', INVESTIGATIONS)[0]!.search).toBe('?page=0&size=1&status=OPEN');
    expect(http.calls.some((call) => call.path.startsWith('/api/v1/admin/audit-logs'))).toBe(false);
    expect(screen.queryByRole('region', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('lists the next held transfers, soonest deadline first, with a link to each review', async () => {
    setSession(COMPLIANCE, 900);
    stubs();
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    const next = card('Next to review');
    const rows = (await next.findAllByRole('row')).slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]!.textContent)).toEqual([
      OVERDUE_ITEM.reference,
      PENDING_ITEM.reference,
    ]);
    expect(within(rows[0]!).getByText('Overdue')).toBeInTheDocument();
    expect(within(rows[1]!).queryByText('Overdue')).not.toBeInTheDocument();
    expect(within(rows[1]!).getByText('45,000.00 THB')).toHaveClass('tabular-nums');
    expect(within(rows[1]!).getByRole('link', { name: /Review/ })).toHaveAttribute(
      'href',
      `/admin/transfer-reviews/${TRANSFER_ID}`,
    );
  });

  it('shows at most five transfers and "or more" when every one read is overdue', async () => {
    setSession(COMPLIANCE, 900);
    const items = Array.from({ length: 100 }, (_, index) => ({
      ...OVERDUE_ITEM,
      transferId: `id-${index}`,
      reference: `TRF-${index}`,
    }));
    stubs({ [`GET ${TRANSFERS}`]: () => jsonResponse(200, page(items, 0, 140, 2)) });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    expect(await card('Held transfers').findByText('140 transfers')).toBeInTheDocument();
    expect(card('Held transfers').getByText('100 or more overdue')).toBeInTheDocument();
    expect(card('Next to review').getAllByRole('row')).toHaveLength(6);
  });

  it('says nothing is waiting for empty queues and shows no next list', async () => {
    setSession(COMPLIANCE, 900);
    stubs({
      [`GET ${KYC}`]: () => jsonResponse(200, page([], 0, 0, 0)),
      [`GET ${TRANSFERS}`]: () => jsonResponse(200, page([], 0, 0, 0)),
      [`GET ${INVESTIGATIONS}`]: () => jsonResponse(200, page([], 0, 0, 0)),
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    expect(await card('Pending KYC').findByText('0 applications')).toBeInTheDocument();
    expect(card('Pending KYC').getByText('Nothing waiting.')).toBeInTheDocument();
    expect(card('Held transfers').getByText('Nothing waiting.')).toBeInTheDocument();
    expect(card('Open investigations').getByText('Nothing waiting.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Next to review' })).not.toBeInTheDocument();
  });

  it('shows a failed read in its own card, keeps the others, and recovers on Try again', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    const http = stubs({
      [`GET ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, page([PENDING_ITEM], 0, 1, 1)),
      ],
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    const transfers = card('Held transfers');
    expect(await transfers.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(await card('Pending KYC').findByText('3 applications')).toBeInTheDocument();
    expect(await card('Open investigations').findByText('1 investigation')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Next to review' })).not.toBeInTheDocument();

    await user.click(transfers.getByRole('button', { name: 'Try again' }));

    expect(await card('Held transfers').findByText('1 transfer')).toBeInTheDocument();
    expect(http.callsTo('GET', TRANSFERS)).toHaveLength(2);
    // Try again reads only the failed card.
    expect(http.callsTo('GET', KYC)).toHaveLength(1);
    expect(http.callsTo('GET', INVESTIGATIONS)).toHaveLength(1);
  });

  it('keeps a figure when its refresh fails, with a line that does not take the focus', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    stubs({
      [`GET ${KYC}`]: [
        () => jsonResponse(200, page([PENDING_SUMMARY], 0, 3, 3)),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    renderRoute('/admin');
    expect(await card('Pending KYC').findByText('3 applications')).toBeInTheDocument();
    const refresh = screen.getByRole('button', { name: 'Refresh' });

    await user.click(refresh);

    expect(
      await card('Pending KYC').findByText(/The pending KYC figure could not be refreshed\./),
    ).toBeInTheDocument();
    expect(card('Pending KYC').getByText('3 applications')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(refresh).toHaveFocus();
  });

  it('shows no Updated time when every read failed', async () => {
    setSession(COMPLIANCE, 900);
    stubs({
      [`GET ${KYC}`]: () => errorResponse(500, 'SYSTEM_ERROR'),
      [`GET ${TRANSFERS}`]: () => errorResponse(500, 'SYSTEM_ERROR'),
      [`GET ${INVESTIGATIONS}`]: () => errorResponse(500, 'SYSTEM_ERROR'),
    });
    renderRoute('/admin');

    expect(await card('Open investigations').findByRole('alert')).toBeInTheDocument();
    expect(await card('Pending KYC').findByRole('alert')).toBeInTheDocument();
    expect(await card('Held transfers').findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
  });

  it('shows each figure as soon as its own read answers', async () => {
    setSession(COMPLIANCE, 900);
    stubs({ [`GET ${INVESTIGATIONS}`]: () => new Promise<Response>(() => {}) });
    renderRoute('/admin');

    expect(await card('Pending KYC').findByText('3 applications')).toBeInTheDocument();
    expect(await card('Held transfers').findByText('2 transfers')).toBeInTheDocument();
    expect(card('Open investigations').getByRole('status')).toHaveTextContent(
      'Loading the open investigation figure…',
    );
  });

  it('reloads every card on Refresh and on window focus, never by polling', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    const http = stubs({
      [`GET ${KYC}`]: [
        () => jsonResponse(200, page([PENDING_SUMMARY], 0, 3, 3)),
        () => jsonResponse(200, page([PENDING_SUMMARY], 0, 4, 4)),
        () => jsonResponse(200, page([PENDING_SUMMARY], 0, 5, 5)),
      ],
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });
    expect(await screen.findByText('3 applications')).toBeInTheDocument();
    expect(screen.getByText(/^Updated/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('4 applications')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByText('5 applications')).toBeInTheDocument();
    expect(http.callsTo('GET', TRANSFERS)).toHaveLength(3);
    expect(http.callsTo('GET', INVESTIGATIONS)).toHaveLength(3);
  });
});

function row(region: ReturnType<typeof card>, label: string) {
  const term = region.getByText(label);
  return term.closest('div') as HTMLElement;
}

describe('StaffDashboard (ADMIN)', () => {
  it('shows the server figures and the task cards from one read only', async () => {
    setSession(ADMIN, 900);
    const http = stubs({ [`GET ${DASHBOARD}`]: () => jsonResponse(200, FIGURES) });
    renderRoute('/admin');

    const customers = await screen.findByRole('region', { name: 'Customers' });
    expect(within(customers).getByText('1,234')).toBeInTheDocument();
    expect(row(card('Customers'), 'Frozen wallets')).toHaveTextContent('3');
    expect(row(card('Customers'), 'Waiting for email verification')).toHaveTextContent('2');

    const today = card("Today's completed movements");
    expect(today.getByText(/2026-12-27/)).toBeInTheDocument();
    const deposits = today.getByRole('row', { name: /Deposits/ });
    expect(deposits).toHaveTextContent('12');
    expect(deposits).toHaveTextContent('15,000.50');
    expect(today.getByRole('row', { name: /Transfers/ })).toHaveTextContent('0.01');

    const notCompleted = card('Transfers not completed today');
    expect(row(notCompleted, 'Rejected by staff')).toHaveTextContent('1');
    expect(row(notCompleted, 'Expired without a decision')).toHaveTextContent('2');
    expect(row(notCompleted, 'Cancelled by the sender')).toHaveTextContent('3');
    expect(row(notCompleted, 'Refused by a risk block')).toHaveTextContent('4');
    expect(notCompleted.queryByText(/failed/i)).not.toBeInTheDocument();

    const waiting = card('Waiting now');
    expect(row(waiting, 'KYC applications to review')).toHaveTextContent('5');
    expect(row(waiting, 'Emails that could not be sent')).toHaveTextContent('8');

    const reconciliation = card('Reconciliation');
    expect(reconciliation.getByText('Completed: 3 mismatches')).toBeInTheDocument();
    const checks = reconciliation.getAllByRole('term').map((term) => term.textContent);
    expect(checks).toEqual(['Check 2', 'Ledger total (debits equal credits)']);
    expect(
      reconciliation.getByText(/details of each mismatch are in the service log/),
    ).toBeVisible();

    expect(screen.getByText(/^Updated/)).toHaveTextContent(
      formatBangkokDateTime('2026-12-27T05:00:00Z') ?? 'a Bangkok time',
    );
    expect(
      card('Wallet management').getByRole('link', { name: 'Go to Wallet management' }),
    ).toHaveAttribute('href', '/admin/customers');
    expect(card('Audit log').getByRole('link', { name: 'Go to Audit log' })).toHaveAttribute(
      'href',
      '/admin/audit-log',
    );
    expect(screen.queryByText(/not available yet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Reviews' })).not.toBeInTheDocument();
    // One read: no queue reads and no audit-log read (B9-Q3).
    expect(adminCalls(http).map((call) => call.path)).toEqual([DASHBOARD]);
  });

  it('says when no reconciliation run has finished', async () => {
    setSession(ADMIN, 900);
    stubs({
      [`GET ${DASHBOARD}`]: () => jsonResponse(200, { ...FIGURES, reconciliation: null }),
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Reconciliation' });
    expect(
      await card('Reconciliation').findByText(/No reconciliation run has finished/),
    ).toBeInTheDocument();
  });

  it('shows a run that did not complete', async () => {
    setSession(ADMIN, 900);
    stubs({
      [`GET ${DASHBOARD}`]: () =>
        jsonResponse(200, {
          ...FIGURES,
          reconciliation: {
            ...FIGURES.reconciliation,
            completed: false,
            mismatches: 0,
            mismatchesByCheck: {},
          },
        }),
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Reconciliation' });
    expect(await card('Reconciliation').findByText('Did not complete')).toBeInTheDocument();
    expect(card('Reconciliation').queryAllByRole('term')).toHaveLength(0);
  });

  it('shows one error for a failed read and recovers on Try again', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(ADMIN, 900);
    const http = stubs({
      [`GET ${DASHBOARD}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, FIGURES),
      ],
    });
    renderRoute('/admin');

    const administration = card('Administration');
    expect(await administration.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(administration.getAllByRole('alert')).toHaveLength(1);
    // The task cards stay usable.
    expect(card('Audit log').getByRole('link', { name: 'Go to Audit log' })).toBeInTheDocument();

    await user.click(administration.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('region', { name: 'Customers' })).toBeInTheDocument();
    expect(http.callsTo('GET', DASHBOARD)).toHaveLength(2);
  });

  it('reloads on Refresh and on window focus, and keeps the figures when a refresh fails', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(ADMIN, 900);
    const http = stubs({
      [`GET ${DASHBOARD}`]: [
        () => jsonResponse(200, FIGURES),
        () => jsonResponse(200, { ...FIGURES, customers: { ...FIGURES.customers, active: 1300 } }),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Customers' });
    expect(card('Customers').getByText('1,234')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await card('Customers').findByText('1,300')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(
      await card('Administration').findByText(/administration figures could not be refreshed/),
    ).toBeInTheDocument();
    expect(card('Customers').getByText('1,300')).toBeInTheDocument();
    expect(http.callsTo('GET', DASHBOARD)).toHaveLength(3);
  });
});

describe('StaffDashboard (both staff roles)', () => {
  it('shows the Reviews and the Administration sections', async () => {
    setSession(BOTH, 900);
    stubs();
    renderRoute('/admin');
    await screen.findByRole('region', { name: 'Pending KYC' });

    expect(await card('Pending KYC').findByText('3 applications')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Administration' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Service status' })).toBeInTheDocument();
  });
});
