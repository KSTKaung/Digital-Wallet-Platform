import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../../components/KycRequiredNotice';
import { AMOUNT_MESSAGES } from '../../format/money';
import { deferred, errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import {
  CANCELLED_TRANSFER,
  COMPLETED_TRANSFER,
  EXPIRED_TRANSFER,
  HELD_TRANSFER,
  LOOKUP,
  RECIPIENT_NUMBER,
} from '../../test/transferFixtures';
import { ACTIVE_WALLET, FROZEN_WALLET, LIMITS } from '../../test/walletFixtures';
import { FROZEN_HINT } from '../wallet/MoneyMovementPage';
import { FROZEN_EXPLANATION } from '../wallet/walletText';
import { CANCELLED_MESSAGE } from './CancelTransfer';
import { TRANSFER_UNKNOWN_OUTCOME_MESSAGE } from './TransferPage';
import {
  DESCRIPTION_MESSAGES,
  RECIPIENT_NOT_FOUND_MESSAGE,
  WALLET_NUMBER_MESSAGES,
} from './transferText';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LOOKUP_PATH = '/api/v1/wallets/lookup';
const TRANSFERS = '/api/v1/transfers';

type Handler = Parameters<typeof stubFetch>[0][string];
type User = ReturnType<typeof userEvent.setup>;

function stubs(routes: Record<string, Handler | Handler[]> = {}) {
  return stubFetch({
    'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
    'GET /api/v1/wallet/limits': () => jsonResponse(200, LIMITS),
    [`GET ${LOOKUP_PATH}`]: () => jsonResponse(200, LOOKUP),
    [`POST ${TRANSFERS}`]: () => jsonResponse(201, COMPLETED_TRANSFER),
    ...routes,
  });
}

async function open(routes: Record<string, Handler | Handler[]> = {}) {
  setSession(CUSTOMER, 900);
  const http = stubs(routes);
  const router = renderRoute('/transfer');
  await screen.findByRole('region', { name: 'Your wallet' });
  return { http, router };
}

async function findRecipient(user: User, number = RECIPIENT_NUMBER) {
  const field = screen.getByLabelText("Recipient's wallet number");
  await user.clear(field);
  await user.type(field, number);
  await user.click(screen.getByRole('button', { name: 'Find recipient' }));
}

async function enterAmount(user: User, amount: string, description?: string) {
  await screen.findByRole('heading', { name: 'Amount' });
  const field = screen.getByLabelText('Amount (THB)');
  await user.clear(field);
  await user.type(field, amount);
  if (description !== undefined) {
    const note = screen.getByLabelText('Description (optional)');
    await user.clear(note);
    await user.type(note, description);
  }
  await user.click(screen.getByRole('button', { name: 'Review' }));
}

async function toConfirm(user: User, amount = '1500', description?: string) {
  await findRecipient(user);
  await enterAmount(user, amount, description);
  return within(screen.getByRole('region', { name: 'Confirm your transfer' }));
}

function keysOf(http: ReturnType<typeof stubs>) {
  return http.callsTo('POST', TRANSFERS).map((call) => call.headers.get('Idempotency-Key'));
}

describe('Transfer page: recipient lookup', () => {
  it('shows the balance, the transfer limits and the simulated-money note', async () => {
    await open();

    const wallet = within(screen.getByRole('region', { name: 'Your wallet' }));
    expect(wallet.getByText('1,500.50 THB')).toBeInTheDocument();
    expect(wallet.getByText('1.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('50,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('100,000.00 THB')).toBeInTheDocument();
    expect(wallet.getByText('2,299.99 THB')).toBeInTheDocument();
    expect(wallet.getByText('includes 1,300.00 THB held for review')).toBeInTheDocument();
    expect(wallet.getByText('97,700.01 THB')).toBeInTheDocument();
    expect(screen.getAllByText(/Simulated money/).length).toBeGreaterThan(0);
  });

  it('looks up the number in the query string only and shows the masked name and number', async () => {
    const user = userEvent.setup({ delay: null });
    const { http, router } = await open();

    await findRecipient(user);

    expect(await screen.findByRole('heading', { name: 'Amount' })).toHaveFocus();
    expect(screen.getByText('Somchai J.')).toBeInTheDocument();
    expect(screen.getByText('*******2109')).toBeInTheDocument();
    const [call] = http.callsTo('GET', LOOKUP_PATH);
    expect(call!.search).toBe(`?walletNumber=${RECIPIENT_NUMBER}`);
    // The full wallet number never reaches the SPA's own URL or history state.
    expect(router.state.location.pathname).toBe('/transfer');
    expect(router.state.location.search).toBe('');
    expect(JSON.stringify(router.state.location.state ?? null)).not.toContain(RECIPIENT_NUMBER);
    expect(screen.queryByText(RECIPIENT_NUMBER)).not.toBeInTheDocument();
  });

  it.each([
    ['', WALLET_NUMBER_MESSAGES.empty],
    ['1234567890', WALLET_NUMBER_MESSAGES.format],
    ['1234567890a', WALLET_NUMBER_MESSAGES.format],
  ])('checks the format %j in the browser without a lookup', async (number, message) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    if (number === '') {
      await user.click(screen.getByRole('button', { name: 'Find recipient' }));
    } else {
      await findRecipient(user, number);
    }

    const field = screen.getByLabelText("Recipient's wallet number");
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(expect.stringContaining(message));
    await waitFor(() => expect(field).toHaveFocus());
    expect(http.callsTo('GET', LOOKUP_PATH)).toHaveLength(0);
  });

  it('shows one generic message for the 404, whatever the reason', async () => {
    const user = userEvent.setup({ delay: null });
    await open({ [`GET ${LOOKUP_PATH}`]: () => errorResponse(404, 'NOT_FOUND', 'Not found') });

    await findRecipient(user);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(RECIPIENT_NOT_FOUND_MESSAGE);
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(alert).not.toHaveTextContent(/frozen|closed|own|check digit/i);
    expect(screen.getByLabelText("Recipient's wallet number")).toHaveValue(RECIPIENT_NUMBER);
  });

  it('on 429 shows the wait and disables the lookup until Retry-After has passed', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`GET ${LOOKUP_PATH}`]: [
        () =>
          jsonResponse(
            429,
            { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'rl-1' },
            { 'Retry-After': '1' },
          ),
        () => jsonResponse(200, LOOKUP),
      ],
    });

    await findRecipient(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many wallet number checks. Please wait 1 second and try again.',
    );
    expect(screen.getByRole('button', { name: 'Wait 1 s' })).toBeDisabled();
    const button = await screen.findByRole('button', { name: 'Find recipient' }, { timeout: 2500 });
    expect(http.callsTo('GET', LOOKUP_PATH)).toHaveLength(1);
    await user.click(button);

    expect(await screen.findByText('Somchai J.')).toBeInTheDocument();
    expect(http.callsTo('GET', LOOKUP_PATH)).toHaveLength(2);
  });

  it('shows the KYC notice when the lookup answers 403 KYC_REQUIRED', async () => {
    const user = userEvent.setup({ delay: null });
    await open({ [`GET ${LOOKUP_PATH}`]: () => errorResponse(403, 'KYC_REQUIRED') });

    await findRecipient(user);

    expect(await screen.findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to KYC' })).toHaveAttribute('href', '/kyc');
  });

  it('on 409 WALLET_FROZEN reloads the wallet and explains the frozen state', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`GET ${LOOKUP_PATH}`]: () => errorResponse(409, 'WALLET_FROZEN'),
      'GET /api/v1/wallet': [
        () => jsonResponse(200, ACTIVE_WALLET),
        () => jsonResponse(200, FROZEN_WALLET),
      ],
    });

    await findRecipient(user);

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipient's wallet number")).not.toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2);
  });

  it('a frozen wallet gets no form, the explanation and a way back', async () => {
    setSession(CUSTOMER, 900);
    const http = stubs({ 'GET /api/v1/wallet': () => jsonResponse(200, FROZEN_WALLET) });
    renderRoute('/transfer');

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipient's wallet number")).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your wallet' })).toHaveAttribute(
      'href',
      '/wallet',
    );
    expect(http.callsTo('GET', LOOKUP_PATH)).toHaveLength(0);
  });

  it('before KYC approval shows the KYC notice instead of the form', async () => {
    setSession(CUSTOMER, 900);
    stubs({ 'GET /api/v1/wallet': () => errorResponse(404, 'WALLET_NOT_FOUND') });
    renderRoute('/transfer');

    expect(await screen.findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipient's wallet number")).not.toBeInTheDocument();
  });

  it('is for customers only', async () => {
    setSession(makeJwt({ sub: 'staff-1', roles: ['COMPLIANCE_OFFICER'], sid: 's2' }), 900);
    const http = stubFetch({ 'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }) });
    renderRoute('/transfer');

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Transfer');
    expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(0);
  });
});

describe('Transfer page: amount and description', () => {
  it('checks the amount format in the browser', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    await findRecipient(user);
    await enterAmount(user, '1.005');

    const field = screen.getByLabelText('Amount (THB)');
    expect(field).toHaveAccessibleDescription(expect.stringContaining(AMOUNT_MESSAGES.decimals));
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByRole('region', { name: 'Confirm your transfer' })).not.toBeInTheDocument();
    expect(http.callsTo('POST', TRANSFERS)).toHaveLength(0);
  });

  it('refuses a description with an invisible format character', async () => {
    const user = userEvent.setup({ delay: null });
    await open();

    await findRecipient(user);
    await enterAmount(user, '10', 'Rent​share');

    expect(screen.getByLabelText('Description (optional)')).toHaveAccessibleDescription(
      expect.stringContaining(DESCRIPTION_MESSAGES.controlCharacters),
    );
    expect(screen.queryByRole('region', { name: 'Confirm your transfer' })).not.toBeInTheDocument();
  });

  it('"Change recipient" returns to the lookup with the number kept', async () => {
    const user = userEvent.setup({ delay: null });
    await open();

    await findRecipient(user);
    await user.click(await screen.findByRole('button', { name: 'Change recipient' }));

    expect(screen.getByRole('heading', { name: 'Recipient' })).toHaveFocus();
    expect(screen.getByLabelText("Recipient's wallet number")).toHaveValue(RECIPIENT_NUMBER);
  });
});

describe('Transfer page: confirm and result', () => {
  it('confirm shows the masked recipient before anything is sent; COMPLETED shows the result', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    const confirm = await toConfirm(user, '1500');
    expect(confirm.getByRole('heading', { name: 'Confirm your transfer' })).toHaveFocus();
    expect(confirm.getByText('Somchai J.')).toBeInTheDocument();
    expect(confirm.getByText('*******2109')).toBeInTheDocument();
    expect(confirm.getByText('1,500.00 THB')).toBeInTheDocument();
    expect(confirm.queryByText('Description')).not.toBeInTheDocument();
    expect(http.callsTo('POST', TRANSFERS)).toHaveLength(0);

    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const result = within(await screen.findByRole('region', { name: 'Transfer completed' }));
    expect(result.getByRole('heading', { name: 'Transfer completed' })).toHaveFocus();
    expect(result.getByText(COMPLETED_TRANSFER.reference)).toBeInTheDocument();
    expect(result.getByText('Somchai J. (*******2109)')).toBeInTheDocument();
    expect(result.getByText('−1,500.00 THB')).toBeInTheDocument();
    expect(result.getByText('Completed')).toBeInTheDocument();
    expect(result.getByText('Posted')).toBeInTheDocument();
    expect(result.getByText('20 Nov 2026, 10:00')).toBeInTheDocument();
    expect(result.queryByRole('button', { name: 'Cancel transfer' })).not.toBeInTheDocument();
    expect(result.getByRole('link', { name: 'View receipt' })).toHaveAttribute(
      'href',
      `/transfers/${COMPLETED_TRANSFER.id}`,
    );
    const [call] = http.callsTo('POST', TRANSFERS);
    expect(call!.body).toBe(
      `{"amount":1500.00,"receiverWalletNumber":"${RECIPIENT_NUMBER}","currency":"THB"}`,
    );
    expect(call!.headers.get('Idempotency-Key')).toMatch(UUID_V4);
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
  });

  it('sends the description exactly as typed, leading and trailing spaces kept', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    const confirm = await toConfirm(user, '0000.30', '  Lunch  ');
    expect(confirm.getByText('Description')).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    expect(http.callsTo('POST', TRANSFERS)[0]!.body).toBe(
      `{"amount":0.30,"receiverWalletNumber":"${RECIPIENT_NUMBER}","currency":"THB","description":"  Lunch  "}`,
    );
  });

  it('renders a ledgerStatus other than POSTED from the response', async () => {
    const user = userEvent.setup({ delay: null });
    await open({
      [`POST ${TRANSFERS}`]: () =>
        jsonResponse(201, { ...COMPLETED_TRANSFER, ledgerStatus: 'PENDING_POST' }),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const result = within(await screen.findByRole('region', { name: 'Transfer completed' }));
    expect(result.getByText('Accounting pending')).toBeInTheDocument();
    expect(result.queryByText('Posted')).not.toBeInTheDocument();
  });

  it('PENDING_REVIEW shows the hold, the Bangkok deadline and cancels after confirmation', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: () => jsonResponse(201, HELD_TRANSFER),
      [`POST ${TRANSFERS}/${HELD_TRANSFER.id}/cancel`]: () => jsonResponse(200, CANCELLED_TRANSFER),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const result = within(await screen.findByRole('region', { name: 'Transfer held for review' }));
    expect(result.getByText(/held from your available balance/)).toHaveTextContent(
      /at most 24 hours/,
    );
    expect(result.getAllByText('21 Nov 2026, 10:00').length).toBeGreaterThan(0);
    expect(result.getAllByText('(Bangkok time)').length).toBeGreaterThan(0);
    expect(result.getByText('Held for review')).toBeInTheDocument();
    expect(result.getByText('Not posted')).toBeInTheDocument();
    // Only a completed transfer has a receipt (B7-Q3).
    expect(result.getByRole('link', { name: 'View transfer details' })).toBeInTheDocument();
    expect(result.queryByRole('link', { name: 'View receipt' })).not.toBeInTheDocument();
    // The primary action comes first (UI-B14, F18).
    const back = result.getByRole('link', { name: 'Back to your wallet' });
    expect(back.className).toContain('bg-primary-600');
    expect(
      back.compareDocumentPosition(result.getByRole('link', { name: 'View transfer details' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(result.getByRole('button', { name: 'Cancel transfer' }));
    expect(screen.getByRole('heading', { name: 'Cancel this transfer?' })).toHaveFocus();
    // Ending the transfer is a danger action, as the staff reject (UI-B14, F4).
    expect(screen.getByRole('button', { name: 'Yes, cancel the transfer' }).className).toContain(
      'bg-danger-600',
    );
    await user.click(screen.getByRole('button', { name: 'Yes, cancel the transfer' }));

    const cancelled = within(await screen.findByRole('region', { name: 'Transfer cancelled' }));
    // The success Notice around the message has the focus (UI-B10 QA F3, as the staff screens).
    expect(cancelled.getByText(CANCELLED_MESSAGE).closest('[role="status"]')).toHaveFocus();
    expect(cancelled.getByText('Cancelled')).toBeInTheDocument();
    expect(cancelled.queryByRole('button', { name: 'Cancel transfer' })).not.toBeInTheDocument();
    const [cancel] = http.callsTo('POST', `${TRANSFERS}/${HELD_TRANSFER.id}/cancel`);
    expect(cancel!.headers.has('Idempotency-Key')).toBe(false);
  });

  it('a cancel that is too late explains it and reloads the transfer', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: () => jsonResponse(201, HELD_TRANSFER),
      [`POST ${TRANSFERS}/${HELD_TRANSFER.id}/cancel`]: () =>
        errorResponse(409, 'INVALID_TRANSFER_STATE'),
      [`GET ${TRANSFERS}/${HELD_TRANSFER.id}`]: () => jsonResponse(200, EXPIRED_TRANSFER),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel transfer' }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel the transfer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/can no longer be cancelled/);
    expect(await screen.findByText('Expired')).toBeInTheDocument();
    expect(http.callsTo('GET', `${TRANSFERS}/${HELD_TRANSFER.id}`)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cancel transfer' })).not.toBeInTheDocument();
  });

  it('403 RISK_BLOCKED says only that the transfer was refused, and renews the key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(403, 'RISK_BLOCKED', 'Score 95 rule NEW_RECIPIENT'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The transfer was refused.');
    expect(alert).not.toHaveTextContent(/score|rule|risk/i);
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('409 SELF_TRANSFER explains it and keeps the key (nothing was recorded)', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(409, 'SELF_TRANSFER'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You cannot send money to your own wallet.',
    );
    expect(screen.getByRole('button', { name: 'Change recipient' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toBe(first);
  });

  it('a 404 on confirm shows the same generic recipient message and keeps the key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(404, 'NOT_FOUND'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(RECIPIENT_NOT_FOUND_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toBe(first);
  });

  it('a double click sends exactly one request with one key', async () => {
    const user = userEvent.setup({ delay: null });
    const answer = deferred<Response>();
    const { http } = await open({ [`POST ${TRANSFERS}`]: () => answer.promise });

    const confirm = await toConfirm(user);
    await user.dblClick(confirm.getByRole('button', { name: 'Confirm transfer' }));
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    answer.resolve(jsonResponse(201, COMPLETED_TRANSFER));

    await screen.findByRole('region', { name: 'Transfer completed' });
    expect(http.callsTo('POST', TRANSFERS)).toHaveLength(1);
  });

  it('retries after a 5xx and a network error with the same key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => {
          throw new TypeError('Failed to fetch');
        },
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/on our side/);
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot be reached/);
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const keys = keysOf(http);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it('waits for Retry-After on a 429 and retries with the same key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () =>
          jsonResponse(
            429,
            { success: false, errorCode: 'RATE_LIMITED', message: 'x' },
            { 'Retry-After': '1' },
          ),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Please wait 1 second/);
    expect(screen.getByRole('button', { name: 'Wait 1 s' })).toBeDisabled();
    await user.click(
      await screen.findByRole('button', { name: 'Confirm transfer' }, { timeout: 2500 }),
    );

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toBe(first);
  });

  it.each([
    [409, 'INSUFFICIENT_BALANCE', /^Insufficient balance\./, true],
    [409, 'SINGLE_LIMIT_EXCEEDED', /above the limit for a single transaction/, true],
    [409, 'DAILY_LIMIT_EXCEEDED', /^Daily limit exceeded/, true],
    [409, 'IDEMPOTENCY_KEY_REUSED', /no longer matches your request/, true],
    [400, 'INVALID_AMOUNT', /Check the minimum amount/, false],
    [500, 'SYSTEM_ERROR', /on our side/, false],
  ])('maps %i %s to its message (new key: %s)', async (status, code, message, newKey) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(status, code, 'server detail'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(alert).not.toHaveTextContent('server detail');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second !== first).toBe(newKey);
  });

  it('shows the server validation message on the description field (B5-Q2)', async () => {
    const user = userEvent.setup({ delay: null });
    await open({
      [`POST ${TRANSFERS}`]: () =>
        errorResponse(400, 'VALIDATION_ERROR', 'description: must be at most 140 characters'),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const field = await screen.findByLabelText('Description (optional)');
    expect(field).toHaveAccessibleDescription(
      expect.stringContaining('Description must be at most 140 characters.'),
    );
    expect(field).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('on 409 WALLET_FROZEN blocks confirm, says only staff unfreeze and reloads the wallet', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: () => errorResponse(409, 'WALLET_FROZEN'),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Wallet frozen. Contact support.');
    expect(alert).toHaveTextContent(FROZEN_HINT);
    expect(screen.getByRole('button', { name: 'Confirm transfer' })).toBeDisabled();
    await waitFor(() => expect(http.callsTo('GET', '/api/v1/wallet')).toHaveLength(2));
  });

  it('shows the KYC notice when the transfer answers 403 KYC_REQUIRED', async () => {
    const user = userEvent.setup({ delay: null });
    await open({ [`POST ${TRANSFERS}`]: () => errorResponse(403, 'KYC_REQUIRED') });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    expect(await screen.findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
  });

  it('Edit returns to the amount with the values kept, and the next confirm uses a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('heading', { name: 'Amount' })).toHaveFocus();
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('1500');
    expect(screen.getByLabelText('Description (optional)')).toHaveValue('Rent');
    await enterAmount(user, '20');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const calls = http.callsTo('POST', TRANSFERS);
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
    expect(calls[1]!.body).toContain('"amount":20.00');
  });

  it('changing the recipient from the confirm step renews the key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Change recipient' }));
    await findRecipient(user, '11111111116');
    await enterAmount(user, '1500');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).not.toBe(first);
    expect(http.callsTo('POST', TRANSFERS)[1]!.body).toContain(
      '"receiverWalletNumber":"11111111116"',
    );
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['500', () => Promise.resolve(errorResponse(500, 'SYSTEM_ERROR'))],
    ['a non-JSON 504', () => Promise.resolve(new Response('Gateway Timeout', { status: 504 }))],
  ])('after %s, Edit and the same draft confirm with the SAME key', async (_name, failure) => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [failure, () => jsonResponse(201, COMPLETED_TRANSFER)],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    expect(await screen.findByText(TRANSFER_UNKNOWN_OUTCOME_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your transfers' })).toHaveAttribute(
      'href',
      '/transfers',
    );
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await enterAmount(user, '1500', 'Rent');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(first).toMatch(UUID_V4);
    expect(second).toBe(first);
  });

  it('after an unknown outcome, the same recipient found again keeps the key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByText(TRANSFER_UNKNOWN_OUTCOME_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Change recipient' }));
    await findRecipient(user);
    await enterAmount(user, '1500');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toBe(first);
  });

  it('after an unknown outcome, a changed description sends a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByText(TRANSFER_UNKNOWN_OUTCOME_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await enterAmount(user, '1500', 'Rent ');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('after RISK_BLOCKED, Edit and the same draft use a new key, with no unknown-outcome note', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(403, 'RISK_BLOCKED'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(TRANSFER_UNKNOWN_OUTCOME_MESSAGE)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await enterAmount(user, '1500');
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('"Make another transfer" with exactly the same details uses a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await user.click(await screen.findByRole('button', { name: 'Make another transfer' }));
    const again = await toConfirm(user, '1500', 'Rent');
    await user.click(again.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('"Make another transfer" starts empty and the next confirm uses a new key', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open();

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await user.click(await screen.findByRole('button', { name: 'Make another transfer' }));

    expect(screen.getByLabelText("Recipient's wallet number")).toHaveValue('');
    const again = await toConfirm(user);
    await user.click(again.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).not.toBe(first);
  });
});

function stepTexts() {
  const items = within(screen.getByRole('list', { name: 'Transfer steps' })).getAllByRole(
    'listitem',
  );
  return {
    texts: items.map((item) => item.querySelector('div')?.textContent ?? null),
    current: items.map((item) => item.getAttribute('aria-current')),
  };
}

describe('Transfer page: UI-B5 step indicator, legend and review block', () => {
  it('the Stepper shows Recipient, Details, Review, Done with the current step on every step', async () => {
    const user = userEvent.setup({ delay: null });
    await open();

    expect(stepTexts()).toEqual({
      texts: [
        'RecipientState: Current',
        'DetailsState: Not started',
        'ReviewState: Not started',
        'DoneState: Not started',
      ],
      current: ['step', null, null, null],
    });

    await findRecipient(user);
    await screen.findByRole('heading', { name: 'Amount' });
    expect(stepTexts().current).toEqual([null, 'step', null, null]);
    expect(stepTexts().texts[0]).toBe('RecipientState: Done');

    await enterAmount(user, '1500');
    expect(stepTexts()).toEqual({
      texts: [
        'RecipientState: Done',
        'DetailsState: Done',
        'ReviewState: Current',
        'DoneState: Not started',
      ],
      current: [null, null, 'step', null],
    });

    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    expect(stepTexts()).toEqual({
      texts: ['RecipientState: Done', 'DetailsState: Done', 'ReviewState: Done', 'DoneState: Done'],
      current: [null, null, null, null],
    });
  });

  it('both forms are named by the page heading and described by the required legend', async () => {
    const user = userEvent.setup({ delay: null });
    await open();

    expect(screen.getByRole('form', { name: 'Transfer' })).toHaveAccessibleDescription(
      'Fields marked * are required.',
    );
    await findRecipient(user);
    await screen.findByRole('heading', { name: 'Amount' });
    const form = screen.getByRole('form', { name: 'Transfer' });
    expect(form).toHaveAccessibleDescription('Fields marked * are required.');
    expect(within(form).getByLabelText('Amount (THB)')).toBeRequired();
    expect(within(form).getByLabelText('Description (optional)')).not.toBeRequired();
  });

  it('the review shows the amount prominently and the masked recipient, with no bank line', async () => {
    const user = userEvent.setup({ delay: null });
    await open();

    const confirm = await toConfirm(user, '1500');

    expect(confirm.getByText('1,500.00 THB')).toHaveClass('text-3xl', 'tabular-nums');
    expect(confirm.queryByText('Simulated bank (demo)')).not.toBeInTheDocument();
    expect(confirm.getByText('Somchai J.')).toBeInTheDocument();
    expect(confirm.getByText('*******2109')).toBeInTheDocument();
  });
});

describe('Transfer page: UI-B5 Escape on the review step (B5-Q1)', () => {
  it('goes back to the details like Edit, with the values kept and the same key for the same draft', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(201, COMPLETED_TRANSFER),
      ],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('alert');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('region', { name: 'Confirm your transfer' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Amount' })).toHaveFocus();
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('1500');
    expect(screen.getByLabelText('Description (optional)')).toHaveValue('Rent');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toBe(first);
  });

  it('is ignored while the confirm request is in flight', async () => {
    const user = userEvent.setup({ delay: null });
    const answer = deferred<Response>();
    const { http } = await open({ [`POST ${TRANSFERS}`]: () => answer.promise });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    await user.keyboard('{Escape}');

    expect(screen.getByRole('region', { name: 'Confirm your transfer' })).toBeInTheDocument();
    answer.resolve(jsonResponse(201, COMPLETED_TRANSFER));
    await screen.findByRole('region', { name: 'Transfer completed' });
    expect(http.callsTo('POST', TRANSFERS)).toHaveLength(1);
  });
});

describe('Transfer page: UI-B5 server field error returns to the details (B5-Q2)', () => {
  const DESCRIPTION_ERROR = () =>
    errorResponse(400, 'VALIDATION_ERROR', 'description: must be at most 140 characters');

  it('keeps the key for the unchanged draft', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [DESCRIPTION_ERROR, () => jsonResponse(201, COMPLETED_TRANSFER)],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByLabelText('Description (optional)');
    expect(stepTexts().current).toEqual([null, 'step', null, null]);
    expect(screen.getByLabelText('Amount (THB)')).toHaveValue('1500');

    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));
    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(first).toMatch(UUID_V4);
    expect(second).toBe(first);
  });

  it('sends a new key once the description is edited', async () => {
    const user = userEvent.setup({ delay: null });
    const { http } = await open({
      [`POST ${TRANSFERS}`]: [DESCRIPTION_ERROR, () => jsonResponse(201, COMPLETED_TRANSFER)],
    });

    const confirm = await toConfirm(user, '1500', 'Rent');
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    const field = await screen.findByLabelText('Description (optional)');
    await user.clear(field);
    await user.type(field, 'Rent June');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('region', { name: 'Transfer completed' });
    const [first, second] = keysOf(http);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('an amount error from the server goes to the amount field', async () => {
    const user = userEvent.setup({ delay: null });
    await open({
      [`POST ${TRANSFERS}`]: () =>
        errorResponse(400, 'VALIDATION_ERROR', 'amount: must not be null'),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const field = await screen.findByLabelText('Amount (THB)');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('Amount must not be null.'));
    await waitFor(() => expect(field).toHaveFocus());
  });
});

describe('Transfer page: UI-B5 RISK_BLOCKED link (B5-Q3) and frozen wallet (B5-Q4)', () => {
  it('RISK_BLOCKED keeps the plain message, says no money left, and links to the transfers list', async () => {
    const user = userEvent.setup({ delay: null });
    await open({ [`POST ${TRANSFERS}`]: () => errorResponse(403, 'RISK_BLOCKED') });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The transfer was refused.');
    // What happened to the money and where to turn (B13-Q1), never why (MVP-ADR-24).
    expect(alert).toHaveTextContent('No money left your wallet.');
    expect(alert).toHaveTextContent(
      'If you think this is a mistake, contact support and give the reference above.',
    );
    expect(alert).not.toHaveTextContent(/reason|score|rule|risk/i);
    expect(within(alert).getByRole('link', { name: 'See your transfers' })).toHaveAttribute(
      'href',
      '/transfers',
    );
    expect(screen.queryByText(TRANSFER_UNKNOWN_OUTCOME_MESSAGE)).not.toBeInTheDocument();
  });

  it('RISK_BLOCKED without a reference does not point at one (review 7)', async () => {
    const user = userEvent.setup({ delay: null });
    await open({
      [`POST ${TRANSFERS}`]: () =>
        jsonResponse(403, { success: false, errorCode: 'RISK_BLOCKED', message: 'Refused' }),
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No money left your wallet.');
    expect(alert).toHaveTextContent('If you think this is a mistake, contact support.');
    expect(alert).not.toHaveTextContent(/reference/i);
  });

  it('asks before leaving an unsent draft, but not on the link after RISK_BLOCKED (UI-B11, review M2)', async () => {
    const user = userEvent.setup({ delay: null });
    const { router } = await open({
      [`POST ${TRANSFERS}`]: () => errorResponse(403, 'RISK_BLOCKED'),
    });

    const confirm = await toConfirm(user);
    await user.click(screen.getAllByRole('link', { name: 'Overview' })[0]!);
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe('/transfer');

    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('link', { name: 'See your transfers' }));
    expect(router.state.location.pathname).toBe('/transfers');
    expect(screen.queryByRole('dialog', { name: 'Leave this page?' })).not.toBeInTheDocument();
  });

  it('no other error shows the link', async () => {
    const user = userEvent.setup({ delay: null });
    await open({ [`POST ${TRANSFERS}`]: () => errorResponse(409, 'INSUFFICIENT_BALANCE') });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    await screen.findByRole('alert');
    expect(screen.queryByRole('link', { name: 'See your transfers' })).not.toBeInTheDocument();
  });

  it('409 WALLET_FROZEN with a frozen reload replaces the steps with the explanation', async () => {
    const user = userEvent.setup({ delay: null });
    await open({
      [`POST ${TRANSFERS}`]: () => errorResponse(409, 'WALLET_FROZEN'),
      'GET /api/v1/wallet': [
        () => jsonResponse(200, ACTIVE_WALLET),
        () => jsonResponse(200, FROZEN_WALLET),
      ],
    });

    const confirm = await toConfirm(user);
    await user.click(confirm.getByRole('button', { name: 'Confirm transfer' }));

    expect(await screen.findByText(FROZEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm transfer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Transfer steps' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your wallet' })).toHaveAttribute(
      'href',
      '/wallet',
    );
  });
});
