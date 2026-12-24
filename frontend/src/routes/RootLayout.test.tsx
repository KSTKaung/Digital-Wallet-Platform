import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { getAccessToken, setSession } from '../auth/tokenStore';
import {
  deferred,
  emptyResponse,
  errorResponse,
  jsonResponse,
  makeJwt,
  stubFetch,
  tokenResponse,
} from '../test/http';
import { renderRoute } from '../test/render';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const health = () => jsonResponse(200, { status: 'UP' });

function nav() {
  return within(screen.getByRole('navigation', { name: 'Main' }));
}

/** Sign out lives in the profile menu: open it, then return the button. */
async function openMenuForSignOut(user: ReturnType<typeof userEvent.setup>, label = 'Customer') {
  // Let the first page settle: the menu closes on any location change, as on a navigation.
  await screen.findByRole('heading', { level: 1 });
  await user.click(screen.getByRole('button', { name: label }));
  return screen.getByRole('button', { name: /^Sign(ing)? out/ });
}

describe('main navigation by session status', () => {
  it('shows only the brand while the session is being restored', async () => {
    const pending = deferred<Response>();
    stubFetch({
      'POST /api/v1/auth/refresh': () => pending.promise,
      'GET /actuator/health': health,
    });
    renderRoute('/');

    // Only the brand: no navigation and no profile menu until the session is known.
    expect(within(screen.getByRole('banner')).getByText('Digital Wallet')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Customer' })).not.toBeInTheDocument();

    pending.resolve(tokenResponse(CUSTOMER));
    expect(await screen.findByRole('button', { name: 'Customer' })).toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Security' })).toHaveAttribute(
      'href',
      '/settings/password',
    );
  });

  it('shows the customer items (Overview to Security) to a signed-in customer', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND'),
    });
    renderRoute('/');

    expect(nav().getByRole('link', { name: 'Deposit' })).toHaveAttribute('href', '/deposit');
    expect(nav().getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/');
    expect(nav().getByRole('link', { name: 'Withdrawal' })).toHaveAttribute('href', '/withdraw');
    expect(nav().getByRole('link', { name: 'Transfer' })).toHaveAttribute('href', '/transfer');
    // One Transactions item for Activity and Transfers (documentations/08 B7-Q1).
    expect(nav().queryByRole('link', { name: 'Transfers' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Transactions' })).toHaveAttribute(
      'href',
      '/transactions',
    );
    expect(nav().getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
    expect(nav().getByRole('link', { name: 'Verification' })).toHaveAttribute('href', '/kyc');
    expect(await screen.findByText('Complete KYC to continue.')).toBeInTheDocument();
  });

  it.each([['ADMIN'], ['COMPLIANCE_OFFICER']])('hides the customer items from %s', async (role) => {
    setSession(makeJwt({ sub: 'staff-1', roles: [role], sid: 's9' }), 900);
    stubFetch({ 'GET /actuator/health': health });
    renderRoute('/');

    expect(nav().getByRole('link', { name: 'Account settings' })).toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Security' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Verification' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Deposit' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Withdrawal' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transfer' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transfers' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transactions' })).not.toBeInTheDocument();
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
  });

  it('offers Sign in and Register when signed out', async () => {
    stubFetch({
      'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
      'GET /actuator/health': health,
    });
    renderRoute('/');

    await screen.findByRole('navigation', { name: 'Main' });
    expect(nav().getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(nav().getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Security' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Verification' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transfer' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Transactions' })).not.toBeInTheDocument();
  });

  it('signs out once on a double click and returns to the signed-out navigation', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const pending = deferred<Response>();
    const http = stubFetch({
      'POST /api/v1/auth/logout': () => pending.promise,
      'GET /actuator/health': health,
    });
    const router = renderRoute('/');

    await user.dblClick(await openMenuForSignOut(user));
    expect(screen.getByRole('button', { name: 'Signing out…' })).toBeDisabled();
    pending.resolve(emptyResponse(204));

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    const [logout] = http.callsTo('POST', '/api/v1/auth/logout');
    expect(http.callsTo('POST', '/api/v1/auth/logout')).toHaveLength(1);
    expect(logout!.headers.get('Authorization')).toBe(`Bearer ${CUSTOMER}`);
    expect(logout!.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
    expect(getAccessToken()).toBeNull();
    expect(nav().getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign out/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/could not be confirmed/)).not.toBeInTheDocument();
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['500', () => Promise.resolve(errorResponse(500, 'SYSTEM_ERROR'))],
    ['429', () => Promise.resolve(errorResponse(429, 'RATE_LIMITED'))],
  ])('an unconfirmed sign-out (%s) shows an alert on /login', async (_name, answer) => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubFetch({
      'POST /api/v1/auth/logout': answer,
      'GET /actuator/health': health,
    });
    const router = renderRoute('/');

    await user.click(await openMenuForSignOut(user));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Sign-out could not be confirmed, so you may still be signed in on this browser.',
    );
    expect(alert).toHaveTextContent(
      'To try again, reload this page; if you are still signed in, choose Sign out.',
    );
    expect(alert).toHaveFocus();
    expect(router.state.location.pathname).toBe('/login');
    expect(getAccessToken()).toBeNull();
    expect(nav().getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(http.callsTo('POST', '/api/v1/auth/logout')).toHaveLength(1);
  });
});
