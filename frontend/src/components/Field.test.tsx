import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { describedBy } from './fieldIds';
import { SelectField } from './SelectField';
import { TextAreaField } from './TextAreaField';
import { TextField } from './TextField';

const noop = () => undefined;

describe('TextField on Field', () => {
  it('keeps the accessible name equal to the label with the required marker beside it', () => {
    render(
      <TextField
        label="Email"
        name="email"
        value=""
        onChange={noop}
        autoComplete="email"
        required
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toBeRequired();
    const marker = screen.getByText('*');
    expect(marker).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Email', { selector: 'label' })).not.toContainElement(marker);
  });

  it('shows no marker when not required', () => {
    render(<TextField label="Note" name="note" value="" onChange={noop} autoComplete="off" />);
    expect(screen.queryByText('*')).not.toBeInTheDocument();
  });

  it('links hint and error through aria-describedby and marks the input invalid', () => {
    render(
      <TextField
        label="Phone"
        name="phone"
        value=""
        onChange={noop}
        autoComplete="tel"
        hint="Digits only"
        error="Enter a phone number"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Phone' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Digits only Enter a phone number');
    expect(screen.getByText('Enter a phone number').closest('p')).toHaveAttribute(
      'id',
      `${input.id}-error`,
    );
  });

  it('has no description or invalid flag when clean', () => {
    render(<TextField label="Name" name="name" value="" onChange={noop} autoComplete="name" />);
    const input = screen.getByRole('textbox', { name: 'Name' });
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).not.toHaveAttribute('aria-invalid');
  });
});

describe('SelectField and TextAreaField on Field', () => {
  it('wire label, hint, error and required for a select', () => {
    render(
      <SelectField
        label="Country"
        name="country"
        value="TH"
        onChange={noop}
        options={[{ value: 'TH', label: 'Thailand' }]}
        hint="Where you live"
        error="Required"
        required
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Country' });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Where you live Required');
  });

  it('allows block content in a textarea hint', () => {
    render(
      <TextAreaField
        label="Reason"
        name="reason"
        value=""
        onChange={noop}
        hint={<p>Explain briefly.</p>}
        error="Too short"
      />,
    );
    const area = screen.getByRole('textbox', { name: 'Reason' });
    expect(area).toHaveAccessibleDescription('Explain briefly. Too short');
    expect(screen.getByText('Explain briefly.').closest('div')).toHaveAttribute(
      'id',
      `${area.id}-hint`,
    );
  });
});

describe('describedBy', () => {
  it('builds the id list', () => {
    expect(describedBy('x', {})).toBeUndefined();
    expect(describedBy('x', { hint: 'h' })).toBe('x-hint');
    expect(describedBy('x', { hint: 'h', error: 'e' })).toBe('x-hint x-error');
  });
});
