import type { ReactNode } from 'react';
import type { DescribedError } from '../api/errorMessages';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { ErrorNotice } from './ErrorNotice';

/**
 * Confirm / cancel dialog. While `busy` it cannot be dismissed and Cancel is disabled. An `error`
 * from the confirmed action is shown inside the dialog. The server decides the outcome; this
 * only asks the user to confirm.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  busyText,
  error,
  errorChildren,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  busyText?: string;
  error?: DescribedError | null;
  /** Shown inside the error notice (for example a link to fix the cause). */
  errorChildren?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={children}
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone} onClick={onConfirm} busy={busy} busyText={busyText}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {error && <ErrorNotice error={error}>{errorChildren}</ErrorNotice>}
    </Dialog>
  );
}
