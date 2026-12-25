import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { LOGIN_DENIED_ENTRY, WALLET_FREEZE_ENTRY } from '../test/auditLogFixtures';
import { errorResponse, jsonResponse, stubFetch } from '../test/http';
import { ADMIN, COMPLIANCE } from '../test/kycReviewFixtures';
import { page } from '../test/transferFixtures';
import { ApiError } from './client';
import {
  ADMIN_AUDIT_ACTIONS,
  AUDIT_ACTION_GROUPS,
  AUDIT_ACTION_LABELS,
  auditActionOptionLabel,
  AUDIT_RESULTS,
  auditActionsFor,
  auditLogQueryString,
  COMPLIANCE_AUDIT_ACTIONS,
  listAuditLogs,
} from './auditLogs';

const LIST = '/api/v1/admin/audit-logs';
const FROM = '2026-12-21T00:00:00+07:00';
const TO = '2026-12-22T00:00:00+07:00';

describe('listAuditLogs', () => {
  it('sends the range with the +07:00 offset encoded as %2B, plus page and size', async () => {
    setSession(ADMIN, 900);
    const body = page([WALLET_FREEZE_ENTRY, LOGIN_DENIED_ENTRY]);
    const http = stubFetch({ [`GET ${LIST}`]: () => jsonResponse(200, body) });

    await expect(listAuditLogs({ from: FROM, to: TO, page: 0 })).resolves.toEqual(body);
    const [call] = http.calls;
    expect(call!.method).toBe('GET');
    // A bare "+" would reach the server as a space.
    expect(call!.search).toContain('from=2026-12-21T00%3A00%3A00%2B07%3A00');
    expect(call!.search).not.toContain('+07');
    const params = new URLSearchParams(call!.search);
    expect(params.get('from')).toBe(FROM);
    expect(params.get('to')).toBe(TO);
    expect(params.get('page')).toBe('0');
    expect(params.get('size')).toBe('20');
    expect(call!.headers.get('Authorization')).toBe(`Bearer ${ADMIN}`);
    expect(call!.headers.has('Idempotency-Key')).toBe(false);
    expect(call!.body).toBeUndefined();
  });

  it('sends every filter and leaves empty ones out', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({ [`GET ${LIST}`]: () => jsonResponse(200, page([])) });
    const id = '1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';

    await listAuditLogs({
      from: FROM,
      to: TO,
      action: 'TRANSFER',
      resource: 'TRANSFER',
      resourceId: id,
      actorId: id,
      result: 'DENIED',
      page: 3,
      size: 50,
    });
    const params = new URLSearchParams(http.calls[0]!.search);
    expect(Object.fromEntries(params)).toEqual({
      from: FROM,
      to: TO,
      action: 'TRANSFER',
      resource: 'TRANSFER',
      resourceId: id,
      actorId: id,
      result: 'DENIED',
      page: '3',
      size: '50',
    });

    await listAuditLogs({ from: FROM, action: '', resource: '', page: 0 });
    expect(Array.from(new URLSearchParams(http.calls[1]!.search).keys())).toEqual([
      'from',
      'page',
      'size',
    ]);
  });

  it('builds the query string in a fixed order', () => {
    expect(auditLogQueryString({ from: FROM, to: TO, result: 'FAILURE', page: 1 })).toBe(
      '?from=2026-12-21T00%3A00%3A00%2B07%3A00&to=2026-12-22T00%3A00%3A00%2B07%3A00&result=FAILURE&page=1&size=20',
    );
  });

  it.each([
    [400, 'VALIDATION_ERROR'],
    [403, 'FORBIDDEN'],
  ])('surfaces %i %s as an ApiError', async (status, code) => {
    setSession(ADMIN, 900);
    stubFetch({ [`GET ${LIST}`]: () => errorResponse(status, code, 'from: is required') });

    const error = await listAuditLogs({ from: FROM, page: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(status);
    expect((error as ApiError).errorCode).toBe(code);
  });
});

describe('action lists (doc 06 MVP-ADR-28, F5)', () => {
  it('pins the ADMIN list to the decision table', () => {
    expect(ADMIN_AUDIT_ACTIONS).toEqual([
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
    ]);
  });

  it('pins the COMPLIANCE_OFFICER list to the decision table, KYC_APPLICATION_* expanded', () => {
    expect(COMPLIANCE_AUDIT_ACTIONS).toEqual([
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
    ]);
  });

  it('keeps the two categories disjoint and picks a list by role', () => {
    expect(ADMIN_AUDIT_ACTIONS.filter((a) => COMPLIANCE_AUDIT_ACTIONS.includes(a))).toEqual([]);
    expect(auditActionsFor('ADMIN')).toBe(ADMIN_AUDIT_ACTIONS);
    expect(auditActionsFor('COMPLIANCE_OFFICER')).toBe(COMPLIANCE_AUDIT_ACTIONS);
  });

  it('lists the result values', () => {
    expect(AUDIT_RESULTS).toEqual(['SUCCESS', 'FAILURE', 'DENIED']);
  });
});

describe('audit action labels and groups (spec 06 R25, UI-B12 B12-Q5)', () => {
  it.each([
    ['ADMIN', ADMIN_AUDIT_ACTIONS],
    ['COMPLIANCE_OFFICER', COMPLIANCE_AUDIT_ACTIONS],
  ] as const)('groups exactly the %s category, each action once', (role, category) => {
    const grouped = AUDIT_ACTION_GROUPS[role].flatMap((group) => group.actions);
    expect([...grouped].sort()).toEqual([...category].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('labels every action of both categories', () => {
    for (const action of [...ADMIN_AUDIT_ACTIONS, ...COMPLIANCE_AUDIT_ACTIONS]) {
      expect(AUDIT_ACTION_LABELS[action], action).toBeTruthy();
    }
  });

  it('shows the label with the code in brackets, and an unknown code as it is', () => {
    expect(auditActionOptionLabel('KYC_APPLICATION_APPROVE')).toBe(
      'KYC application approved (KYC_APPLICATION_APPROVE)',
    );
    expect(auditActionOptionLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});
