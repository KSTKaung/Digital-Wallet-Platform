import { useId, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Field } from './Field';
import { describedBy } from './fieldIds';

export interface TextFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'tel' | 'password' | 'date';
  autoComplete: string;
  /** Shown under the label and linked through aria-describedby. */
  hint?: ReactNode;
  /** Field error; marks the input invalid and is linked through aria-describedby. */
  error?: string;
  required?: boolean;
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  maxLength?: number;
  /** Upper bound for a date input ("YYYY-MM-DD"); a hint only, the server checks. */
  max?: string;
  readOnly?: boolean;
  ref?: Ref<HTMLInputElement>;
  /** Rendered after the input (e.g. a show-password toggle). */
  trailing?: ReactNode;
  /** Id of the input, for controls that point at it (aria-controls). */
  id?: string;
  /** Extra classes for the input only (e.g. monospace for a one-time code). */
  inputClassName?: string;
}

/** Shared control classes. `:read-only` also matches `<select>`, so the read-only tint (a variant,
 * so it wins over `bg-white`) is added by
 * TextField only, from its `readOnly` prop. */
export const INPUT_CLASSES =
  'block w-full rounded-md border bg-white px-3 py-2 text-base text-slate-900 shadow-xs focus:outline-2 focus:outline-offset-1 focus:outline-primary-600';

/** Border colour for a control: the error colour while it has an error. */
export const INPUT_BORDER_CLASSES = 'border-border-input';
export const INPUT_ERROR_BORDER_CLASSES = 'border-danger-600';

/** A labelled input. The label, hint and error are all programmatically associated. */
export function TextField({
  label,
  name,
  value,
  onChange,
  type = 'text',
  autoComplete,
  hint,
  error,
  required = false,
  inputMode,
  maxLength,
  max,
  readOnly,
  ref,
  trailing,
  id,
  inputClassName,
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? `${name}-${generatedId}`;

  return (
    <Field id={inputId} label={label} hint={hint} error={error} required={required}>
      <div className="flex gap-2">
        <input
          ref={ref}
          id={inputId}
          name={name}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          inputMode={inputMode}
          maxLength={maxLength}
          max={max}
          readOnly={readOnly}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, { hint, error })}
          className={`${INPUT_CLASSES} ${error ? INPUT_ERROR_BORDER_CLASSES : INPUT_BORDER_CLASSES}${
            readOnly ? ' read-only:bg-slate-50' : ''
          }${inputClassName ? ` ${inputClassName}` : ''}`}
        />
        {trailing}
      </div>
    </Field>
  );
}
