import { useId, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { Field } from './Field';
import { describedBy } from './fieldIds';
import { INPUT_BORDER_CLASSES, INPUT_CLASSES, INPUT_ERROR_BORDER_CLASSES } from './TextField';

/** A run of line breaks (CR, LF or CRLF), replaced by one space in a one-line field. */
const LINE_BREAKS = /(?:\r\n|[\r\n])+/g;

/** The value a one-line field keeps: every run of line breaks becomes a single space. */
function joinLines(value: string): string {
  return value.replace(LINE_BREAKS, ' ');
}

/**
 * Joins the lines in the textarea itself and keeps the caret where it was, so a paste into the
 * middle does not throw the caret to the end when React writes the new value back.
 */
function joinInPlace(textarea: HTMLTextAreaElement): string {
  const { value, selectionStart, selectionEnd } = textarea;
  const joined = joinLines(value);
  if (joined !== value) {
    textarea.value = joined;
    textarea.setSelectionRange(
      joinLines(value.slice(0, selectionStart)).length,
      joinLines(value.slice(0, selectionEnd)).length,
    );
  }
  return joined;
}

/** The live "N / max" counter: `count` measures the text the way the server does for this field. */
export interface CharacterCounter {
  max: number;
  count: (value: string) => number;
}

/**
 * A labelled textarea. The label, hint, counter and error are all programmatically associated.
 *
 * With `singleLine` (spec 06 R6, UI-B11 B11-Q2) the text still wraps over the rows, but it can
 * never hold a line break: Enter submits the form, as in a one-line field (not while an input
 * method is composing), and a typed or pasted line break becomes a space at once, so what the user
 * sees is what is sent. The counter (B11-Q3) is linked through aria-describedby and is not a live
 * region, so it is not read out on every keystroke; over the limit it turns red, and the form's own
 * check still refuses the text on submit.
 */
export function TextAreaField({
  label,
  name,
  value,
  onChange,
  hint,
  error,
  required = false,
  rows = 3,
  singleLine = false,
  counter,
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
  singleLine?: boolean;
  counter?: CharacterCounter;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const fieldId = `${name}-${useId()}`;
  const counterId = `${fieldId}-count`;
  const fieldDescription = describedBy(fieldId, { hint, error });
  const description =
    [fieldDescription, counter ? counterId : undefined].filter(Boolean).join(' ') || undefined;
  const length = counter?.count(value) ?? 0;
  const over = counter !== undefined && length > counter.max;

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Safari sends the Enter that commits an input-method composition after compositionend, with
    // isComposing false but keyCode 229; that Enter belongs to the input method too.
    const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
    if (!singleLine || event.key !== 'Enter' || composing) {
      return;
    }
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <Field id={fieldId} label={label} hint={hint} error={error} required={required}>
      <textarea
        ref={ref}
        id={fieldId}
        name={name}
        value={value}
        rows={rows}
        onChange={(event) => onChange(singleLine ? joinInPlace(event.target) : event.target.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={description}
        className={`${INPUT_CLASSES} ${error ? INPUT_ERROR_BORDER_CLASSES : INPUT_BORDER_CLASSES}`}
      />
      {counter && (
        <p
          id={counterId}
          className={`text-right text-sm tabular-nums ${
            over ? 'font-medium text-danger-700' : 'text-slate-600'
          }`}
        >
          <span aria-hidden="true">{`${length} / ${counter.max}`}</span>
          <span className="sr-only">{`${length} of ${counter.max} characters`}</span>
        </p>
      )}
    </Field>
  );
}
