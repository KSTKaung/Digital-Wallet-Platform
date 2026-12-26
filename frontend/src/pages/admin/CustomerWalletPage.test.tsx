import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { deferred, errorResponse, jsonResponse, stubFetch } from '../../test/http';
import { ADMIN, COMPLIANCE, CUSTOMER_ID } from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import { CUSTOMER_GONE_MESSAGE, resultMessage } from './customerWalletText';

const PAGE = '/admin/customers';
const SEARCH = 'POST /api/v1/admin/customers/search';
const BASE = `/api/v1/admin/customers/${CUSTOMER_ID}`;
const SUMMARY_ROUTE = `GET ${BASE}/wallet`;
const FREEZE = `POST ${BASE}/freeze`;
const UNFREEZE = `POST ${BASE}/unfreeze`;
const REASON = 'Suspected account takeover';
const EMAIL = 'somchai@example.com';
const health = () => jsonResponse(200, { status: 'UP' });

function summary(wallet: 'ACTIVE' | 'FROZEN' | 'CLOSED' | null, over: object = {}) {
  return {
    customerId: CUSTOMER_ID,
    maskedEmail: 's***@example.com',
    maskedLegalName: 'Somchai J.',
    accountStatus: 'ACTIVE',
    kycStatus: 'APPROVED',
    wallet:
      wallet === null
        ? null
        : {
            maskedWalletNumber: '*******0123',
            status: wallet,
            tier: 'BASIC',
            createdAt: '2026-11-21T03:00:00Z',
          },
    ...over,
  };
}

type Routes = Parameters<typeof stubFetch>[0];

function setup(routes: Routes = {}) {
  setSession(ADMIN, 900);
  const user = userEvent.setup({ delay: null });
  const http = stubFetch({ 'GET /actuator/health': health, ...routes });
  const router = renderRoute(PAGE);
  return { user, http, router };
}

function adminCalls(http: ReturnType<typeof stubFetch>) {
  return http.calls.filter((call) => call.path.startsWith('/api/v1/admin'));
}

async function searchByEmail(user: ReturnType<typeof userEvent.setup>, email = EMAIL) {
  await user.type(screen.getByLabelText('Customer email'), email);
  await user.click(screen.getByRole('button', { name: 'Search' }));
}

function dialog(name: string) {
  return within(screen.getByRole('dialog', { name }));
}

describe('/admin/customers', () => {
  it('shows the search form with a labelled choice and input, and calls no API', () => {
    const { http } = setup();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Wallet management' }),
    ).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Search by' });
    expect(within(group).getByRole('radio', { name: 'Email' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Wallet number' })).not.toBeChecked();
    const input = screen.getByLabelText('Customer email');
    expect(input).toBeRequired();
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveAccessibleDescription(/Surrounding spaces are ignored/);
    expect(screen.queryByLabelText('Customer ID')).not.toBeInTheDocument();
    expect(adminCalls(http)).toHaveLength(0);
  });

  it('switches to wallet number: new label and hint, and the typed term is cleared', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Customer email'), 'abc');

    await user.click(screen.getByRole('radio', { name: 'Wallet number' }));

    const input = screen.getByLabelText('Customer wallet number');
    expect(input).toHaveValue('');
    expect(input).toHaveAccessibleDescription('Exactly 11 digits, without spaces or dashes.');
    expect(screen.queryByLabelText('Customer email')).not.toBeInTheDocument();
  });

  it.each([
    ['empty email', 'email', '', 'Enter the customer email.'],
    [
      'a malformed email',
      'email',
      'not-an-email',
      'Enter a valid email, such as name@example.com.',
    ],
    [
      'an email @Email refuses although it has an @ (B11-Q6)',
      'email',
      'somchai..p@example.com',
      'Enter a valid email, such as name@example.com.',
    ],
    [
      'an email over 254',
      'email',
      `${'a'.repeat(250)}@b.co`,
      'Email must have at most 254 characters.',
    ],
    ['empty wallet number', 'walletNumber', '', 'Enter the wallet number.'],
    [
      'a short wallet number',
      'walletNumber',
      '1234567890',
      'Wallet number must be exactly 11 digits.',
    ],
    [
      'a wallet number with a space',
      'walletNumber',
      '1234 5678901',
      'Wallet number must be exactly 11 digits.',
    ],
  ])('refuses %s on the field, focuses it, and sends nothing', async (_n, mode, value, message) => {
    const { user, http } = setup();
    if (mode === 'walletNumber') {
      await user.click(screen.getByRole('radio', { name: 'Wallet number' }));
    }
    const input = screen.getByLabelText(
      mode === 'email' ? 'Customer email' : 'Customer wallet number',
    );
    if (value) {
      fireEvent.change(input, { target: { value } });
    }

    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(expect.stringContaining(message) as string);
    expect(input).toHaveFocus();
    expect(adminCalls(http)).toHaveLength(0);
  });

  it('searches by email: one-field body, trimmed, term not in the URL, storage or history', async () => {
    const { user, http, router } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });

    await user.type(screen.getByLabelText('Customer email'), `  ${EMAIL}  `);
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: 'Somchai J.' })).toHaveFocus();
    const [call, ...more] = adminCalls(http);
    expect(more).toHaveLength(0);
    expect(call!.search).toBe('');
    expect(JSON.parse(call!.body!)).toEqual({ email: EMAIL });
    expect(call!.headers.has('Idempotency-Key')).toBe(false);
    expect(router.state.location.pathname).toBe(PAGE);
    expect(router.state.location.search).toBe('');
    expect(router.state.location.hash).toBe('');
    expect(window.location.href).not.toContain(EMAIL);
    expect(window.location.href).not.toContain(CUSTOMER_ID);
    expect(JSON.stringify({ ...localStorage })).not.toContain(EMAIL);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(CUSTOMER_ID);
  });

  it('searches by wallet number with a one-field body', async () => {
    const { user, http } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });

    await user.click(screen.getByRole('radio', { name: 'Wallet number' }));
    await user.type(screen.getByLabelText('Customer wallet number'), '12345678901');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    await screen.findByRole('heading', { name: 'Somchai J.' });
    expect(JSON.parse(adminCalls(http)[0]!.body!)).toEqual({ walletNumber: '12345678901' });
  });

  it('sends one request on a double click', async () => {
    const answer = deferred<Response>();
    const { user, http } = setup({ [SEARCH]: () => answer.promise });
    await user.type(screen.getByLabelText('Customer email'), EMAIL);

    await user.dblClick(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByRole('button', { name: 'Searching…' })).toBeDisabled();
    answer.resolve(jsonResponse(200, summary('ACTIVE')));

    await screen.findByRole('heading', { name: 'Somchai J.' });
    expect(adminCalls(http)).toHaveLength(1);
  });

  it('renders the summary of an active wallet with the freeze action only', async () => {
    const { user } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user);

    const card = within(await screen.findByRole('region', { name: 'Customer' }));
    expect(card.getByText('s***@example.com')).toBeInTheDocument();
    expect(card.getByText('Approved')).toBeInTheDocument();
    expect(card.getByText('*******0123')).toBeInTheDocument();
    expect(card.getByText('Basic')).toBeInTheDocument();
    expect(card.getByText(/21 Nov 2026|2026/)).toBeInTheDocument();
    expect(card.getAllByText('Active')).toHaveLength(2);
    expect(card.getByRole('button', { name: 'Freeze wallet' })).toBeInTheDocument();
    expect(card.queryByRole('button', { name: 'Unfreeze wallet' })).not.toBeInTheDocument();
    expect(card.getByLabelText('Reason')).toBeRequired();
  });

  it('renders "Name not on file", "Not started" and "No wallet" with no action', async () => {
    const { user } = setup({
      [SEARCH]: () =>
        jsonResponse(200, summary(null, { maskedLegalName: null, kycStatus: 'NONE' })),
    });
    await searchByEmail(user);

    const card = within(await screen.findByRole('region', { name: 'Customer' }));
    // h2 "Customer", the name h3, the wallet h4 (UI-B14, F22).
    expect(card.getByRole('heading', { level: 2, name: 'Customer' })).toBeInTheDocument();
    expect(card.getByRole('heading', { level: 3, name: 'Name not on file' })).toBeInTheDocument();
    expect(card.getByRole('heading', { level: 4, name: 'Wallet' })).toBeInTheDocument();
    expect(card.getByText('Not started')).toBeInTheDocument();
    expect(card.getByText('No wallet')).toBeInTheDocument();
    // Only the Refresh of the details (U17), no status action.
    expect(card.getAllByRole('button').map((button) => button.textContent)).toEqual(['Refresh']);
    expect(card.queryByLabelText('Reason')).not.toBeInTheDocument();
  });

  it('offers only unfreeze for a frozen wallet', async () => {
    const { user } = setup({ [SEARCH]: () => jsonResponse(200, summary('FROZEN')) });
    await searchByEmail(user);

    const card = within(await screen.findByRole('region', { name: 'Customer' }));
    expect(card.getByText('Frozen')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Unfreeze wallet' })).toBeInTheDocument();
    expect(card.queryByRole('button', { name: 'Freeze wallet' })).not.toBeInTheDocument();
  });

  it('offers no action for a closed wallet', async () => {
    const { user } = setup({ [SEARCH]: () => jsonResponse(200, summary('CLOSED')) });
    await searchByEmail(user);

    const card = within(await screen.findByRole('region', { name: 'Customer' }));
    expect(card.getByText('Closed')).toBeInTheDocument();
    // Only the Refresh of the details (U17), no status action.
    expect(card.getAllByRole('button').map((button) => button.textContent)).toEqual(['Refresh']);
    expect(card.queryByLabelText('Reason')).not.toBeInTheDocument();
  });

  it('shows a neutral "No customer found." on 404 and drops the previous customer', async () => {
    const { user } = setup({
      [SEARCH]: [
        () => jsonResponse(200, summary('ACTIVE')),
        () => errorResponse(404, 'NOT_FOUND', 'Resource not found'),
      ],
    });
    await searchByEmail(user);
    await screen.findByRole('region', { name: 'Customer' });

    await user.click(screen.getByRole('button', { name: 'Search' }));

    const notice = await screen.findByText('No customer found.');
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Customer' })).not.toBeInTheDocument();
  });

  it('puts a server 400 naming email on the field', async () => {
    const { user } = setup({
      [SEARCH]: () => errorResponse(400, 'VALIDATION_ERROR', 'email: must be a well-formed email'),
    });
    await searchByEmail(user);

    const input = screen.getByLabelText('Customer email');
    await screen.findByText(/Email must be a well-formed email/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
  });

  describe('on a 429 with Retry-After', () => {
    const limited = (seconds?: string) => () =>
      jsonResponse(
        429,
        { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'srv-1' },
        seconds === undefined ? {} : { 'Retry-After': seconds },
      );

    async function limitedSetup(seconds: string | undefined) {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      setSession(ADMIN, 900);
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const http = stubFetch({
        'GET /actuator/health': health,
        [SEARCH]: [limited(seconds), () => jsonResponse(200, summary('ACTIVE'))],
      });
      const view = renderRoute(PAGE);
      await searchByEmail(user);
      return { user, http, view };
    }

    const tick = (ms: number) =>
      act(async () => {
        vi.advanceTimersByTime(ms);
      });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('counts down live, disables Search, then says it can search again and re-enables it', async () => {
      const { user, http } = await limitedSetup('3');

      expect(
        await screen.findByText('Too many searches. Try again in 3 seconds.'),
      ).toBeInTheDocument();
      const search = screen.getByRole('button', { name: 'Search' });
      expect(search).toBeDisabled();
      // Enter in the field sends nothing, the field and the mode choice stay usable.
      await user.type(screen.getByLabelText('Customer email'), '{Enter}');
      expect(http.callsTo('POST', '/api/v1/admin/customers/search')).toHaveLength(1);
      expect(screen.getByLabelText('Customer email')).toBeEnabled();
      expect(screen.getByRole('radio', { name: 'Wallet number' })).toBeEnabled();

      await tick(1000);
      expect(screen.getByText('Too many searches. Try again in 2 seconds.')).toBeInTheDocument();
      await tick(1000);
      expect(screen.getByText('Too many searches. Try again in 1 second.')).toBeInTheDocument();
      expect(search).toBeDisabled();
      await tick(1000);
      expect(screen.getByText('You can search again now.')).toBeInTheDocument();
      expect(screen.queryByText(/Too many searches\. Try again/)).not.toBeInTheDocument();
      expect(search).toBeEnabled();

      await user.click(search);
      expect(await screen.findByRole('heading', { name: 'Somchai J.' })).toBeInTheDocument();
      expect(screen.queryByText('You can search again now.')).not.toBeInTheDocument();
    });

    it('catches up from the end time when a tick is late', async () => {
      await limitedSetup('10');
      await screen.findByText('Too many searches. Try again in 10 seconds.');

      await tick(7500);
      expect(screen.getByText('Too many searches. Try again in 3 seconds.')).toBeInTheDocument();
    });

    it('changes the live region only at the start and at the end', async () => {
      await limitedSetup('3');
      await screen.findByText('Too many searches. Try again in 3 seconds.');
      const live = screen
        .getAllByRole('status')
        .find((el) => el.textContent?.includes('Too many searches'))!;
      const announced = () => live.querySelector('p:not([aria-hidden="true"])')?.textContent;
      const first = announced();
      expect(first).toBe('Too many searches. You can search again in 3 seconds.');
      expect(live.querySelector('[aria-hidden="true"]')).not.toBeNull();

      await tick(1000);
      await tick(1000);
      expect(announced()).toBe(first);
      await tick(1000);
      expect(announced()).toBe('You can search again now.');
    });

    it('keeps "Try again later." with no countdown and Search enabled when Retry-After is missing', async () => {
      await limitedSetup(undefined);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Too many searches. Try again later.',
      );
      expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
    });

    it('stops the timer on unmount without a warning', async () => {
      const { view } = await limitedSetup('5');
      await screen.findByText('Too many searches. Try again in 5 seconds.');
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      cleanup();
      expect(vi.getTimerCount()).toBe(0);
      await act(async () => {
        vi.advanceTimersByTime(6000);
      });
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
      expect(view.state.location.pathname).toBe(PAGE);
    });
  });

  it('shows the standard notice for another failure', async () => {
    const { user } = setup({ [SEARCH]: () => errorResponse(500, 'SYSTEM_ERROR') });
    await searchByEmail(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
  });

  it('refuses a freeze without a valid reason, on the field, without a dialog or request', async () => {
    const { user, http } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user);
    const button = await screen.findByRole('button', { name: 'Freeze wallet' });

    await user.click(button);
    const reason = screen.getByLabelText('Reason');
    expect(reason).toHaveAccessibleDescription(
      expect.stringContaining('Enter a reason.') as string,
    );
    expect(reason).toHaveFocus();

    fireEvent.change(reason, { target: { value: '?!.' } });
    await user.click(button);
    expect(screen.getByText('Reason must contain a letter or a digit.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(http.calls.filter((c) => c.path.endsWith('/freeze'))).toHaveLength(0);
  });

  it('asks before leaving a typed reason (UI-B11 B11-Q4)', async () => {
    const { user, router } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), 'Customer request');

    await act(() => router.navigate('/admin'));
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe(PAGE);
    expect(screen.getByLabelText('Reason')).toHaveValue('Customer request');
  });

  it('takes the reason on one line with a counter; Enter opens the confirmation (B11-Q2, Q3)', async () => {
    const { user, http } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user);
    const reason = await screen.findByLabelText('Reason');
    expect(reason).toHaveAccessibleDescription(/ 0 of 500 characters$/);

    await user.click(reason);
    await user.paste('Customer\nrequest');
    expect(reason).toHaveValue('Customer request');
    expect(reason).toHaveAccessibleDescription(/ 16 of 500 characters$/);

    await user.keyboard('{Enter}');
    expect(dialog('Freeze this wallet?').getByText('Customer request')).toBeInTheDocument();
    expect(http.calls.filter((c) => c.path.endsWith('/freeze'))).toHaveLength(0);
  });

  it.each([
    [
      'freeze',
      'ACTIVE',
      FREEZE,
      'Freeze wallet',
      'Freeze this wallet?',
      'Yes, freeze the wallet',
      'FROZEN',
      'Freezing…',
    ],
    [
      'unfreeze',
      'FROZEN',
      UNFREEZE,
      'Unfreeze wallet',
      'Unfreeze this wallet?',
      'Yes, unfreeze the wallet',
      'ACTIVE',
      'Unfreezing…',
    ],
  ] as const)(
    '%s: confirms, sends once on a double click, re-reads the summary and states the status',
    async (action, before, route, button, title, confirmLabel, after, busyLabel) => {
      const answer = deferred<Response>();
      const { user, http, router } = setup({
        [SEARCH]: () => jsonResponse(200, summary(before)),
        [route]: () => answer.promise,
        [SUMMARY_ROUTE]: () => jsonResponse(200, summary(after)),
      });
      await searchByEmail(user);
      await user.type(await screen.findByLabelText('Reason'), REASON);
      await user.click(screen.getByRole('button', { name: button }));

      const confirm = dialog(title);
      expect(confirm.getByText(REASON)).toBeInTheDocument();
      expect(confirm.getByText('*******0123')).toBeInTheDocument();
      // The masked customer it acts on (spec 06 R21, B12-Q4).
      expect(confirm.getByText('Customer (masked)').nextElementSibling).toHaveTextContent(
        'Somchai J.',
      );
      expect(confirm.getByText('Email (masked)').nextElementSibling).toHaveTextContent(
        's***@example.com',
      );
      expect(confirm.getByText(/the email does not include your reason/)).toBeInTheDocument();
      await user.dblClick(confirm.getByRole('button', { name: confirmLabel }));
      const busy = confirm.getByRole('button', { name: busyLabel });
      expect(busy).toBeDisabled();
      expect(confirm.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      answer.resolve(jsonResponse(200, { status: after }));

      const notice = await screen.findByText(resultMessage(action, after));
      expect(notice.closest('[role="status"]')).toHaveFocus();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const posts = http.callsTo('POST', `${BASE}/${action}`);
      expect(posts).toHaveLength(1);
      expect(JSON.parse(posts[0]!.body!)).toEqual({ reason: REASON });
      expect(posts[0]!.headers.has('Idempotency-Key')).toBe(false);
      expect(http.callsTo('GET', `${BASE}/wallet`)).toHaveLength(1);
      // The summary is the re-read one: the opposite action is now offered, and the reason is cleared.
      const next = action === 'freeze' ? 'Unfreeze wallet' : 'Freeze wallet';
      expect(await screen.findByRole('button', { name: next })).toBeInTheDocument();
      expect(screen.getByLabelText('Reason')).toHaveValue('');
      expect(router.state.location.pathname).toBe(PAGE);
      expect(router.state.location.search).toBe('');
      expect(window.location.href).not.toContain(CUSTOMER_ID);
    },
  );

  it('Cancel and Escape close the dialog without a request and keep the reason', async () => {
    const { user, http } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    const button = screen.getByRole('button', { name: 'Freeze wallet' });

    await user.click(button);
    await user.click(dialog('Freeze this wallet?').getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(screen.getByLabelText('Reason')).toHaveValue(REASON);

    await user.click(button);
    // jsdom does not turn Escape into the dialog's cancel event (see Dialog.test.tsx).
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      http.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/freeze')),
    ).toHaveLength(0);
  });

  it('keeps the dialog open with the error on a failure, and a retry can succeed', async () => {
    const { user, http } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, { status: 'FROZEN' }),
      ],
      [SUMMARY_ROUTE]: () => jsonResponse(200, summary('FROZEN')),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));

    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );
    expect(await dialog('Freeze this wallet?').findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );

    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );
    expect(await screen.findByText(resultMessage('freeze', 'FROZEN'))).toBeInTheDocument();
    expect(http.callsTo('POST', `${BASE}/freeze`)).toHaveLength(2);
  });

  describe('on a 429 from freeze (spec 06 R7)', () => {
    const limited = (headers: Record<string, string>) => () =>
      jsonResponse(
        429,
        { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'srv-1' },
        headers,
      );

    afterEach(() => {
      vi.useRealTimers();
    });

    async function freezeLimited(headers: Record<string, string>) {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      setSession(ADMIN, 900);
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const http = stubFetch({
        'GET /actuator/health': health,
        [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
        [FREEZE]: [limited(headers), () => jsonResponse(200, { status: 'FROZEN' })],
        [SUMMARY_ROUTE]: () => jsonResponse(200, summary('FROZEN')),
      });
      renderRoute(PAGE);
      await searchByEmail(user);
      await user.type(await screen.findByLabelText('Reason'), REASON);
      await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
      await user.click(
        dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
      );
      await dialog('Freeze this wallet?').findByRole('alert');
      return { user, http };
    }

    it('shows "Wait N s" on the disabled confirm button until Retry-After has passed', async () => {
      const { user, http } = await freezeLimited({ 'Retry-After': '2' });

      const waiting = dialog('Freeze this wallet?').getByRole('button', { name: 'Wait 2 s' });
      expect(waiting).toBeDisabled();
      expect(dialog('Freeze this wallet?').getByRole('button', { name: 'Cancel' })).toBeEnabled();
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(waiting).toHaveTextContent('Wait 1 s');
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(waiting).toHaveTextContent('Yes, freeze the wallet');
      expect(waiting).toBeEnabled();

      await user.click(waiting);
      expect(await screen.findByText(resultMessage('freeze', 'FROZEN'))).toBeInTheDocument();
      expect(http.callsTo('POST', `${BASE}/freeze`)).toHaveLength(2);
    });

    it('keeps the usual label and an enabled button without Retry-After', async () => {
      await freezeLimited({});

      expect(
        dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
      ).toBeEnabled();
    });
  });
  it('puts a server 400 naming reason on the field and closes the dialog', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () =>
        errorResponse(400, 'VALIDATION_ERROR', 'reason: must contain a letter or a digit'),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    const reason = await screen.findByLabelText('Reason');
    await screen.findByText('Reason must contain a letter or a digit.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    expect(reason).toHaveFocus();
    expect(reason).toHaveValue(REASON);
  });

  it('says the customer is no longer available when the re-read is a 404', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: () => errorResponse(404, 'NOT_FOUND'),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    expect(await screen.findByText('This customer is no longer available.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Customer' })).not.toBeInTheDocument();
  });

  it('after a failed re-read hides the actions, warns, and reloads on request', async () => {
    const { user, http } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, summary('FROZEN')),
      ],
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Freeze wallet' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload details' }));
    expect(await screen.findByRole('button', { name: 'Unfreeze wallet' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(http.callsTo('GET', `${BASE}/wallet`)).toHaveLength(2);
  });

  it('goes back to the search with one message when the action itself is a 404', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => errorResponse(404, 'NOT_FOUND'),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    expect(
      await screen.findByText('We could not find a wallet for this customer. Search again.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Customer' })).not.toBeInTheDocument();
  });

  it('clears the previous result and reason when a new search starts', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: () => jsonResponse(200, summary('FROZEN')),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );
    await screen.findByText(resultMessage('freeze', 'FROZEN'));

    await user.click(screen.getByRole('button', { name: 'Search' }));

    await screen.findByRole('button', { name: 'Freeze wallet' });
    expect(screen.queryByText(resultMessage('freeze', 'FROZEN'))).not.toBeInTheDocument();
    expect(screen.getByLabelText('Reason')).toHaveValue('');
  });

  it('disables search and the mode choice while the status is re-read, so an old answer cannot replace a newer customer', async () => {
    const reread = deferred<Response>();
    const { user, http } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: () => reread.promise,
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    await vi.waitFor(() => expect(http.callsTo('GET', `${BASE}/wallet`)).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Wallet number' })).toBeDisabled();
    await user.type(screen.getByLabelText('Customer email'), '{Enter}');
    expect(http.callsTo('POST', '/api/v1/admin/customers/search')).toHaveLength(1);

    reread.resolve(jsonResponse(200, summary('FROZEN')));
    expect(await screen.findByRole('button', { name: 'Unfreeze wallet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('disables search while "Reload details" is in flight', async () => {
    const reload = deferred<Response>();
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: [() => errorResponse(500, 'SYSTEM_ERROR'), () => reload.promise],
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Reload details' }));

    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    reload.resolve(jsonResponse(200, summary('FROZEN')));
    expect(await screen.findByRole('button', { name: 'Unfreeze wallet' })).toBeInTheDocument();
  });

  it('accepts an address without a dot in the domain, as registration does', async () => {
    const { user, http } = setup({ [SEARCH]: () => jsonResponse(200, summary('ACTIVE')) });
    await searchByEmail(user, 'user@localhost');

    await screen.findByRole('heading', { name: 'Somchai J.' });
    expect(JSON.parse(adminCalls(http)[0]!.body!)).toEqual({ email: 'user@localhost' });
  });

  it('is not reachable by a compliance officer, with no API call', () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({ 'GET /actuator/health': health });
    renderRoute(PAGE);

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Customer email')).not.toBeInTheDocument();
    expect(adminCalls(http)).toHaveLength(0);
  });
});

describe('Refresh of the customer details (U17)', () => {
  function card() {
    return within(screen.getByRole('region', { name: 'Customer' }));
  }

  it('reads the summary again and shows the new status, keeping the typed reason', async () => {
    const { user, http } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [SUMMARY_ROUTE]: () => jsonResponse(200, summary('FROZEN')),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);

    await user.click(card().getByRole('button', { name: 'Refresh' }));

    expect(await card().findByText('Frozen')).toBeInTheDocument();
    expect(http.callsTo('GET', `${BASE}/wallet`)).toHaveLength(1);
    expect(screen.getByLabelText('Reason')).toHaveValue(REASON);
    expect(card().getByRole('button', { name: 'Refresh' })).toHaveFocus();
  });

  it('sends one read for a double click, and is disabled while it runs', async () => {
    const answer = deferred<Response>();
    const { user, http } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [SUMMARY_ROUTE]: () => answer.promise,
    });
    await searchByEmail(user);
    await screen.findByLabelText('Reason');

    await user.dblClick(card().getByRole('button', { name: 'Refresh' }));
    expect(card().getByRole('button', { name: 'Refreshing…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Freeze wallet' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
    await act(async () => {
      answer.resolve(jsonResponse(200, summary('ACTIVE')));
      await answer.promise;
    });
    expect(await card().findByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(http.callsTo('GET', `${BASE}/wallet`)).toHaveLength(1);
  });

  it('keeps the summary and the actions with a line when the read fails', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [SUMMARY_ROUTE]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, summary('ACTIVE')),
      ],
    });
    await searchByEmail(user);
    await screen.findByLabelText('Reason');

    await user.click(card().getByRole('button', { name: 'Refresh' }));

    expect(
      await card().findByText(/The customer details could not be refreshed\./),
    ).toBeInTheDocument();
    expect(card().getByText('*******0123')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Freeze wallet' })).toBeEnabled();
    await user.click(card().getByRole('button', { name: 'Refresh' }));
    await waitFor(() =>
      expect(card().queryByText(/could not be refreshed/)).not.toBeInTheDocument(),
    );
  });

  it('goes back to the search with one message when the customer is gone', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [SUMMARY_ROUTE]: () => errorResponse(404, 'NOT_FOUND'),
    });
    await searchByEmail(user);
    await screen.findByLabelText('Reason');

    await user.click(card().getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(CUSTOMER_GONE_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Customer' })).not.toBeInTheDocument();
    // The Refresh button left with the card, so the focus goes to the search field.
    expect(screen.getByLabelText('Customer email')).toHaveFocus();
  });

  it('drops an earlier refresh failure once a freeze has re-read the summary', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [SUMMARY_ROUTE]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, summary('FROZEN')),
      ],
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(card().getByRole('button', { name: 'Refresh' }));
    await card().findByText(/could not be refreshed/);

    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );

    expect(await screen.findByText(resultMessage('freeze', 'FROZEN'))).toBeInTheDocument();
    expect(card().queryByText(/could not be refreshed/)).not.toBeInTheDocument();
  });

  it('removes an earlier result notice that the fresh summary may contradict', async () => {
    const { user } = setup({
      [SEARCH]: () => jsonResponse(200, summary('ACTIVE')),
      [FREEZE]: () => jsonResponse(200, { status: 'FROZEN' }),
      [SUMMARY_ROUTE]: [
        () => jsonResponse(200, summary('FROZEN')),
        () => jsonResponse(200, summary('ACTIVE')),
      ],
    });
    await searchByEmail(user);
    await user.type(await screen.findByLabelText('Reason'), REASON);
    await user.click(screen.getByRole('button', { name: 'Freeze wallet' }));
    await user.click(
      dialog('Freeze this wallet?').getByRole('button', { name: 'Yes, freeze the wallet' }),
    );
    await screen.findByText(resultMessage('freeze', 'FROZEN'));

    await user.click(card().getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByRole('button', { name: 'Freeze wallet' })).toBeInTheDocument();
    expect(screen.queryByText(resultMessage('freeze', 'FROZEN'))).not.toBeInTheDocument();
  });
});
