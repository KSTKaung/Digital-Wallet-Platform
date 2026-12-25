import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { jsonResponse, stubFetch } from '../../test/http';
import {
  ADMIN,
  APPLICATION_ID,
  COMPLIANCE,
  CUSTOMER_ID,
  PENDING_DETAIL,
} from '../../test/kycReviewFixtures';
import {
  INVESTIGATION_ID,
  OPEN_DETAIL,
  OPEN_ITEM as OPEN_INVESTIGATION,
} from '../../test/investigationFixtures';
import { renderRoute } from '../../test/render';
import { page } from '../../test/transferFixtures';
import {
  PAST_DEADLINE,
  PENDING_ITEM,
  PENDING_REVIEW_DETAIL,
  RECIPIENT_ID,
  REVIEWER_ID,
  SENDER_ID,
  TRANSFER_ID,
} from '../../test/transferReviewFixtures';

// UI-B8 (documentations/08 §4H.10): the staff review screens and Wallet management on the B1
// components, the required-field legend on the staff forms, Copy on references and ids only.

const KYC_DETAIL = `GET /api/v1/admin/kyc/applications/${APPLICATION_ID}`;
const TRANSFER_DETAIL = `GET /api/v1/admin/transfer-reviews/${TRANSFER_ID}`;
const LEGEND = 'Fields marked * are required.';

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

function region(name: string) {
  return within(screen.getByRole('region', { name }));
}

/** The form's description must be the legend (WCAG 3.3.2). */
function expectLegend(form: HTMLElement) {
  const id = form.getAttribute('aria-describedby');
  expect(id).toBeTruthy();
  expect(document.getElementById(id!)).toHaveTextContent(LEGEND);
}

describe('UI-B8 staff screens', () => {
  it('groups the KYC application into cards, with Copy on the ids only', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    setSession(COMPLIANCE, 900);
    stubFetch({ [KYC_DETAIL]: () => jsonResponse(200, PENDING_DETAIL) });
    renderRoute(`/admin/kyc/${APPLICATION_ID}`);

    const applicant = await screen.findByRole('region', { name: 'Applicant' });
    expect(within(applicant).getByText('Somchai Jaidee')).toBeInTheDocument();
    expect(region('Document').getByText('Document reference (masked)')).toBeInTheDocument();
    expect(region('Review').getByText('Submitted')).toBeInTheDocument();
    const ids = region('Identifiers');
    expect(within(applicant).queryByRole('button', { name: /^Copy/ })).not.toBeInTheDocument();
    expect(region('Document').queryByRole('button', { name: /^Copy/ })).not.toBeInTheDocument();

    fireEvent.click(ids.getByRole('button', { name: 'Copy customer ID' }));
    expect(await screen.findByText('Customer ID copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(CUSTOMER_ID);
    fireEvent.click(ids.getByRole('button', { name: 'Copy application ID' }));
    expect(writeText).toHaveBeenLastCalledWith(APPLICATION_ID);
    expect(screen.getAllByRole('button', { name: /^Copy/ })).toHaveLength(2);
  });

  it('shows the KYC reject form with the legend and a danger final button', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    stubFetch({ [KYC_DETAIL]: () => jsonResponse(200, PENDING_DETAIL) });
    renderRoute(`/admin/kyc/${APPLICATION_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const reason = screen.getByRole('textbox', { name: 'Reason' });
    expectLegend(reason.closest('form')!);
    await user.type(reason, 'The document photo is unreadable');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('button', { name: 'Yes, reject the application' })).toHaveClass(
      'bg-danger-600',
    );
  });

  it('heads the transfer review with its status, amount and overdue chip; ids can be copied', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    setSession(COMPLIANCE, 900);
    stubFetch({
      [TRANSFER_DETAIL]: () =>
        jsonResponse(200, { ...PENDING_REVIEW_DETAIL, reviewExpiresAt: PAST_DEADLINE }),
    });
    renderRoute(`/admin/transfer-reviews/${TRANSFER_ID}`);

    const transfer = await screen.findByRole('region', { name: 'Transfer' });
    const headline = screen.getAllByText('45,000.00 THB').find((node) => !transfer.contains(node));
    expect(headline).toHaveClass('text-2xl', 'tabular-nums');
    expect(headline!.parentElement).toHaveTextContent('Overdue');

    fireEvent.click(within(transfer).getByRole('button', { name: 'Copy reference' }));
    expect(writeText).toHaveBeenLastCalledWith('TRF-20261121-0001');
    fireEvent.click(within(transfer).getByRole('button', { name: 'Copy transfer ID' }));
    expect(writeText).toHaveBeenLastCalledWith(TRANSFER_ID);
    fireEvent.click(region('Sender').getByRole('button', { name: "Copy sender's customer ID" }));
    expect(writeText).toHaveBeenLastCalledWith(SENDER_ID);
    fireEvent.click(
      region('Recipient').getByRole('button', { name: "Copy recipient's customer ID" }),
    );
    expect(writeText).toHaveBeenLastCalledWith(RECIPIENT_ID);
    // Never next to a name: the reference and the three ids.
    expect(screen.getAllByRole('button', { name: /^Copy/ })).toHaveLength(4);
    expect(region('Risk assessment').getByText('Weight').closest('table')).toBeInTheDocument();
  });

  it('lists the review history in the order the server sends', async () => {
    setSession(COMPLIANCE, 900);
    const entry = (action: string, recordedAt: string) => ({
      action,
      decidedBy: 'STAFF',
      requestedAction: action,
      actorUserId: REVIEWER_ID,
      reasonCategory: null,
      reason: null,
      systemReason: null,
      recordedAt,
    });
    stubFetch({
      [TRANSFER_DETAIL]: () =>
        jsonResponse(200, {
          ...PENDING_REVIEW_DETAIL,
          status: 'COMPLETED',
          history: [
            entry('APPROVE', '2026-11-21T05:00:00Z'),
            entry('REJECT', '2026-11-20T05:00:00Z'),
          ],
        }),
    });
    renderRoute(`/admin/transfer-reviews/${TRANSFER_ID}`);

    const history = await screen.findByRole('region', { name: 'Review history' });
    const items = within(within(history).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('(APPROVE)');
    expect(items[1]).toHaveTextContent('(REJECT)');
  });

  it('shows the transfer reject form with the legend and a danger final button', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(COMPLIANCE, 900);
    stubFetch({ [TRANSFER_DETAIL]: () => jsonResponse(200, PENDING_REVIEW_DETAIL) });
    renderRoute(`/admin/transfer-reviews/${TRANSFER_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const reason = screen.getByRole('textbox', { name: 'Reason' });
    expectLegend(reason.closest('form')!);
    await user.type(reason, 'Pattern matches a known scam');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('button', { name: 'Yes, reject and return the money' })).toHaveClass(
      'bg-danger-600',
    );
  });

  it('right-aligns amount and score in the transfer review queue (R17)', async () => {
    setSession(COMPLIANCE, 900);
    stubFetch({
      'GET /api/v1/admin/transfer-reviews': () => jsonResponse(200, page([PENDING_ITEM])),
    });
    renderRoute('/admin/transfer-reviews');

    const table = within(
      await screen.findByRole('table', {
        name: 'Transfers held for review, soonest deadline first',
      }),
    );
    expect(table.getByText('45,000.00 THB')).toHaveClass('text-right', 'tabular-nums');
    expect(table.getByText('70 / 100')).toHaveClass('text-right', 'tabular-nums');
  });

  it('shows the legend on both Wallet management forms', async () => {
    const user = userEvent.setup({ delay: null });
    setSession(ADMIN, 900);
    stubFetch({
      'POST /api/v1/admin/customers/search': () =>
        jsonResponse(200, {
          customerId: CUSTOMER_ID,
          maskedEmail: 's***@example.com',
          maskedLegalName: 'Somchai J.',
          accountStatus: 'ACTIVE',
          kycStatus: 'APPROVED',
          wallet: {
            maskedWalletNumber: '*******0123',
            status: 'ACTIVE',
            tier: 'BASIC',
            createdAt: '2026-11-21T03:00:00Z',
          },
        }),
    });
    renderRoute('/admin/customers');

    expectLegend(screen.getByRole('form', { name: 'Find a customer' }));
    await user.type(screen.getByLabelText('Customer email'), 'somchai@example.com');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expectLegend(await screen.findByRole('form', { name: 'Change wallet status' }));
  });
});

// UI-B10 (documentations/08 §4H.12): Investigations on the B1 components, Copy on the ids and the
// reference only (B10-Q2), the legend on the close form, tabular figures (R17).
describe('Investigation screens (UI-B10)', () => {
  const DETAIL = `/api/v1/admin/investigations/${INVESTIGATION_ID}`;

  it('groups the investigation into cards, with Copy on the ids and the reference only', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    setSession(COMPLIANCE, 900);
    stubFetch({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(`/admin/investigations/${INVESTIGATION_ID}`);

    const details = await screen.findByRole('region', { name: 'Investigation details' });
    fireEvent.click(within(details).getByRole('button', { name: 'Copy investigation ID' }));
    expect(writeText).toHaveBeenCalledWith(INVESTIGATION_ID);
    expect(region('Transfer').getByRole('button', { name: 'Copy reference' })).toBeInTheDocument();
    expect(region('Transfer').getAllByRole('button', { name: /^Copy/ })).toHaveLength(1);
    expect(
      region('Sender').getByRole('button', { name: "Copy sender's customer ID" }),
    ).toBeInTheDocument();
    expect(region('Sender').getAllByRole('button', { name: /^Copy/ })).toHaveLength(1);
    expect(region('Risk assessment').queryByRole('button', { name: /^Copy/ })).toBeNull();
    expect(region('Risk assessment').getByText('250,000.00 THB')).toHaveClass('tabular-nums');
    expect(region('Risk assessment').getByRole('cell', { name: '50' })).toHaveClass('tabular-nums');
  });

  it('shows the required legend on the close form, in a warning card', async () => {
    setSession(COMPLIANCE, 900);
    stubFetch({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(`/admin/investigations/${INVESTIGATION_ID}`);

    const close = await screen.findByRole('region', { name: 'Close this investigation' });
    expect(close).toHaveClass('bg-warning-50');
    expect(close.querySelector('form')).toHaveAccessibleDescription(
      'Fields marked * are required.',
    );
  });

  it('right-aligns the list amount and score with tabular figures', async () => {
    setSession(COMPLIANCE, 900);
    stubFetch({
      'GET /api/v1/admin/investigations': () => jsonResponse(200, page([OPEN_INVESTIGATION])),
    });
    renderRoute('/admin/investigations');

    const row = (await screen.findAllByRole('row'))[1]!;
    const cells = within(row).getAllByRole('cell');
    const amount = cells.find((cell) => cell.textContent === '250,000.00 THB')!;
    expect(amount).toHaveClass('text-right', 'tabular-nums');
    const score = cells.find((cell) => cell.textContent === '90 / 100')!;
    expect(score).toHaveClass('text-right', 'tabular-nums');
  });
});
