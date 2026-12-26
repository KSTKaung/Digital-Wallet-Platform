import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../components/KycRequiredNotice';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../test/http';
import { renderRoute } from '../test/render';
import { WELCOME_STEPS } from './homeText';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });
const health = () => jsonResponse(200, { status: 'UP' });

function walletRegion() {
  return within(screen.getByRole('region', { name: 'Balance' }));
}

describe('HomePage', () => {
  it('shows the KYC notice with a link to /kyc on 404 WALLET_NOT_FOUND', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND', 'No wallet'),
      'GET /api/v1/kyc/status': () =>
        jsonResponse(200, {
          status: 'NONE',
          applicationId: null,
          verificationLevel: null,
          walletCreated: false,
        }),
    });
    const router = renderRoute('/');

    expect(walletRegion().getByText('Loading your wallet…')).toBeInTheDocument();
    expect(await walletRegion().findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(walletRegion().queryByRole('alert')).not.toBeInTheDocument();
    await user.click(walletRegion().getByRole('link', { name: 'Go to KYC' }));

    expect(router.state.location.pathname).toBe('/kyc');
    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
  });

  it('shows the Overview once the wallet exists', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () =>
        jsonResponse(200, {
          walletNumber: '12345678903',
          status: 'ACTIVE',
          availableBalance: 1500.5,
          currency: 'THB',
        }),
      'GET /api/v1/transactions': () =>
        jsonResponse(200, {
          items: [],
          page: { page: 0, size: 100, totalElements: 0, totalPages: 0 },
        }),
    });
    renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(await walletRegion().findByText('1,500.50 THB')).toBeInTheDocument();
    expect(walletRegion().getByText('Active')).toBeInTheDocument();
    expect(walletRegion().getByText('1,500.50 THB')).toBeInTheDocument();
    expect(walletRegion().getByText(/Simulated money/)).toBeInTheDocument();
  });

  it('shows other wallet errors with their reference', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => errorResponse(500, 'SYSTEM_ERROR'),
    });
    renderRoute('/');

    const alert = await walletRegion().findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side.');
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(walletRegion().queryByText(KYC_REQUIRED_MESSAGE)).not.toBeInTheDocument();
  });

  it('sends staff to the Dashboard without asking for a wallet', async () => {
    setSession(ADMIN, 900);
    const http = stubFetch({ 'GET /actuator/health': health });
    const router = renderRoute('/');

    expect(await screen.findByText('The service is up')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Balance' })).not.toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(0);
  });
});

describe('HomePage signed out (spec 07 U3, B13-Q2)', () => {
  function welcome() {
    return within(screen.getByRole('region', { name: 'Welcome to Digital Wallet' }));
  }

  it('welcomes with the steps, the simulated-money note and both calls to action', async () => {
    const user = userEvent.setup({ delay: null });
    stubFetch({ 'GET /actuator/health': health });
    const router = renderRoute('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    const items = welcome().getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([...WELCOME_STEPS]);
    expect(welcome().getByText(/Simulated money/)).toBeInTheDocument();
    expect(welcome().getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(welcome().getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(await screen.findByText('The service is up')).toBeInTheDocument();

    await user.click(welcome().getByRole('link', { name: 'Create an account' }));
    expect(router.state.location.pathname).toBe('/register');
  });

  it('shows no welcome to a signed-in customer', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => errorResponse(500, 'SYSTEM_ERROR'),
    });
    renderRoute('/');

    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    expect(
      screen.queryByRole('region', { name: 'Welcome to Digital Wallet' }),
    ).not.toBeInTheDocument();
  });
});
