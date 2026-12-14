import { useId, type ReactNode, type Ref } from 'react';
import { Field } from './Field';
import { describedBy } from './fieldIds';
import { INPUT_BORDER_CLASSES, INPUT_CLASSES, INPUT_ERROR_BORDER_CLASSES } from './TextField';

/** A labelled textarea. The label, hint and error are all programmatically associated. */
export function TextAreaField({
  label,
  name,
  value,
  onChange,
  hint,
  error,
  required = false,
  rows = 3,
  ref,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown under the label and linked through aria-describedby. */
  hint?: ReactNode;
  /** Field error; marks the textarea invalid and is linked through aria-describedby. */
  error?: string;
  required?: boolean;
  rows?: number;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const fieldId = `${name}-${useId()}`;

  return (
    <Field id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        ref={ref}
        id={fieldId}
        name={name}
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, { hint, error })}
        className={`${INPUT_CLASSES} ${error ? INPUT_ERROR_BORDER_CLASSES : INPUT_BORDER_CLASSES}`}
      />
    </Field>
  );
}
