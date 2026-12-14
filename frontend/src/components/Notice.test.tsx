import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorNotice, InfoNotice, LoadErrorNotice } from './ErrorNotice';
import { Notice } from './Notice';

describe('Notice', () => {
  it('is an alert for danger and a status for the other tones', () => {
    render(
      <>
        <Notice tone="danger">Danger</Notice>
        <Notice tone="info">Info</Notice>
        <Notice tone="success">Success</Notice>
        <Notice tone="warning">Warning</Notice>
      </>,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Danger');
    expect(screen.getAllByRole('status')).toHaveLength(3);
  });

  it('shows a title and keeps its icon decorative', () => {
    const { container } = render(
      <Notice tone="warning" title="Heads up">
        Body
      </Notice>,
    );
    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('accepts an explicit role, a class name and a tab index', () => {
    render(
      <Notice tone="info" role="alert" tabIndex={-1} className="extra">
        Body
      </Notice>,
    );
    const notice = screen.getByRole('alert');
    expect(notice).toHaveClass('extra');
    expect(notice).toHaveAttribute('tabindex', '-1');
  });
});

describe('ErrorNotice and InfoNotice', () => {
  it('ErrorNotice is a focused alert with the message and reference', () => {
    render(<ErrorNotice error={{ message: 'Nope', correlationId: 'abc' }}>More</ErrorNotice>);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveFocus();
    expect(alert).toHaveTextContent('Nope');
    expect(alert).toHaveTextContent('Reference: abc');
    expect(alert).toHaveTextContent('More');
  });

  it('ErrorNotice omits the reference when there is none', () => {
    render(<ErrorNotice error={{ message: 'Nope' }} />);
    expect(screen.getByRole('alert')).not.toHaveTextContent('Reference');
  });

  it('LoadErrorNotice describes a raw error', () => {
    render(<LoadErrorNotice error={new Error('x')} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('InfoNotice is a status', () => {
    render(<InfoNotice>Saved</InfoNotice>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });
});
