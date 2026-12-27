import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../test/http';
import { FIGURES } from '../test/adminDashboardFixtures';
import { renderRoute } from '../test/render';
import { page } from '../test/transferFixtures';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });

function stubs(extra: Parameters<typeof stubFetch>[0] = {}) {
  return stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND'),
    'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    // The ADMIN Dashboard reads its figures (MVP-ADR-30); a failed read would take the focus.
    'GET /api/v1/admin/dashboard': () => jsonResponse(200, FIGURES),
    ...extra,
  });
}

describe('document title', () => {
  it.each([
    ['/login', 'Sign in · Digital Wallet'],
    ['/no-such-page', 'Page not found · Digital Wallet'],
    ['/register', 'Create account · Digital Wallet'],
  ])('is set from the route at %s', async (path, title) => {
    stubs();
    renderRoute(path);

    await waitFor(() => expect(document.title).toBe(title));
  });

  it('follows the signed-in route and the nested staff routes', async () => {
    setSession(ADMIN, 900);
    stubs();
    const router = renderRoute('/');
    // A staff user on / is sent to the Dashboard (documentations/08 B9-Q4).
    await waitFor(() => expect(document.title).toBe('Dashboard · Digital Wallet'));

    await act(async () => {
      await router.navigate('/admin/customers');
    });

    expect(document.title).toBe('Wallet management · Digital Wallet');
  });
});

describe('route focus', () => {
  it('does not move focus on the first load', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');

    await screen.findByText('Complete KYC to continue.');
    expect(document.body).toHaveFocus();
  });

  it('moves focus into the new page after a navigation click', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');
    await screen.findByText('Complete KYC to continue.');

    await user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Deposit',
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/deposit'));
    const main = screen.getByRole('main');
    // The page heading, or <main> itself while the page has no heading yet.
    const heading = main.querySelector('h1');
    await waitFor(() => expect([heading, main]).toContain(document.activeElement));
  });

  it('focuses the new heading on a path change but not on a query-only change', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/transfers': () => jsonResponse(200, page([])) });
    const router = renderRoute('/transfers?page=1');
    await screen.findByRole('heading', { level: 1, name: 'Transactions' });

    await act(async () => {
      await router.navigate('/transfers?page=2');
    });
    expect(document.body).toHaveFocus();

    await act(async () => {
      await router.navigate('/deposit');
    });
    const main = screen.getByRole('main');
    expect([main.querySelector('h1'), main]).toContain(document.activeElement);
    expect(document.body).not.toHaveFocus();
  });

  it('leaves focus alone when the new page already focused something inside main', async () => {
    stubs();
    const router = renderRoute('/register');
    await screen.findByRole('navigation', { name: 'Main' });

    await act(async () => {
      await router.navigate('/login', { state: { logoutUnconfirmed: true } });
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveFocus();
  });

  it('on a first load that redirects (/ for staff), focuses the page the user lands on', async () => {
    setSession(ADMIN, 900);
    stubs();
    const router = renderRoute('/');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Dashboard' });
    expect(router.state.location.pathname).toBe('/admin');
    await waitFor(() => expect(heading).toHaveFocus());
  });
});
