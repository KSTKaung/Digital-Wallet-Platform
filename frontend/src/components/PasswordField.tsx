import { useId, useState } from 'react';
import { buttonClasses } from './Button';
import { TextField, type TextFieldProps } from './TextField';

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing' | 'inputMode' | 'id'> & {
  autoComplete: 'current-password' | 'new-password';
};

/** A password input with a show/hide toggle. The value is never logged or put in the URL. */
export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const inputId = `${props.name}-${useId()}`;

  return (
    <TextField
      {...props}
      id={inputId}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={`${visible ? 'Hide' : 'Show'} ${props.label.toLowerCase()}`}
          aria-controls={inputId}
          className={`shrink-0 ${buttonClasses({ variant: 'secondary', size: 'sm' })}`}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}
