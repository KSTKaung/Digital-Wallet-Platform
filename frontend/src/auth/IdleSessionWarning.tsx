import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import {
  CLIENT_IDLE_SIGN_OUT_MS,
  getLastActivity,
  IDLE_WARNING_LEAD_MS,
  subscribeToActivity,
} from './activity';
import { useAuth } from './authContext';
import { formatTimeLeft, IDLE_WARNING_TITLE, minutesLeftSentence } from './idleText';
import { refreshForSameUser } from './refresh';
import { endSession } from './tokenStore';

/**
 * The idle-session warning (spec 07 U12, documentations/08 §4N.3 B13-Q4). Five minutes before the
 * client signs out (29 minutes after the last activity in any tab, see activity.ts), a dialog
 * counts down. "Stay signed in" (focused; Escape does the same) sends one refresh, which the server
 * counts as activity; "Sign out" signs out. At 0 the client signs out, and /login says why. The
 * times come from the end time, so a throttled background timer catches up when it runs, and a tab
 * that becomes visible checks at once. Mounted once for every signed-in user, customer or staff.
 */
export function IdleSessionWarning() {
  const { status, logout, signOutIdle } = useAuth();
  const last = useSyncExternalStore(subscribeToActivity, getLastActivity);
  const [now, setNow] = useState(() => Date.now());
  const [staying, setStaying] = useState(false);
  const signingOut = useRef(false);

  const signedIn = status === 'signedIn' && last > 0;
  const deadline = last + CLIENT_IDLE_SIGN_OUT_MS;
  const warnAt = deadline - IDLE_WARNING_LEAD_MS;
  const left = deadline - now;
  const open = signedIn && now >= warnAt;

  // One timer to the next moment that matters: the warning, the next whole second, or the end.
  useEffect(() => {
    if (!signedIn || now >= deadline) {
      // Rendered past the end: the sign-out below runs once, and no further ticks are needed.
      return;
    }
    const current = Date.now();
    let wait: number;
    if (current < warnAt) {
      wait = warnAt - current;
    } else if (current < deadline) {
      wait = (deadline - current) % 1000 || 1000;
    } else {
      // The clock passed the end before this render: one tick to show it (review 2).
      wait = 0;
    }
    const timer = window.setTimeout(() => setNow(Date.now()), wait);
    return () => window.clearTimeout(timer);
  }, [signedIn, warnAt, deadline, now]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setNow(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (signedIn && left <= 0 && !signingOut.current) {
      signingOut.current = true;
      void signOutIdle();
    }
    if (!signedIn) {
      signingOut.current = false;
    }
  }, [signedIn, left, signOutIdle]);

  const stay = () => {
    if (staying) {
      return;
    }
    setStaying(true);
    // A refused refresh or another user's token ends the session; any other failure (network,
    // 429, 5xx) leaves the warning open with the time still running.
    refreshForSameUser()
      .then((outcome) => {
        if (outcome === 'otherUser' || outcome === 'signedOut') {
          // Another user signed in elsewhere, or the server already ended the session: go to
          // /login with "session ended", never stay on a page that silently lost its session.
          endSession();
        }
      })
      .catch(() => undefined)
      .finally(() => {
        setStaying(false);
        setNow(Date.now());
      });
  };

  if (!open || left <= 0) {
    return null;
  }
  return (
    <Dialog
      open
      onClose={stay}
      title={IDLE_WARNING_TITLE}
      // "Stay signed in" is the first focusable element, so it gets the focus.
      description={
        <>
          <p aria-hidden="true">
            You will be signed out in{' '}
            <span className="font-semibold tabular-nums">{formatTimeLeft(left)}</span> because there
            has been no activity.
          </p>
          {/* Read when the dialog opens (not a live region), so not every second. */}
          <p className="sr-only">{minutesLeftSentence(left)}</p>
        </>
      }
      footer={
        <>
          <Button onClick={stay} busy={staying} busyText="Staying signed in…">
            Stay signed in
          </Button>
          <Button variant="secondary" onClick={() => void logout()} disabled={staying}>
            Sign out
          </Button>
        </>
      }
    />
  );
}
