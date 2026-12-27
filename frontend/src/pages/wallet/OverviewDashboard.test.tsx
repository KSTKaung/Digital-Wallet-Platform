import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../../components/KycRequiredNotice';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import { ACTIVE_WALLET, FROZEN_WALLET } from '../../test/walletFixtures';
import { TOTALS_UNREADABLE } from './OverviewDashboard';
import { FROZEN_EXPLANATION } from './walletText';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
// 12:00 on 23 Dec 2026 in Bangkok.
const NOW = '2026-12-23T05:00:00Z';

type Handler = Parameters<typeof stubFetch>[0][string];
type Item = { reference: string; type: string; amount: number; postedAt: string };

function tx(reference: string, type: string, amount: number, postedAt: string): Item {
  return { reference, type, amount, currency: 'THB', postedAt, ledgerStatus: 'POSTED' } as Item;
}

function page(items: Item[], totalElements = items.length) {
  return jsonResponse(200, {
    items,
    page: { page: 0, size: 100, totalElements, totalPages: Math.ceil(totalElements / 100) },
  });
}

const DECEMBER = [
  tx('TX-7', 'DEPOSIT', 0.1, '2026-12-22T03:00:00Z'),
  tx('TX-6', 'TRANSFER_IN', 0.2, '2026-12-21T03:00:00Z'),
  tx('TX-5', 'WITHDRAWAL', 100, '2026-12-20T03:00:00Z'),
  tx('TX-4', 'TRANSFER_OUT', 50.25, '2026-12-19T03:00:00Z'),
  tx('TX-3', 'DEPOSIT', 1000, '2026-12-18T03:00:00Z'),
  tx('TX-2', 'DEPOSIT', 2000, '2026-11-18T03:00:00Z'),
  tx('TX-1', 'DEPOSIT', 3000, '2026-10-18T03:00:00Z'),
];

const TOTALS = '/api/v1/transactions/monthly-totals';

/** The server's exact sums (§4R P17-Q5), July to December 2026, oldest first. */
function totals(december: [number | string, number | string] = [1000.3, 150.25]) {
  return jsonResponse(200, {
    currency: 'THB',
    months: [
      { month: '2026-07', moneyIn: 0, moneyOut: 0 },
      { month: '2026-08', moneyIn: 0, moneyOut: 0 },
      { month: '2026-09', moneyIn: 0, moneyOut: 0 },
      { month: '2026-10', moneyIn: 3000, moneyOut: 0 },
      { month: '2026-11', moneyIn: 2000, moneyOut: 0 },
      { month: '2026-12', moneyIn: december[0], moneyOut: december[1] },
    ],
  });
}

function stubs(routes: Record<string, Handler | Handler[]> = {}) {
  return stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
    'GET /api/v1/transactions': () => page(DECEMBER.slice(0, 5)),
    [`GET ${TOTALS}`]: () => totals(),
    ...routes,
  });
}

function region(name: string) {
  return within(screen.getByRole('region', { name }));
}

async function renderOverview(routes: Record<string, Handler | Handler[]> = {}) {
  setSession(CUSTOMER, 900);
  const http = stubs(routes);
  const router = renderRoute('/');
  await region('Balance').findByText('1,500.50 THB');
  return { http, router };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Overview (UI-B6)', () => {
  it('shows the balance, reserved, status and money actions, and no limits or freeze', async () => {
    const { http } = await renderOverview();

    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    const balance = region('Balance');
    expect(balance.getByText(/Reserved 200\.00 THB/)).toBeInTheDocument();
    expect(balance.getByText('Active')).toBeInTheDocument();
    expect(balance.getByRole('link', { name: 'Deposit' })).toHaveAttribute('href', '/deposit');
    expect(balance.getByRole('link', { name: 'Withdraw' })).toHaveAttribute('href', '/withdraw');
    expect(balance.getByRole('link', { name: 'Transfer' })).toHaveAttribute('href', '/transfer');
    expect(balance.getByRole('link', { name: 'View wallet details' })).toHaveAttribute(
      'href',
      '/wallet',
    );
    expect(screen.queryByRole('button', { name: 'Freeze wallet' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Limits' })).not.toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet/limits')).toHaveLength(0);
    // Only the five items shown are read; the figures come from the server's totals (§4R).
    const history = http.callsTo('GET', '/api/v1/transactions');
    expect(history).toHaveLength(1);
    expect(history[0]?.search).toBe('?page=0&size=5');
    const sums = http.callsTo('GET', TOTALS);
    expect(sums).toHaveLength(1);
    expect(sums[0]?.search).toBe('?months=6');
  });

  it('shows this month from the server totals exactly', async () => {
    await renderOverview();

    const month = region('This month');
    expect(await month.findByText('December 2026')).toBeInTheDocument();
    expect(month.getByText('1,000.30 THB')).toBeInTheDocument();
    expect(month.getByText('150.25 THB')).toBeInTheDocument();
    expect(month.queryByText(/at least/)).not.toBeInTheDocument();
  });

  it('shows every month exactly, never "at least" or "Not covered" (PI-08)', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview();

    const activity = region('Activity');
    await user.click(await activity.findByText('Show the figures'));
    const table = within(activity.getByRole('table'));
    expect(
      within(table.getByRole('row', { name: /July 2026/ })).getAllByText('0.00 THB'),
    ).toHaveLength(2);
    expect(
      within(table.getByRole('row', { name: /October 2026/ })).getByText('3,000.00 THB'),
    ).toBeVisible();
    expect(
      within(table.getByRole('row', { name: /December 2026/ })).getByText('1,000.30 THB'),
    ).toBeVisible();
    expect(screen.queryByText(/at least|Not covered/)).not.toBeInTheDocument();
  });

  it('lists the five latest transactions with signed amounts and a link to all', async () => {
    await renderOverview();

    const latest = region('Latest transactions');
    const rows = latest.getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('Deposit');
    expect(rows[0]).toHaveTextContent('+0.10 THB');
    expect(rows[2]).toHaveTextContent('Withdrawal');
    expect(rows[2]).toHaveTextContent('−100.00 THB');
    expect(latest.queryByText('+2,000.00 THB')).not.toBeInTheDocument();
    expect(latest.getByRole('link', { name: 'See all transactions' })).toHaveAttribute(
      'href',
      '/transactions',
    );
  });

  it('says so when there are no transactions yet', async () => {
    await renderOverview({
      'GET /api/v1/transactions': () => page([]),
      [`GET ${TOTALS}`]: () => totals([0, 0]),
    });

    expect(
      await region('Latest transactions').findByText('No transactions yet.'),
    ).toBeInTheDocument();
    expect(region('This month').getAllByText('0.00 THB')).toHaveLength(2);
  });

  it('keeps the balance and the latest items when the totals cannot be loaded; Try again', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview({
      [`GET ${TOTALS}`]: [() => errorResponse(500, 'SYSTEM_ERROR'), () => totals()],
    });

    const alert = await region('Activity').findByRole('alert');
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(region('Balance').getByText('1,500.50 THB')).toBeInTheDocument();
    expect(region('Balance').getByRole('link', { name: 'Deposit' })).toBeInTheDocument();
    expect(await region('Latest transactions').findAllByRole('listitem')).toHaveLength(5);

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await region('This month').findByText('1,000.30 THB')).toBeInTheDocument();
  });

  it('keeps the figures when the latest items cannot be loaded; Try again', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview({
      'GET /api/v1/transactions': [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => page(DECEMBER.slice(0, 5)),
      ],
    });

    const alert = await region('Latest transactions').findByRole('alert');
    expect(await region('This month').findByText('1,000.30 THB')).toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await region('Latest transactions').findAllByRole('listitem')).toHaveLength(5);
  });

  it('refreshes the wallet, the totals and the latest items on the button, keeping data on a failure', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await renderOverview({
      [`GET ${TOTALS}`]: [() => totals(), () => errorResponse(500, 'SYSTEM_ERROR')],
      'GET /api/v1/transactions': [
        () => page(DECEMBER.slice(0, 5)),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    await region('Latest transactions').findAllByRole('listitem');
    await region('This month').findByText('1,000.30 THB');

    await user.click(region('Balance').getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(/The activity could not be refreshed\./)).toBeInTheDocument();
    expect(
      await screen.findByText(/The latest transactions could not be refreshed\./),
    ).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2);
    expect(http.callsTo('GET', TOTALS)).toHaveLength(2);
    expect(http.callsTo('GET', '/api/v1/transactions')).toHaveLength(2);
    expect(region('Latest transactions').getAllByRole('listitem')).toHaveLength(5);
    expect(region('This month').getByText('1,000.30 THB')).toBeInTheDocument();
  });

  it('a failed wallet refresh is the shared polite line with a mono reference (UI-B14, F9, F21)', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview({
      'GET /api/v1/wallet': [
        () => jsonResponse(200, ACTIVE_WALLET),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });

    await user.click(region('Balance').getByRole('button', { name: 'Refresh' }));

    const line = await region('Balance').findByText(/The wallet could not be refreshed./);
    expect(line).toHaveAttribute('role', 'status');
    expect(within(line).getByText('srv-1')).toHaveClass('font-mono');
    expect(region('Balance').getByText('1,500.50 THB')).toBeInTheDocument();
  });

  it('refetches every read on window focus', async () => {
    const { http } = await renderOverview();
    await region('Latest transactions').findAllByRole('listitem');

    window.dispatchEvent(new Event('focus'));

    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/transactions')).toHaveLength(2));
    await waitFor(() => expect(http.callsTo('GET', TOTALS)).toHaveLength(2));
  });

  it('explains a frozen wallet instead of the money actions', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/wallet': () => jsonResponse(200, FROZEN_WALLET) });
    renderRoute('/');

    expect(await region('Balance').findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(region('Balance').getByText('Frozen')).toBeInTheDocument();
    expect(region('Balance').queryByRole('link', { name: 'Deposit' })).not.toBeInTheDocument();
  });

  it('shows the KYC notice and no activity before KYC approval', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/wallet': () => errorResponse(403, 'KYC_REQUIRED') });
    renderRoute('/');

    expect(await region('Balance').findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Activity' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Latest transactions' })).not.toBeInTheDocument();
  });

  it('shows no figure it could not read', async () => {
    await renderOverview({
      [`GET ${TOTALS}`]: () => jsonResponse(200, { currency: 'THB', months: [{ month: 'x' }] }),
    });

    expect(await region('Activity').findByText(TOTALS_UNREADABLE)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'This month' })).not.toBeInTheDocument();
  });
});
