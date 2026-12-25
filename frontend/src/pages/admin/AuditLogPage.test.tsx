import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_AUDIT_ACTIONS,
  AUDIT_ACTION_GROUPS,
  auditActionOptionLabel,
  COMPLIANCE_AUDIT_ACTIONS,
} from '../../api/auditLogs';
import { setSession } from '../../auth/tokenStore';
import {
  AUDIT_ACTOR_ID,
  AUDIT_RESOURCE_ID,
  LOGIN_DENIED_ENTRY,
  TRANSFER_FAILURE_ENTRY,
  WALLET_FREEZE_ENTRY,
} from '../../test/auditLogFixtures';
import { errorResponse, jsonResponse, stubFetch } from '../../test/http';
import { ADMIN, COMPLIANCE, CUSTOMER } from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import { page } from '../../test/transferFixtures';

const LIST = '/api/v1/admin/audit-logs';
const PATH = '/admin/audit-log';
// 12:00 on 21 Dec 2026 in Bangkok.
const NOW = '2026-12-21T05:00:00Z';
type Routes = Parameters<typeof stubFetch>[0];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});

function setup(token: string, routes: Routes) {
  setSession(token, 900);
  return stubFetch(routes);
}

function params(http: ReturnType<typeof stubFetch>, index: number) {
  return new URLSearchParams(http.callsTo('GET', LIST)[index]!.search);
}

async function findTable() {
  return within(await screen.findByRole('table', { name: 'Audit entries, newest first' }));
}

function setDay(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Audit log screen', () => {
  it('loads today at once: both days are today in Bangkok, to is the current time', async () => {
    const http = setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);

    expect(screen.getByRole('heading', { level: 1, name: 'Audit log' })).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toHaveValue('2026-12-21');
    expect(screen.getByLabelText('To')).toHaveValue('2026-12-21');
    expect(screen.getByRole('status')).toHaveTextContent('Loading audit entries…');
    await screen.findByText('No audit entries in this range.');
    expect(http.callsTo('GET', LIST)).toHaveLength(1);
    const sent = params(http, 0);
    expect(sent.get('from')).toBe('2026-12-21T00:00:00+07:00');
    expect(sent.get('to')).toBe('2026-12-21T05:00:00.000Z');
    expect(sent.get('page')).toBe('0');
    expect(sent.get('size')).toBe('20');
  });

  it('uses the Bangkok day, not the browser day, for the default', async () => {
    vi.setSystemTime(new Date('2026-12-21T18:30:00Z')); // 22 Dec 01:30 in Bangkok
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);

    expect(screen.getByLabelText('From')).toHaveValue('2026-12-22');
    await screen.findByText('No audit entries in this range.');
  });

  it('renders rows with Bangkok time, chips, null actor and resource ids, and no edit controls', async () => {
    setup(ADMIN, {
      [`GET ${LIST}`]: () =>
        jsonResponse(200, page([WALLET_FREEZE_ENTRY, LOGIN_DENIED_ENTRY, TRANSFER_FAILURE_ENTRY])),
    });
    renderRoute(PATH);

    const table = await findTable();
    const rows = table.getAllByRole('row');
    expect(rows).toHaveLength(4);
    const first = within(rows[1]!);
    expect(first.getByText('21 Dec 2026, 00:30')).toBeInTheDocument();
    expect(first.getAllByText('(Bangkok time)').length).toBe(1);
    expect(first.getByText('WALLET_FREEZE')).toBeInTheDocument();
    expect(first.getByText('Success')).toBeInTheDocument();
    expect(first.getByText('Staff')).toBeInTheDocument();
    expect(first.getByText(AUDIT_ACTOR_ID)).toBeInTheDocument();
    expect(first.getByText(AUDIT_RESOURCE_ID)).toBeInTheDocument();
    expect(first.getByText('corr-101')).toBeInTheDocument();
    const second = within(rows[2]!);
    expect(second.getByText('Denied')).toBeInTheDocument();
    expect(second.getByText('Anonymous')).toBeInTheDocument();
    // actorId, resourceId and correlationId are all null.
    expect(second.getAllByText('—')).toHaveLength(3);
    expect(within(rows[3]!).getByText('Failure')).toBeInTheDocument();
    for (const name of [/edit/i, /delete/i, /export/i, /remove/i]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('offers the ADMIN list only to an administrator', async () => {
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);
    await screen.findByText('No audit entries in this range.');

    const options = within(screen.getByLabelText('Action'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual([
      'All actions',
      ...AUDIT_ACTION_GROUPS.ADMIN.flatMap((g) => g.actions.map(auditActionOptionLabel)),
    ]);
    expect(options).toHaveLength(ADMIN_AUDIT_ACTIONS.length + 1);
    expect(options).toContain('Customer wallet viewed (CUSTOMER_WALLET_READ)');
    expect(options.join()).not.toMatch(/\(TRANSFER\)/);
    const groups = within(screen.getByLabelText('Action'))
      .getAllByRole('group')
      .map((g) => g.getAttribute('label'));
    expect(groups).toEqual([
      'Wallet',
      'Sign-in and sessions',
      'Security',
      'Account',
      'Customer search',
      'Audit log',
    ]);
  });

  it('offers the compliance list only to a compliance officer', async () => {
    setup(COMPLIANCE, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);
    await screen.findByText('No audit entries in this range.');

    const options = within(screen.getByLabelText('Action'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual([
      'All actions',
      ...AUDIT_ACTION_GROUPS.COMPLIANCE_OFFICER.flatMap((g) =>
        g.actions.map(auditActionOptionLabel),
      ),
    ]);
    expect(options).toHaveLength(COMPLIANCE_AUDIT_ACTIONS.length + 1);
    expect(options.join()).not.toMatch(/\(LOGIN\)/);
  });

  it('applies filters to the request, with a past To day ending at 00:00 after it', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(COMPLIANCE, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);
    await screen.findByText('No audit entries in this range.');

    setDay('From', '2026-12-10');
    setDay('To', '2026-12-12');
    await user.selectOptions(screen.getByLabelText('Action'), 'TRANSFER');
    await user.type(screen.getByLabelText('Resource'), 'TRANSFER');
    await user.type(screen.getByLabelText('Resource ID'), AUDIT_RESOURCE_ID);
    await user.type(screen.getByLabelText('Actor ID'), AUDIT_ACTOR_ID);
    await user.selectOptions(screen.getByLabelText('Outcome'), 'DENIED');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByText('No audit entries in this range.');

    expect(http.callsTo('GET', LIST)).toHaveLength(2);
    expect(Object.fromEntries(params(http, 1))).toEqual({
      from: '2026-12-10T00:00:00+07:00',
      to: '2026-12-13T00:00:00+07:00',
      action: 'TRANSFER',
      resource: 'TRANSFER',
      resourceId: AUDIT_RESOURCE_ID,
      actorId: AUDIT_ACTOR_ID,
      result: 'DENIED',
      page: '0',
      size: '20',
    });
  });

  it('refuses From after To, 32 days, and a missing day without calling the API; 31 days passes', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);
    await screen.findByText('No audit entries in this range.');
    const apply = () => user.click(screen.getByRole('button', { name: 'Apply' }));

    setDay('From', '2026-12-22');
    setDay('To', '2026-12-21');
    await apply();
    expect(screen.getByText('The To date must be on or after the From date.')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInvalid();

    setDay('From', '2026-12-01');
    setDay('To', '2027-01-01');
    await apply();
    expect(screen.getByText('The range can be at most 31 days.')).toBeInTheDocument();

    setDay('From', '');
    await apply();
    expect(screen.getByText('Enter the From date.')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toHaveFocus();
    expect(http.callsTo('GET', LIST)).toHaveLength(1);

    setDay('From', '2026-12-01');
    setDay('To', '2026-12-31');
    await apply();
    await screen.findByText('No audit entries in this range.');
    expect(screen.queryByText('The range can be at most 31 days.')).not.toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(2);
  });

  it('checks the ids and resource in the browser', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);
    await screen.findByText('No audit entries in this range.');

    await user.type(screen.getByLabelText('Resource'), 'wallet');
    await user.type(screen.getByLabelText('Resource ID'), 'abc');
    await user.type(screen.getByLabelText('Actor ID'), 'xyz');
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    expect(screen.getByText(/capital letters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a resource ID as a UUID.')).toBeInTheDocument();
    expect(screen.getByText('Enter an actor ID as a UUID.')).toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(1);
  });

  it('pages with a pager, sends the same from and to for every page, and Apply recomputes to', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 21, 2)),
        () => jsonResponse(200, page([LOGIN_DENIED_ENTRY], 1, 21, 2)),
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 21, 2)),
      ],
    });
    renderRoute(PATH);

    const pager = within(await screen.findByRole('navigation', { name: 'Audit log pages' }));
    expect(pager.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entries, page 1' })).toBeInTheDocument();

    // Time passes while the officer reads; reading the log wrote audit rows meanwhile.
    vi.setSystemTime(new Date('2026-12-21T05:10:00Z'));
    await user.click(pager.getByRole('button', { name: 'Next page' }));
    await findTable();

    expect(screen.getByRole('heading', { name: 'Entries, page 2' })).toHaveFocus();
    expect(params(http, 1).get('page')).toBe('1');
    expect(params(http, 1).get('to')).toBe('2026-12-21T05:00:00.000Z');
    expect(params(http, 1).get('to')).toBe(params(http, 0).get('to'));
    expect(params(http, 1).get('from')).toBe(params(http, 0).get('from'));

    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await findTable();
    expect(params(http, 2).get('page')).toBe('0');
    expect(params(http, 2).get('to')).toBe('2026-12-21T05:10:00.000Z');
  });

  it('Refresh starts a new search with a new to and keeps the filters', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
    });
    renderRoute(PATH);
    await findTable();

    vi.setSystemTime(new Date('2026-12-21T06:00:00Z'));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await findTable();
    expect(http.callsTo('GET', LIST)).toHaveLength(2);
    expect(params(http, 1).get('to')).toBe('2026-12-21T06:00:00.000Z');
  });

  it('keeps the rows when a Refresh fails, with a line that does not take the focus (R27)', async () => {
    const user = userEvent.setup({ delay: null });
    setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    renderRoute(PATH);
    const table = await findTable();
    const refresh = screen.getByRole('button', { name: 'Refresh' });

    await user.click(refresh);

    expect(
      await screen.findByText(/The audit entries could not be refreshed\./),
    ).toBeInTheDocument();
    expect(table.getByText('WALLET_FREEZE')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(refresh).toHaveFocus();
  });

  it('sends no second read while one is in flight, as each read is audited (R26)', async () => {
    const user = userEvent.setup({ delay: null });
    let answer: (response: Response) => void = () => {};
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
        () => new Promise<Response>((resolve) => (answer = resolve)),
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
      ],
    });
    renderRoute(PATH);
    await findTable();

    await user.dblClick(screen.getByRole('button', { name: 'Apply' }));

    expect(screen.getByRole('button', { name: 'Applying…' })).toBeDisabled();
    expect(http.callsTo('GET', LIST)).toHaveLength(2);
    answer(jsonResponse(200, page([WALLET_FREEZE_ENTRY])));
    await findTable();
    expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();

    await user.dblClick(screen.getByRole('button', { name: 'Refresh' }));
    await findTable();
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(http.callsTo('GET', LIST)).toHaveLength(3);
  });

  it('gives the focus back to Apply when the browser drops it from the disabled button', async () => {
    const user = userEvent.setup({ delay: null });
    let answer: (response: Response) => void = () => {};
    setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
        () => new Promise<Response>((resolve) => (answer = resolve)),
      ],
    });
    renderRoute(PATH);
    await findTable();

    await user.click(screen.getByRole('button', { name: 'Apply' }));
    // Chromium moves the focus off a focused button that becomes disabled. jsdom does not, and
    // ignores blur() on it, so leave the focus on the body the way the browser does.
    const stand = document.body.appendChild(document.createElement('button'));
    stand.focus();
    stand.remove();
    expect(document.body).toHaveFocus();
    answer(jsonResponse(200, page([WALLET_FREEZE_ENTRY])));

    expect(await screen.findByRole('button', { name: 'Apply' })).toHaveFocus();
  });

  it('ignores a second submit before the re-render, with the ref guard (R26)', async () => {
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
    });
    renderRoute(PATH);
    await findTable();

    const form = screen.getByRole('form', { name: 'Audit log filters' });
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await findTable();
    await screen.findByRole('button', { name: 'Apply' });
    expect(http.callsTo('GET', LIST)).toHaveLength(2);
  });

  it('enables Refresh again after a failed Refresh, and a later one clears the line', async () => {
    const user = userEvent.setup({ delay: null });
    setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
      ],
    });
    renderRoute(PATH);
    await findTable();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByText(/The audit entries could not be refreshed\./);
    const refresh = screen.getByRole('button', { name: 'Refresh' });
    expect(refresh).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();

    await user.click(refresh);
    await waitFor(() =>
      expect(
        screen.queryByText(/The audit entries could not be refreshed/),
      ).not.toBeInTheDocument(),
    );
  });

  it('disables the pager while a read is in flight (R26)', async () => {
    const user = userEvent.setup({ delay: null });
    let answer: (response: Response) => void = () => {};
    setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 41, 3)),
        () => new Promise<Response>((resolve) => (answer = resolve)),
      ],
    });
    renderRoute(PATH);
    await findTable();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    answer(jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 41, 3)));
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();
  });

  it('shows the required legend on the filter form', async () => {
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(PATH);

    expect(screen.getByRole('form', { name: 'Audit log filters' })).toHaveAccessibleDescription(
      'Fields marked * are required.',
    );
    await screen.findByText('No audit entries in this range.');
  });

  it('shows the empty state, an error with Try again, and the 400 field message without it', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => errorResponse(400, 'VALIDATION_ERROR', 'action: is not available to your role'),
        () => jsonResponse(200, page([])),
      ],
    });
    renderRoute(PATH);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side');
    expect(alert).toHaveTextContent('Reference: srv-1');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Action is not available to your role.',
    );
    // The same filters would be refused again, so only a new search is offered.
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('No audit entries in this range.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(3);
  });

  it('offers a way back from an empty page beyond the first', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 21, 2)),
        () => jsonResponse(200, page([], 1, 21, 2)),
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY], 0, 21, 2)),
      ],
    });
    renderRoute(PATH);
    await user.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('There are no entries on this page.')).toBeInTheDocument();
    expect(
      screen.getByText('Entries can move to earlier pages while you page through them.'),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Go to the first page' }));
    await findTable();
    expect(params(http, 2).get('page')).toBe('0');
  });

  it('shows no refresh on window focus: reading the log is audited', async () => {
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
    });
    renderRoute(PATH);
    await findTable();

    fireEvent.focus(window);
    expect(http.callsTo('GET', LIST)).toHaveLength(1);
  });

  it('refuses a customer without calling the API', () => {
    const http = setup(CUSTOMER, {});
    renderRoute(PATH);

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(0);
  });
});

describe('Rate limit on the audit log (spec 06 R7)', () => {
  const limited = (headers: Record<string, string>) => () =>
    jsonResponse(
      429,
      { success: false, errorCode: 'RATE_LIMITED', message: 'x', correlationId: 'srv-1' },
      headers,
    );
  const tick = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });

  beforeEach(() => {
    // The file fakes only Date; the countdown needs setTimeout too.
    vi.useRealTimers();
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(NOW));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds Apply and Refresh with "Wait N s" after a refused Refresh, then frees both', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const http = setup(ADMIN, {
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
        limited({ 'Retry-After': '2' }),
        () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])),
      ],
    });
    renderRoute(PATH);
    await findTable();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByText(/The audit entries could not be refreshed\./);
    // Chromium drops the focus from the disabled button (see the Apply focus test above).
    const stand = document.body.appendChild(document.createElement('button'));
    stand.focus();
    stand.remove();
    const waiting = screen.getAllByRole('button', { name: 'Wait 2 s' });
    expect(waiting).toHaveLength(2);
    waiting.forEach((button) => expect(button).toBeDisabled());
    await tick(1000);
    expect(screen.getAllByRole('button', { name: 'Wait 1 s' })).toHaveLength(2);
    await tick(1000);
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    // The button that started the read gets the focus back once it is enabled again.
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(http.callsTo('GET', LIST)).toHaveLength(3));
  });

  it('holds Try again after a refused first read', async () => {
    setup(ADMIN, { [`GET ${LIST}`]: limited({ 'Retry-After': '1' }) });
    renderRoute(PATH);

    await screen.findByRole('alert');
    expect(screen.getAllByRole('button', { name: 'Wait 1 s' })).toHaveLength(2);
    // The countdown's timer is set when the effects of the answer's render have run.
    await tick(0);
    await tick(1000);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
  });

  it('keeps the usual labels and enabled buttons without Retry-After', async () => {
    setup(ADMIN, { [`GET ${LIST}`]: limited({}) });
    renderRoute(PATH);

    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
  });
});

describe('Copy and links in the table (spec 06 R19, U18)', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  afterEach(() => {
    if (original) {
      Object.defineProperty(navigator, 'clipboard', original);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  function giveClipboard() {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    return writeText;
  }

  const REVIEW_ENTRY = {
    ...WALLET_FREEZE_ENTRY,
    id: 201,
    action: 'TRANSFER_REVIEW',
    resource: 'TRANSFER',
    resourceId: AUDIT_RESOURCE_ID,
  };
  const CREATE_ENTRY = {
    ...WALLET_FREEZE_ENTRY,
    id: 202,
    action: 'KYC_APPLICATION_CREATE',
    resource: 'KYC_APPLICATION',
  };

  it('copies the resource ID and the correlation ID of a row', async () => {
    const user = userEvent.setup({ delay: null });
    // After the setup: user-event installs a clipboard of its own.
    const writeText = giveClipboard();
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([WALLET_FREEZE_ENTRY])) });
    renderRoute(PATH);
    const table = await findTable();

    await user.click(table.getByRole('button', { name: 'Copy resource ID' }));
    await user.click(table.getByRole('button', { name: 'Copy correlation ID' }));
    expect(writeText).toHaveBeenNthCalledWith(1, AUDIT_RESOURCE_ID);
    expect(writeText).toHaveBeenNthCalledWith(2, 'corr-101');
  });

  it('offers no Copy for a missing id', async () => {
    giveClipboard();
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([LOGIN_DENIED_ENTRY])) });
    renderRoute(PATH);
    const table = await findTable();

    expect(table.queryByRole('button', { name: /^Copy/ })).not.toBeInTheDocument();
  });

  it('links a transfer review row for a compliance officer, and not a draft KYC step', async () => {
    setup(COMPLIANCE, {
      [`GET ${LIST}`]: () => jsonResponse(200, page([REVIEW_ENTRY, CREATE_ENTRY])),
    });
    renderRoute(PATH);
    const table = await findTable();

    const links = table.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Open the transfer review');
    expect(links[0]).toHaveAttribute('href', `/admin/transfer-reviews/${AUDIT_RESOURCE_ID}`);
  });

  it('links nothing for an administrator', async () => {
    setup(ADMIN, { [`GET ${LIST}`]: () => jsonResponse(200, page([REVIEW_ENTRY])) });
    renderRoute(PATH);
    const table = await findTable();

    expect(table.queryByRole('link')).not.toBeInTheDocument();
  });
});
