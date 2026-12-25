import { useEffect } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';
import { ConfirmDialog } from './ConfirmDialog';

/** The sign-in page: a session end or sign-out goes there and is never held back (B11-Q5). */
const SIGN_IN_PATH = '/login';

const LEAVE_TITLE = 'Leave this page?';
const LEAVE_TEXT = 'What you entered on this page has not been sent and will be lost.';

/**
 * Warns before input that has not been sent is lost (spec 06 R20, spec 07 U6; UI-B11 B11-Q4, Q5).
 * While `dirty`, an in-app navigation to another page asks first: "Stay on this page" (focused, and
 * what Escape does) keeps everything, "Leave" goes on. Reloading or closing the tab gets the
 * browser's own prompt through `beforeunload`. Never held back: a change of the search parameters
 * only (filters, pages) and the way to the sign-in page, so a session end or sign-out always
 * works. A page clears `dirty` once its input is sent; the form that held it usually unmounts.
 * The blocker reads `dirty` from the last render, so a page must not navigate in the same handler
 * that clears its input (none does): it would still be asked (UI-B11 review N1).
 *
 * The router keeps one blocker at a time, so a page renders at most one guard.
 */
export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const shouldBlock: BlockerFunction = ({ currentLocation, nextLocation }) =>
    dirty &&
    nextLocation.pathname !== currentLocation.pathname &&
    nextLocation.pathname !== SIGN_IN_PATH;
  const blocker = useBlocker(shouldBlock);
  const blocked = blocker.state === 'blocked';

  // The input was sent or cleared while the question was open: nothing is left to lose, so the
  // navigation the user asked for goes on (UI-B11 review N2).
  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty) {
      blocker.proceed();
    }
  }, [dirty, blocker]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need returnValue set; they show their own text, never this one.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  return (
    <ConfirmDialog
      open={blocked}
      title={LEAVE_TITLE}
      confirmLabel="Leave"
      cancelLabel="Stay on this page"
      tone="danger"
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    >
      {LEAVE_TEXT}
    </ConfirmDialog>
  );
}
