import { Button, type ButtonProps } from './Button';
import { RefreshIcon } from './icons';

/**
 * The one Refresh pattern (spec 07 F15, documentations/08 §4N.4 B14-Q3): a small secondary button
 * with a decorative icon, "Refresh", and "Refreshing…" while its read runs. `children` replaces
 * the word only where a page needs another label (the Audit log's "Wait N s").
 */
export function RefreshButton({
  busy,
  children = 'Refresh',
  ...rest
}: Omit<ButtonProps, 'variant' | 'size' | 'busyText'> & { busy: boolean }) {
  return (
    <Button {...rest} variant="secondary" size="sm" busy={busy} busyText="Refreshing…">
      <RefreshIcon className="h-4 w-4" />
      {children}
    </Button>
  );
}
