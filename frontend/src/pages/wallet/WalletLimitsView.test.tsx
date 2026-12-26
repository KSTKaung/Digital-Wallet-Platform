import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../test/walletFixtures';
import { LimitsTable, OperationLimits } from './WalletLimitsView';

// UI-B15 (documentations/08 §4N.5): today's used and remaining daily limit, as the server reports it.
describe('today’s usage in the limits', () => {
  it('adds the held part to "Used today" in whole satang and names it on Transfer only', () => {
    render(
      <LimitsTable
        limits={{ ...LIMITS, usedTransfer: 0.1, reservedTransfer: 0.2, remainingTransfer: 99999.7 }}
        error={null}
      />,
    );

    const table = within(screen.getByRole('table', { name: 'Your limits' }));
    const transfer = within(table.getByRole('row', { name: /Transfer/ }));
    expect(transfer.getByText('0.30 THB')).toBeInTheDocument();
    expect(transfer.getByText('includes 0.20 THB held for review')).toBeInTheDocument();
    expect(transfer.getByText('99,999.70 THB')).toBeInTheDocument();
    expect(table.getAllByText(/held for review/)).toHaveLength(1);
  });

  it('shows no held line when nothing is held, and 0.00 left once the limit is used up', () => {
    render(
      <OperationLimits
        operation="transfer"
        limits={{ ...LIMITS, usedTransfer: 100000, reservedTransfer: 0, remainingTransfer: 0 }}
        error={null}
      />,
    );

    expect(screen.getByText('Used today').nextElementSibling).toHaveTextContent('100,000.00 THB');
    expect(screen.getByText('Left today').nextElementSibling).toHaveTextContent('0.00 THB');
    expect(screen.queryByText(/held for review$/)).not.toBeInTheDocument();
  });

  it('shows the remainder the server sends, not one worked out in the browser', () => {
    render(
      <OperationLimits
        operation="withdrawal"
        limits={{ ...LIMITS, usedWithdrawal: 100, remainingWithdrawal: 1234.56 }}
        error={null}
      />,
    );

    expect(screen.getByText('Left today').nextElementSibling).toHaveTextContent('1,234.56 THB');
  });

  it('names the server’s Bangkok day, and leaves the date out when it cannot be read', () => {
    const { rerender } = render(
      <OperationLimits operation="deposit" limits={LIMITS} error={null} />,
    );
    expect(screen.getByText(/^Used today counts/)).toHaveTextContent(
      'Used today counts completed deposits on 27 Dec 2026 (Bangkok). Left today is what the daily limit still allows.',
    );

    rerender(
      <OperationLimits
        operation="deposit"
        limits={{ ...LIMITS, limitDate: 'soon' }}
        error={null}
      />,
    );
    expect(screen.getByText(/^Used today counts/)).toHaveTextContent(
      'Used today counts completed deposits. Left today is what the daily limit still allows.',
    );
  });

  it('names held transfers only where they count', () => {
    const { rerender } = render(
      <OperationLimits operation="withdrawal" limits={LIMITS} error={null} />,
    );
    expect(screen.getByText(/^Used today counts/)).toHaveTextContent(
      'Used today counts completed withdrawals on 27 Dec 2026 (Bangkok).',
    );

    rerender(<OperationLimits operation="transfer" limits={LIMITS} error={null} />);
    expect(screen.getByText(/^Used today counts/)).toHaveTextContent(
      'Used today counts completed movements and transfers held for review on 27 Dec 2026',
    );
  });
});
