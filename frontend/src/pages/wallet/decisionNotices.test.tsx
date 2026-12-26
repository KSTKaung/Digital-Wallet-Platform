import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { KYC_REQUIRED_MESSAGE } from '../../components/KycRequiredNotice';
import { observeTransfer } from '../../decisions/decisionWatch';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import { COMPLETED_TRANSFER, HELD_TRANSFER, page } from '../../test/transferFixtures';
import { ACTIVE_WALLET } from '../../test/walletFixtures';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const health = () => jsonResponse(200, { status: 'UP' });
const noWallet = () => errorResponse(404, 'WALLET_NOT_FOUND', 'No wallet');
const kyc =
  (status: string, walletCreated = false) =>
  () =>
    jsonResponse(200, { status, applicationId: 'a1', verificationLevel: 'BASIC', walletCreated });
const emptyHistory = () =>
  jsonResponse(200, { items: [], page: { page: 0, size: 100, totalElements: 0, totalPages: 0 } });
const HELD_PATH = `/api/v1/transfers/${HELD_TRANSFER.id}`;
const APPROVED_TEXT = 'Your KYC application was approved. Your wallet is ready.';

function balance() {
  return within(screen.getByRole('region', { name: 'Balance' }));
}

describe('Overview KYC notice by status (B13-Q3)', () => {
  it.each([
    ['DRAFT', 'Your KYC application is not sent yet.', 'Continue your application'],
    ['PENDING_REVIEW', 'We are reviewing your KYC application.', 'See your application'],
    ['REJECTED', 'Your KYC application was not approved.', 'See why'],
  ])('names a %s application and links to /kyc', async (status, message, link) => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': noWallet,
      'GET /api/v1/kyc/status': kyc(status),
    });
    renderRoute('/');

    expect(await balance().findByText(message)).toBeInTheDocument();
    expect(balance().getByRole('link', { name: link })).toHaveAttribute('href', '/kyc');
  });

  it('keeps the generic notice with no application, or when the status cannot be read', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': noWallet,
      'GET /api/v1/kyc/status': () => errorResponse(500, 'SYSTEM_ERROR'),
    });
    renderRoute('/');

    expect(await balance().findByText(KYC_REQUIRED_MESSAGE)).toBeInTheDocument();
  });

  it('announces an approval seen happen, and shows the wallet', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': [noWallet, () => jsonResponse(200, ACTIVE_WALLET)],
      'GET /api/v1/kyc/status': [kyc('PENDING_REVIEW'), kyc('APPROVED', true)],
      'GET /api/v1/transactions': emptyHistory,
    });
    renderRoute('/');
    await balance().findByText('We are reviewing your KYC application.');
    expect(screen.queryByText(APPROVED_TEXT)).not.toBeInTheDocument();

    fireEvent.focus(window);

    expect(await screen.findByText(APPROVED_TEXT)).toBeInTheDocument();
    expect(await balance().findByText('Available balance')).toBeInTheDocument();
  });

  it('does not announce an approval it never saw pending', async () => {
    setSession(CUSTOMER, 900);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
      'GET /api/v1/transactions': emptyHistory,
    });
    renderRoute('/');

    await balance().findByText('Available balance');
    expect(screen.queryByText(APPROVED_TEXT)).not.toBeInTheDocument();
  });
});

describe('Held transfer decided (B13-Q3)', () => {
  it('the Overview reads no transfer while none is known held', async () => {
    setSession(CUSTOMER, 900);
    const http = stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
      'GET /api/v1/transactions': emptyHistory,
    });
    renderRoute('/');

    await balance().findByText('Available balance');
    expect(http.calls.filter((call) => call.path.startsWith('/api/v1/transfers'))).toHaveLength(0);
  });

  it('the Overview reads a known held transfer and shows its decision until dismissed', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(CUSTOMER, 900);
    observeTransfer(HELD_TRANSFER);
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/wallet': () => jsonResponse(200, ACTIVE_WALLET),
      'GET /api/v1/transactions': emptyHistory,
      [`GET ${HELD_PATH}`]: () => jsonResponse(200, { ...HELD_TRANSFER, status: 'REJECTED' }),
    });
    renderRoute('/');

    const text = `Your transfer ${HELD_TRANSFER.reference} was rejected after review. The held amount is back in your available balance.`;
    const notice = (await screen.findByText(text)).closest('[role="status"]') as HTMLElement;
    expect(within(notice).getByRole('link', { name: 'Open the transfer' })).toHaveAttribute(
      'href',
      HELD_PATH.replace('/api/v1', ''),
    );
    await user.click(within(notice).getByRole('button', { name: `Dismiss: ${text}` }));
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it('the Transfers tab shows a decision seen on a later read, and none for a cancel', async () => {
    setSession(CUSTOMER, 900);
    const cancelled = {
      ...COMPLETED_TRANSFER,
      id: 'c1',
      reference: 'TRF-C',
      status: 'PENDING_REVIEW',
    };
    stubFetch({
      'GET /actuator/health': health,
      'GET /api/v1/transfers': [
        () => jsonResponse(200, page([HELD_TRANSFER, cancelled])),
        () =>
          jsonResponse(
            200,
            page([
              { ...HELD_TRANSFER, status: 'COMPLETED', ledgerStatus: 'POSTED' },
              { ...cancelled, status: 'CANCELLED' },
            ]),
          ),
      ],
    });
    renderRoute('/transfers');
    await screen.findAllByText('Held for review');

    fireEvent.focus(window);

    expect(
      await screen.findByText(`Your transfer ${HELD_TRANSFER.reference} was approved and sent.`),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Held for review')).not.toBeInTheDocument());
    expect(screen.queryByText(/Your transfer TRF-C/)).not.toBeInTheDocument();
  });
});
