import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { errorResponse, jsonResponse, stubFetch, tokenResponse } from '../../test/http';
import {
  ADMIN,
  APPLICATION_ID,
  COMPLIANCE,
  CUSTOMER,
  PENDING_SUMMARY,
} from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import { OPEN_ITEM } from '../../test/investigationFixtures';
import { page } from '../../test/transferFixtures';
import { PENDING_ITEM, TRANSFER_ID } from '../../test/transferReviewFixtures';

const LIST = '/api/v1/admin/kyc/applications';
const TRANSFER_LIST = '/api/v1/admin/transfer-reviews';
const INVESTIGATION_LIST = '/api/v1/admin/investigations';
const TRANSFER_PAGES = ['/admin/transfer-reviews', `/admin/transfer-reviews/${TRANSFER_ID}`];
const INVESTIGATION_PAGES = [
  '/admin/investigations',
  '/admin/investigations/5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
];
const CUSTOMERS_PAGE = '/admin/customers';
const AUDIT_PAGE = '/admin/audit-log';
const health = () => jsonResponse(200, { status: 'UP' });

function nav() {
  return within(screen.getByRole('navigation', { name: 'Main' }));
}

function stubs(extra: Parameters<typeof stubFetch>[0] = {}) {
  return stubFetch({
    'GET /actuator/health': health,
    'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    [`GET ${LIST}`]: () => jsonResponse(200, page([PENDING_SUMMARY])),
    [`GET ${TRANSFER_LIST}`]: () => jsonResponse(200, page([PENDING_ITEM])),
    [`GET ${INVESTIGATION_LIST}`]: () => jsonResponse(200, page([OPEN_ITEM])),
    ...extra,
  });
}

function adminCalls(http: ReturnType<typeof stubFetch>) {
  return http.calls.filter((call) => call.path.startsWith('/api/v1/admin'));
}

describe('staff navigation by role', () => {
  it('shows KYC and transfer reviews to a compliance officer, and sends them from / to the Dashboard', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubs();
    const router = renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');

    expect(nav().getByRole('link', { name: 'KYC reviews' })).toHaveAttribute('href', '/admin/kyc');
    expect(nav().queryByRole('link', { name: 'Deposit' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'KYC' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('region', { name: 'Staff area' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Transfer reviews' })).toHaveAttribute(
      'href',
      '/admin/transfer-reviews',
    );
    expect(nav().getByRole('link', { name: 'Investigations' })).toHaveAttribute(
      'href',
      '/admin/investigations',
    );
    expect(nav().queryByRole('link', { name: 'Wallet management' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Audit log' })).toHaveAttribute(
      'href',
      '/admin/audit-log',
    );
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(0);
  });

  it('shows only Wallet management to an admin, and sends them from / to the Dashboard', async () => {
    setSession(ADMIN, 900);
    const http = stubs();
    const router = renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');

    expect(nav().queryByRole('link', { name: 'KYC reviews' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transfer reviews' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Investigations' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Wallet management' })).toHaveAttribute(
      'href',
      CUSTOMERS_PAGE,
    );
    expect(nav().getByRole('link', { name: 'Account settings' })).toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Audit log' })).toHaveAttribute(
      'href',
      '/admin/audit-log',
    );
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
    // Only the dashboard figures (MVP-ADR-30): no queue or audit-log read.
    expect(adminCalls(http).map((call) => call.path)).toEqual(['/api/v1/admin/dashboard']);
  });

  it('shows no staff navigation to a customer', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND') });
    renderRoute('/');

    expect(nav().getByRole('link', { name: 'Deposit' })).toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'KYC reviews' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transfer reviews' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Investigations' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Wallet management' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Staff area' })).not.toBeInTheDocument();
    expect(await screen.findByText('Complete KYC to continue.')).toBeInTheDocument();
  });
});

describe('/admin', () => {
  it('shows a compliance officer the Dashboard with the three queue reads', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubs();
    const router = renderRoute('/admin');

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
    expect(nav().getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(nav().getByRole('link', { name: 'KYC reviews' })).not.toHaveAttribute('aria-current');
    expect(await screen.findByText('1 application')).toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(1);
    expect(http.callsTo('GET', TRANSFER_LIST)).toHaveLength(1);
    expect(http.callsTo('GET', INVESTIGATION_LIST)).toHaveLength(1);
  });

  it('opens the transfer review queue from the navigation', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    const http = stubs();
    const router = renderRoute('/admin');
    await screen.findByText('1 application');

    await user.click(nav().getByRole('link', { name: 'Transfer reviews' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Transfer reviews' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/transfer-reviews');
    expect(nav().getByRole('link', { name: 'Transfer reviews' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav().getByRole('link', { name: 'KYC reviews' })).not.toHaveAttribute('aria-current');
    expect(await screen.findByText('TRF-20261121-0001')).toBeInTheDocument();
    expect(http.callsTo('GET', TRANSFER_LIST)).toHaveLength(2);
    expect(nav().getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it('shows an admin the Dashboard task cards, reading only the dashboard figures', async () => {
    setSession(ADMIN, 900);
    const http = stubs();
    const router = renderRoute('/admin');

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
    expect(nav().getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Go to Wallet management' })).toHaveAttribute(
      'href',
      CUSTOMERS_PAGE,
    );
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
    expect(adminCalls(http).map((call) => call.path)).toEqual(['/api/v1/admin/dashboard']);
  });

  it('refuses Wallet management to a compliance officer without calling the API', () => {
    setSession(COMPLIANCE, 900);
    const http = stubs();
    renderRoute(CUSTOMERS_PAGE);

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Customer email')).not.toBeInTheDocument();
    expect(adminCalls(http)).toHaveLength(0);
  });

  it.each([
    ['/admin/kyc'],
    [`/admin/kyc/${APPLICATION_ID}`],
    ...TRANSFER_PAGES.map((p) => [p]),
    ...INVESTIGATION_PAGES.map((p) => [p]),
  ])('refuses %s to an admin without calling the API', (path) => {
    setSession(ADMIN, 900);
    const http = stubs();
    renderRoute(path);

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(adminCalls(http)).toHaveLength(0);
  });

  it.each([
    ['/admin'],
    ['/admin/kyc'],
    [`/admin/kyc/${APPLICATION_ID}`],
    ['/ADMIN/KYC'],
    [CUSTOMERS_PAGE],
    [AUDIT_PAGE],
    ...TRANSFER_PAGES.map((p) => [p]),
    ...INVESTIGATION_PAGES.map((p) => [p]),
  ])('shows a customer at %s "Not available" and calls no admin API', (path) => {
    setSession(CUSTOMER, 900);
    const http = stubs();
    renderRoute(path);

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'KYC reviews' })).not.toBeInTheDocument();
    expect(adminCalls(http)).toHaveLength(0);
  });

  it.each([
    ['/admin'],
    ['/admin/kyc'],
    [`/admin/kyc/${APPLICATION_ID}`],
    [CUSTOMERS_PAGE],
    [AUDIT_PAGE],
    ...TRANSFER_PAGES.map((p) => [p]),
    ...INVESTIGATION_PAGES.map((p) => [p]),
  ])('sends a signed-out visitor of %s to sign in, without calling the admin API', async (path) => {
    const http = stubs();
    const router = renderRoute(path);

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(adminCalls(http)).toHaveLength(0);
  });

  it('returns a compliance officer to the queue after signing in', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({ 'POST /api/v1/auth/login': () => tokenResponse(COMPLIANCE) });
    const router = renderRoute('/admin/kyc');

    await user.type(await screen.findByLabelText('Email'), 'officer@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Somchai J.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/kyc');
  });

  it.each([['/deposit'], ['/transfer'], ['/kyc'], ['/transactions']])(
    'keeps staff out of the customer page %s',
    (path) => {
      setSession(COMPLIANCE, 900);
      const http = stubs();
      renderRoute(path);

      expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
      expect(http.calls.filter((call) => call.path.startsWith('/api/v1/'))).toHaveLength(0);
    },
  );

  it('shows the not-found page for an unknown staff path', () => {
    setSession(COMPLIANCE, 900);
    stubs();
    renderRoute('/admin/nothing-here');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  });
});
