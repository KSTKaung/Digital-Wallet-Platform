import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorNotice } from './ErrorNotice';
import { RefreshButton } from './RefreshButton';
import { RefreshFailed } from './RefreshFailed';

// UI-B14 (documentations/08 §4N.4): the shared parts of the consistency group.
describe('UI-B14 consistency', () => {
  it('one Refresh pattern: a decorative icon, "Refresh", and "Refreshing…" while busy (F15)', () => {
    const { rerender } = render(<RefreshButton busy={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Refresh' });
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(button.className).toContain('border-border-input');

    rerender(<RefreshButton busy onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled();

    rerender(<RefreshButton busy={false}>Wait 5 s</RefreshButton>);
    expect(screen.getByRole('button', { name: 'Wait 5 s' })).toBeInTheDocument();
  });

  it('a refresh failure the page already described is the same polite line (F9)', () => {
    render(
      <RefreshFailed described={{ message: 'Try again.', correlationId: 'ref-9' }} what="wallet" />,
    );

    const line = screen.getByRole('status');
    expect(line).toHaveTextContent(
      'The wallet could not be refreshed. Try again. Reference: ref-9',
    );
    expect(screen.getByText('ref-9')).toHaveClass('font-mono');
  });

  it('shows the error reference in mono (F21)', () => {
    render(<ErrorNotice error={{ message: 'Refused', correlationId: 'srv-1' }} />);
    expect(screen.getByText('srv-1')).toHaveClass('font-mono');
  });
});
