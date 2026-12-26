export const IDLE_WARNING_TITLE = 'Are you still there?';

/** "4:59": minutes and seconds left, rounded up so 0:00 shows only at the end. */
export function formatTimeLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** The screen-reader sentence, from the time actually left (a tab can open it late; review 6). */
export function minutesLeftSentence(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const unit = minutes === 1 ? 'minute' : 'minutes';
  return `You will be signed out within ${minutes} ${unit} because there has been no activity.`;
}
