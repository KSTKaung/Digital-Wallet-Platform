import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../../components/KycRequiredNotice';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import { ACTIVE_WALLET, FROZEN_WALLET } from '../../test/walletFixtures';
import { NOT_COVERED } from './activity';
import { AT_LEAST_NOTE } from './OverviewDashboard';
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

function stubs(routes: Record<string, Handler | Handler[]> = {}) {
  return stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
    'GET /api/v1/transactions': () => page(DECEMBER),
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
    const history = http.callsTo('GET', '/api/v1/transactions');
    expect(history).toHaveLength(1);
    expect(history[0]?.search).toBe('?page=0&size=100');
  });

  it('adds this month exactly, without "at least" when the history is complete', async () => {
    await renderOverview();

    const month = region('This month');
    expect(await month.findByText('December 2026')).toBeInTheDocument();
    // 0.10 + 0.20 and 100.00 + 50.25 + nothing else of December; November is not this month.
    expect(month.getByText('1,000.30 THB')).toBeInTheDocument();
    expect(month.getByText('150.25 THB')).toBeInTheDocument();
    expect(month.queryByText(/at least/)).not.toBeInTheDocument();
    expect(screen.queryByText(AT_LEAST_NOTE)).not.toBeInTheDocument();
  });

  it('says "at least" and marks older months not covered when the history is longer', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview({ 'GET /api/v1/transactions': () => page(DECEMBER.slice(0, 5), 150) });

    const month = region('This month');
    expect(await month.findByText(AT_LEAST_NOTE)).toBeInTheDocument();
    expect(month.getAllByText(/at least/).length).toBeGreaterThanOrEqual(2);

    const activity = region('Activity');
    await user.click(activity.getByText('Show the figures'));
    const table = within(activity.getByRole('table'));
    expect(
      within(table.getByRole('row', { name: /July 2026/ })).getByText(NOT_COVERED),
    ).toBeVisible();
    expect(
      within(table.getByRole('row', { name: /November 2026/ })).getByText(NOT_COVERED),
    ).toBeVisible();
    expect(
      within(table.getByRole('row', { name: /December 2026/ })).getByText(/at least 1,000\.30 THB/),
    ).toBeVisible();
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
    await renderOverview({ 'GET /api/v1/transactions': () => page([]) });

    expect(
      await region('Latest transactions').findByText('No transactions yet.'),
    ).toBeInTheDocument();
    expect(region('This month').getAllByText('0.00 THB')).toHaveLength(2);
  });

  it('keeps the balance when the history cannot be loaded, and loads again on Try again', async () => {
    const user = userEvent.setup({ delay: null });
    await renderOverview({
      'GET /api/v1/transactions': [() => errorResponse(500, 'SYSTEM_ERROR'), () => page(DECEMBER)],
    });

    const alert = await region('Activity').findByRole('alert');
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(region('Balance').getByText('1,500.50 THB')).toBeInTheDocument();
    expect(region('Balance').getByRole('link', { name: 'Deposit' })).toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await region('Latest transactions').findAllByRole('listitem')).toHaveLength(5);
  });

  it('refreshes the wallet and the history on the button, keeping the data on a failure', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await renderOverview({
      'GET /api/v1/transactions': [() => page(DECEMBER), () => errorResponse(500, 'SYSTEM_ERROR')],
    });
    await region('Latest transactions').findAllByRole('listitem');

    await user.click(region('Balance').getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(/The activity could not be refreshed\./)).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2);
    expect(http.callsTo('GET', '/api/v1/transactions')).toHaveLength(2);
    expect(region('Latest transactions').getAllByRole('listitem')).toHaveLength(5);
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

  it('refetches both on window focus', async () => {
    const { http } = await renderOverview();
    await region('Latest transactions').findAllByRole('listitem');

    window.dispatchEvent(new Event('focus'));

    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/transactions')).toHaveLength(2));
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

  it('treats a full page without a total as incomplete, never as 0', async () => {
    const hundred = Array.from({ length: 100 }, (_, i) =>
      tx(`TX-${i}`, 'DEPOSIT', 1, '2026-12-10T03:00:00Z'),
    );
    await renderOverview({
      'GET /api/v1/transactions': () => jsonResponse(200, { items: hundred }),
    });

    expect(await region('This month').findByText(AT_LEAST_NOTE)).toBeInTheDocument();
    expect(region('This month').getByText('100.00 THB')).toBeInTheDocument();
  });

  it('says "Not covered" for this month when the clock is behind every loaded item', async () => {
    await renderOverview({
      'GET /api/v1/transactions': () =>
        page([tx('TX-9', 'DEPOSIT', 5, '2027-01-02T03:00:00Z')], 300),
    });

    expect(await region('This month').findAllByText(NOT_COVERED)).toHaveLength(2);
    expect(region('This month').queryByText('0.00 THB')).not.toBeInTheDocument();
  });
});
