import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TextAreaField, type CharacterCounter } from './TextAreaField';

const CODE_POINTS: CharacterCounter = {
  max: 10,
  count: (value) => Array.from(value.trim()).length,
};

/** A one-line reason in a form, as the staff screens use it (spec 06 R6, UI-B11). */
function ReasonForm({
  onSubmit,
  singleLine = true,
  counter = CODE_POINTS,
  initial = '',
}: {
  onSubmit: (value: string) => void;
  singleLine?: boolean;
  counter?: CharacterCounter;
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(value);
      }}
    >
      <TextAreaField
        label="Reason"
        name="reason"
        value={value}
        onChange={setValue}
        hint="Write it on one line."
        singleLine={singleLine}
        counter={counter}
      />
    </form>
  );
}

describe('TextAreaField one-line mode and counter (B11-Q2, B11-Q3)', () => {
  it('submits the form on Enter and adds no line break', async () => {
    const onSubmit = vi.fn();
    render(<ReasonForm onSubmit={onSubmit} />);
    const area = screen.getByRole('textbox', { name: 'Reason' });

    await userEvent.type(area, 'Fake ID{Enter}');
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('Fake ID');
    expect(area).toHaveValue('Fake ID');

    await userEvent.type(area, '{Shift>}{Enter}{/Shift}');
    expect(area).toHaveValue('Fake ID');
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('does not submit on Enter while an input method is composing', () => {
    const onSubmit = vi.fn();
    render(<ReasonForm onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Reason' }), {
      key: 'Enter',
      isComposing: true,
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does not submit on the Enter that commits a composition in Safari (keyCode 229)', () => {
    const onSubmit = vi.fn();
    render(<ReasonForm onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Reason' }), {
      key: 'Enter',
      keyCode: 229,
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('turns pasted line breaks into single spaces', async () => {
    render(<ReasonForm onSubmit={vi.fn()} initial="ab" />);
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Reason' });
    area.focus();
    area.setSelectionRange(1, 1);

    await userEvent.paste('x\r\n\ny\rz');
    expect(area).toHaveValue('ax y zb');
  });

  it('keeps the caret where the browser put it after the joined text', () => {
    // user-event moves the selection itself after the input event, as no browser does, so this
    // test sets the value and the caret as a browser would after a paste, then sends the event.
    render(<ReasonForm onSubmit={vi.fn()} initial="ab" />);
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Reason' });
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setValue.call(area, 'ax\n\ny\nzb');
    area.setSelectionRange(7, 7);
    fireEvent.input(area);

    expect(area).toHaveValue('ax y zb');
    expect(area.selectionStart).toBe(6);
    expect(area.selectionEnd).toBe(6);
  });

  it('keeps line breaks in a multi-line field', () => {
    render(<ReasonForm onSubmit={vi.fn()} singleLine={false} />);
    const area = screen.getByRole('textbox', { name: 'Reason' });
    fireEvent.change(area, { target: { value: 'a\nb' } });
    expect(area).toHaveValue('a\nb');
  });

  it('counts with the field rule and links the counter, which is not a live region', async () => {
    render(<ReasonForm onSubmit={vi.fn()} />);
    const area = screen.getByRole('textbox', { name: 'Reason' });
    expect(area).toHaveAccessibleDescription('Write it on one line. 0 of 10 characters');

    // The test rule trims and counts code points: the emoji counts once, the spaces not at all.
    await userEvent.type(area, '  a😀b  ');
    expect(area).toHaveAccessibleDescription('Write it on one line. 3 of 10 characters');
    const counter = screen.getByText('3 / 10').parentElement!;
    expect(counter).toHaveClass('text-slate-600');
    expect(counter.closest('[aria-live]')).toBeNull();
    expect(counter).not.toHaveAttribute('role');
  });

  it('turns the counter red over the limit', async () => {
    render(<ReasonForm onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Reason' }), 'abcdefghijk');
    expect(screen.getByText('11 / 10').parentElement).toHaveClass('text-danger-700');
  });
});
