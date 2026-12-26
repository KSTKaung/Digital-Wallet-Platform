import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { NETWORK_ERROR_MESSAGE } from '../../api/errorMessages';
import { setSession } from '../../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../../components/KycRequiredNotice';
import { AMOUNT_MESSAGES } from '../../format/money';
import { deferred, errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import { ACTIVE_WALLET, FROZEN_WALLET, LIMITS } from '../../test/walletFixtures';
import { FROZEN_HINT, MOVEMENT_UNKNOWN_OUTCOME_MESSAGE } from './MoneyMovementPage';
import { FROZEN_EXPLANATION, NOTE_MESSAGES } from './walletText';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DEPOSITS = '/api/v1/wallet/deposits';
const WITHDRAWALS = '/api/v1/wallet/withdrawals';

const DEPOSIT_RESULT = {
  id: 'a7d1c0de-0000-4000-8000-000000000001',
  walletNumber: '12345678903',
  amount: 150.5,
  status: 'COMPLETED',
  reference: 'DEP-20261120-000001',
  ledgerStatus: 'POSTED',
};
const WITHDRAWAL_RESULT = { ...DEPOSIT_RESULT, amount: 200, reference: 'WDR-20261120-000001' };

type Handler = Parameters<typeof stubFetch>[0][string];
type User = ReturnType<typeof userEvent.setup>;

function stubs(routes: Record<string, Handler | Handler[]> = {}) {
  return stubFetch({
    'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
    'GET /api/v1/wallet/limits': () => jsonResponse(200, LIMITS),
    [`POST ${DEPOSITS}`]: () => jsonResponse(201, DEPOSIT_RESULT),
    [`POST ${WITHDRAWALS}`]: () => jsonResponse(201, WITHDRAWAL_RESULT),
    ...routes,
  });
}

async function open(
  path: '/deposit' | '/withdraw',
  routes: Record<string, Handler | Handler[]> = {},
) {
  setSession(CUSTOMER, 900);
  const http = stubs(routes);
  const router = renderRoute(path);
  await screen.findByRole('region', { name: 'Your wallet' });
  return { http, router };
}

async function review(user: User, amount: string, note?: string) {
  const field = screen.getByLabelText('Amount (THB)');
  await user.clear(field);
  await user.type(field, amount);
  if (note !== undefined) {
    await user.type(screen.getByLabelText('Note (optional)'), note);
  }
  await user.click(screen.getByRole('button', { name: 'Review' }));
}

function keysOf(http: ReturnType<typeof stubs>, path: string) {
  return http.callsTo('POST', path).map((call) => call.headers.get('Idempotency-Key'));
}

describe('Deposit page', () => {
  it('shows the balance and the deposit limits as information, with the simulated-money note', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/deposit');

    expect(screen.getByRole('heading', { level: 1, name: 'Deposit' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your wallet…');
    const wallet = within(await screen.findByRole('region', { name: 'Your wallet' }));
    expect(wallet.getByText('1,500.50 THB')).toBeInTheDocument();
    expect(wallet.getByText('100.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('100,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('200,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('2,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('198,000.00 THB')).toBeInTheDocument();
    expect(wallet.queryByText(/held for review$/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Simulated money/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Amount (THB)')).toHaveAccessibleDescription(
      'Thai baht, digits only, with up to 2 decimal places, for example 150.50.',
    );
  });

  it('form → confirm → result: one exact request with a UUID key, showing ledgerStatus', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit');

    await review(user, '150.5', 'Rent share');
    const confirm = within(screen.getByRole('region', { name: 'Confirm your deposit' }));
    expect(confirm.getByRole('heading', { name: 'Confirm your deposit' })).toHaveFocus();
    expect(confirm.getByText('150.50 THB')).toBeInTheDocument();
    expect(confirm.getByText('Rent share')).toBeInTheDocument();
    expect(http.callsTo('POST', DEPOSITS)).toHaveLength(0);

    await user.click(confirm.getByRole('button', { name: 'Confirm deposit' }));

    const result = within(await screen.findByRole('region', { name: 'Deposit completed' }));
    expect(result.getByRole('heading', { name: 'Deposit completed' })).toHaveFocus();
    expect(result.getByText('150.50 THB')).toBeInTheDocument();
    expect(result.getByText('DEP-20261120-000001')).toBeInTheDocument();
    expect(result.getByText('Completed')).toBeInTheDocument();
    expect(result.getByText('Posted')).toBeInTheDocument();
    const [call] = http.callsTo('POST', DEPOSITS);
    expect(call!.body).toBe('{"amount":150.50,"currency":"THB","reference":"Rent share"}');
    expect(call!.headers.get('Idempotency-Key')).toMatch(UUID_V4);
    // The balance is reloaded after the movement.
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
  });

  it('reads today’s usage again after the deposit and shows the new figures (UI-B15)', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      'GET /api/v1/wallet/limits': [
        () => jsonResponse(200, LIMITS),
        () => jsonResponse(200, { ...LIMITS, usedDeposit: 2150.5, remainingDeposit: 197849.5 }),
      ],
    });
    const wallet = within(screen.getByRole('region', { name: 'Your wallet' }));
    expect(wallet.getByText('2,000.00 THB')).toBeInTheDocument();

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    expect(await wallet.findByText('2,150.50 THB')).toBeInTheDocument();
    expect(wallet.getByText('197,849.50 THB')).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet/limits')).toHaveLength(2);
  });

  it('sends the amount exactly as checked, with no float rounding and no note when empty', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit');

    await review(user, '0000.30');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    expect(http.callsTo('POST', DEPOSITS)[0]!.body).toBe('{"amount":0.30,"currency":"THB"}');
  });

  it('renders a ledgerStatus other than POSTED from the response', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit', {
      [`POST ${DEPOSITS}`]: () =>
        jsonResponse(201, { ...DEPOSIT_RESULT, ledgerStatus: 'PENDING_POST' }),
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    const result = within(await screen.findByRole('region', { name: 'Deposit completed' }));
    expect(result.getByText('Accounting pending')).toBeInTheDocument();
    expect(result.queryByText('Posted')).not.toBeInTheDocument();
  });

  it.each([
    ['', AMOUNT_MESSAGES.empty],
    ['0', AMOUNT_MESSAGES.notPositive],
    ['-1', AMOUNT_MESSAGES.notPositive],
    ['1.005', AMOUNT_MESSAGES.decimals],
    ['abc', AMOUNT_MESSAGES.format],
    ['999999999999999999', AMOUNT_MESSAGES.tooLarge],
  ])('refuses the amount %j in the browser and focuses the field', async (amount, message) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit');

    if (amount === '') {
      await user.click(screen.getByRole('button', { name: 'Review' }));
    } else {
      await review(user, amount);
    }

    const field = screen.getByLabelText('Amount (THB)');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(expect.stringContaining(message));
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByRole('region', { name: 'Confirm your deposit' })).not.toBeInTheDocument();
    expect(http.callsTo('POST', DEPOSITS)).toHaveLength(0);
  });

  it('refuses a note without a letter or digit', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit');

    await review(user, '150', '***');

    expect(screen.getByLabelText('Note (optional)')).toHaveAccessibleDescription(
      expect.stringContaining(NOTE_MESSAGES.noLetterOrDigit),
    );
    expect(screen.queryByRole('region', { name: 'Confirm your deposit' })).not.toBeInTheDocument();
  });

  it('a double click sends exactly one request with one key', async () => {
    const user = userEvent.setup({ delay: null });
    const answer = deferred<Response>();
    const { http } = await open('/deposit', { [`POST ${DEPOSITS}`]: () => answer.promise });

    await review(user, '150.50');
    await user.dblClick(screen.getByRole('button', { name: 'Confirm deposit' }));
    expect(screen.getByRole('button', { name: 'Depositing…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    answer.resolve(jsonResponse(201, DEPOSIT_RESULT));

    await screen.findByRole('region', { name: 'Deposit completed' });
    expect(http.callsTo('POST', DEPOSITS)).toHaveLength(1);
  });

  it('retries after a 5xx and after a network error with the same key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => {
          throw new TypeError('Failed to fetch');
        },
        () => jsonResponse(201, DEPOSIT_RESULT),
      ],
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reference: srv-1');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    const keys = keysOf(http, DEPOSITS);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['500', () => Promise.resolve(errorResponse(500, 'SYSTEM_ERROR'))],
    ['a non-JSON 504', () => Promise.resolve(new Response('Gateway Timeout', { status: 504 }))],
  ])('after %s, Edit and the same draft confirm with the SAME key', async (_name, failure) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [failure, () => jsonResponse(201, DEPOSIT_RESULT)],
    });

    await review(user, '150.50', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(MOVEMENT_UNKNOWN_OUTCOME_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your transaction history' })).toHaveAttribute(
      'href',
      '/transactions',
    );
    await user.click(screen.getByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('heading', { name: 'Amount' })).toHaveFocus();
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('150.50');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Rent');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(first).toMatch(UUID_V4);
    expect(second).toBe(first);
  });

  it.each([
    ['the amount', '150.51', 'Rent'],
    ['the note', '150.50', 'Rent2'],
  ])('after an unknown outcome, changing %s sends a new key', async (_name, amount, note) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, DEPOSIT_RESULT),
      ],
    });

    await review(user, '150.50', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByLabelText('Note (optional)'));
    await review(user, amount, note);
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('does not ask on the history link after an unknown outcome (UI-B11, review M2)', async () => {
    const user = userEvent.setup({ delay: null });
    const { router } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: () => Promise.reject(new TypeError('Failed to fetch')),
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await user.click(await screen.findByRole('link', { name: 'Open your transaction history' }));
    expect(router.state.location.pathname).toBe('/transactions');
    expect(screen.queryByRole('dialog', { name: 'Leave this page?' })).not.toBeInTheDocument();
  });

  it('a known refusal (400) shows no unknown-outcome note', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit', {
      [`POST ${DEPOSITS}`]: () => errorResponse(400, 'VALIDATION_ERROR', 'amount is invalid'),
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(MOVEMENT_UNKNOWN_OUTCOME_MESSAGE)).not.toBeInTheDocument();
  });

  it('after a success, "Make another deposit" starts an empty form with a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit');

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await user.click(await screen.findByRole('button', { name: 'Make another deposit' }));

    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('');
    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(second).not.toBe(first);
  });

  it('asks before leaving with an amount entered or a draft unconfirmed, not after the deposit (B11-Q4)', async () => {
    const user = userEvent.setup({ delay: null });
    const { router } = await open('/deposit');
    const overview = () => screen.getAllByRole('link', { name: 'Overview' })[0]!;

    await user.type(screen.getByLabelText('Amount (THB)'), '150.50');
    await user.click(overview());
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe('/deposit');
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('150.50');

    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(overview());
    expect(screen.getByRole('dialog', { name: 'Leave this page?' })).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('dialog', { name: 'Leave this page?' })).getByRole('button', {
        name: 'Stay on this page',
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('region', { name: 'Deposit completed' });
    await user.click(overview());
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('dialog', { name: 'Leave this page?' })).not.toBeInTheDocument();
  });

  it('shows the KYC notice when the deposit answers 403 KYC_REQUIRED', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit', { [`POST ${DEPOSITS}`]: () => errorResponse(403, 'KYC_REQUIRED') });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    expect(await screen.findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to KYC' })).toHaveAttribute('href', '/kyc');
  });

  it('waits for Retry-After on a 429 and then retries with the same key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [
        () =>
          jsonResponse(
            429,
            { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'rl-1' },
            { 'Retry-After': '1' },
          ),
        () => jsonResponse(201, DEPOSIT_RESULT),
      ],
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many requests. Please wait 1 second and try again.',
    );
    expect(screen.getByRole('button', { name: 'Wait 1 s' })).toBeDisabled();
    const button = await screen.findByRole(
      'button',
      { name: 'Confirm deposit' },
      { timeout: 2500 },
    );
    await user.click(button);

    await screen.findByRole('region', { name: 'Deposit completed' });
    const keys = keysOf(http, DEPOSITS);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });
});

describe('Withdraw page', () => {
  it('withdraws through the confirm step and shows the WDR reference and ledger status', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/withdraw');

    const wallet = within(screen.getByRole('region', { name: 'Your wallet' }));
    expect(wallet.getByText('30,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('50,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('500.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('49,500.00 THB')).toBeInTheDocument();
    expect(screen.queryByLabelText('Note (optional)')).not.toBeInTheDocument();

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    const result = within(await screen.findByRole('region', { name: 'Withdrawal completed' }));
    expect(result.getByText('200.00 THB')).toBeInTheDocument();
    expect(result.getByText('WDR-20261120-000001')).toBeInTheDocument();
    expect(result.getByText('Posted')).toBeInTheDocument();
    const [call] = http.callsTo('POST', WITHDRAWALS);
    expect(call!.body).toBe('{"amount":200.00,"currency":"THB"}');
    expect(call!.headers.get('Idempotency-Key')).toMatch(UUID_V4);
  });

  it('after a stored refusal the next attempt uses a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: [
        () => errorResponse(409, 'INSUFFICIENT_BALANCE'),
        () => jsonResponse(201, WITHDRAWAL_RESULT),
      ],
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Insufficient balance/);
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    await screen.findByRole('region', { name: 'Withdrawal completed' });
    const [first, second] = keysOf(http, WITHDRAWALS);
    expect(second).not.toBe(first);
  });

  it('after a stored refusal, Edit and the same draft use a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: [
        () => errorResponse(409, 'INSUFFICIENT_BALANCE'),
        () => jsonResponse(201, WITHDRAWAL_RESULT),
      ],
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(MOVEMENT_UNKNOWN_OUTCOME_MESSAGE)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    await screen.findByRole('region', { name: 'Withdrawal completed' });
    const [first, second] = keysOf(http, WITHDRAWALS);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('after a network error, Edit and the same withdrawal confirm with the same key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: [
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => jsonResponse(201, WITHDRAWAL_RESULT),
      ],
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    await screen.findByText(MOVEMENT_UNKNOWN_OUTCOME_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    await screen.findByRole('region', { name: 'Withdrawal completed' });
    const [first, second] = keysOf(http, WITHDRAWALS);
    expect(second).toBe(first);
  });

  it.each([
    [409, 'INSUFFICIENT_BALANCE', /^Insufficient balance\. Deposit or reduce the amount\./, true],
    [409, 'SINGLE_LIMIT_EXCEEDED', /above the limit for a single transaction/, true],
    [409, 'DAILY_LIMIT_EXCEEDED', /^Daily limit exceeded/, true],
    [409, 'IDEMPOTENCY_KEY_REUSED', /no longer matches your request/, true],
    [400, 'INVALID_AMOUNT', /Check the minimum amount/, false],
    [400, 'CURRENCY_MISMATCH', /Only Thai baht \(THB\)/, false],
    [500, 'SYSTEM_ERROR', /on our side/, false],
    [503, 'SERVICE_DEGRADED', /^Service busy, try again\./, false],
  ])(
    'maps %i %s to its message and reference (new key: %s)',
    async (status, code, message, newKey) => {
      const user = userEvent.setup({ delay: null });
      const { http } = await open('/withdraw', {
        [`POST ${WITHDRAWALS}`]: [
          () => errorResponse(status, code, 'server detail'),
          () => jsonResponse(201, WITHDRAWAL_RESULT),
        ],
      });

      await review(user, '200');
      await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(message);
      expect(alert).toHaveTextContent('Reference: srv-1');
      expect(alert).not.toHaveTextContent('server detail');
      await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
      await screen.findByRole('region', { name: 'Withdrawal completed' });
      const [first, second] = keysOf(http, WITHDRAWALS);
      expect(second !== first).toBe(newKey);
    },
  );

  it('on 409 WALLET_FROZEN reloads the wallet and the frozen explanation replaces the steps (B5-Q4)', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: () => errorResponse(409, 'WALLET_FROZEN'),
      'GET /api/v1/wallet': [
        () => jsonResponse(200, ACTIVE_WALLET),
        () => jsonResponse(200, FROZEN_WALLET),
      ],
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Confirm withdrawal' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Confirm your withdrawal' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Amount (THB)')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your wallet' })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });

  it('shows the server validation message on the amount field', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: () =>
        errorResponse(400, 'VALIDATION_ERROR', 'amount: must not be null'),
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    const field = await screen.findByLabelText('Amount (THB)');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('Amount must not be null.'));
    await waitFor(() => expect(field).toHaveFocus());
  });

  it('a frozen wallet gets no form, the explanation and a way back', async () => {
    setSession(CUSTOMER, 900);
    const http = stubs({ 'GET /api/v1/wallet': () => jsonResponse(200, FROZEN_WALLET) });
    renderRoute('/withdraw');

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount (THB)')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your wallet' })).toHaveAttribute(
      'href',
      '/wallet',
    );
    expect(http.callsTo('POST', WITHDRAWALS)).toHaveLength(0);
  });

  it('before KYC approval shows the KYC notice instead of the form', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND') });
    renderRoute('/withdraw');

    expect(await screen.findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount (THB)')).not.toBeInTheDocument();
  });

  it('shows a load error with its reference and a retry', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs({
      'GET /api/v1/wallet': [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, ACTIVE_WALLET),
      ],
    });
    renderRoute('/withdraw');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Reference: srv-1');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Amount (THB)')).toBeInTheDocument();
  });

  it('is for customers only', async () => {
    setSession(makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' }), 900);
    const http = stubFetch({ 'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }) });
    renderRoute('/withdraw');

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Withdraw');
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(0);
  });
});

function stepTexts(name: string) {
  const items = within(screen.getByRole('list', { name })).getAllByRole('listitem');
  return {
    texts: items.map((item) => item.querySelector('div')?.textContent ?? null),
    current: items.map((item) => item.getAttribute('aria-current')),
  };
}

describe('UI-B5: step indicator, legend and review block', () => {
  it('the Stepper shows Details, Review, Done with the current step on every step', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit');

    expect(stepTexts('Deposit steps')).toEqual({
      texts: ['DetailsState: Current', 'ReviewState: Not started', 'DoneState: Not started'],
      current: ['step', null, null],
    });

    await review(user, '150.50');
    expect(stepTexts('Deposit steps')).toEqual({
      texts: ['DetailsState: Done', 'ReviewState: Current', 'DoneState: Not started'],
      current: [null, 'step', null],
    });

    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('region', { name: 'Deposit completed' });
    expect(stepTexts('Deposit steps')).toEqual({
      texts: ['DetailsState: Done', 'ReviewState: Done', 'DoneState: Done'],
      current: [null, null, null],
    });
  });

  it('the withdrawal page has its own Stepper and the heading "Withdrawal" (B5-Q5)', async () => {
    await open('/withdraw');

    expect(screen.getByRole('heading', { level: 1, name: 'Withdrawal' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Withdraw' })).not.toBeInTheDocument();
    expect(stepTexts('Withdrawal steps').current).toEqual(['step', null, null]);
    expect(screen.getByRole('heading', { name: 'Withdrawal limits' })).toBeInTheDocument();
  });

  it('the form is named by the page heading and described by the required legend', async () => {
    await open('/deposit');

    const form = screen.getByRole('form', { name: 'Deposit' });
    expect(form).toHaveAccessibleDescription('Fields marked * are required.');
    expect(within(form).getByLabelText('Amount (THB)')).toBeRequired();
    expect(within(form).getByLabelText('Note (optional)')).not.toBeRequired();
  });

  it('the review shows the amount prominently and "To: Simulated bank (demo)" on a withdrawal', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/withdraw');

    await review(user, '200');

    const confirm = within(screen.getByRole('region', { name: 'Confirm your withdrawal' }));
    expect(confirm.getByText('200.00 THB')).toHaveClass('text-3xl', 'tabular-nums');
    expect(confirm.getByText('Simulated bank (demo)').previousElementSibling).toHaveTextContent(
      /^To$/,
    );
    expect(confirm.getByText(/Simulated money/)).toBeInTheDocument();
    expect(confirm.queryByRole('combobox')).not.toBeInTheDocument();
    expect(confirm.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('the deposit review shows "From: Simulated bank (demo)"', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit');

    await review(user, '200');

    const confirm = within(screen.getByRole('region', { name: 'Confirm your deposit' }));
    expect(confirm.getByText('Simulated bank (demo)').previousElementSibling).toHaveTextContent(
      /^From$/,
    );
  });
});

describe('UI-B5: Escape on the review step (B5-Q1)', () => {
  it('goes back to the details like Edit, keeps the values and focuses the heading', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, DEPOSIT_RESULT),
      ],
    });

    await review(user, '150.50', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('alert');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('region', { name: 'Confirm your deposit' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Amount' })).toHaveFocus();
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('150.50');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Rent');
    // Same draft again: the key of the unknown outcome is reused.
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(second).toBe(first);
  });

  it('is ignored while the confirm request is in flight', async () => {
    const user = userEvent.setup({ delay: null });
    const answer = deferred<Response>();
    const { http } = await open('/deposit', { [`POST ${DEPOSITS}`]: () => answer.promise });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    expect(screen.getByRole('button', { name: 'Depositing…' })).toBeDisabled();
    await user.keyboard('{Escape}');

    expect(screen.getByRole('region', { name: 'Confirm your deposit' })).toBeInTheDocument();
    answer.resolve(jsonResponse(201, DEPOSIT_RESULT));
    await screen.findByRole('region', { name: 'Deposit completed' });
    expect(http.callsTo('POST', DEPOSITS)).toHaveLength(1);
  });

  it('is ignored while a dialog (the mobile navigation drawer) is open', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit');
    await review(user, '150.50');

    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    const close = document.createElement('button');
    dialog.append(close);
    document.body.append(dialog);
    close.focus();
    try {
      await user.keyboard('{Escape}');
      expect(screen.getByRole('region', { name: 'Confirm your deposit' })).toBeInTheDocument();
    } finally {
      dialog.remove();
    }
  });

  it('does nothing on the form step and after the result', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/withdraw');

    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Amount (THB)')).toBeInTheDocument();
    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
    await screen.findByRole('region', { name: 'Withdrawal completed' });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('region', { name: 'Withdrawal completed' })).toBeInTheDocument();
  });
});

describe('UI-B5: a server field error returns to the form (B5-Q2)', () => {
  const NOTE_ERROR = () =>
    errorResponse(400, 'VALIDATION_ERROR', 'reference: must contain at least one letter or digit');

  it('marks the note, focuses it, shows no top notice and keeps the key for the same draft', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [NOTE_ERROR, () => jsonResponse(201, DEPOSIT_RESULT)],
    });

    await review(user, '150.50', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    const note = await screen.findByLabelText('Note (optional)');
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(note).toHaveAccessibleDescription(
      expect.stringContaining('Note must contain at least one letter or digit.'),
    );
    await waitFor(() => expect(note).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('150.50');
    expect(stepTexts('Deposit steps').current).toEqual(['step', null, null]);

    // Nothing was stored: confirming the unchanged draft sends the same key.
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(first).toMatch(UUID_V4);
    expect(second).toBe(first);
  });

  it('editing the note after the field error sends a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open('/deposit', {
      [`POST ${DEPOSITS}`]: [NOTE_ERROR, () => jsonResponse(201, DEPOSIT_RESULT)],
    });

    await review(user, '150.50', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));
    const note = await screen.findByLabelText('Note (optional)');
    await user.clear(note);
    await user.type(note, 'Rent 2');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    await screen.findByRole('region', { name: 'Deposit completed' });
    const [first, second] = keysOf(http, DEPOSITS);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('a validation error that names no form field stays in the notice', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/withdraw', {
      [`POST ${WITHDRAWALS}`]: () => errorResponse(400, 'VALIDATION_ERROR', 'reference: invalid'),
    });

    await review(user, '200');
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Note invalid.');
    expect(screen.getByRole('region', { name: 'Confirm your withdrawal' })).toBeInTheDocument();
  });
});

describe('UI-B5: 409 WALLET_FROZEN on a deposit (B5-Q4)', () => {
  it('replaces the steps with the frozen explanation and a way back', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit', {
      [`POST ${DEPOSITS}`]: () => errorResponse(409, 'WALLET_FROZEN'),
      'GET /api/v1/wallet': [
        () => jsonResponse(200, ACTIVE_WALLET),
        () => jsonResponse(200, FROZEN_WALLET),
      ],
    });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm deposit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Deposit steps' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your wallet' })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });

  it('until the reload says otherwise, the alert explains it and Confirm stays disabled', async () => {
    const user = userEvent.setup({ delay: null });
    await open('/deposit', { [`POST ${DEPOSITS}`]: () => errorResponse(409, 'WALLET_FROZEN') });

    await review(user, '150.50');
    await user.click(screen.getByRole('button', { name: 'Confirm deposit' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Wallet frozen. Contact support.');
    expect(alert).toHaveTextContent(FROZEN_HINT);
    expect(screen.getByRole('button', { name: 'Confirm deposit' })).toBeDisabled();
  });
});
