import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { deferred, errorResponse, jsonResponse, stubFetch } from '../../test/http';
import {
  BLOCKED_TRANSFER_ID,
  CLOSED_DETAIL,
  INVESTIGATION_ID,
  INVESTIGATION_SENDER_ID,
  OFFICER_ID,
  OPEN_DETAIL,
  OPEN_DETAIL_NO_TRANSFER,
} from '../../test/investigationFixtures';
import { COMPLIANCE } from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import {
  CLOSE_INVESTIGATION_WARNING,
  CLOSED_INVESTIGATION_MESSAGE,
  INVESTIGATION_NOT_FOUND_MESSAGE,
  NO_TRANSFER_MESSAGE,
} from './investigationText';

const DETAIL = `/api/v1/admin/investigations/${INVESTIGATION_ID}`;
const CLOSE = `${DETAIL}/close`;
const PAGE = `/admin/investigations/${INVESTIGATION_ID}`;
const OUTCOME = 'Confirmed fraud; customer contacted.';

type Routes = Parameters<typeof stubFetch>[0];

function setup(routes: Routes) {
  setSession(COMPLIANCE, 900);
  return stubFetch(routes);
}

function region(name: string) {
  return within(screen.getByRole('region', { name }));
}

/** The <dd> of a term, inside a section when given. */
function value(term: string, section?: string) {
  const scope = section ? region(section) : screen;
  const dt = scope.getByText(term, { selector: 'dt' });
  return dt.nextElementSibling as HTMLElement;
}

async function typeOutcome(user: ReturnType<typeof userEvent.setup>, text = OUTCOME) {
  await user.type(await screen.findByRole('textbox', { name: /Outcome/ }), text);
}

function dialog() {
  return within(screen.getByRole('dialog', { name: 'Close this investigation?' }));
}

describe('Investigation detail', () => {
  it('shows the investigation, assessment with rules, transfer and sender, with the close form', async () => {
    setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);

    expect(screen.getByRole('status')).toHaveTextContent('Loading the investigation…');
    expect(
      await screen.findByRole('region', { name: 'Investigation details' }),
    ).toBeInTheDocument();
    expect(value('Opened', 'Investigation details')).toHaveTextContent(
      '20 Dec 2026, 10:00 (Bangkok time)',
    );
    expect(value('Closed', 'Investigation details')).toHaveTextContent('Not closed');
    expect(value('Closed by', 'Investigation details')).toHaveTextContent('—');
    expect(value('Outcome (staff only)', 'Investigation details')).toHaveTextContent('—');
    expect(value('Investigation ID', 'Investigation details')).toHaveTextContent(INVESTIGATION_ID);

    expect(value('Score', 'Risk assessment')).toHaveTextContent('90 / 100');
    expect(value('Decision', 'Risk assessment')).toHaveTextContent('Block (BLOCK)');
    expect(value('Amount', 'Risk assessment')).toHaveTextContent('250,000.00 THB');
    expect(value('Assessed', 'Risk assessment')).toHaveTextContent(
      '20 Dec 2026, 09:59 (Bangkok time)',
    );
    const rules = within(region('Risk assessment').getByRole('table')).getAllByRole('row');
    expect(rules).toHaveLength(3);
    expect(rules[1]).toHaveTextContent('Transfer amount (TRANSFER_AMOUNT)50');
    expect(rules[2]).toHaveTextContent('New recipient (NEW_RECIPIENT)40');

    expect(value('Reference', 'Transfer')).toHaveTextContent('TRF-20261220-0007');
    expect(value('Status', 'Transfer')).toHaveTextContent('Rejected');
    expect(value('Transfer ID', 'Transfer')).toHaveTextContent(BLOCKED_TRANSFER_ID);

    expect(value('Legal name', 'Sender')).toHaveTextContent('Somchai Jaidee');
    expect(value('Customer ID', 'Sender')).toHaveTextContent(INVESTIGATION_SENDER_ID);

    expect(region('Close this investigation')).toBeDefined();
    expect(screen.getByRole('textbox', { name: /Outcome/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close investigation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to investigations' })).toHaveAttribute(
      'href',
      '/admin/investigations',
    );
  });

  it('says no transfer is recorded when the assessment has none', async () => {
    setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL_NO_TRANSFER) });
    renderRoute(PAGE);

    expect(await screen.findByRole('region', { name: 'Transfer' })).toBeInTheDocument();
    expect(region('Transfer').getByText(NO_TRANSFER_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText('Reference', { selector: 'dt' })).not.toBeInTheDocument();
    expect(value('Legal name', 'Sender')).toHaveTextContent('Somchai Jaidee');
  });

  it('shows a closed investigation with its outcome and no close form', async () => {
    setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, CLOSED_DETAIL) });
    renderRoute(PAGE);

    expect(
      await screen.findByRole('region', { name: 'Investigation details' }),
    ).toBeInTheDocument();
    expect(value('Closed', 'Investigation details')).toHaveTextContent('21 Dec 2026, 11:00');
    expect(value('Closed by', 'Investigation details')).toHaveTextContent(OFFICER_ID);
    expect(value('Outcome (staff only)', 'Investigation details')).toHaveTextContent(OUTCOME);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close investigation' })).not.toBeInTheDocument();
  });

  it('shows the generic not-found state for a 404', async () => {
    setup({ [`GET ${DETAIL}`]: () => errorResponse(404, 'NOT_FOUND') });
    renderRoute(PAGE);

    expect(await screen.findByRole('alert')).toHaveTextContent(INVESTIGATION_NOT_FOUND_MESSAGE);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows a load error with Try again, then the detail', async () => {
    const user = userEvent.setup({ delay: null });
    setup({
      [`GET ${DETAIL}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, OPEN_DETAIL),
      ],
    });
    renderRoute(PAGE);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Risk assessment' })).toBeInTheDocument();
  });
});

describe('Closing an investigation', () => {
  it('asks for confirmation, sends the outcome as typed, then shows the closed state from the answer', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: () => jsonResponse(200, CLOSED_DETAIL),
    });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));

    expect(dialog().getByText(CLOSE_INVESTIGATION_WARNING)).toBeInTheDocument();
    expect(dialog().getByText(OUTCOME)).toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(0);

    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    const done = await screen.findByText(CLOSED_INVESTIGATION_MESSAGE);
    // The success Notice around the message has the focus (UI-B10, as the B8 review screens).
    expect(done.closest('[role="status"]')).toHaveFocus();
    const [call] = http.callsTo('POST', CLOSE);
    expect(JSON.parse(call!.body!)).toEqual({ outcome: OUTCOME });
    expect(call!.headers.has('Idempotency-Key')).toBe(false);
    expect(value('Outcome (staff only)', 'Investigation details')).toHaveTextContent(OUTCOME);
    expect(value('Closed by', 'Investigation details')).toHaveTextContent(OFFICER_ID);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before leaving a typed outcome, and not after the close (UI-B11 B11-Q4)', async () => {
    const user = userEvent.setup({ delay: null });
    setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: () => jsonResponse(200, CLOSED_DETAIL),
    });
    const router = renderRoute(PAGE);

    await typeOutcome(user);
    await act(() => router.navigate('/admin'));
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe(PAGE);

    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));
    await screen.findByText(CLOSED_INVESTIGATION_MESSAGE);
    await act(() => router.navigate('/admin'));
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('sends nothing when the confirmation is cancelled', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Outcome/ })).toHaveValue(OUTCOME);
    expect(http.callsTo('POST', CLOSE)).toHaveLength(0);
  });

  it('refuses a blank outcome on the field, without a dialog or a request', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);

    await typeOutcome(user, '   ');
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));

    const field = screen.getByRole('textbox', { name: /Outcome/ });
    expect(field).toBeInvalid();
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/Enter an outcome\./);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(0);
  });

  it('takes the outcome on one line with a counter; Enter opens the confirmation (B11-Q2, Q3)', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);

    const field = await screen.findByRole('textbox', { name: /Outcome/ });
    expect(field).toHaveAccessibleDescription(/ 0 of 500 characters$/);
    await user.click(field);
    await user.paste('No fraud\nfound');
    expect(field).toHaveValue('No fraud found');
    expect(field).toHaveAccessibleDescription(/ 14 of 500 characters$/);

    await user.keyboard('{Enter}');
    expect(dialog().getByText('No fraud found')).toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(0);
  });

  it('refuses an outcome over 500 characters, and accepts exactly 500', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);

    const field = await screen.findByRole('textbox', { name: /Outcome/ });
    fireEvent.change(field, { target: { value: 'a'.repeat(501) } });
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));

    expect(field).toHaveAccessibleDescription(/at most 500 characters/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: 'a'.repeat(500) } });
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    expect(screen.getByRole('dialog', { name: 'Close this investigation?' })).toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(0);
  });

  it('shows the server field error for the outcome on the field and closes the dialog', async () => {
    const user = userEvent.setup({ delay: null });
    setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: () =>
        errorResponse(400, 'VALIDATION_ERROR', 'outcome: must contain a letter or a digit'),
    });
    renderRoute(PAGE);

    // Valid in the browser; the (mocked) server still refuses it, and its field error is shown.
    await typeOutcome(user, 'Reviewed');
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    const field = await screen.findByRole('textbox', { name: /Outcome/ });
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(/Outcome must contain a letter or a digit\./),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Reviewed');
  });

  it('on a 409 shows the message, reloads the detail and drops the form', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${DETAIL}`]: [
        () => jsonResponse(200, OPEN_DETAIL),
        () => jsonResponse(200, CLOSED_DETAIL),
      ],
      [`POST ${CLOSE}`]: () => errorResponse(409, 'INVALID_INVESTIGATION_STATE'),
    });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This investigation is no longer open.',
    );
    await waitFor(() => expect(http.callsTo('GET', DETAIL)).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
    expect(value('Closed by', 'Investigation details')).toHaveTextContent(OFFICER_ID);
    expect(screen.queryByText(CLOSED_INVESTIGATION_MESSAGE)).not.toBeInTheDocument();
  });

  it('on a 404 shows the generic not-found state', async () => {
    const user = userEvent.setup({ delay: null });
    setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: () => errorResponse(404, 'NOT_FOUND'),
    });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(INVESTIGATION_NOT_FOUND_MESSAGE);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the error on another failure, and a retry can succeed', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, CLOSED_DETAIL),
      ],
    });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    expect(await dialog().findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side',
    );
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));

    expect(await screen.findByText(CLOSED_INVESTIGATION_MESSAGE)).toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(2);
  });

  it('sends one request for a double click, and shows the button busy until the server answers', async () => {
    const user = userEvent.setup({ delay: null });
    const answer = deferred<Response>();
    const http = setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: () => answer.promise,
    });
    renderRoute(PAGE);

    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    const confirm = dialog().getByRole('button', { name: 'Yes, close it' });
    await user.dblClick(confirm);

    await waitFor(() => expect(http.callsTo('POST', CLOSE)).toHaveLength(1));
    const busy = dialog().getByRole('button', { name: 'Closing…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(dialog().getByRole('button', { name: 'Cancel' })).toBeDisabled();
    // Nothing is claimed before the server answers.
    expect(screen.queryByText(CLOSED_INVESTIGATION_MESSAGE)).not.toBeInTheDocument();

    answer.resolve(jsonResponse(200, CLOSED_DETAIL));
    expect(await screen.findByText(CLOSED_INVESTIGATION_MESSAGE)).toBeInTheDocument();
    expect(http.callsTo('POST', CLOSE)).toHaveLength(1);
  });
});

describe('Rate limit on close (spec 06 R7)', () => {
  const limited = (headers: Record<string, string>) => () =>
    jsonResponse(
      429,
      { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'srv-1' },
      headers,
    );

  afterEach(() => {
    vi.useRealTimers();
  });

  async function closeLimited(headers: Record<string, string>) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({
      [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL),
      [`POST ${CLOSE}`]: limited(headers),
    });
    renderRoute(PAGE);
    await typeOutcome(user);
    await user.click(screen.getByRole('button', { name: 'Close investigation' }));
    await user.click(dialog().getByRole('button', { name: 'Yes, close it' }));
    await dialog().findByRole('alert');
  }

  it('shows "Wait N s" on the disabled confirm button until Retry-After has passed', async () => {
    await closeLimited({ 'Retry-After': '2' });

    const button = dialog().getByRole('button', { name: 'Wait 2 s' });
    expect(button).toBeDisabled();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(button).toHaveTextContent('Wait 1 s');
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(button).toHaveTextContent('Yes, close it');
    expect(button).toBeEnabled();
  });

  it('keeps the usual label and an enabled button without Retry-After', async () => {
    await closeLimited({});

    expect(dialog().getByRole('button', { name: 'Yes, close it' })).toBeEnabled();
  });
});

describe('Order (spec 06 R10)', () => {
  it('puts the close form after the details, assessment, transfer and sender', async () => {
    setup({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });
    renderRoute(PAGE);
    const close = await screen.findByRole('button', { name: 'Close investigation' });

    for (const name of ['Investigation details', 'Risk assessment', 'Transfer', 'Sender']) {
      expect(
        screen.getByRole('region', { name }).compareDocumentPosition(close) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});
