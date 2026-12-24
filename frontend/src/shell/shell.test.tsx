import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import {
  deferred,
  errorResponse,
  jsonResponse,
  makeJwt,
  stubFetch,
  tokenResponse,
} from '../test/http';
import { renderRoute } from '../test/render';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });
const COMPLIANCE = makeJwt({ sub: 'staff-2', roles: ['COMPLIANCE_OFFICER'], sid: 's3' });
const TRANSFER_ID = '5f0c2b1e-7a3d-4c8e-9b6f-1a2b3c4d5e01';

const health = () => jsonResponse(200, { status: 'UP' });
const noWallet = () => errorResponse(404, 'WALLET_NOT_FOUND');

function stubs(extra: Parameters<typeof stubFetch>[0] = {}) {
  return stubFetch({
    'GET /actuator/health': health,
    'GET /api/v1/wallet': noWallet,
    'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    [`GET /api/v1/transfers/${TRANSFER_ID}`]: () => errorResponse(404, 'NOT_FOUND'),
    ...extra,
  });
}

function sidebar() {
  return within(screen.getByRole('navigation', { name: 'Main' }));
}

function panelOf(button: HTMLElement) {
  return within(document.getElementById(button.getAttribute('aria-controls') ?? '')!);
}

function linkNames(nav: { getAllByRole: (role: 'link') => HTMLElement[] }) {
  return nav.getAllByRole('link').map((link) => link.textContent);
}

describe('navigation items by role', () => {
  it('lists exactly the customer items, in sections', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');

    expect(linkNames(sidebar())).toEqual([
      'Overview',
      'My Wallet',
      'Deposit',
      'Withdrawal',
      'Transfer',
      'Transactions',
      'Profile',
      'Verification',
      'Security',
    ]);
    expect(sidebar().getByText('Activity')).toBeInTheDocument();
    expect(sidebar().getByText('Account')).toBeInTheDocument();
    expect(screen.queryByText('Staff console')).not.toBeInTheDocument();
    await screen.findByText('Complete KYC to continue.');
  });

  it('lists exactly the administrator items and no compliance or customer item', async () => {
    setSession(ADMIN, 900);
    stubs();
    renderRoute('/');

    expect(linkNames(sidebar())).toEqual([
      'Dashboard',
      'Wallet management',
      'Audit log',
      'Account settings',
    ]);
    expect(sidebar().getByText('Overview')).toBeInTheDocument();
    expect(sidebar().getByText('Oversight')).toBeInTheDocument();
    expect(sidebar().getByText('Wallets')).toBeInTheDocument();
    expect(screen.getAllByText('Staff console').length).toBeGreaterThan(0);
    await screen.findByText('The service is up');
  });

  it('lists exactly the compliance officer items and no administrator or customer item', async () => {
    setSession(COMPLIANCE, 900);
    stubs();
    renderRoute('/');

    expect(linkNames(sidebar())).toEqual([
      'Dashboard',
      'KYC reviews',
      'Transfer reviews',
      'Investigations',
      'Audit log',
      'Account settings',
    ]);
    expect(sidebar().getByText('Reviews')).toBeInTheDocument();
    await screen.findByText('The service is up');
  });
});

describe('frame by session', () => {
  it.each([
    ['ADMIN', ADMIN],
    ['COMPLIANCE_OFFICER', COMPLIANCE],
  ])('gives %s the staff shell on /settings/password', async (_role, token) => {
    setSession(token, 900);
    stubs();
    renderRoute('/settings/password');

    expect(screen.getAllByText('Staff console').length).toBeGreaterThan(0);
    expect(sidebar().getByRole('link', { name: 'Account settings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(sidebar().queryByRole('link', { name: 'Security' })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('gives a customer the customer shell on /settings/password', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/settings/password');

    expect(screen.queryByText('Staff console')).not.toBeInTheDocument();
    expect(sidebar().getByRole('link', { name: 'Security' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(sidebar().getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('shows the brand only while restoring, then Sign in and Register once signed out', async () => {
    const pending = deferred<Response>();
    stubs({ 'POST /api/v1/auth/refresh': () => pending.promise });
    renderRoute('/login');

    const banner = within(screen.getByRole('banner'));
    expect(banner.getByRole('link', { name: 'Digital Wallet' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Register' })).not.toBeInTheDocument();

    pending.resolve(errorResponse(401, 'UNAUTHORIZED'));
    await screen.findByRole('navigation', { name: 'Main' });
    expect(sidebar().getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register');
    expect(sidebar().getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it.each([
    ['restoring', 'restoring'],
    ['signed out', 'out'],
    ['customer', CUSTOMER],
    ['administrator', ADMIN],
    ['compliance officer', COMPLIANCE],
  ])('has the skip link and the demo badge when %s', async (_name, session) => {
    const pending = deferred<Response>();
    if (session === 'restoring') {
      stubs({ 'POST /api/v1/auth/refresh': () => pending.promise });
    } else {
      stubs();
      if (session !== 'out') setSession(session, 900);
    }
    renderRoute('/');

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByText('Demo — simulated money')).toBeInTheDocument();
    // Settle the restore: the refresh is shared by every caller in the tab (auth/refresh.ts), so
    // a request left pending here would hold up the next test's session restore.
    pending.resolve(errorResponse(401, 'UNAUTHORIZED'));
    if (session === 'restoring') {
      expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    }
  });
});

describe('active item', () => {
  it('marks Deposit current on /deposit and no other item', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/deposit');

    expect(sidebar().getByRole('link', { name: 'Deposit' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(sidebar().getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
    expect(sidebar().getByRole('link', { name: 'Transfer' })).not.toHaveAttribute('aria-current');
    await screen.findByRole('heading', { level: 1 });
  });

  it.each(['/transactions', '/transfers', `/transfers/${TRANSFER_ID}`])(
    'marks Transactions, not Transfer, current on %s (B7-Q1)',
    async (path) => {
      setSession(CUSTOMER, 900);
      stubs();
      renderRoute(path);

      expect(sidebar().getByRole('link', { name: 'Transactions' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(sidebar().getByRole('link', { name: 'Transfer' })).not.toHaveAttribute('aria-current');
      expect(sidebar().getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
      await screen.findByRole('heading', { level: 1 });
    },
  );
});

describe('mobile drawer', () => {
  function openMenuButton() {
    return screen.getByRole('button', { name: 'Open menu' });
  }

  it('opens with focus inside, and Escape closes it with focus back on the menu button', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).not.toBeInTheDocument();

    await user.click(openMenuButton());

    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    const mobile = within(dialog).getByRole('navigation', { name: 'Mobile' });
    expect(within(mobile).getAllByRole('link')).toHaveLength(9);
    expect(dialog.contains(document.activeElement)).toBe(true);
    // The sidebar stays the only "Main" navigation.
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);

    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(openMenuButton()).toHaveFocus();
  });

  it('closes on the Close button with focus back on the menu button', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');

    await user.click(openMenuButton());
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(openMenuButton()).toHaveFocus();
  });

  it('navigates and closes when an item is chosen', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');

    await user.click(openMenuButton());
    await user.click(
      within(screen.getByRole('navigation', { name: 'Mobile' })).getByRole('link', {
        name: 'Deposit',
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/deposit'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The drawer hands focus back to its button, then RouteFocus moves it to the new page.
    expect(await screen.findByRole('heading', { level: 1 })).toHaveFocus();
    expect(sidebar().getByRole('link', { name: 'Deposit' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('is offered to staff with the staff items', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    stubs();
    renderRoute('/');
    // Staff on / are sent to the Dashboard; a location change closes the drawer, so wait for it.
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });

    await user.click(openMenuButton());

    const mobile = within(screen.getByRole('navigation', { name: 'Mobile' }));
    expect(linkNames(mobile)).toEqual([
      'Dashboard',
      'KYC reviews',
      'Transfer reviews',
      'Investigations',
      'Audit log',
      'Account settings',
    ]);
  });
});

describe('profile menu', () => {
  it.each([
    ['Customer', CUSTOMER, 'Security'],
    ['Administrator', ADMIN, 'Account settings'],
    ['Compliance officer', COMPLIANCE, 'Account settings'],
  ])('shows the %s label with its password link and Sign out', async (label, token, link) => {
    const user = userEvent.setup({ delay: null });
    setSession(token, 900);
    stubs();
    renderRoute('/');
    // The first page (staff are sent from / to the Dashboard): a location change closes the menu.
    await screen.findByRole('heading', { level: 1 });
    const button = screen.getByRole('button', { name: label });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();

    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button.getAttribute('aria-controls')).toBeTruthy();
    expect(panelOf(button).getByRole('link', { name: link })).toHaveAttribute(
      'href',
      '/settings/password',
    );
    expect(panelOf(button).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the button', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');
    const button = screen.getByRole('button', { name: 'Customer' });
    await user.click(button);
    panelOf(button).getByRole('button', { name: 'Sign out' }).focus();

    await user.keyboard('{Escape}');

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('closes on a click outside', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/');
    const button = screen.getByRole('button', { name: 'Customer' });
    await user.click(button);

    await user.click(screen.getByRole('main'));

    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when a navigation happens', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');
    const button = screen.getByRole('button', { name: 'Customer' });
    await user.click(button);

    await act(async () => {
      await router.navigate('/deposit');
    });

    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('takes a customer to the password page from the menu', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');
    const button = screen.getByRole('button', { name: 'Customer' });
    await user.click(button);

    await user.click(panelOf(button).getByRole('link', { name: 'Security' }));

    expect(router.state.location.pathname).toBe('/settings/password');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('review fixes (B2)', () => {
  it('keeps the profile menu closed after Back to the page it was opened on', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');
    const button = screen.getByRole('button', { name: 'Customer' });
    await user.click(button);
    await user.click(panelOf(button).getByRole('link', { name: 'Security' }));
    expect(router.state.location.pathname).toBe('/settings/password');

    await act(async () => {
      await router.navigate(-1);
    });

    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('button', { name: 'Customer' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('closes the drawer on a navigation that did not come from its items', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    stubs();
    const router = renderRoute('/');
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate('/deposit');
    });

    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  it('still offers Sign out to a signed-in user with no role the UI knows', async () => {
    setSession(makeJwt({ sub: 'odd-1', roles: [], sid: 's7' }), 900);
    stubs();
    renderRoute('/');

    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('does not remount the page when the frame changes after the session is restored', async () => {
    const http = stubs({ 'POST /api/v1/auth/refresh': () => tokenResponse(CUSTOMER) });
    renderRoute('/');

    expect(await screen.findByRole('button', { name: 'Customer' })).toBeInTheDocument();
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
    // One health check: the home page kept its place in the tree from restoring to signed in.
    expect(http.callsTo('GET', '/actuator/health')).toHaveLength(1);
  });
});
