// The shared class helpers / hook live beside the components they style, as the spec requires.
/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';
import { Button, buttonClasses } from './Button';

export const PRIMARY_BUTTON_CLASSES = buttonClasses({ variant: 'primary' });

export const SECONDARY_BUTTON_CLASSES = buttonClasses({ variant: 'secondary' });

export const LINK_CLASSES =
  'rounded text-primary-700 underline underline-offset-4 hover:text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';

/**
 * Form submit button. While `busy` it is disabled and shows `busyText`; the form's submit handler
 * (useSubmitGuard) also refuses a second submit, so a double click sends one request.
 */
export function SubmitButton({
  busy,
  busyText,
  children,
  className,
}: {
  busy: boolean;
  busyText: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Button type="submit" variant="primary" busy={busy} busyText={busyText} className={className}>
      {children}
    </Button>
  );
}
