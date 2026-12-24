import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';
import { Dialog } from './Dialog';
import { useFocusOn } from './formHooks';

function Harness({ dismissible = true }: { dismissible?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Sure?"
        description="This is described."
        dismissible={dismissible}
        footer={
          <button type="button" onClick={() => setOpen(false)}>
            Done
          </button>
        }
      >
        <input aria-label="Field" />
      </Dialog>
    </>
  );
}

// jsdom does not turn the Escape key into the dialog's `cancel` event, so fire that event.
function pressEscape() {
  return fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
}

describe('Dialog', () => {
  it('opens with focus inside, labelled and described', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog', { name: 'Sure?' });
    expect(dialog).toHaveAccessibleDescription('This is described.');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByLabelText('Field')).toHaveFocus();
  });

  it('Escape closes it and returns focus to the opener', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    expect(pressEscape()).toBe(false); // default prevented: the app decides
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closing from a footer button also returns focus', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(opener).toHaveFocus();
  });

  it('ignores Escape when not dismissible', async () => {
    render(<Harness dismissible={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(pressEscape()).toBe(false); // default prevented: the app decides
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('focuses initialFocusRef when given', () => {
    const ref = { current: null as HTMLButtonElement | null };
    render(
      <Dialog open onClose={() => undefined} title="T" initialFocusRef={ref}>
        <button type="button">First</button>
        <button
          type="button"
          ref={(el) => {
            ref.current = el;
          }}
        >
          Second
        </button>
      </Dialog>,
    );
    expect(screen.getByRole('button', { name: 'Second' })).toHaveFocus();
  });

  it('reports a close the browser did on its own (no cancel event)', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    act(() => {
      (screen.getByRole('dialog') as HTMLDialogElement).close();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('reopens after a browser close while it may not be dismissed', async () => {
    render(<Harness dismissible={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    act(() => {
      dialog.close();
    });
    expect(dialog.open).toBe(true);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('returns focus to the opener when it unmounts while open', async () => {
    function Unmounting() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setShown(true)}>
            Open
          </button>
          {shown && (
            <Dialog open onClose={() => undefined} title="T">
              <button type="button" onClick={() => setShown(false)}>
                Remove
              </button>
            </Dialog>
          )}
        </>
      );
    }
    render(<Unmounting />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('under StrictMode, mounted open, still returns focus to the opener', async () => {
    function Mounting() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setShown(true)}>
            Open
          </button>
          {shown && (
            <Dialog open onClose={() => setShown(false)} title="T">
              <button type="button" onClick={() => setShown(false)}>
                Done
              </button>
            </Dialog>
          )}
        </>
      );
    }
    render(
      <StrictMode>
        <Mounting />
      </StrictMode>,
    );
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(opener).toHaveFocus();
  });

  it('leaves the focus where the page moved it when closing (no return to the opener)', async () => {
    // As Wallet management does after a 200: close the dialog and focus a result notice in the
    // same update. The dialog's cleanup must not take the focus back to the opener.
    function MovesFocus() {
      const [open, setOpen] = useState(false);
      const [done, setDone] = useState(false);
      const noticeRef = useRef<HTMLParagraphElement>(null);
      useFocusOn(noticeRef, done);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          {done && (
            <p ref={noticeRef} tabIndex={-1}>
              Done.
            </p>
          )}
          <Dialog
            open={open}
            onClose={() => setOpen(false)}
            title="Sure?"
            footer={
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setDone(true);
                }}
              >
                Confirm
              </button>
            }
          />
        </>
      );
    }
    const user = userEvent.setup({ delay: null });
    render(<MovesFocus />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Done.')).toHaveFocus();
  });

  it('calls onClose on Escape directly', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="T">
        <button type="button">x</button>
      </Dialog>,
    );
    expect(pressEscape()).toBe(false); // default prevented: the app decides
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ConfirmDialog', () => {
  function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Cancel transfer?"
        confirmLabel="Yes, cancel"
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      >
        It cannot be undone.
      </ConfirmDialog>,
    );
    return { onConfirm, onCancel };
  }

  it('calls onConfirm and onCancel', async () => {
    const { onConfirm, onCancel } = setup({ tone: 'danger' });
    expect(screen.getByRole('dialog', { name: 'Cancel transfer?' })).toHaveAccessibleDescription(
      'It cannot be undone.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('uses a custom cancel label and Escape cancels', async () => {
    const { onCancel } = setup({ cancelLabel: 'Keep it' });
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeInTheDocument();
    expect(pressEscape()).toBe(false); // default prevented: the app decides
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('while busy disables both buttons, shows busyText and ignores Escape', async () => {
    const { onCancel, onConfirm } = setup({ busy: true, busyText: 'Cancelling…' });
    const confirm = screen.getByRole('button', { name: 'Cancelling…' });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(pressEscape()).toBe(false); // default prevented: the app decides
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows an error as an alert inside the dialog', () => {
    setup({ error: { message: 'It failed', correlationId: 'c1' } });
    const alert = screen.getByRole('alert');
    expect(screen.getByRole('dialog')).toContainElement(alert);
    expect(alert).toHaveTextContent('It failed');
  });
});
