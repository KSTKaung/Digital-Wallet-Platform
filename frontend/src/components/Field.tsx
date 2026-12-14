import type { ReactNode } from 'react';
import { fieldErrorId, fieldHintId } from './fieldIds';
import { AlertIcon } from './icons';

/**
 * Label, hint, control and error of one form field. The required marker sits next to the label,
 * not inside it, so the control's accessible name is exactly the label text; the marker is
 * decorative (aria-hidden) because the control itself carries `required`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  children,
}: {
  /** Id of the control; the label points at it and the hint/error ids derive from it. */
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  /** The control row (input, select, textarea, optional trailing button). */
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-1">
        <label htmlFor={id} className="block text-sm font-medium text-slate-900">
          {label}
        </label>
        {required && (
          <span aria-hidden="true" className="text-sm font-medium text-danger-700">
            *
          </span>
        )}
      </div>
      {hint && (
        <div id={fieldHintId(id)} className="text-sm text-slate-600">
          {hint}
        </div>
      )}
      {children}
      {error && (
        <p
          id={fieldErrorId(id)}
          className="flex items-start gap-1.5 text-sm font-medium text-danger-700"
        >
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
