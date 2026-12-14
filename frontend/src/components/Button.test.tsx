import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink, buttonClasses } from './Button';
import { PRIMARY_BUTTON_CLASSES, SECONDARY_BUTTON_CLASSES, SubmitButton } from './SubmitButton';

describe('buttonClasses', () => {
  it.each([
    ['primary', 'bg-primary-600'],
    ['secondary', 'border-border-input'],
    ['ghost', 'bg-transparent'],
    ['danger', 'bg-danger-600'],
  ] as const)('%s variant uses %s', (variant, expected) => {
    expect(buttonClasses({ variant })).toContain(expected);
  });

  it('applies size and width', () => {
    expect(buttonClasses({ size: 'sm', fullWidth: true })).toContain('py-1.5');
    expect(buttonClasses({ fullWidth: true })).toContain('w-full');
    expect(buttonClasses()).not.toContain('w-full');
  });

  it('keeps the legacy constants', () => {
    expect(PRIMARY_BUTTON_CLASSES).toBe(buttonClasses({ variant: 'primary' }));
    expect(SECONDARY_BUTTON_CLASSES).toBe(buttonClasses({ variant: 'secondary' }));
  });
});

describe('Button', () => {
  it('defaults to type button and fires onClick', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).not.toHaveAttribute('aria-busy');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('while busy is disabled, aria-busy and shows busyText', async () => {
    const onClick = vi.fn();
    render(
      <Button busy busyText="Saving…" onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('while busy without busyText keeps its children', () => {
    render(<Button busy>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});

describe('SubmitButton', () => {
  it('is a submit button that swaps its text while busy', () => {
    const { rerender } = render(
      <SubmitButton busy={false} busyText="Sending…">
        Send
      </SubmitButton>,
    );
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('type', 'submit');
    rerender(
      <SubmitButton busy busyText="Sending…">
        Send
      </SubmitButton>,
    );
    const busy = screen.getByRole('button', { name: 'Sending…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
  });
});

describe('ButtonLink', () => {
  it('renders a link styled as a button', () => {
    render(
      <MemoryRouter>
        <ButtonLink to="/wallet" variant="secondary">
          Open wallet
        </ButtonLink>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Open wallet' });
    expect(link).toHaveAttribute('href', '/wallet');
    expect(link.className).toContain('border-border-input');
  });
});
