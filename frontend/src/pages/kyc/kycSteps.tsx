import { Link } from 'react-router';
import type { StepperStep, StepStatus } from '../../components/Stepper';
import { LINK_CLASSES } from '../../components/SubmitButton';

/** Whether GET /customers/me has both the date of birth and the country: null = not read. */
export type ProfileReady = boolean | null;

export const STEPPER_LABEL = 'KYC progress';

/**
 * The four steps of the KYC page, derived only from reads the page already makes; the browser
 * decides nothing (the server refuses a submit without a date of birth and country).
 *
 * Step 1, Personal details, comes from the profile: Done when both date of birth and country
 * are set, Current when one is missing, "Unknown" when the profile could not be read. It links
 * to /profile while it is not Done. After a submit (PENDING_REVIEW, APPROVED) the server has
 * already accepted the profile, so step 1 is Done whatever the profile read says.
 *
 * The one Current step is the first the customer still has to act on; an Unknown step 1 does
 * not block the next one (the server remains the authority):
 *   NONE          1 per profile | 2 Current (Not started while 1 is Current) | 3, 4 Not started
 *   DRAFT         1 per profile | 2 Done | 3 Current (Not started while 1 is Current) | 4 Not started
 *   PENDING_REVIEW 1, 2, 3 Done | 4 Current, "Under review"
 *   APPROVED      1, 2, 3 Done | 4 Done, "Approved"
 *   REJECTED      1 per profile | 2 Current (Apply again; Not started while 1 is Current) |
 *                 3 Not started | 4 "Not approved" (a problem, not Current)
 * Any other status (unknown to this client): null, no stepper.
 */
export function kycSteps(status: string | undefined, profile: ProfileReady): StepperStep[] | null {
  const submitted = status === 'PENDING_REVIEW' || status === 'APPROVED';
  let personal: StepStatus;
  if (submitted || profile === true) {
    personal = 'done';
  } else if (profile === false) {
    personal = 'current';
  } else {
    personal = 'unknown';
  }
  const personalBlocks = personal === 'current';
  const next: StepStatus = personalBlocks ? 'upcoming' : 'current';

  const step1: StepperStep = {
    key: 'details',
    label:
      personal === 'done' ? (
        'Personal details'
      ) : (
        <Link to="/profile" className={LINK_CLASSES}>
          Personal details
        </Link>
      ),
    status: personal,
  };

  switch (status) {
    case 'NONE':
      return [
        step1,
        { key: 'application', label: 'Application', status: next },
        { key: 'submit', label: 'Submit', status: 'upcoming' },
        { key: 'review', label: 'Review and decision', status: 'upcoming' },
      ];
    case 'DRAFT':
      return [
        step1,
        { key: 'application', label: 'Application', status: 'done' },
        { key: 'submit', label: 'Submit', status: next },
        { key: 'review', label: 'Review and decision', status: 'upcoming' },
      ];
    case 'PENDING_REVIEW':
      return [
        step1,
        { key: 'application', label: 'Application', status: 'done' },
        { key: 'submit', label: 'Submit', status: 'done' },
        {
          key: 'review',
          label: 'Review and decision',
          status: 'current',
          stateText: 'Under review',
        },
      ];
    case 'APPROVED':
      return [
        step1,
        { key: 'application', label: 'Application', status: 'done' },
        { key: 'submit', label: 'Submit', status: 'done' },
        { key: 'review', label: 'Review and decision', status: 'done', stateText: 'Approved' },
      ];
    case 'REJECTED':
      return [
        step1,
        { key: 'application', label: 'Application', status: next },
        { key: 'submit', label: 'Submit', status: 'upcoming' },
        {
          key: 'review',
          label: 'Review and decision',
          status: 'problem',
          stateText: 'Not approved',
        },
      ];
    default:
      return null;
  }
}
