import { describe, expect, it } from 'vitest';
import {
  actorTypeLabel,
  auditResultLabel,
  auditResultTone,
  bangkokRange,
  cappedTo,
  validateAuditDraft,
  type AuditDraft,
} from './auditLogText';

const UUID = '1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';

function draft(over: Partial<AuditDraft> = {}): AuditDraft {
  return {
    from: '2026-12-21',
    to: '2026-12-21',
    action: '',
    resource: '',
    resourceId: '',
    actorId: '',
    result: '',
    ...over,
  };
}

describe('bangkokRange', () => {
  it('is 00:00 of the first day to 00:00 after the last day, +07:00', () => {
    expect(bangkokRange('2026-12-21', '2026-12-21')).toEqual({
      from: '2026-12-21T00:00:00+07:00',
      to: '2026-12-22T00:00:00+07:00',
    });
  });

  it('rolls over month and year ends', () => {
    expect(bangkokRange('2026-12-01', '2026-12-31')?.to).toBe('2027-01-01T00:00:00+07:00');
    expect(bangkokRange('2028-02-28', '2028-02-28')?.to).toBe('2028-02-29T00:00:00+07:00');
  });

  it('refuses text that is not a calendar day', () => {
    expect(bangkokRange('2026-02-30', '2026-03-01')).toBeNull();
    expect(bangkokRange('', '2026-03-01')).toBeNull();
  });
});

describe('validateAuditDraft', () => {
  it('accepts today to today and sends only the range', () => {
    expect(validateAuditDraft(draft())).toEqual({
      ok: true,
      filters: { from: '2026-12-21T00:00:00+07:00', to: '2026-12-22T00:00:00+07:00' },
    });
  });

  it('requires both days', () => {
    const result = validateAuditDraft(draft({ from: '', to: '' }));
    expect(result).toEqual({
      ok: false,
      errors: { from: 'Enter the From date.', to: 'Enter the To date.' },
    });
  });

  it('refuses From after To', () => {
    const result = validateAuditDraft(draft({ from: '2026-12-22', to: '2026-12-21' }));
    expect(result).toEqual({
      ok: false,
      errors: { to: 'The To date must be on or after the From date.' },
    });
  });

  it('allows 31 days and refuses 32', () => {
    expect(validateAuditDraft(draft({ from: '2026-12-01', to: '2026-12-31' })).ok).toBe(true);
    const refused = validateAuditDraft(draft({ from: '2026-12-01', to: '2027-01-01' }));
    expect(refused).toEqual({
      ok: false,
      errors: { to: 'The range can be at most 31 days.' },
    });
  });

  it('counts days across a leap day', () => {
    expect(validateAuditDraft(draft({ from: '2028-02-01', to: '2028-03-02' })).ok).toBe(true);
    expect(validateAuditDraft(draft({ from: '2028-02-01', to: '2028-03-03' })).ok).toBe(false);
  });

  it('checks resource, resource ID and actor ID', () => {
    const result = validateAuditDraft(
      draft({ resource: 'wallet', resourceId: 'abc', actorId: 'not-a-uuid' }),
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? {} : Object.keys(result.errors).sort()).toEqual([
      'actorId',
      'resource',
      'resourceId',
    ]);
    expect(validateAuditDraft(draft({ resource: 'A'.repeat(61) })).ok).toBe(false);
    expect(validateAuditDraft(draft({ resource: 'WALLET 1' })).ok).toBe(false);
  });

  it('sends trimmed optional filters and leaves empty ones out', () => {
    expect(
      validateAuditDraft(
        draft({
          action: 'LOGIN',
          resource: ' WALLET_X ',
          resourceId: UUID.toUpperCase(),
          actorId: ` ${UUID} `,
          result: 'DENIED',
        }),
      ),
    ).toEqual({
      ok: true,
      filters: {
        from: '2026-12-21T00:00:00+07:00',
        to: '2026-12-22T00:00:00+07:00',
        action: 'LOGIN',
        resource: 'WALLET_X',
        resourceId: UUID.toUpperCase(),
        actorId: UUID,
        result: 'DENIED',
      },
    });
  });
});

describe('labels', () => {
  it('labels outcomes with a tone, and shows an unknown one as sent', () => {
    expect(auditResultLabel('SUCCESS')).toBe('Success');
    expect(auditResultTone('FAILURE')).toBe('danger');
    expect(auditResultTone('DENIED')).toBe('warning');
    expect(auditResultLabel('WEIRD')).toBe('WEIRD');
    expect(auditResultTone('WEIRD')).toBe('neutral');
  });

  it('labels actor types', () => {
    expect(actorTypeLabel('ANONYMOUS')).toBe('Anonymous');
    expect(actorTypeLabel('ROBOT')).toBe('ROBOT');
  });
});

describe('cappedTo', () => {
  const from = '2026-12-21T00:00:00+07:00';
  const rangeTo = '2026-12-22T00:00:00+07:00';

  it('uses the current time while the To day is not over', () => {
    expect(cappedTo(from, rangeTo, new Date('2026-12-21T05:00:00Z'))).toBe(
      '2026-12-21T05:00:00.000Z',
    );
  });

  it('uses 00:00 after the To day once it is past', () => {
    expect(cappedTo(from, rangeTo, new Date('2026-12-25T05:00:00Z'))).toBe(rangeTo);
  });

  it('never goes before from (a future From day)', () => {
    expect(
      cappedTo(
        '2026-12-30T00:00:00+07:00',
        '2026-12-31T00:00:00+07:00',
        new Date('2026-12-21T05:00:00Z'),
      ),
    ).toBe('2026-12-29T17:00:00.000Z');
  });
});
