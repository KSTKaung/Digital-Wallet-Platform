import type { StepperStep } from '../../components/Stepper';

/**
 * The steps of a money flow for the Stepper: the ones before `current` are done, `current` is the
 * current step and the rest are not started. A `current` past the last step (the result) marks
 * every step done. Pure display; the page's step decides `current`.
 */
export function moneySteps(labels: readonly string[], current: number): StepperStep[] {
  return labels.map((label, index) => ({
    key: label,
    label,
    status: index < current ? 'done' : index === current ? 'current' : 'upcoming',
  }));
}
