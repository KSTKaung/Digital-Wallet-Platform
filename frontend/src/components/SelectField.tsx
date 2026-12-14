import { useId, type ReactNode } from 'react';
import { Field } from './Field';
import { describedBy } from './fieldIds';
import { INPUT_BORDER_CLASSES, INPUT_CLASSES, INPUT_ERROR_BORDER_CLASSES } from './TextField';

export interface SelectOption<V extends string> {
  value: V;
  label: string;
}

/** A labelled native select; hint and error are linked through aria-describedby. */
export function SelectField<V extends string>({
  label,
  name,
  value,
  onChange,
  options,
  hint,
  error,
  required = false,
}: {
  label: string;
  name: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly SelectOption<V>[];
  hint?: ReactNode;
  error?: string;
  required?: boolean;
}) {
  const selectId = `${name}-${useId()}`;

  return (
    <Field id={selectId} label={label} hint={hint} error={error} required={required}>
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value as V)}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(selectId, { hint, error })}
        className={`${INPUT_CLASSES} ${error ? INPUT_ERROR_BORDER_CLASSES : INPUT_BORDER_CLASSES}`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
