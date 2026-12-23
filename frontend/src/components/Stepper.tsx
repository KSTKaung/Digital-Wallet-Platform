import type { ReactNode } from 'react';
import { CheckIcon, XCircleIcon } from './icons';

/**
 * How a step looks. `problem` is a step that ended badly (for example a rejected review); it is
 * not the current step. `unknown` is a step whose state could not be read.
 */
export type StepStatus = 'done' | 'current' | 'upcoming' | 'unknown' | 'problem';

export interface StepperStep {
  key: string;
  label: ReactNode;
  status: StepStatus;
  /** The state as text; defaults to "Done", "Current", "Not started", "Unknown" or "Problem". */
  stateText?: string;
}

const DEFAULT_STATE_TEXT: Readonly<Record<StepStatus, string>> = {
  done: 'Done',
  current: 'Current',
  upcoming: 'Not started',
  unknown: 'Unknown',
  problem: 'Problem',
};

const MARKER_CLASSES: Readonly<Record<StepStatus, string>> = {
  done: 'border-success-600 bg-success-600 text-white',
  current: 'border-primary-600 bg-primary-600 text-white',
  upcoming: 'border-slate-400 bg-white text-slate-700',
  unknown: 'border-slate-400 border-dashed bg-white text-slate-700',
  problem: 'border-danger-600 bg-danger-50 text-danger-700',
};

function Marker({ status, position }: { status: StepStatus; position: number }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold ${MARKER_CLASSES[status]}`}
    >
      {status === 'done' && <CheckIcon className="h-4 w-4" />}
      {status === 'problem' && <XCircleIcon className="h-5 w-5" />}
      {status !== 'done' && status !== 'problem' && position}
    </span>
  );
}

/**
 * Numbered steps of a process, as an ordered list with an accessible name. Each step shows its
 * label and its state as text, so the state never depends on the marker or its colour (the marker
 * is decorative). The current step carries `aria-current="step"`. This is a list, not a progress
 * bar: it has no value. The explicit list role keeps it a list in Safari, which drops it when list-style is none. Vertical on small screens, horizontal from `sm`.
 */
export function Stepper({ label, steps }: { label: string; steps: readonly StepperStep[] }) {
  return (
    <ol role="list" aria-label={label} className="flex flex-col gap-3 sm:flex-row sm:gap-4">
      {steps.map((step, index) => (
        <li
          key={step.key}
          aria-current={step.status === 'current' ? 'step' : undefined}
          className="flex min-w-0 items-start gap-3 sm:flex-1"
        >
          <Marker status={step.status} position={index + 1} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900">{step.label}</p>
            <p className="text-sm text-slate-600">
              <span className="sr-only">State: </span>
              {step.stateText ?? DEFAULT_STATE_TEXT[step.status]}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
