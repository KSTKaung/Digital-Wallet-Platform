import { describeError, type DescribedError, type ErrorOverrides } from '../api/errorMessages';

type RefreshFailedProps = { what: string } & (
  | { error: unknown; overrides?: ErrorOverrides; described?: never }
  | { described: DescribedError; error?: never; overrides?: never }
);

/**
 * A failed refresh above data that stays on screen, with the reference for support. Takes the raw
 * error, or one a page already described (spec 07 F9), so every refresh failure is this one line.
 */
export function RefreshFailed(props: RefreshFailedProps) {
  const described =
    props.described !== undefined ? props.described : describeError(props.error, props.overrides);
  return (
    <p role="status" className="text-sm font-medium text-danger-700">
      The {props.what} could not be refreshed. {described.message}
      {described.correlationId && (
        <>
          {' '}
          Reference: <span className="font-mono">{described.correlationId}</span>
        </>
      )}
    </p>
  );
}
