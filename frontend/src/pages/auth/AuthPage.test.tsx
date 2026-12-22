import { render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { AuthPage } from './AuthPage';

describe('AuthPage', () => {
  it('labels the section by a focusable h1 and renders step, intro and footer around the body', () => {
    const headingRef = createRef<HTMLHeadingElement>();
    render(
      <AuthPage
        id="demo"
        title="Demo title"
        headingRef={headingRef}
        step="Step 2 of 3"
        intro="Intro text."
        footer={<a href="/x">Footer link</a>}
      >
        <p>Body</p>
      </AuthPage>,
    );

    const region = screen.getByRole('region', { name: 'Demo title' });
    const heading = within(region).getByRole('heading', { level: 1, name: 'Demo title' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(headingRef.current).toBe(heading);
    expect(within(region).getByText('Step 2 of 3')).toBeInTheDocument();
    expect(heading).toHaveAccessibleDescription('Step 2 of 3');
    expect(within(region).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(within(region).getByText('Intro text.')).toBeInTheDocument();
    expect(within(region).getByText('Body')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Footer link' })).toBeInTheDocument();
  });

  it('renders no step, intro or footer when none is given', () => {
    render(
      <AuthPage id="plain" title="Plain">
        <p>Body</p>
      </AuthPage>,
    );

    expect(screen.getByRole('region', { name: 'Plain' }).children).toHaveLength(2);
  });
});
