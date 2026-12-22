// Audit-log screen rules that run in the browser before a request (documentations/08 §4K, A-Q4;
// doc 06 MVP-ADR-28). They only spare a round trip: the server checks the same and decides.

import { AUDIT_RESULTS, type AuditLogQuery, type AuditResult } from '../../api/auditLogs';
import type { ChipTone } from '../../components/StatusChip';

/** The longest range, in Bangkok calendar days (31 x 24 hours). */
export const AUDIT_MAX_RANGE_DAYS = 31;

const DAY_MS = 24 * 60 * 60 * 1000;
const BANGKOK_OFFSET = '+07:00';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOURCE = /^[A-Z_]{1,60}$/;

export interface AuditDraft {
  /** "YYYY-MM-DD" Bangkok calendar day. */
  from: string;
  to: string;
  /** "" = all actions. */
  action: string;
  resource: string;
  resourceId: string;
  actorId: string;
  /** "" = every outcome. */
  result: AuditResult | '';
}

export type AuditDraftField = 'from' | 'to' | 'resource' | 'resourceId' | 'actorId';
export type AuditDraftErrors = Partial<Record<AuditDraftField, string>>;

/** The filters of a request, without the page. */
export type AuditFilters = Omit<AuditLogQuery, 'page' | 'size'>;

/** The UTC midnight of a "YYYY-MM-DD" day, or null when it is not a real calendar day. */
function dayNumber(day: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) {
    return null;
  }
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, date);
  const parsed = new Date(time);
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === date
    ? time
    : null;
}

function isoDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * The half-open instants of a Bangkok day range: 00:00 of `fromDay` to 00:00 of the day after
 * `toDay`, both with the +07:00 offset (A-Q4). Null when a day is not a calendar day.
 */
export function bangkokRange(fromDay: string, toDay: string): { from: string; to: string } | null {
  const first = dayNumber(fromDay);
  const last = dayNumber(toDay);
  if (first === null || last === null) {
    return null;
  }
  return {
    from: `${isoDay(first)}T00:00:00${BANGKOK_OFFSET}`,
    to: `${isoDay(last + DAY_MS)}T00:00:00${BANGKOK_OFFSET}`,
  };
}

export type AuditValidation =
  { ok: true; filters: AuditFilters } | { ok: false; errors: AuditDraftErrors };

/** Checks the draft; on success the request filters, with empty optional filters left out. */
export function validateAuditDraft(draft: AuditDraft): AuditValidation {
  const errors: AuditDraftErrors = {};
  const first = dayNumber(draft.from);
  const last = dayNumber(draft.to);

  if (!draft.from) {
    errors.from = 'Enter the From date.';
  } else if (first === null) {
    errors.from = 'Enter the From date as a valid date.';
  }
  if (!draft.to) {
    errors.to = 'Enter the To date.';
  } else if (last === null) {
    errors.to = 'Enter the To date as a valid date.';
  }
  if (first !== null && last !== null) {
    if (first > last) {
      errors.to = 'The To date must be on or after the From date.';
    } else if ((last - first) / DAY_MS + 1 > AUDIT_MAX_RANGE_DAYS) {
      errors.to = `The range can be at most ${AUDIT_MAX_RANGE_DAYS} days.`;
    }
  }

  const resource = draft.resource.trim();
  if (resource && !RESOURCE.test(resource)) {
    errors.resource = 'Use 1 to 60 capital letters A to Z and underscores, for example WALLET.';
  }
  const resourceId = draft.resourceId.trim();
  if (resourceId && !UUID.test(resourceId)) {
    errors.resourceId = 'Enter a resource ID as a UUID.';
  }
  const actorId = draft.actorId.trim();
  if (actorId && !UUID.test(actorId)) {
    errors.actorId = 'Enter an actor ID as a UUID.';
  }

  const range = bangkokRange(draft.from, draft.to);
  if (Object.keys(errors).length > 0 || range === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    filters: {
      ...range,
      ...(draft.action && { action: draft.action }),
      ...(resource && { resource }),
      ...(resourceId && { resourceId }),
      ...(actorId && { actorId }),
      ...(draft.result && { result: draft.result }),
    },
  };
}

export const RESULT_OPTIONS: readonly { value: AuditResult | ''; label: string }[] = [
  { value: '', label: 'All outcomes' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILURE', label: 'Failure' },
  { value: 'DENIED', label: 'Denied' },
];

export function isAuditResult(value: string): value is AuditResult {
  return (AUDIT_RESULTS as readonly string[]).includes(value);
}

export function auditResultLabel(result: string): string {
  return isAuditResult(result) ? result.charAt(0) + result.slice(1).toLowerCase() : result;
}

export function auditResultTone(result: string): ChipTone {
  switch (result) {
    case 'SUCCESS':
      return 'success';
    case 'FAILURE':
      return 'danger';
    case 'DENIED':
      return 'warning';
    default:
      return 'neutral';
  }
}

/** "STAFF" -> "Staff"; an unknown type is shown as sent. */
export function actorTypeLabel(actorType: string): string {
  return ['CUSTOMER', 'STAFF', 'SYSTEM', 'ANONYMOUS'].includes(actorType)
    ? actorType.charAt(0) + actorType.slice(1).toLowerCase()
    : actorType;
}

/**
 * The `to` a search sends: the end of the To day, or the current time when that is still ahead
 * (never before `from`). A search computes it once and every page of it sends the same value, so
 * rows written after the search started, such as the read rows the log itself writes (MVP-ADR-28
 * A-Q5), do not shift the paging. "Now" is the browser clock and the database stamps the rows: a
 * browser clock ahead of the server lets such rows in again, one behind hides the newest rows, and
 * a transaction committing between two pages can still shift them (doc 08a PR 11 open items).
 */
export function cappedTo(from: string, rangeTo: string, now: Date): string {
  const end = Date.parse(rangeTo);
  const start = Date.parse(from);
  if (now.getTime() >= end) {
    return rangeTo;
  }
  return new Date(Math.max(now.getTime(), start)).toISOString();
}
