import type { ReactNode, Ref } from 'react';
import { Card } from '../../components/Card';

/**
 * Frame for the signed-out and account pages: a centred card holding a labelled section with a
 * focusable h1, so a page can move focus to its heading after a step completes. `step` is plain
 * text above the heading (not a progress bar), `intro` sits under it, `footer` holds the secondary
 * links at the bottom of the card. The step text describes the heading, so it is read when a page
 * moves focus to the heading after a step change. Works in the public layout and inside the signed-in shells.
 */
export function AuthPage({
  id,
  title,
  headingRef,
  step,
  intro,
  footer,
  children,
}: {
  id: string;
  title: string;
  headingRef?: Ref<HTMLHeadingElement>;
  /** For example "Step 2 of 3". */
  step?: string;
  intro?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  const stepId = `${id}-step`;
  return (
    <Card as="section" aria-labelledby={headingId} className="mx-auto w-full max-w-md">
      {step && (
        <p id={stepId} className="mb-1 text-sm font-medium text-slate-600">
          {step}
        </p>
      )}
      <h1
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        aria-describedby={step ? stepId : undefined}
        className="text-xl font-semibold text-slate-900 focus:outline-none"
      >
        {title}
      </h1>
      {intro && <div className="mt-2 text-slate-700">{intro}</div>}
      <div className="mt-5 space-y-5">{children}</div>
      {footer && <div className="mt-6 border-t border-slate-200 pt-4 text-sm">{footer}</div>}
    </Card>
  );
}

export { FORM_CLASSES } from '../../components/formStyles';
