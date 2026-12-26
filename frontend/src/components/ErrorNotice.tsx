import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Notice } from './Notice';
import { describeError, type DescribedError, type ErrorOverrides } from '../api/errorMessages';

/**
 * Error summary for a failed request: announced (role="alert") and focused when it appears or
 * changes, with the correlation id as a reference for support (doc 02 §1.7). It refocuses when the
 * `error` object changes (a layout effect: in the same commit that renders the notice, so it is
 * never shown unfocused), so pass a stable object (state, a constant, or LoadErrorNotice), never
 * one built during render, or every re-render steals the focus.
 */
export function ErrorNotice({ error, children }: { error: DescribedError; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    ref.current?.focus();
  }, [error]);

  return (
    <Notice
      ref={ref}
      tone="danger"
      role="alert"
      tabIndex={-1}
      className="focus:outline-2 focus:outline-offset-2 focus:outline-danger-700"
    >
      <p className="font-medium">{error.message}</p>
      {error.correlationId && (
        <p className="text-sm">
          Reference: <span className="font-mono">{error.correlationId}</span>
        </p>
      )}
      {children}
    </Notice>
  );
}

/**
 * ErrorNotice for a raw error kept in state (a failed load): the description is memoised on the
 * error, so a re-render with the same error keeps the focus where the user put it.
 */
export function LoadErrorNotice({
  error,
  overrides,
  children,
}: {
  error: unknown;
  /** Per-screen wording (describeError); pass a module constant so the memo holds. */
  overrides?: ErrorOverrides;
  children?: ReactNode;
}) {
  const described = useMemo(() => describeError(error, overrides), [error, overrides]);
  return <ErrorNotice error={described}>{children}</ErrorNotice>;
}

/** A neutral or success message (role="status", announced politely). */
export function InfoNotice({ children }: { children: ReactNode }) {
  return <Notice tone="info">{children}</Notice>;
}
