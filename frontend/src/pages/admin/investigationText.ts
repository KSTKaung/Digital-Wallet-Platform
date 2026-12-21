// Staff wording for the investigation screens (doc 02 §2.7; documentations/08 §4J). The values are
// the backend's: status OPEN or CLOSED, the risk decision and rule codes of MVP-ADR-24. A label is
// a plain name for the code; an unknown value is shown as sent. The server decides everything the
// browser does not check.

import type { InvestigationStatus } from '../../api/investigations';
import { INVESTIGATION_OUTCOME_MAX_LENGTH } from '../../api/investigations';
import type { ChipTone } from '../../components/StatusChip';
import type { SelectOption } from '../../components/SelectField';
import { reasonTextError } from './transferReviewText';

/** The filter of the list: the API statuses plus "all" (no `status` parameter). */
export type InvestigationFilter = InvestigationStatus | 'ALL';

/** Opens on Open (documentations/08 §4J I-Q2). */
export const DEFAULT_INVESTIGATION_FILTER: InvestigationFilter = 'OPEN';

export const INVESTIGATION_FILTER_OPTIONS: readonly SelectOption<InvestigationFilter>[] = [
  { value: 'OPEN', label: 'Open' },
  { value: 'ALL', label: 'All' },
  { value: 'CLOSED', label: 'Closed' },
];

export function isInvestigationFilter(value: unknown): value is InvestigationFilter {
  return INVESTIGATION_FILTER_OPTIONS.some((option) => option.value === value);
}

export function filterLabel(filter: InvestigationFilter): string {
  return INVESTIGATION_FILTER_OPTIONS.find((option) => option.value === filter)?.label ?? filter;
}

export const EMPTY_INVESTIGATIONS_MESSAGES: Readonly<Record<InvestigationFilter, string>> = {
  OPEN: 'There are no open investigations.',
  CLOSED: 'There are no closed investigations.',
  ALL: 'There are no investigations.',
};

export function investigationStatusLabel(status: string | null | undefined): string {
  if (status === 'OPEN') {
    return 'Open';
  }
  if (status === 'CLOSED') {
    return 'Closed';
  }
  return status || '—';
}

export function investigationStatusTone(status: string | null | undefined): ChipTone {
  return status === 'OPEN' ? 'warning' : 'neutral';
}

export const INVESTIGATION_NOT_FOUND_MESSAGE = 'We could not find this investigation.';
export const NO_TRANSFER_MESSAGE = 'No transfer recorded';
export const CLOSED_INVESTIGATION_MESSAGE =
  'The investigation is closed. The outcome is recorded as shown below.';
export const CLOSE_INVESTIGATION_WARNING =
  'Closing is final: the outcome is recorded for staff and the investigation cannot be reopened or changed. Customers never see it.';
export const OUTCOME_HINT =
  'Staff only. Record the result of the investigation in your own words, at most 500 characters. The customer never sees it.';

/**
 * The browser's check of the outcome: the TextRules.requireReason rules the server applies to it
 * (doc 06 MVP-ADR-24 Q13 amendment, MVP-ADR-10), so a line break or a missing letter is refused
 * before the confirmation, and length counts code points after stripping the ends, as the server
 * does. The server still decides; its `outcome` field error is shown on the field. The text is
 * sent as typed.
 */
export function outcomeError(outcome: string): string | undefined {
  return reasonTextError(outcome, {
    label: 'Outcome',
    whenBlank: 'Enter an outcome.',
    maxLength: INVESTIGATION_OUTCOME_MAX_LENGTH,
  });
}
