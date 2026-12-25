import type { AuditLogEntry } from '../../api/auditLogs';

export interface AuditResourceLink {
  to: string;
  /** The link text; its accessible name, so each row's link says where it goes. */
  label: string;
}

/** Customer rows of a KYC application that is still a draft name an id staff cannot open. */
const SUBMITTED_KYC_ACTIONS = new Set([
  'KYC_APPLICATION_SUBMIT',
  'KYC_APPLICATION_APPROVE',
  'KYC_APPLICATION_REJECT',
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where an audit row's resource can be opened by a compliance officer (U18), or null. Only rows
 * whose resource has a staff screen: a submitted KYC application, an investigation, and the
 * transfer of a TRANSFER_REVIEW row (a transfer that was held for review). The screen itself
 * still answers with the generic not-found state if the resource is not available.
 */
export function auditResourceLink(
  entry: Pick<AuditLogEntry, 'action' | 'resource' | 'resourceId'>,
): AuditResourceLink | null {
  const id = entry.resourceId;
  if (!id || !UUID.test(id)) {
    return null;
  }
  const path = encodeURIComponent(id);
  if (entry.resource === 'KYC_APPLICATION' && SUBMITTED_KYC_ACTIONS.has(entry.action)) {
    return { to: `/admin/kyc/${path}`, label: 'Open the KYC application' };
  }
  if (entry.resource === 'INVESTIGATION') {
    return { to: `/admin/investigations/${path}`, label: 'Open the investigation' };
  }
  if (entry.resource === 'TRANSFER' && entry.action === 'TRANSFER_REVIEW') {
    return { to: `/admin/transfer-reviews/${path}`, label: 'Open the transfer review' };
  }
  return null;
}
