import { describe, expect, it } from 'vitest';
import { auditResourceLink } from './auditLinks';

const ID = '2c3d4e5f-6071-4b82-9ca3-b4c5d6e7f809';

describe('auditResourceLink (U18)', () => {
  it('links a submitted KYC application to its review screen', () => {
    for (const action of [
      'KYC_APPLICATION_SUBMIT',
      'KYC_APPLICATION_APPROVE',
      'KYC_APPLICATION_REJECT',
    ]) {
      expect(auditResourceLink({ action, resource: 'KYC_APPLICATION', resourceId: ID })).toEqual({
        to: `/admin/kyc/${ID}`,
        label: 'Open the KYC application',
      });
    }
  });

  it('does not link a draft step, which staff cannot open', () => {
    for (const action of ['KYC_APPLICATION_CREATE', 'KYC_APPLICATION_UPDATE']) {
      expect(auditResourceLink({ action, resource: 'KYC_APPLICATION', resourceId: ID })).toBeNull();
    }
  });

  it('links an investigation, and a transfer only on a TRANSFER_REVIEW row', () => {
    expect(
      auditResourceLink({
        action: 'INVESTIGATION_CLOSE',
        resource: 'INVESTIGATION',
        resourceId: ID,
      }),
    ).toEqual({ to: `/admin/investigations/${ID}`, label: 'Open the investigation' });
    expect(
      auditResourceLink({ action: 'TRANSFER_REVIEW', resource: 'TRANSFER', resourceId: ID }),
    ).toEqual({ to: `/admin/transfer-reviews/${ID}`, label: 'Open the transfer review' });
    expect(
      auditResourceLink({ action: 'TRANSFER', resource: 'TRANSFER', resourceId: ID }),
    ).toBeNull();
  });

  it('links nothing without a UUID, or for another resource', () => {
    expect(
      auditResourceLink({
        action: 'INVESTIGATION_CLOSE',
        resource: 'INVESTIGATION',
        resourceId: null,
      }),
    ).toBeNull();
    expect(
      auditResourceLink({
        action: 'INVESTIGATION_CLOSE',
        resource: 'INVESTIGATION',
        resourceId: 'x/y',
      }),
    ).toBeNull();
    expect(
      auditResourceLink({ action: 'RISK_DECISION', resource: 'RISK_ASSESSMENT', resourceId: ID }),
    ).toBeNull();
    expect(
      auditResourceLink({ action: 'WALLET_FREEZE', resource: 'WALLET', resourceId: ID }),
    ).toBeNull();
  });
});
