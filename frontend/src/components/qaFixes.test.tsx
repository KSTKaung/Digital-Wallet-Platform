import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { LimitsTable, OperationLimits } from '../pages/wallet/WalletLimitsView';
import { LIMITS } from '../test/walletFixtures';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import { Pager } from './Pager';
import { RefreshFailed } from './RefreshFailed';

// UI-B10 QA pass (documentations/08 §4H.12 step 4): the shared parts the audit found.
describe('UI-B10 QA fixes', () => {
  it('announces a failed refresh politely, without an alert (F1)', () => {
    render(
      <RefreshFailed
        error={new ApiError(500, 'SYSTEM_ERROR', 'Refused', 'ref-1')}
        what="investigation"
      />,
    );

    const line = screen.getByRole('status');
    expect(line).toHaveTextContent('The investigation could not be refreshed.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the route error page without dark classes or error details', () => {
    render(<RouteErrorPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByText('This page could not be shown. Please try again.')).toBeInTheDocument();
    expect(screen.getByText('Portfolio demo — simulated money only.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reload the home page' })).toHaveAttribute('href', '/');
  });

  it('right-aligns the limits with tabular figures (F6)', () => {
    render(<LimitsTable limits={LIMITS} error={null} />);

    const table = screen.getByRole('table', { name: 'Your limits' });
    const cells = within(table).getAllByRole('cell');
    expect(cells.length).toBe(15);
    for (const cell of cells) {
      expect(cell).toHaveClass('text-right', 'tabular-nums');
    }
  });

  it('uses tabular figures for one operation too (F6)', () => {
    const { container } = render(
      <OperationLimits operation="deposit" limits={LIMITS} error={null} />,
    );

    const values = container.querySelectorAll('dd');
    expect(values).toHaveLength(5);
    values.forEach((value) => expect(value).toHaveClass('tabular-nums'));
  });

  it('disables both pager buttons while a read is in flight (F12)', () => {
    const onPage = vi.fn();
    render(<Pager label="Pages" page={2} totalPages={3} onPage={onPage} disabled />);

    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});
