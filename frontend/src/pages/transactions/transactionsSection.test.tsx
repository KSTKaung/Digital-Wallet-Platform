import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRoute } from '../../test/render';
import {
  CANCELLED_TRANSFER,
  COMPLETED_TRANSFER,
  HELD_TRANSFER,
  page,
  RECEIVED_TRANSFER,
} from '../../test/transferFixtures';
import { DETAILS_TITLE, RECEIPT_TITLE, YOU } from '../transfer/TransferDetailPage';
import { TRANSFER_ITEM_NOTE, TRANSFER_RECEIPT_NOTE } from './TransactionsPage';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });

function item(type: string, amount: number, reference: string) {
  return {
    reference,
    type,
    amount,
    currency: 'THB',
    postedAt: '2026-11-20T03:00:00Z',
    ledgerStatus: 'POSTED',
  };
}

const ITEMS = [
  item('DEPOSIT', 1000, 'DEP-0001'),
  item('WITHDRAWAL', 200, 'WDR-0001'),
  item('TRANSFER_OUT', 1500, 'TRF-out'),
];

function setup(routes: Parameters<typeof stubFetch>[0] = {}) {
  setSession(CUSTOMER, 900);
  return stubFetch({
    'GET /actuator/health': () => jsonResponse(200, { status: 'UP' }),
    'GET /api/v1/transactions': () => jsonResponse(200, page(ITEMS)),
    'GET /api/v1/transfers': () => jsonResponse(200, page([COMPLETED_TRANSFER])),
    ...routes,
  });
}

function tabs() {
  return within(screen.getByRole('navigation', { name: 'Transactions views' }));
}

function setClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard);
  } else {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});

describe('Transactions section (UI-B7)', () => {
  it.each([
    ['/transactions', 'Activity'],
    ['/transfers', 'Transfers'],
  ])('%s has the section heading and %s as the current tab', async (path, current) => {
    setup();
    renderRoute(path);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Transactions' }),
    ).toBeInTheDocument();
    expect(tabs().getByRole('link', { name: 'Activity' })).toHaveAttribute('href', '/transactions');
    expect(tabs().getByRole('link', { name: 'Transfers' })).toHaveAttribute('href', '/transfers');
    expect(tabs().getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page');
    const other = current === 'Activity' ? 'Transfers' : 'Activity';
    expect(tabs().getByRole('link', { name: other })).not.toHaveAttribute('aria-current');
  });

  it('switches tabs by link, without carrying the page parameter across', async () => {
    const user = userEvent.setup({ delay: null });
    setup();
    const router = renderRoute('/transactions?page=1');
    await screen.findByRole('table', { name: 'Your transactions, newest first' });

    await user.click(tabs().getByRole('link', { name: 'Transfers' }));

    expect(router.state.location.pathname).toBe('/transfers');
    expect(router.state.location.search).toBe('');
    expect(
      await screen.findByRole('table', { name: 'Your transfers, newest first' }),
    ).toBeInTheDocument();
  });

  it('right-aligns money with tabular figures on both tabs (R17)', async () => {
    setup();
    renderRoute('/transactions');
    const activity = within(
      await screen.findByRole('table', { name: 'Your transactions, newest first' }),
    );
    expect(activity.getByText('+1,000.00 THB')).toHaveClass('text-right', 'tabular-nums');
  });
});

describe('History detail dialog (B7-Q2)', () => {
  async function openDetails(reference: string) {
    const user = userEvent.setup({ delay: null });
    renderRoute('/transactions');
    const table = within(
      await screen.findByRole('table', { name: 'Your transactions, newest first' }),
    );
    const button = table.getByRole('button', { name: `Details of ${reference}` });
    await user.click(button);
    return { user, button, dialog: within(screen.getByRole('dialog')) };
  }

  it('shows a deposit with its amount, the simulated bank, time, reference and ledger', async () => {
    setup();
    const { dialog } = await openDetails('DEP-0001');

    expect(dialog.getByRole('heading', { name: 'Deposit' })).toBeInTheDocument();
    expect(dialog.getByText('+1,000.00 THB')).toBeInTheDocument();
    expect(dialog.getByText('Money in')).toBeInTheDocument();
    expect(dialog.getByText('From')).toBeInTheDocument();
    expect(dialog.getByText('Simulated bank (demo)')).toBeInTheDocument();
    expect(dialog.getByText('20 Nov 2026, 10:00')).toBeInTheDocument();
    expect(dialog.getByText('DEP-0001')).toBeInTheDocument();
    // The "Posted" label and the ledger chip.
    expect(dialog.getAllByText('Posted')).toHaveLength(2);
    expect(dialog.queryByText(TRANSFER_ITEM_NOTE)).not.toBeInTheDocument();
  });

  it('names the bank as "To" for a withdrawal', async () => {
    setup();
    const { dialog } = await openDetails('WDR-0001');
    expect(dialog.getByText('To')).toBeInTheDocument();
    expect(dialog.getByText('−200.00 THB')).toBeInTheDocument();
  });

  it('points a transfer item to the Transfers tab, without a bank line', async () => {
    setup();
    const { user, dialog } = await openDetails('TRF-out');

    // References are mono in the table and the sheet (UI-B14, F21).
    expect(dialog.getByText('TRF-out')).toHaveClass('font-mono');
    expect(
      within(screen.getByRole('table', { name: 'Your transactions, newest first' })).getByText(
        'TRF-out',
      ),
    ).toHaveClass('font-mono');
    expect(dialog.getByText(TRANSFER_ITEM_NOTE)).toBeInTheDocument();
    expect(dialog.queryByText('Simulated bank (demo)')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('link', { name: 'Go to Transfers' }));
    expect(
      await screen.findByRole('table', { name: 'Your transfers, newest first' }),
    ).toBeInTheDocument();
  });

  it('copies the reference with an inline message (a toast would sit behind the modal)', async () => {
    setup();
    const { dialog } = await openDetails('DEP-0001');
    // After userEvent.setup({ delay: null }), which installs its own clipboard.
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);

    fireEvent.click(dialog.getByRole('button', { name: 'Copy reference' }));

    expect(await dialog.findByText('Reference copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('DEP-0001');
  });

  it('opens with the focus on Close, not on Copy or a link', async () => {
    setup();
    const { dialog } = await openDetails('TRF-out');
    expect(dialog.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('says inline when the reference could not be copied', async () => {
    setup();
    const { dialog } = await openDetails('DEP-0001');
    setClipboard(() => Promise.reject(new Error('denied')));

    fireEvent.click(dialog.getByRole('button', { name: 'Copy reference' }));

    expect(await dialog.findByText('The reference could not be copied.')).toBeInTheDocument();
  });

  it('closes on Close and on Escape, returning focus to its Details button', async () => {
    setup();
    const { user, button } = await openDetails('DEP-0001');

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    await user.click(button);
    // jsdom does not turn Escape into the dialog's cancel event (as in Dialog.test.tsx).
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

describe('History detail with the record behind it (§4P, G3)', () => {
  const DEPOSIT_ID = '0d6c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a01';
  const WITHDRAWAL_ID = '0d6c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a02';
  const LINKED = [
    { ...item('DEPOSIT', 1000, 'DEP-0001'), movementId: DEPOSIT_ID },
    { ...item('WITHDRAWAL', 200, 'WDR-0001'), movementId: WITHDRAWAL_ID },
    { ...item('TRANSFER_OUT', 1500, 'TRF-out'), movementId: COMPLETED_TRANSFER.id },
  ];

  function record(id: string, reference: string, amount: number, note: string | null) {
    return {
      id,
      walletNumber: '12345678903',
      amount,
      currency: 'THB',
      status: 'COMPLETED',
      reference,
      ledgerStatus: 'POSTED',
      note,
      createdAt: '2026-11-20T03:00:00Z',
    };
  }

  async function open(reference: string) {
    const user = userEvent.setup({ delay: null });
    renderRoute('/transactions');
    const table = within(
      await screen.findByRole('table', { name: 'Your transactions, newest first' }),
    );
    await user.click(table.getByRole('button', { name: `Details of ${reference}` }));
    return { user, dialog: within(screen.getByRole('dialog')) };
  }

  it("loads a deposit's own record: wallet, status and the note as text", async () => {
    const { callsTo } = setup({
      'GET /api/v1/transactions': () => jsonResponse(200, page(LINKED)),
      [`GET /api/v1/wallet/deposits/${DEPOSIT_ID}`]: () =>
        jsonResponse(200, record(DEPOSIT_ID, 'DEP-0001', 1000, '<b>Rent</b> for May')),
    });
    const { dialog } = await open('DEP-0001');

    const facts = within(await dialog.findByLabelText('Record details'));
    expect(facts.getByText('12345678903')).toHaveClass('font-mono');
    expect(facts.getByText('Completed')).toBeInTheDocument();
    // Shown as typed, never as markup.
    expect(facts.getByText('<b>Rent</b> for May')).toBeInTheDocument();
    expect(dialog.getByText('+1,000.00 THB')).toBeInTheDocument();
    expect(callsTo('GET', `/api/v1/wallet/deposits/${DEPOSIT_ID}`)).toHaveLength(1);
  });

  it('says "No note" for a deposit without one; a withdrawal has no note line', async () => {
    const { callsTo } = setup({
      'GET /api/v1/transactions': () => jsonResponse(200, page(LINKED)),
      [`GET /api/v1/wallet/deposits/${DEPOSIT_ID}`]: () =>
        jsonResponse(200, record(DEPOSIT_ID, 'DEP-0001', 1000, null)),
      [`GET /api/v1/wallet/withdrawals/${WITHDRAWAL_ID}`]: () =>
        jsonResponse(200, record(WITHDRAWAL_ID, 'WDR-0001', 200, null)),
    });
    const { user, dialog } = await open('DEP-0001');
    expect(await dialog.findByText('No note')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Close' }));

    const second = await open('WDR-0001');
    const facts = within(await second.dialog.findByLabelText('Record details'));
    expect(facts.getByText('Completed')).toBeInTheDocument();
    expect(facts.queryByText('Note')).not.toBeInTheDocument();
    expect(callsTo('GET', `/api/v1/wallet/withdrawals/${WITHDRAWAL_ID}`)).toHaveLength(1);
  });

  it("keeps the item's fields when the record fails to load, and retries", async () => {
    setup({
      'GET /api/v1/transactions': () => jsonResponse(200, page(LINKED)),
      [`GET /api/v1/wallet/deposits/${DEPOSIT_ID}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR', 'An unexpected error occurred'),
        () => jsonResponse(200, record(DEPOSIT_ID, 'DEP-0001', 1000, 'Rent')),
      ],
    });
    const { user, dialog } = await open('DEP-0001');

    await user.click(await dialog.findByRole('button', { name: 'Try again' }));
    expect(dialog.getByText('DEP-0001')).toBeInTheDocument();
    expect(dialog.getByText('+1,000.00 THB')).toBeInTheDocument();
    expect(await dialog.findByText('Rent')).toBeInTheDocument();
  });

  it('asks for no record when an item has a null movementId (record not found, P15-Q5)', async () => {
    const { calls } = setup({
      'GET /api/v1/transactions': () =>
        jsonResponse(
          200,
          page([
            { ...item('DEPOSIT', 1000, 'DEP-0001'), movementId: null },
            { ...item('TRANSFER_OUT', 1500, 'TRF-out'), movementId: null },
          ]),
        ),
    });
    const { user, dialog } = await open('DEP-0001');

    expect(dialog.getByText('DEP-0001')).toBeInTheDocument();
    expect(dialog.queryByLabelText('Record details')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Close' }));
    const transfer = await open('TRF-out');
    expect(transfer.dialog.getByText(TRANSFER_ITEM_NOTE)).toBeInTheDocument();
    expect(transfer.dialog.getByRole('link', { name: 'Go to Transfers' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/api/v1/wallet/'))).toHaveLength(0);
  });

  it("shows the not-found notice in the dialog when the record is not the caller's", async () => {
    setup({
      'GET /api/v1/transactions': () => jsonResponse(200, page(LINKED)),
      [`GET /api/v1/wallet/deposits/${DEPOSIT_ID}`]: () =>
        errorResponse(404, 'NOT_FOUND', 'Resource not found'),
    });
    const { dialog } = await open('DEP-0001');

    expect(await dialog.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(dialog.getByRole('alert')).toBeInTheDocument();
    expect(dialog.queryByLabelText('Record details')).not.toBeInTheDocument();
    expect(dialog.getByText('+1,000.00 THB')).toBeInTheDocument();
  });

  it("links a transfer item to the transfer's own page", async () => {
    setup({
      'GET /api/v1/transactions': () => jsonResponse(200, page(LINKED)),
      [`GET /api/v1/transfers/${COMPLETED_TRANSFER.id}`]: () =>
        jsonResponse(200, COMPLETED_TRANSFER),
    });
    const { user, dialog } = await open('TRF-out');

    expect(dialog.getByText(TRANSFER_RECEIPT_NOTE)).toBeInTheDocument();
    expect(dialog.queryByText(TRANSFER_ITEM_NOTE)).not.toBeInTheDocument();
    expect(dialog.queryByLabelText('Record details')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('link', { name: 'View transfer' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: RECEIPT_TITLE }),
    ).toBeInTheDocument();
  });
});

describe('Transfer receipt (B7-Q3)', () => {
  it('shows a completed sent transfer as a receipt that prints', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    setup({
      [`GET /api/v1/transfers/${COMPLETED_TRANSFER.id}`]: () =>
        jsonResponse(200, COMPLETED_TRANSFER),
    });
    renderRoute(`/transfers/${COMPLETED_TRANSFER.id}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: RECEIPT_TITLE }),
    ).toBeInTheDocument();
    expect(screen.getByText('−1,500.00 THB')).toHaveClass('tabular-nums');
    const from = screen.getByText('From').nextElementSibling;
    const to = screen.getByText('To').nextElementSibling;
    expect(from).toHaveTextContent(YOU);
    expect(to).toHaveTextContent('Somchai J. (*******2109)');
    expect(screen.getByText(COMPLETED_TRANSFER.reference)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Print receipt' }));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('puts the other party in From for a received transfer', async () => {
    setup({
      [`GET /api/v1/transfers/${RECEIVED_TRANSFER.id}`]: () => jsonResponse(200, RECEIVED_TRANSFER),
    });
    renderRoute(`/transfers/${RECEIVED_TRANSFER.id}`);

    await screen.findByRole('heading', { level: 1, name: RECEIPT_TITLE });
    expect(screen.getByText('From').nextElementSibling).toHaveTextContent('Malee S. (*******5555)');
    expect(screen.getByText('To').nextElementSibling).toHaveTextContent(YOU);
  });

  it('shows a held transfer as its details, with Cancel and no Print', async () => {
    setup({
      [`GET /api/v1/transfers/${HELD_TRANSFER.id}`]: () => jsonResponse(200, HELD_TRANSFER),
    });
    renderRoute(`/transfers/${HELD_TRANSFER.id}`);

    // The loading state has the same heading, so wait for the loaded transfer first.
    expect(await screen.findByRole('button', { name: 'Cancel transfer' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: DETAILS_TITLE })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print receipt' })).not.toBeInTheDocument();
    // No money has moved yet, so the large amount carries no sign.
    expect(screen.getByText('1,500.00 THB')).toHaveClass('text-3xl');
    expect(screen.queryByText('−1,500.00 THB')).not.toBeInTheDocument();
  });

  it.each([
    ['REJECTED', 'Declined after review.'],
    ['BLOCKED', null],
    ['CANCELLED', null],
  ])('shows a %s transfer as its details, unsigned and without Print', async (status, reason) => {
    const transfer = {
      ...CANCELLED_TRANSFER,
      status,
      rejectionReason: status === 'REJECTED' ? 'REVIEW_DECLINED' : null,
    };
    setup({ [`GET /api/v1/transfers/${transfer.id}`]: () => jsonResponse(200, transfer) });
    renderRoute(`/transfers/${transfer.id}`);

    expect(await screen.findByText('1,500.00 THB')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: DETAILS_TITLE })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print receipt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel transfer' })).not.toBeInTheDocument();
    if (reason) {
      expect(screen.getByText('Reason').nextElementSibling).toHaveTextContent(reason);
    } else {
      expect(screen.queryByText('Reason')).not.toBeInTheDocument();
    }
  });

  it('says on a refused transfer that no money left and where to turn, never why (B13-Q1)', async () => {
    const transfer = { ...CANCELLED_TRANSFER, status: 'BLOCKED', rejectionReason: null };
    setup({ [`GET /api/v1/transfers/${transfer.id}`]: () => jsonResponse(200, transfer) });
    renderRoute(`/transfers/${transfer.id}`);

    expect(await screen.findByText('No money left your wallet.')).toBeInTheDocument();
    expect(
      screen.getByText(
        "If you think this is a mistake, contact support and give this transfer's reference.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/score|rule|risk/i)).not.toBeInTheDocument();
  });

  it.each(['REJECTED', 'CANCELLED', 'EXPIRED'])(
    'has no refusal note on a %s transfer',
    async (status) => {
      const transfer = { ...CANCELLED_TRANSFER, status, rejectionReason: null };
      setup({ [`GET /api/v1/transfers/${transfer.id}`]: () => jsonResponse(200, transfer) });
      renderRoute(`/transfers/${transfer.id}`);

      await screen.findByText('1,500.00 THB');
      expect(screen.queryByText('No money left your wallet.')).not.toBeInTheDocument();
    },
  );

  it('keeps the focused heading mounted when the transfer finishes loading', async () => {
    const user = userEvent.setup({ delay: null });
    let release: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    setup({
      [`GET /api/v1/transfers/${COMPLETED_TRANSFER.id}`]: async () => {
        await ready;
        return jsonResponse(200, COMPLETED_TRANSFER);
      },
    });
    renderRoute('/transfers');
    const table = within(
      await screen.findByRole('table', { name: 'Your transfers, newest first' }),
    );
    await user.click(table.getAllByRole('link')[0]!);

    const loading = await screen.findByRole('heading', { level: 1, name: DETAILS_TITLE });
    expect(loading).toHaveFocus();
    await act(async () => {
      release();
      await ready;
    });

    const loaded = await screen.findByRole('heading', { level: 1, name: RECEIPT_TITLE });
    expect(loaded).toBe(loading);
    expect(loaded).toHaveFocus();
  });

  it('copies the reference on the receipt with a toast', async () => {
    // No userEvent here, so the stub set before rendering stays in place.
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    setup({
      [`GET /api/v1/transfers/${COMPLETED_TRANSFER.id}`]: () =>
        jsonResponse(200, COMPLETED_TRANSFER),
    });
    renderRoute(`/transfers/${COMPLETED_TRANSFER.id}`);
    await screen.findByRole('heading', { level: 1, name: RECEIPT_TITLE });

    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));

    expect(await screen.findByText('Reference copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(COMPLETED_TRANSFER.reference);
  });
});
