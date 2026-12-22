// Staff audit-log read under GET /api/v1/admin/audit-logs (doc 02 §2.7; doc 06 MVP-ADR-28; documentations/08
// §4K). ADMIN and COMPLIANCE_OFFICER, read-only. The server shows each role only the actions of its
// category and refuses an action outside it with `400 VALIDATION_ERROR` naming `action`; the lists
// below only fill the screen's select and decide nothing. Responses are never logged.

import { apiRequest } from './client';
import { DEFAULT_PAGE_SIZE, type PageQuery } from './paging';
import type { ResponseBodyOf } from './types';

export type AuditLogPage = ResponseBodyOf<'/api/v1/admin/audit-logs', 'get'>;

/**
 * One row. `actorId` is `null` for anonymous and system actions; `resourceId` is a UUID, the email
 * kind on EMAIL rows, or `null` (MVP-ADR-28 A-Q2); `correlationId` can be `null`.
 */
export type AuditLogEntry = AuditLogPage['items'][number];

/** The values of the `result` filter and of an entry's `result`. */
export const AUDIT_RESULTS = ['SUCCESS', 'FAILURE', 'DENIED'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

/** The roles that may read the audit log. */
export type AuditRole = 'ADMIN' | 'COMPLIANCE_OFFICER';

/** ADMIN category, exactly as MVP-ADR-28 (F5). */
export const ADMIN_AUDIT_ACTIONS: readonly string[] = [
  'WALLET_FREEZE',
  'WALLET_UNFREEZE',
  'STAFF_BOOTSTRAP',
  'LOGIN',
  'LOGIN_LOCKOUT',
  'LOGOUT',
  'SESSION_REVOKED',
  'TOKEN_REFRESH',
  'ACCESS_DENIED',
  'CSRF_REFUSED',
  'EMAIL_SEND_FAILED',
  'CUSTOMER_SEARCH',
  'CUSTOMER_WALLET_READ',
  'AUDIT_LOG_READ',
  'REGISTER',
  'OTP_ISSUE',
  'OTP_VERIFY',
  'PASSWORD_RESET_REQUEST',
  'PASSWORD_RESET',
  'PASSWORD_CHANGE',
];

/** COMPLIANCE_OFFICER category, exactly as MVP-ADR-28 (F5), KYC_APPLICATION_* expanded. */
export const COMPLIANCE_AUDIT_ACTIONS: readonly string[] = [
  'KYC_APPLICATION_CREATE',
  'KYC_APPLICATION_UPDATE',
  'KYC_APPLICATION_SUBMIT',
  'KYC_APPLICATION_APPROVE',
  'KYC_APPLICATION_REJECT',
  'CUSTOMER_PROFILE_UPDATE',
  'WALLET_CREATE',
  'RISK_DECISION',
  'TRANSFER',
  'TRANSFER_REVIEW',
  'DEPOSIT',
  'WITHDRAWAL',
  'WALLET_LOOKUP',
  'INVESTIGATION_CLOSE',
];

/** The actions the select offers a role. */
export function auditActionsFor(role: AuditRole): readonly string[] {
  return role === 'ADMIN' ? ADMIN_AUDIT_ACTIONS : COMPLIANCE_AUDIT_ACTIONS;
}

export interface AuditLogQuery extends PageQuery {
  /** Inclusive start, ISO-8601 with an offset, e.g. `2026-12-21T00:00:00+07:00`. */
  from: string;
  /** Exclusive end, ISO-8601 with an offset; the server's current time when absent. */
  to?: string;
  action?: string;
  resource?: string;
  resourceId?: string;
  actorId?: string;
  result?: AuditResult;
}

/**
 * The query string. URLSearchParams encodes the `+` of an offset as `%2B` (a bare `+` would reach
 * the server as a space and the instant would not parse); empty optional filters are left out.
 */
export function auditLogQueryString({
  from,
  to,
  action,
  resource,
  resourceId,
  actorId,
  result,
  page,
  size = DEFAULT_PAGE_SIZE,
}: AuditLogQuery): string {
  const params = new URLSearchParams({ from });
  const optional: [string, string | undefined][] = [
    ['to', to],
    ['action', action],
    ['resource', resource],
    ['resourceId', resourceId],
    ['actorId', actorId],
    ['result', result],
  ];
  for (const [name, value] of optional) {
    if (value) {
      params.set(name, value);
    }
  }
  params.set('page', String(page));
  params.set('size', String(size));
  return `?${params.toString()}`;
}

/** Audit entries in `[from, to)`, newest first as the server returns them. */
export function listAuditLogs(query: AuditLogQuery, signal?: AbortSignal): Promise<AuditLogPage> {
  return apiRequest<AuditLogPage>(`/api/v1/admin/audit-logs${auditLogQueryString(query)}`, {
    signal,
  });
}
