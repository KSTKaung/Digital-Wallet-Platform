import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Link } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Stepper, type StepperStep } from './Stepper';

const STEPS: StepperStep[] = [
  { key: 'a', label: 'First', status: 'done' },
  { key: 'b', label: 'Second', status: 'current' },
  { key: 'c', label: 'Third', status: 'upcoming' },
  { key: 'd', label: 'Fourth', status: 'unknown' },
  { key: 'e', label: 'Fifth', status: 'problem', stateText: 'Not approved' },
];

describe('Stepper', () => {
  it('is an ordered list with an accessible name and one item per step', () => {
    render(<Stepper label="Progress" steps={STEPS} />);

    const list = screen.getByRole('list', { name: 'Progress' });
    expect(list.tagName).toBe('OL');
    expect(list).toHaveAttribute('role', 'list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
  });

  it('says every state as text, with a default or a custom text', () => {
    render(<Stepper label="Progress" steps={STEPS} />);

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('FirstState: Done');
    expect(items[1]).toHaveTextContent('SecondState: Current');
    expect(items[2]).toHaveTextContent('ThirdState: Not started');
    expect(items[3]).toHaveTextContent('FourthState: Unknown');
    expect(items[4]).toHaveTextContent('FifthState: Not approved');
  });

  it('marks only the current step with aria-current="step"', () => {
    render(<Stepper label="Progress" steps={STEPS} />);

    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([
      null,
      'step',
      null,
      null,
      null,
    ]);
  });

  it('hides the markers from assistive technology and is not a progress bar', () => {
    const { container } = render(<Stepper label="Progress" steps={STEPS} />);

    const markers = container.querySelectorAll('li > span');
    expect(markers).toHaveLength(5);
    markers.forEach((marker) => expect(marker).toHaveAttribute('aria-hidden', 'true'));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('accepts a link as a label', () => {
    render(
      <MemoryRouter>
        <Stepper
          label="Progress"
          steps={[{ key: 'a', label: <Link to="/profile">Profile</Link>, status: 'current' }]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
  });
});
