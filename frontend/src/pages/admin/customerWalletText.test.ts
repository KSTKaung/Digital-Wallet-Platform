import { describe, expect, it } from 'vitest';
import {
  accountStatusLabel,
  actionFor,
  kycStatusLabel,
  resultMessage,
  searchRateLimitMessage,
  searchTermError,
  searchTermToSend,
  tierLabel,
  walletStatusLabel,
  walletStatusReasonError,
} from './customerWalletText';
import { rejectReasonError } from './kycReviewText';

describe('searchTermError and searchTermToSend (email)', () => {
  it.each([
    ['a@b.co'],
    ['user@localhost'],
    ['  somchai@example.com  '],
    // 254 characters, labels within 63 (a 180-character label is refused by @Email, UI-B11).
    [`${'a'.repeat(64)}@${'b'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(61)}`],
  ])('accepts %j', (value) => {
    expect(searchTermError('email', value)).toBeUndefined();
  });

  it('sends the email trimmed', () => {
    expect(searchTermToSend('email', '  a@b.co \t')).toBe('a@b.co');
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
  ])('asks for an email when it is %s', (_n, value) => {
    expect(searchTermError('email', value)).toBe('Enter the customer email.');
  });

  it.each([
    ['no at sign', 'somchai.example.com'],
    ['a double dot', 'somchai..p@example.com'],
    ['a domain label over 63 characters', `a@${'b'.repeat(64)}.com`],
  ])('refuses an email with %s', (_n, value) => {
    expect(searchTermError('email', value)).toBe('Enter a valid email, such as name@example.com.');
  });

  it('refuses an email over 254 characters', () => {
    expect(searchTermError('email', `${'a'.repeat(250)}@b.co`)).toBe(
      'Email must have at most 254 characters.',
    );
  });
});

describe('searchTermError and searchTermToSend (wallet number)', () => {
  it('accepts exactly 11 digits and sends them as typed', () => {
    expect(searchTermError('walletNumber', '12345678901')).toBeUndefined();
    expect(searchTermToSend('walletNumber', '12345678901')).toBe('12345678901');
  });

  it('asks for a number when empty', () => {
    expect(searchTermError('walletNumber', '')).toBe('Enter the wallet number.');
  });

  it.each([
    ['10 digits', '1234567890'],
    ['12 digits', '123456789012'],
    ['spaces around', ' 12345678901 '],
    ['a space inside', '1234 567 8901'],
    ['dashes', '123-4567-8901'],
    ['a letter', '1234567890a'],
    ['non-ASCII digits', '١٢٣٤٥٦٧٨٩٠١'],
  ])('refuses %s', (_n, value) => {
    expect(searchTermError('walletNumber', value)).toBe('Wallet number must be exactly 11 digits.');
  });
});

describe('labels and actions', () => {
  it('names every KYC status and shows an unknown one as sent', () => {
    expect(kycStatusLabel('NONE')).toBe('Not started');
    expect(kycStatusLabel('DRAFT')).toBe('Draft');
    expect(kycStatusLabel('PENDING_REVIEW')).toBe('Pending review');
    expect(kycStatusLabel('APPROVED')).toBe('Approved');
    expect(kycStatusLabel('REJECTED')).toBe('Rejected');
    expect(kycStatusLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(kycStatusLabel(undefined)).toBe('—');
  });

  it('names account and wallet statuses and tiers', () => {
    expect(accountStatusLabel('SUSPENDED')).toBe('Suspended');
    expect(walletStatusLabel('CLOSED')).toBe('Closed');
    expect(tierLabel('VERIFIED')).toBe('Verified');
    expect(walletStatusLabel('ODD')).toBe('ODD');
  });

  it('offers freeze for ACTIVE, unfreeze for FROZEN and nothing otherwise', () => {
    expect(actionFor('ACTIVE')).toBe('freeze');
    expect(actionFor('FROZEN')).toBe('unfreeze');
    expect(actionFor('CLOSED')).toBeUndefined();
    expect(actionFor('ODD')).toBeUndefined();
    expect(actionFor(undefined)).toBeUndefined();
  });
});

describe('searchRateLimitMessage', () => {
  it.each([
    [30, 'Too many searches. Try again in 30 seconds.'],
    [1, 'Too many searches. Try again in 1 second.'],
    [0.2, 'Too many searches. Try again in 1 second.'],
    [undefined, 'Too many searches. Try again later.'],
  ])('%s -> %s', (seconds, text) => {
    expect(searchRateLimitMessage(seconds)).toBe(text);
  });
});

describe('walletStatusReasonError (the format checks of WalletStatusReasonRequest)', () => {
  it.each([['Suspected fraud'], ['  padded  '], ['ภาพไม่ชัด'], ['1'], ['a'.repeat(500)]])(
    'accepts %j',
    (reason) => {
      expect(walletStatusReasonError(reason)).toBeUndefined();
    },
  );

  it.each([
    ['empty', '', 'Enter a reason.'],
    ['blank', '  \t ', 'Enter a reason.'],
    ['501 characters', 'a'.repeat(501), 'Reason must have at most 500 characters.'],
    [
      'an emoji over the limit (UTF-16 units)',
      `${'a'.repeat(499)}😀`,
      'Reason must have at most 500 characters.',
    ],
    ['a line break', 'Line one\nline two', 'Reason must be on one line, without line breaks.'],
    [
      'a tab',
      'Fraud\treport',
      'Reason must not contain control characters or invisible formatting characters.',
    ],
    [
      'a zero-width space',
      'Fraud​report',
      'Reason must not contain control characters or invisible formatting characters.',
    ],
    ['punctuation only', '?!. -', 'Reason must contain a letter or a digit.'],
  ])('refuses %s', (_name, reason, message) => {
    expect(walletStatusReasonError(reason)).toBe(message);
  });

  it('matches the KYC rejection check, whose backend rules are the same', () => {
    for (const reason of ['', 'ok', 'a'.repeat(501), 'x\ny', '!!', 'x​y']) {
      expect(walletStatusReasonError(reason)).toBe(rejectReasonError(reason));
    }
  });
});

describe('resultMessage', () => {
  it('states the resulting status without claiming that this request changed it', () => {
    const frozen = resultMessage('freeze', 'FROZEN');
    expect(frozen).toBe(
      'Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent.',
    );
    const active = resultMessage('unfreeze', 'ACTIVE');
    expect(active).toBe(
      'Unfreeze completed. The wallet is active (status ACTIVE). If it was already active, nothing changed and no email was sent.',
    );
    expect(frozen).not.toMatch(/\bnow\b/);
    expect(active).not.toMatch(/\bnow\b/);
  });

  it('reports any other status as sent', () => {
    expect(resultMessage('freeze', 'CLOSED')).toBe(
      'The server reports the wallet status as CLOSED, not FROZEN.',
    );
    expect(resultMessage('unfreeze', undefined)).toBe(
      'The server reports the wallet status as unknown, not ACTIVE.',
    );
  });
});
