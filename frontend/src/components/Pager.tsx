import { Button } from './Button';

/**
 * Previous and next buttons with "Page N of M" for a paged list (doc 02 §1.5). `page` is 1-based;
 * `totalPages` is the server's count. Hidden when everything fits on one page.
 */
export function Pager({
  label,
  page,
  totalPages,
  onPage,
  disabled = false,
}: {
  label: string;
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  /** Both buttons disabled, e.g. while a read is in flight (the Audit log, spec 06 R26). */
  disabled?: boolean;
}) {
  if (totalPages <= 1 && page <= 1) {
    return null;
  }
  const last = Math.max(totalPages, 1);
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-3">
      <Button
        onClick={() => onPage(Math.min(page - 1, last))}
        disabled={disabled || page <= 1}
        variant="secondary"
      >
        Previous page
      </Button>
      <p className="text-sm">
        Page {page} of {last}
      </p>
      <Button
        onClick={() => onPage(page + 1)}
        disabled={disabled || page >= totalPages}
        variant="secondary"
      >
        Next page
      </Button>
    </nav>
  );
}
