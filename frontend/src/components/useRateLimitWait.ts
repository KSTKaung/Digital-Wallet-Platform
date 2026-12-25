import { useCallback } from 'react';
import { ApiError } from '../api/client';
import { useCountdown } from './formHooks';

/**
 * The wait after a `429` on a staff action (spec 06 R7, spec 07 U15; UI-B12 B12-Q1). Only a 429
 * that carries `Retry-After` starts the countdown; without it the error text alone explains the
 * wait, and nothing is disabled. While `waiting`, the action's button shows `label(…)`, "Wait N s",
 * and is disabled; the server still enforces the real limit.
 */
export function useRateLimitWait() {
  const { seconds, start } = useCountdown(0);

  /** Starts the countdown when `caught` is a 429 with Retry-After; returns whether it did. */
  const startFrom = useCallback(
    (caught: unknown): boolean => {
      if (
        caught instanceof ApiError &&
        caught.status === 429 &&
        caught.retryAfterSeconds !== undefined
      ) {
        start(caught.retryAfterSeconds);
        return true;
      }
      return false;
    },
    [start],
  );

  const waiting = seconds > 0;
  /** The button text: "Wait N s" while waiting, otherwise `text`. */
  const label = (text: string) => (waiting ? `Wait ${seconds} s` : text);

  return { waiting, seconds, startFrom, label };
}
