import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RequiredLegend } from './RequiredLegend';

describe('RequiredLegend', () => {
  it('renders the sentence under the given id, so a form can point at it', () => {
    render(
      <form aria-describedby="legend-1" aria-label="Demo">
        <RequiredLegend id="legend-1" />
      </form>,
    );

    const legend = screen.getByText(/Fields marked/);
    expect(legend).toHaveAttribute('id', 'legend-1');
    expect(legend).toHaveTextContent('Fields marked * are required.');
    expect(screen.getByRole('form', { name: 'Demo' })).toHaveAccessibleDescription(
      'Fields marked * are required.',
    );
  });
});
