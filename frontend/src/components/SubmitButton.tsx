// The submit button and the shared link style (spec 06: helpers live beside the components they style).
import type { ReactNode } from 'react';
import { Button } from './Button';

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
