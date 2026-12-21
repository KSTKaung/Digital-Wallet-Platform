// Staff investigations under /api/v1/admin/investigations (doc 02 §2.7; documentations/08 §4J; doc
// 06 MVP-ADR-24). COMPLIANCE_OFFICER only (SecurityConfig). An investigation is opened by the
// system when a transfer is blocked; an officer reads it and closes it with a staff-only outcome.
// The close takes no Idempotency-Key: it decides an existing record, and a repeat is `409` and
// changes nothing. Request and response bodies are never logged.

import { apiRequest } from './client';
import { pageQueryString, type PageQuery } from './paging';
import type { RequestBodyOf, ResponseBodyOf } from './types';

export type InvestigationPage = ResponseBodyOf<'/api/v1/admin/investigations', 'get'>;

/** One list row: `closedAt` is `null` while the investigation is `OPEN`. */
export type InvestigationSummary = InvestigationPage['items'][number];

/**
 * The investigation, its risk assessment (score, decision, rule hits), the transfer (`null` for an
 * assessment without a transfer row) and the sender's legal name. No recipient, no wallet numbers.
 */
export type InvestigationDetail = ResponseBodyOf<
  '/api/v1/admin/investigations/{investigationId}',
  'get'
>;

type CloseRequest = RequestBodyOf<'/api/v1/admin/investigations/{investigationId}/close', 'post'>;

/** The statuses the list can be filtered by; an absent `status` lists all. */
export const INVESTIGATION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type InvestigationStatus = (typeof INVESTIGATION_STATUSES)[number];

/** The most code points of the outcome (TextRules.requireReason in InvestigationService; MVP-ADR-10 reason text rules). */
export const INVESTIGATION_OUTCOME_MAX_LENGTH = 500;

const INVESTIGATIONS = '/api/v1/admin/investigations';

function investigationPath(investigationId: string): string {
  return `${INVESTIGATIONS}/${encodeURIComponent(investigationId)}`;
}

export interface InvestigationQuery extends PageQuery {
  /** Absent: investigations in every status. */
  status?: InvestigationStatus;
}

/** Investigations, newest first as the server returns them (doc 02 §2.7). */
export function listInvestigations(
  { status, ...page }: InvestigationQuery,
  signal?: AbortSignal,
): Promise<InvestigationPage> {
  const query = status
    ? `${pageQueryString(page)}&${new URLSearchParams({ status }).toString()}`
    : pageQueryString(page);
  return apiRequest<InvestigationPage>(`${INVESTIGATIONS}${query}`, { signal });
}

/** A missing id is the generic `404`. */
export function getInvestigation(
  investigationId: string,
  signal?: AbortSignal,
): Promise<InvestigationDetail> {
  return apiRequest<InvestigationDetail>(investigationPath(investigationId), { signal });
}

/**
 * OPEN → CLOSED with the officer's outcome. `200` with the closed detail; `400 VALIDATION_ERROR`
 * naming `outcome`; `404 NOT_FOUND`; `409 INVALID_INVESTIGATION_STATE` when it is no longer open.
 * The outcome is sent as typed.
 */
export function closeInvestigation(
  investigationId: string,
  outcome: string,
): Promise<InvestigationDetail> {
  const body: CloseRequest = { outcome };
  return apiRequest<InvestigationDetail>(`${investigationPath(investigationId)}/close`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
