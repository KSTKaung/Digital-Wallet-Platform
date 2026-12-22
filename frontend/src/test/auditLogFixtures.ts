// Audit-log fixtures shaped like AuditLogResponse.
import type { AuditLogEntry } from '../api/auditLogs';

export const AUDIT_ACTOR_ID = '1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';
export const AUDIT_RESOURCE_ID = '2c3d4e5f-6071-4b82-9ca3-b4c5d6e7f809';

export const WALLET_FREEZE_ENTRY: AuditLogEntry = {
  id: 101,
  occurredAt: '2026-12-20T17:30:00Z',
  actorType: 'STAFF',
  actorId: AUDIT_ACTOR_ID,
  action: 'WALLET_FREEZE',
  resource: 'WALLET',
  resourceId: AUDIT_RESOURCE_ID,
  result: 'SUCCESS',
  correlationId: 'corr-101',
};

export const LOGIN_DENIED_ENTRY: AuditLogEntry = {
  id: 100,
  occurredAt: '2026-12-20T03:05:00Z',
  actorType: 'ANONYMOUS',
  actorId: null,
  action: 'LOGIN',
  resource: 'SESSION',
  resourceId: null,
  result: 'DENIED',
  correlationId: null,
};

export const TRANSFER_FAILURE_ENTRY: AuditLogEntry = {
  id: 99,
  occurredAt: '2026-12-19T10:00:00Z',
  actorType: 'CUSTOMER',
  actorId: AUDIT_ACTOR_ID,
  action: 'TRANSFER',
  resource: 'TRANSFER',
  resourceId: null,
  result: 'FAILURE',
  correlationId: 'corr-99',
};
