import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { deferred, errorResponse, jsonResponse, makeJwt, stubFetch } from '../test/http';
import { routes } from './router';

function renderAt(path: string, table: RouteObject[] = routes) {
  const router = createMemoryRouter(table, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('app routes', () => {
  let http: ReturnType<typeof stubFetch>;

  beforeEach(() => {
    // The layout restores the session once on load; no session here, so the refresh is refused.
    http = stubFetch({
      'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
      'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    });
  });

  it('renders the layout landmarks and the home page at /', async () => {
    renderAt('/');

    const banner = screen.getByRole('banner');
    expect(within(banner).getByText('Digital Wallet')).toBeInTheDocument();
    expect(within(banner).getByText('Demo — simulated money')).toBeInTheDocument();

    // Signed out: the public header offers Sign in and Register only.
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(await within(main).findByText('Gateway is up')).toBeInTheDocument();
  });

  it('offers a skip link to the main content', () => {
    renderAt('/');

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  });

  it('shows the not-found page inside the layout for an unknown path', () => {
    renderAt('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/actuator/health')).toHaveLength(0);
    expect(http.callsTo('POST', '/api/v1/auth/refresh')).toHaveLength(1);
  });

  it.each([
    ['/transfer'],
    ['/transfers'],
    ['/transfers/5f0c2b1e-7a3d-4c8e-9b6f-1a2b3c4d5e01'],
    ['/transactions'],
  ])('sends a signed-out visitor of %s to sign in, without calling the API', async (path) => {
    const router = renderAt(path);

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(http.calls.filter((call) => call.path.startsWith('/api/v1/transfers'))).toHaveLength(0);
    expect(http.callsTo('GET', '/api/v1/transactions')).toHaveLength(0);
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(0);
  });

  it('navigates from the not-found page back home', async () => {
    const user = userEvent.setup({ delay: null });
    const router = renderAt('/missing/deep/path');

    await user.click(screen.getByRole('link', { name: 'Go to the home page' }));

    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  });

  it('shows a generic error page without details when a route fails to render', () => {
    // React reports the render error on console.error; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Broken(): never {
      throw new Error('secret internal detail');
    }
    const [root] = routes;
    if (!root || root.index) throw new Error('expected the layout route first');
    const table: RouteObject[] = [
      { ...root, children: [...(root.children ?? []), { path: 'broken', element: <Broken /> }] },
    ];

    renderAt('/broken', table);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret internal detail/)).not.toBeInTheDocument();
  });
});

describe('signed-out auth pages for a signed-in user', () => {
  const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
  const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });
  const PATHS = ['/register', '/verify', '/forgot-password', '/reset-password'];

  function stubs(
    refresh: () => Response | Promise<Response> = () => errorResponse(401, 'UNAUTHORIZED'),
  ) {
    return stubFetch({
      'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
      'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND'),
      'POST /api/v1/auth/refresh': refresh,
    });
  }

  it.each(PATHS)('sends a signed-in customer from %s to the customer home', async (path) => {
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderAt(path);

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByText(/Fields marked/)).not.toBeInTheDocument();
  });

  it.each(PATHS)('sends a signed-in staff member from %s to /admin', async (path) => {
    setSession(ADMIN, 900);
    stubs();
    const router = renderAt(path);

    // /admin is the staff home; the ADMIN-only index then moves on to a staff page under it.
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/admin(\/|$)/));
    // The ADMIN lands on Wallet management, whose forms carry the required-field legend too
    // (UI-B8), so check that the page is the staff screen rather than looking for the legend.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Wallet management' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('form').map((form) => form.getAttribute('aria-label'))).toEqual([
      'Find a customer',
    ]);
  });

  it('replaces the history entry, so Back does not return to the form', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderAt('/register');

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it.each(PATHS)(
    'shows "Checking your session…" at %s while restoring, not the form',
    async (path) => {
      const refresh = deferred<Response>();
      stubs(() => refresh.promise);
      renderAt(path);

      expect(screen.getByText('Checking your session…')).toBeInTheDocument();
      expect(screen.queryByText(/Fields marked/)).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();

      refresh.resolve(errorResponse(401, 'UNAUTHORIZED'));
      expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.queryByText('Checking your session…')).not.toBeInTheDocument();
    },
  );

  it.each(PATHS)('shows the form to a signed-out visitor of %s', async (path) => {
    stubs();
    const router = renderAt(path);

    expect(await screen.findByLabelText(/^(Email|New password)/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  it('does not guard /login: a signed-in user sees "You are signed in"', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderAt('/login');

    expect(await screen.findByText(/You are signed in\./)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('sets the /verify page title to "Verify your account"', async () => {
    stubs();
    renderAt('/verify');

    await screen.findByRole('heading', { level: 1, name: 'Verify your account' });
    await waitFor(() => expect(document.title).toBe('Verify your account · Digital Wallet'));
  });
});
