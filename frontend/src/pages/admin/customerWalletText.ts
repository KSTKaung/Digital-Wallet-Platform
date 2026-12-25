// Staff wording for the wallet management screen: customer search, wallet summary, freeze and
// unfreeze (doc 02 §2.7 "Customer search" and "Wallet freeze"; doc 06 MVP-ADR-10 amendment,
// MVP-ADR-25, MVP-ADR-29). The freeze response is only `{status}` and a repeat is also `200`, so no
// text claims that this request changed the wallet.

import { WALLET_STATUS_REASON_MAX_LENGTH } from '../../api/admin';
import { waitSeconds } from '../../api/errorMessages';
import type { ChipTone } from '../../components/StatusChip';
import { EMAIL_MAX_LENGTH } from '../auth/validation';
import { emailCertainlyInvalid } from './searchEmail';
import { staffReasonError } from './staffReason';

export type WalletStatusAction = 'freeze' | 'unfreeze';

/** The status each action leads to (WalletStatusService.Change). */
export const TARGET_STATUS: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'FROZEN',
  unfreeze: 'ACTIVE',
};

export type SearchMode = 'email' | 'walletNumber';

export const SEARCH_MODE_OPTIONS: readonly { value: SearchMode; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'walletNumber', label: 'Wallet number' },
];

/** The longest email the server accepts (CustomerSearchRequest). */
export const SEARCH_EMAIL_MAX_LENGTH = EMAIL_MAX_LENGTH;
const WALLET_NUMBER = /^[0-9]{11}$/;

/**
 * The term as it is sent: an email is trimmed (the server ignores surrounding whitespace too), a
 * wallet number is sent exactly as typed. The server decides every match; the browser only refuses
 * input that cannot be valid, before a request is counted against the search limit.
 */
export function searchTermToSend(mode: SearchMode, value: string): string {
  return mode === 'email' ? value.trim() : value;
}

export function searchTermError(mode: SearchMode, value: string): string | undefined {
  if (mode === 'email') {
    const email = value.trim();
    if (email === '') {
      return 'Enter the customer email.';
    }
    if (email.length > SEARCH_EMAIL_MAX_LENGTH) {
      return `Email must have at most ${SEARCH_EMAIL_MAX_LENGTH} characters.`;
    }
    // Only what the server's @Email certainly refuses (B11-Q6): each refused search is counted.
    return emailCertainlyInvalid(email)
      ? 'Enter a valid email, such as name@example.com.'
      : undefined;
  }
  if (value === '') {
    return 'Enter the wallet number.';
  }
  return WALLET_NUMBER.test(value) ? undefined : 'Wallet number must be exactly 11 digits.';
}

export const SEARCH_HINTS: Readonly<Record<SearchMode, string>> = {
  email: "The customer's full email. Surrounding spaces are ignored.",
  walletNumber: 'Exactly 11 digits, without spaces or dashes.',
};

/** The format checks of WalletStatusReasonRequest, which are those of RejectKycRequest. */
export function walletStatusReasonError(reason: string): string | undefined {
  return staffReasonError(reason, WALLET_STATUS_REASON_MAX_LENGTH);
}

export const CUSTOMER_WALLET_INTRO =
  'Find a customer by exact email or wallet number, check the wallet, then freeze or unfreeze it. Every search and every change is audited with your staff ID. A search never records what you typed; a change records your reason.';

export const WALLET_STATUS_REASON_HINT =
  'Staff only: the reason is kept in the audit log. The email to the customer never includes it.';
export const WALLET_STATUS_REASON_FORMAT_HINT = `Write it on one line, at most ${WALLET_STATUS_REASON_MAX_LENGTH} characters.`;

/** One identical `404` for every reason a search finds nobody: no hint about why. */
export const SEARCH_NOT_FOUND_MESSAGE = 'No customer found.';
/** The status re-read `404`: the customer cannot be read any more. */
export const CUSTOMER_GONE_MESSAGE = 'This customer is no longer available.';
/** A freeze or unfreeze `404`: unknown customer or no wallet, one text. */
export const CUSTOMER_WALLET_NOT_FOUND_MESSAGE =
  'We could not find a wallet for this customer. Search again.';
export const NO_WALLET_MESSAGE = 'No wallet';
export const NO_LEGAL_NAME_MESSAGE = 'Name not on file';
export const REREAD_FAILED_NOTE =
  'The details below may be out of date, so no action is offered until they are reloaded.';

export const SEARCH_AGAIN_MESSAGE = 'You can search again now.';

/** `429` on the search: counted searches are limited per admin. */
export function searchRateLimitMessage(retryAfterSeconds: number | undefined): string {
  if (retryAfterSeconds === undefined) {
    return 'Too many searches. Try again later.';
  }
  return `Too many searches. Try again in ${waitSeconds(retryAfterSeconds)}.`;
}

const ACCOUNT_STATUS_LABELS: Readonly<Record<string, string>> = {
  ACTIVE: 'Active',
  FROZEN: 'Frozen',
  SUSPENDED: 'Suspended',
};
const KYC_STATUS_LABELS: Readonly<Record<string, string>> = {
  NONE: 'Not started',
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
const WALLET_STATUS_LABELS: Readonly<Record<string, string>> = {
  ACTIVE: 'Active',
  FROZEN: 'Frozen',
  CLOSED: 'Closed',
};
const TIER_LABELS: Readonly<Record<string, string>> = { BASIC: 'Basic', VERIFIED: 'Verified' };

// An unknown value is shown as sent, never mapped to a known one.
function labelOf(labels: Readonly<Record<string, string>>, value: string | null | undefined) {
  return (value ? labels[value] : undefined) ?? (value || '—');
}
export const accountStatusLabel = (status: string | null | undefined) =>
  labelOf(ACCOUNT_STATUS_LABELS, status);
export const kycStatusLabel = (status: string | null | undefined) =>
  labelOf(KYC_STATUS_LABELS, status);
export const walletStatusLabel = (status: string | null | undefined) =>
  labelOf(WALLET_STATUS_LABELS, status);
export const tierLabel = (tier: string | null | undefined) => labelOf(TIER_LABELS, tier);

export function accountStatusTone(status: string | null | undefined): ChipTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'FROZEN') return 'warning';
  if (status === 'SUSPENDED') return 'danger';
  return 'neutral';
}

export function walletStatusTone(status: string | null | undefined): ChipTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'FROZEN') return 'warning';
  return 'neutral';
}

/** The action the wallet's status allows; a CLOSED wallet (or any other status) has none. */
export function actionFor(status: string | null | undefined): WalletStatusAction | undefined {
  if (status === 'ACTIVE') return 'freeze';
  if (status === 'FROZEN') return 'unfreeze';
  return undefined;
}

export const ACTION_BUTTONS: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'Freeze wallet',
  unfreeze: 'Unfreeze wallet',
};

export const CONFIRM_HEADINGS: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'Freeze this wallet?',
  unfreeze: 'Unfreeze this wallet?',
};

export const CONFIRM_WARNINGS: Readonly<Record<WalletStatusAction, string>> = {
  freeze:
    'Freezing stops all money movement: the customer can no longer deposit, withdraw or send money, and no money can reach the wallet, until an admin unfreezes it. The customer is emailed that the wallet was frozen; the email does not include your reason.',
  unfreeze:
    'Unfreezing makes the wallet active again, so money can move in and out of it. The customer is emailed that the wallet was unfrozen; the email does not include your reason.',
};

export const CONFIRM_REPEAT_NOTES: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'If the wallet is already frozen, nothing changes and no email is sent.',
  unfreeze: 'If the wallet is already active, nothing changes and no email is sent.',
};

export const CONFIRM_BUTTONS: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'Yes, freeze the wallet',
  unfreeze: 'Yes, unfreeze the wallet',
};

export const BUSY_BUTTONS: Readonly<Record<WalletStatusAction, string>> = {
  freeze: 'Freezing…',
  unfreeze: 'Unfreezing…',
};

/**
 * The result of a `200`. When the status is the action's target, the text says what the status is,
 * never that this request changed it: a repeat gives the same answer. Any other status (not
 * reachable in the MVP) is reported as sent.
 */
export function resultMessage(action: WalletStatusAction, status: string | undefined): string {
  if (status === TARGET_STATUS[action]) {
    return action === 'freeze'
      ? 'Freeze completed. The wallet is frozen (status FROZEN). If it was already frozen, nothing changed and no email was sent.'
      : 'Unfreeze completed. The wallet is active (status ACTIVE). If it was already active, nothing changed and no email was sent.';
  }
  return `The server reports the wallet status as ${status ?? 'unknown'}, not ${TARGET_STATUS[action]}.`;
}
