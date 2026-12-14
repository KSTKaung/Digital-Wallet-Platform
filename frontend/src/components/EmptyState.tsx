import type { ReactNode } from 'react';

/** Centered "nothing here yet" block with an optional icon and call to action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  /** A decorative icon (aria-hidden). */
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      {icon && <div className="text-slate-500">{icon}</div>}
      <p className="text-base font-semibold text-slate-900">{title}</p>
      {description && <div className="max-w-sm text-sm text-slate-600">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
