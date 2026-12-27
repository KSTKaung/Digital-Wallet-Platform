// The admin dashboard under /api/v1/admin/dashboard (doc 02 §2.7; documentations/06 MVP-ADR-30;
// doc 08 §4S). ADMIN only (SecurityConfig). Counts and exact THB sums read in one snapshot; no
// personal data and no identifiers. Read-only; the body is never logged.

import { apiRequest } from './client';
import type { ResponseBodyOf } from './types';

export type AdminDashboard = ResponseBodyOf<'/api/v1/admin/dashboard', 'get'>;

/** This instance's last reconciliation run, `null` before the first one after a start. */
export type AdminReconciliation = NonNullable<AdminDashboard['reconciliation']>;

export function getAdminDashboard(signal?: AbortSignal): Promise<AdminDashboard> {
  return apiRequest<AdminDashboard>('/api/v1/admin/dashboard', { signal });
}
