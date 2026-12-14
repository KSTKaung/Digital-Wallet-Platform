import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast';

function Trigger({ message = 'Copied', tone = 'success' as const }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show({ tone, message })}>
      Fire
    </button>
  );
}

function renderToasts() {
  return render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
}

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders an empty polite live region from the start, without adding a status role', () => {
    const { container } = renderToasts();
    const region = container.querySelector('[aria-live="polite"]');
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('announces a toast in the live region and dismisses it manually', async () => {
    const { container } = renderToasts();
    await userEvent.click(screen.getByRole('button', { name: 'Fire' }));
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('Copied');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });

  it('dismisses itself after 5 seconds', () => {
    vi.useFakeTimers();
    renderToasts();
    act(() => {
      screen.getByRole('button', { name: 'Fire' }).click();
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });

  it('stays while focused or hovered and gets its full time again after', () => {
    vi.useFakeTimers();
    renderToasts();
    act(() => {
      screen.getByRole('button', { name: 'Fire' }).click();
    });
    const dismiss = screen.getByRole('button', { name: 'Dismiss notification' });
    act(() => {
      dismiss.focus();
      vi.advanceTimersByTime(10_000);
    });
    expect(dismiss).toHaveFocus();
    act(() => {
      dismiss.blur();
      vi.advanceTimersByTime(4999);
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
    const toast = dismiss.parentElement as HTMLElement;
    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByText('Copied')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });

  it('shows at most three, dropping the oldest', () => {
    function Many() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => {
            for (const n of [1, 2, 3, 4]) toast.show({ tone: 'info', message: `Message ${n}` });
          }}
        >
          Many
        </button>
      );
    }
    render(
      <ToastProvider>
        <Many />
      </ToastProvider>,
    );
    act(() => {
      screen.getByRole('button', { name: 'Many' }).click();
    });
    expect(screen.queryByText('Message 1')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Dismiss notification' })).toHaveLength(3);
  });

  it('throws a clear error outside a provider', () => {
    vi.spyOn(globalThis.console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger />)).toThrow('useToast must be used inside a <ToastProvider>.');
  });
});
