import type { HTMLAttributes, ReactNode } from 'react';

export type CardTone = 'surface' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Readonly<Record<CardTone, string>> = {
  surface: 'border-slate-200 bg-surface',
  success: 'border-success-600 bg-success-50',
  warning: 'border-warning-500 bg-warning-50',
  danger: 'border-danger-600 bg-danger-50',
};

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  padding?: 'md' | 'none';
  /** Surface colours; a tone replaces the default background and border (never appended). */
  tone?: CardTone;
  children?: ReactNode;
}

/** A white surface with a border and a soft shadow. Pass aria-labelledby when `as` is section. */
export function Card({
  as: Tag = 'section',
  padding = 'md',
  tone = 'surface',
  className,
  children,
  ...rest
}: CardProps) {
  const classes = [
    `rounded-card border ${TONE_CLASSES[tone]} shadow-card`,
    padding === 'md' ? 'p-5 sm:p-6' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag {...rest} className={classes}>
      {children}
    </Tag>
  );
}

/** Title row of a card: a heading, an optional description and optional actions on the right. */
export function CardHeader({
  title,
  description,
  actions,
  headingLevel = 2,
  id,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  headingLevel?: 1 | 2 | 3 | 4;
  /** Id of the heading, for the card's aria-labelledby. */
  id?: string;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <Heading id={id} className="text-lg font-semibold text-slate-900">
          {title}
        </Heading>
        {description && <div className="text-sm text-slate-600">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
