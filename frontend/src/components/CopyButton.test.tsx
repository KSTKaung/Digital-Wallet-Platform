import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyButton } from './CopyButton';
import { ToastProvider } from './Toast';

function setClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  if (original) {
    Object.defineProperty(navigator, 'clipboard', original);
  } else {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});

function renderButton(props: { value: string | null; inline?: boolean }) {
  return render(
    <ToastProvider>
      <CopyButton label="reference" {...props} />
    </ToastProvider>,
  );
}

describe('CopyButton', () => {
  it('copies and confirms in a toast', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard(writeText);
    renderButton({ value: 'TRF-1' });

    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));

    expect(await screen.findByText('Reference copied.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('TRF-1');
  });

  it('says when the copy failed, inline when asked', async () => {
    setClipboard(() => Promise.reject(new Error('denied')));
    renderButton({ value: 'TRF-1', inline: true });

    fireEvent.click(screen.getByRole('button', { name: 'Copy reference' }));

    const message = await screen.findByText('The reference could not be copied.');
    expect(message.parentElement).toHaveAttribute('aria-live', 'polite');
  });

  it('announces a second copy again, as a new node in the live region', async () => {
    setClipboard(vi.fn(() => Promise.resolve()));
    renderButton({ value: 'TRF-1', inline: true });
    const button = screen.getByRole('button', { name: 'Copy reference' });

    fireEvent.click(button);
    const first = await screen.findByText('Reference copied.');
    fireEvent.click(button);

    await vi.waitFor(() => expect(first).not.toBeInTheDocument());
    expect(screen.getByText('Reference copied.')).toBeInTheDocument();
  });

  it('renders nothing without a clipboard or without a value', () => {
    setClipboard(undefined);
    const { unmount } = renderButton({ value: 'TRF-1' });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    setClipboard(vi.fn(() => Promise.resolve()));
    renderButton({ value: null });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
