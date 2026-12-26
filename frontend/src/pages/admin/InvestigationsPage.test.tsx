import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import { errorResponse, jsonResponse, stubFetch } from '../../test/http';
import {
  CLOSED_INVESTIGATION_ID,
  CLOSED_ITEM,
  INVESTIGATION_ID,
  OPEN_ITEM,
} from '../../test/investigationFixtures';
import { COMPLIANCE } from '../../test/kycReviewFixtures';
import { renderRoute } from '../../test/render';
import { page } from '../../test/transferFixtures';

const LIST = '/api/v1/admin/investigations';
type Routes = Parameters<typeof stubFetch>[0];

function setup(routes: Routes) {
  setSession(COMPLIANCE, 900);
  return stubFetch(routes);
}

async function findTable() {
  return within(await screen.findByRole('table', { name: 'Investigations, newest first' }));
}

describe('Investigations list', () => {
  it('opens on Open, asks for status=OPEN and lists amount, score, Bangkok time and a link', async () => {
    const http = setup({ [`GET ${LIST}`]: () => jsonResponse(200, page([OPEN_ITEM])) });
    renderRoute('/admin/investigations');

    expect(screen.getByRole('status')).toHaveTextContent('Loading investigations…');
    const table = await findTable();
    const rows = table.getAllByRole('row');
    expect(rows).toHaveLength(2);
    const row = within(rows[1]!);
    expect(row.getByText('20 Dec 2026, 10:00')).toBeInTheDocument();
    expect(row.getByText('Open')).toBeInTheDocument();
    expect(row.getByText('250,000.00 THB')).toBeInTheDocument();
    expect(row.getByText('90 / 100')).toBeInTheDocument();
    expect(row.getByText('Not closed')).toBeInTheDocument();
    expect(row.getByRole('link', { name: /^Review of the investigation/ })).toHaveAttribute(
      'href',
      `/admin/investigations/${INVESTIGATION_ID}`,
    );
    expect(screen.getByLabelText('Status')).toHaveValue('OPEN');
    expect(screen.getByRole('heading', { name: 'Open, page 1' })).toBeInTheDocument();
    expect(http.callsTo('GET', LIST)[0]!.search).toBe('?page=0&size=20&status=OPEN');
    expect(
      screen.queryByRole('navigation', { name: 'Investigation pages' }),
    ).not.toBeInTheDocument();
  });

  it('filters through ?status=: All sends no status, Closed sends CLOSED, Open clears the parameter', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([OPEN_ITEM])),
        () => jsonResponse(200, page([OPEN_ITEM, CLOSED_ITEM])),
        () => jsonResponse(200, page([CLOSED_ITEM])),
        () => jsonResponse(200, page([OPEN_ITEM])),
      ],
    });
    const router = renderRoute('/admin/investigations');
    await (await findTable()).findByText('250,000.00 THB');

    await user.selectOptions(screen.getByLabelText('Status'), 'ALL');
    const all = await findTable();
    expect(await all.findByText('1,234.50 THB')).toBeInTheDocument();
    expect(all.getAllByRole('row')).toHaveLength(3);
    expect(router.state.location.search).toBe('?status=ALL');
    expect(http.callsTo('GET', LIST)[1]!.search).toBe('?page=0&size=20');
    expect(screen.getByRole('heading', { name: 'All, page 1' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Status'), 'CLOSED');
    const closed = await findTable();
    expect(await closed.findByText('1,234.50 THB')).toBeInTheDocument();
    // The column header and the status chip.
    expect(closed.getAllByText('Closed')).toHaveLength(2);
    expect(closed.getByText('19 Dec 2026, 12:30')).toBeInTheDocument();
    expect(closed.getByRole('link', { name: /^Details of the investigation/ })).toHaveAttribute(
      'href',
      `/admin/investigations/${CLOSED_INVESTIGATION_ID}`,
    );
    expect(http.callsTo('GET', LIST)[2]!.search).toBe('?page=0&size=20&status=CLOSED');

    await user.selectOptions(screen.getByLabelText('Status'), 'OPEN');
    await (await findTable()).findByText('250,000.00 THB');
    expect(router.state.location.search).toBe('');
    expect(http.callsTo('GET', LIST)[3]!.search).toBe('?page=0&size=20&status=OPEN');
  });

  it('reads an unknown ?status= as Open', async () => {
    const http = setup({ [`GET ${LIST}`]: () => jsonResponse(200, page([OPEN_ITEM])) });
    renderRoute('/admin/investigations?status=open');

    await findTable();
    expect(http.callsTo('GET', LIST)[0]!.search).toBe('?page=0&size=20&status=OPEN');
    expect(screen.getByLabelText('Status')).toHaveValue('OPEN');
  });

  it('pages through ?page= keeping the filter, and a new filter starts at page 1', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([CLOSED_ITEM], 0, 21, 2)),
        () => jsonResponse(200, page([{ ...CLOSED_ITEM, score: 77 }], 1, 21, 2)),
        () => jsonResponse(200, page([OPEN_ITEM])),
      ],
    });
    const router = renderRoute('/admin/investigations?status=CLOSED');

    const pager = within(await screen.findByRole('navigation', { name: 'Investigation pages' }));
    expect(pager.getByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(pager.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByText('77 / 100')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=CLOSED&page=2');
    expect(http.callsTo('GET', LIST)[1]!.search).toBe('?page=1&size=20&status=CLOSED');
    expect(screen.getByRole('heading', { name: 'Closed, page 2' })).toHaveFocus();

    await user.selectOptions(screen.getByLabelText('Status'), 'OPEN');
    expect(router.state.location.search).toBe('');
    expect(http.callsTo('GET', LIST)[2]!.search).toBe('?page=0&size=20&status=OPEN');
  });

  it.each([
    ['OPEN', '/admin/investigations', 'There are no open investigations.'],
    ['CLOSED', '/admin/investigations?status=CLOSED', 'There are no closed investigations.'],
    ['ALL', '/admin/investigations?status=ALL', 'There are no investigations.'],
  ])('says so when the %s list is empty', async (_filter, path, message) => {
    setup({ [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    renderRoute(path);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('offers a way back from an empty page beyond the first', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${LIST}`]: [
        () => jsonResponse(200, page([], 4, 3, 1)),
        () => jsonResponse(200, page([OPEN_ITEM])),
      ],
    });
    const router = renderRoute('/admin/investigations?page=5');

    // An EmptyState with the first-page action (UI-B14, F20).
    expect(await screen.findByText('There are no investigations on this page.')).toHaveClass(
      'font-semibold',
    );
    await user.click(screen.getByRole('button', { name: 'Go to the first page' }));
    await findTable();
    expect(router.state.location.search).toBe('');
    expect(http.callsTo('GET', LIST)[0]!.search).toBe('?page=4&size=20&status=OPEN');
  });

  it('shows the error with Try again, and loads on retry', async () => {
    const user = userEvent.setup({ delay: null });
    const http = setup({
      [`GET ${LIST}`]: [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, page([OPEN_ITEM])),
      ],
    });
    renderRoute('/admin/investigations');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side');
    expect(alert).toHaveTextContent('Reference: srv-1');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await findTable();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(http.callsTo('GET', LIST)).toHaveLength(2);
  });

  it('explains a refused role with the staff text', async () => {
    setup({ [`GET ${LIST}`]: () => errorResponse(403, 'FORBIDDEN') });
    renderRoute('/admin/investigations');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your staff role does not allow this action.',
    );
  });
});
