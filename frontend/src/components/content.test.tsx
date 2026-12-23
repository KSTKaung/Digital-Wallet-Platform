import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card, CardHeader } from './Card';
import { EmptyState } from './EmptyState';
import * as icons from './icons';
import { LoadingSkeleton, Skeleton } from './Skeleton';
import { StatusChip, type ChipTone } from './StatusChip';

describe('StatusChip', () => {
  it.each([
    ['success', 'text-success-700'],
    ['warning', 'text-warning-800'],
    ['danger', 'text-danger-700'],
    ['info', 'text-primary-700'],
    ['neutral', 'text-slate-800'],
  ] as [ChipTone, string][])('renders the %s tone with a border', (tone, textClass) => {
    render(<StatusChip tone={tone}>Label</StatusChip>);
    const chip = screen.getByText('Label');
    expect(chip).toHaveClass(textClass, 'border');
  });
});

describe('Card', () => {
  it('is a labelled section by default and can be another element', () => {
    const { rerender } = render(
      <Card aria-labelledby="t">
        <CardHeader id="t" title="Balance" />
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'Balance' })).toBeInTheDocument();
    rerender(
      <Card as="article" padding="none" data-testid="c">
        x
      </Card>,
    );
    expect(screen.getByTestId('c').tagName).toBe('ARTICLE');
    expect(screen.getByTestId('c')).not.toHaveClass('p-5');
  });

  it.each([
    ['success', 'bg-success-50', 'border-success-600'],
    ['warning', 'bg-warning-50', 'border-warning-500'],
    ['danger', 'bg-danger-50', 'border-danger-600'],
  ] as const)('a %s tone replaces the surface background and border', (tone, bg, border) => {
    render(
      <Card tone={tone} data-testid="c">
        x
      </Card>,
    );
    const card = screen.getByTestId('c');
    expect(card).toHaveClass(bg, border);
    expect(card).not.toHaveClass('bg-surface');
    expect(card).not.toHaveClass('border-slate-200');
  });

  it('the default tone is the white surface', () => {
    render(<Card data-testid="c">x</Card>);
    expect(screen.getByTestId('c')).toHaveClass('bg-surface', 'border-slate-200');
  });

  it('CardHeader uses the requested heading level and shows description and actions', () => {
    render(
      <CardHeader
        title="Recent"
        description="Last five"
        actions={<button type="button">All</button>}
        headingLevel={3}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Recent' })).toBeInTheDocument();
    expect(screen.getByText('Last five')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
  });

  it('CardHeader defaults to h2', () => {
    render(<CardHeader title="Plain" />);
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('Skeleton is hidden from assistive technology', () => {
    const { container } = render(<Skeleton className="h-8" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('LoadingSkeleton is one status with a label', () => {
    const { container } = render(<LoadingSkeleton lines={4} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
  });

  it('LoadingSkeleton takes a custom label', () => {
    render(<LoadingSkeleton label="Loading wallet…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading wallet…');
  });
});

describe('EmptyState', () => {
  it('shows title, description and action', () => {
    render(
      <EmptyState
        icon={<icons.ListIcon />}
        title="No transfers yet"
        description="They will appear here."
        action={<button type="button">Make a transfer</button>}
      />,
    );
    expect(screen.getByText('No transfers yet')).toBeInTheDocument();
    expect(screen.getByText('They will appear here.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make a transfer' })).toBeInTheDocument();
  });

  it('works with the title only', () => {
    render(<EmptyState title="Nothing" />);
    expect(screen.getByText('Nothing')).toBeInTheDocument();
  });
});

describe('icons', () => {
  const all = Object.entries(icons).filter(([name]) => name.endsWith('Icon'));

  it('exports the full set', () => {
    expect(all.length).toBeGreaterThanOrEqual(25);
  });

  it.each(all)('%s is decorative by default and an image when titled', (_name, Icon) => {
    const decorative = render(<Icon />);
    const svg = decorative.container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).not.toHaveAttribute('role');
    decorative.unmount();

    render(<Icon title="Named" />);
    expect(screen.getByRole('img', { name: 'Named' })).toBeInTheDocument();
  });
});
