/**
 * The client's view of session activity, for the idle-session warning (spec 07 U12,
 * documentations/08 §4N.3 B13-Q4, Q5). The server ends a session after 30 minutes without an
 * authenticated request (MVP-ADR-23, `app.auth.session.idle-timeout`) and stays the authority:
 * this clock only lets the client warn first and sign out no later than the server would.
 *
 * Activity is what the server counts: an authenticated request, and a login or refresh (each
 * touches the session). The server writes `last_seen_at` at most once a minute
 * (`last-seen-write-interval`), so its clock can trail the last request by up to a minute; the
 * client signs out a minute early to stay inside it. Typing and clicks are not activity: the server
 * never sees them.
 *
 * Tabs share the time over a BroadcastChannel (a number only, never stored), so working in one
 * tab keeps the others quiet. Without BroadcastChannel each tab keeps its own clock.
 */

/** MVP-ADR-23: the server's idle timeout. Change it together with the backend value. */
export const SERVER_IDLE_TIMEOUT_MS = 30 * 60_000;
/** The server's `last-seen-write-interval`: how far its clock can trail the last request. */
export const SERVER_LAST_SEEN_LAG_MS = 60_000;
/** The client signs out this long after the last activity: 29 minutes. */
export const CLIENT_IDLE_SIGN_OUT_MS = SERVER_IDLE_TIMEOUT_MS - SERVER_LAST_SEEN_LAG_MS;
/** The warning opens this long before the client signs out: 5 minutes (B13-Q4). */
export const IDLE_WARNING_LEAD_MS = 5 * 60_000;

const CHANNEL_NAME = 'wallet-session-activity';
/** How far ahead of this tab's clock another tab's time may be (clock skew between tabs). */
const MAX_FUTURE_SKEW_MS = 60_000;

let lastActivity = 0;
let signingOut = 0;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null | undefined;

function emit() {
  for (const listener of [...listeners]) {
    listener();
  }
}

function update(at: number): boolean {
  if (!Number.isFinite(at) || at <= lastActivity || at > Date.now() + MAX_FUTURE_SKEW_MS) {
    return false;
  }
  lastActivity = at;
  emit();
  return true;
}

function sharedChannel(): BroadcastChannel | null {
  if (channel !== undefined) {
    return channel;
  }
  channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null;
  channel?.addEventListener('message', (event: MessageEvent) => {
    const at: unknown = (event.data as { at?: unknown } | null)?.at;
    if (typeof at === 'number') {
      update(at);
    }
  });
  return channel;
}

/** Called for every request the server counts as activity. */
export function recordActivity(at: number = Date.now()): void {
  if (signingOut > 0) {
    // The refresh and logout of a sign-out are not the user's activity: broadcasting them would
    // restart the other tabs' clocks on a session that is about to end (UI-B13 review 1).
    return;
  }
  if (update(at)) {
    sharedChannel()?.postMessage({ at });
  }
}

/** Runs a sign-out without counting its requests as activity. */
export async function withoutActivity<T>(task: () => Promise<T>): Promise<T> {
  signingOut += 1;
  try {
    return await task();
  } finally {
    signingOut -= 1;
  }
}

/** This tab's session ended: its clock starts again with the next session (review L3). */
export function forgetActivity(): void {
  lastActivity = 0;
  emit();
}

/** The time of the last activity in any tab (0 before the first). */
export function getLastActivity(): number {
  sharedChannel();
  return lastActivity;
}

/** For useSyncExternalStore. */
export function subscribeToActivity(listener: () => void): () => void {
  sharedChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tests only: forget the time and drop the channel. */
export function resetActivity(): void {
  lastActivity = 0;
  signingOut = 0;
  channel?.close();
  channel = undefined;
}
