import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../api/client';
import { errorResponse, jsonResponse, makeJwt, stubFetch, tokenResponse } from '../test/http';
import { renderRoute } from '../test/render';
import {
  CLIENT_IDLE_SIGN_OUT_MS,
  getLastActivity,
  IDLE_WARNING_LEAD_MS,
  recordActivity,
  SERVER_IDLE_TIMEOUT_MS,
} from './activity';
import { formatTimeLeft, IDLE_WARNING_TITLE } from './idleText';
import { clearSession, setSession } from './tokenStore';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });
const START = new Date('2026-12-26T03:00:00Z');
const MINUTE = 60_000;
const WARN_AFTER = CLIENT_IDLE_SIGN_OUT_MS - IDLE_WARNING_LEAD_MS;
const IDLE_NOTICE = 'You were signed out after 30 minutes without activity.';

const advance = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });

function warning() {
  return screen.queryByRole('dialog', { name: IDLE_WARNING_TITLE });
}

function signedIn(token = CUSTOMER, routes: Parameters<typeof stubFetch>[0] = {}) {
  setSession(token, 900);
  const http = stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'GET /api/v1/wallet': () => errorResponse(500, 'SYSTEM_ERROR'),
    ...routes,
  });
  const router = renderRoute(token === ADMIN ? '/admin/audit-log' : '/');
  return { http, router };
}

describe('Idle-session timing (B13-Q4, Q5)', () => {
  it('signs out a minute before the server would, and warns five minutes before that', () => {
    expect(SERVER_IDLE_TIMEOUT_MS).toBe(30 * MINUTE);
    expect(CLIENT_IDLE_SIGN_OUT_MS).toBe(29 * MINUTE);
    expect(WARN_AFTER).toBe(24 * MINUTE);
  });

  it('formats the time left in minutes and seconds, rounded up', () => {
    expect(formatTimeLeft(5 * MINUTE)).toBe('5:00');
    expect(formatTimeLeft(299_001)).toBe('5:00');
    expect(formatTimeLeft(59_000)).toBe('0:59');
    expect(formatTimeLeft(-5)).toBe('0:00');
  });

  it('counts an authenticated request and a new token as activity, not a public request', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    stubFetch({
      'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
      'GET /api/v1/wallet': () => jsonResponse(200, {}),
    });
    await apiRequest('/actuator/health');
    expect(getLastActivity()).toBe(0);

    setSession(CUSTOMER, 900);
    expect(getLastActivity()).toBe(START.getTime());
    vi.setSystemTime(START.getTime() + MINUTE);
    await apiRequest('/api/v1/wallet');
    expect(getLastActivity()).toBe(START.getTime() + MINUTE);
    vi.useRealTimers();
  });

  it('keeps the latest time and ignores an older one', () => {
    recordActivity(2000);
    recordActivity(1000);
    expect(getLastActivity()).toBe(2000);
  });

  it('ignores a time far ahead of this clock, and forgets the time when the session ends (security review L3)', () => {
    recordActivity(Date.now() + 10 * MINUTE);
    expect(getLastActivity()).toBe(0);

    setSession(CUSTOMER, 900);
    expect(getLastActivity()).toBeGreaterThan(0);
    clearSession();
    expect(getLastActivity()).toBe(0);
  });

  it('does not count a request that failed or was refused with 401 (review 4)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    setSession(CUSTOMER, 900);
    vi.setSystemTime(START.getTime() + MINUTE);
    stubFetch({
      'GET /api/v1/wallet': () => Promise.reject(new TypeError('Failed to fetch')),
      'GET /api/v1/kyc/status': () => errorResponse(401, 'UNAUTHORIZED'),
      'POST /api/v1/auth/refresh': () => errorResponse(500, 'SYSTEM_ERROR'),
    });
    await expect(apiRequest('/api/v1/wallet')).rejects.toThrow();
    await expect(apiRequest('/api/v1/kyc/status')).rejects.toThrow();
    expect(getLastActivity()).toBe(START.getTime());
    vi.useRealTimers();
  });
});

describe('Idle-session warning (U12)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(START);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens 24 minutes after the last request, counts down and focuses Stay signed in', async () => {
    signedIn();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });

    await advance(WARN_AFTER - 1000);
    expect(warning()).not.toBeInTheDocument();
    await advance(1000);

    const dialog = within(screen.getByRole('dialog', { name: IDLE_WARNING_TITLE }));
    expect(dialog.getByText('5:00')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Stay signed in' })).toHaveFocus();
    expect(
      dialog.getByText(/signed out within 5 minutes because there has been no activity/),
    ).toHaveClass('sr-only');
    await advance(1000);
    expect(dialog.getByText('4:59')).toBeInTheDocument();
  });

  it('Stay signed in sends one refresh and closes the warning', async () => {
    const { http } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => tokenResponse(CUSTOMER),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);

    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Staying signed in…' }));

    await vi.waitFor(() => expect(warning()).not.toBeInTheDocument());
    expect(http.callsTo('POST', '/api/v1/auth/refresh')).toHaveLength(1);
    // A fresh 24 minutes from the refresh.
    await advance(WARN_AFTER - 1000);
    expect(warning()).not.toBeInTheDocument();
  });

  it('Escape does the same as Stay signed in', async () => {
    const { http } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => tokenResponse(CUSTOMER),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);

    // jsdom does not turn Escape into the dialog's cancel event (see Dialog.test.tsx).
    fireEvent(
      screen.getByRole('dialog', { name: IDLE_WARNING_TITLE }),
      new Event('cancel', { cancelable: true }),
    );

    await vi.waitFor(() => expect(warning()).not.toBeInTheDocument());
    expect(http.callsTo('POST', '/api/v1/auth/refresh')).toHaveLength(1);
  });

  it('closes when another request counts as activity', async () => {
    signedIn();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);
    expect(warning()).toBeInTheDocument();

    await act(async () => {
      recordActivity();
    });
    expect(warning()).not.toBeInTheDocument();
  });

  it('closes on activity in another tab', async () => {
    signedIn();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);
    expect(warning()).toBeInTheDocument();

    const otherTab = new BroadcastChannel('wallet-session-activity');
    otherTab.postMessage({ at: Date.now() });
    otherTab.close();

    await vi.waitFor(() => expect(warning()).not.toBeInTheDocument());
  });

  it('signs out at 29 minutes and says why on /login', async () => {
    const { http, router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);
    await advance(IDLE_WARNING_LEAD_MS);

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText(IDLE_NOTICE)).toBeInTheDocument();
    expect(warning()).not.toBeInTheDocument();
    // The access token had expired, so logout asked for a refresh, which found the session gone.
    expect(http.callsTo('POST', '/api/v1/auth/refresh').length).toBeGreaterThan(0);
  });

  it('ends the session when Stay signed in is answered for another user (security review M1)', async () => {
    const OTHER = makeJwt({ sub: 'cust-2', roles: ['CUSTOMER'], sid: 's9' });
    const { http, router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => tokenResponse(OTHER),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);
    const before = http.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(
      await screen.findByText('Your session has ended. Please sign in again.'),
    ).toBeInTheDocument();
    // Nothing is sent as the other user, and their session is not signed out.
    expect(http.calls.slice(before).map((call) => call.path)).toEqual(['/api/v1/auth/refresh']);
  });

  it('never signs out another user whose cookie a stale tab finds (security review L2)', async () => {
    const OTHER = makeJwt({ sub: 'cust-2', roles: ['CUSTOMER'], sid: 's9' });
    const { http, router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => tokenResponse(OTHER),
      'POST /api/v1/auth/logout': () => new Response(null, { status: 204 }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);
    await advance(IDLE_WARNING_LEAD_MS);

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(
      await screen.findByText(
        'Sign-out could not be confirmed, so you may still be signed in on this browser.',
      ),
    ).toBeInTheDocument();
    expect(http.callsTo('POST', '/api/v1/auth/logout')).toHaveLength(0);
  });

  it("the sign-out at 29 minutes restarts no other tab's clock (review 1)", async () => {
    const { http, router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => tokenResponse(CUSTOMER),
      'POST /api/v1/auth/logout': () => new Response(null, { status: 204 }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    const otherTab = new BroadcastChannel('wallet-session-activity');
    const heard: unknown[] = [];
    otherTab.addEventListener('message', (event) => heard.push(event.data));

    await advance(WARN_AFTER);
    await advance(IDLE_WARNING_LEAD_MS);

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText(IDLE_NOTICE)).toBeInTheDocument();
    expect(http.callsTo('POST', '/api/v1/auth/refresh')).toHaveLength(1);
    expect(http.callsTo('POST', '/api/v1/auth/logout')).toHaveLength(1);
    // Let any message be delivered before checking that none was sent.
    await new Promise((resolve) => setTimeout(resolve, 20));
    otherTab.close();
    expect(heard).toEqual([]);
  });

  it('a refused Stay signed in goes to /login with "session ended" (review 3)', async () => {
    const { router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await advance(WARN_AFTER);

    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(
      await screen.findByText('Your session has ended. Please sign in again.'),
    ).toBeInTheDocument();
  });

  it('tells a screen reader the time actually left when the warning opens late (review 6)', async () => {
    signedIn(CUSTOMER, { 'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED') });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });

    vi.setSystemTime(START.getTime() + 27 * MINUTE + 30_000);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    const dialog = within(screen.getByRole('dialog', { name: IDLE_WARNING_TITLE }));
    expect(dialog.getByText(/signed out within 2 minutes because/)).toHaveClass('sr-only');
  });

  it('signs out at once when a hidden tab becomes visible after the deadline', async () => {
    const { router } = signedIn(CUSTOMER, {
      'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });

    // A throttled tab: the clock moves on while no timer has run.
    vi.setSystemTime(START.getTime() + CLIENT_IDLE_SIGN_OUT_MS + MINUTE);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByText(IDLE_NOTICE)).toBeInTheDocument();
  });

  it('warns staff too', async () => {
    signedIn(ADMIN, {
      'GET /api/v1/admin/audit-logs': () =>
        jsonResponse(200, {
          items: [],
          page: { page: 0, size: 20, totalElements: 0, totalPages: 0 },
        }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit log' });
    await advance(WARN_AFTER);

    expect(warning()).toBeInTheDocument();
  });

  it('shows nothing when signed out', async () => {
    stubFetch({ 'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }) });
    renderRoute('/');
    await screen.findByRole('heading', { level: 1, name: 'Home' });
    await advance(CLIENT_IDLE_SIGN_OUT_MS);

    expect(warning()).not.toBeInTheDocument();
  });
});
