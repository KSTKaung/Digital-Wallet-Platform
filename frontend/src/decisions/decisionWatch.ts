import {
  decodeJwtClaims,
  getAccessToken,
  subscribe as subscribeToSession,
} from '../auth/tokenStore';

/**
 * In-session decision notices (spec 07 U10, documentations/08 §4N.3 B13-Q3). The server's answers
 * are observed as they arrive: a KYC application or a sent transfer seen under review, and later
 * seen decided, gives one notice. Nothing polls (D7): a later read is a page load, a Refresh or a
 * window focus. Memory only, never browser storage, and forgotten when the session ends, so a
 * reload or the next sign-in starts empty.
 */

export type TransferOutcome = 'COMPLETED' | 'REJECTED' | 'EXPIRED';

export type DecisionNotice =
  | { key: string; kind: 'kycApproved' }
  | {
      key: string;
      kind: 'transfer';
      transferId: string;
      reference: string | null;
      outcome: TransferOutcome;
    };

const OUTCOMES: ReadonlySet<string> = new Set<TransferOutcome>([
  'COMPLETED',
  'REJECTED',
  'EXPIRED',
]);
const KYC_APPROVED_KEY = 'kyc-approved';

/** Sent transfers seen held, by id, with their reference. */
let held = new Map<string, string | null>();
let kycUnderReview = false;
let notices: readonly DecisionNotice[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of [...listeners]) {
    listener();
  }
}

function add(notice: DecisionNotice) {
  if (notices.some((existing) => existing.key === notice.key)) {
    return;
  }
  notices = [...notices, notice];
  emit();
}

/** Forgets everything (the session ended; tests). */
export function resetDecisionWatch(): void {
  held = new Map();
  kycUnderReview = false;
  if (notices.length > 0) {
    notices = [];
    emit();
  }
}

// A signed-out tab, or the next user in it, must not see the previous session's notices. A token
// refresh keeps the session, so only a cleared token resets.
subscribeToSession(() => {
  if (getAccessToken() === null) {
    resetDecisionWatch();
  }
});

interface ObservedTransfer {
  id?: string;
  reference?: string | null;
  status?: string;
  direction?: string;
}

/** A transfer the server returned. Only the sender sees a held transfer (doc 02 §2.4). */
export function observeTransfer(transfer: ObservedTransfer): void {
  const { id, status } = transfer;
  if (id === undefined || transfer.direction !== 'SENT') {
    return;
  }
  if (status === 'PENDING_REVIEW') {
    held.set(id, transfer.reference ?? null);
    return;
  }
  if (!held.has(id)) {
    return;
  }
  const reference = transfer.reference ?? held.get(id) ?? null;
  held.delete(id);
  // The customer's own cancel needs no notice; a blocked transfer was never held.
  if (status !== undefined && OUTCOMES.has(status)) {
    add({
      key: `transfer-${id}`,
      kind: 'transfer',
      transferId: id,
      reference,
      outcome: status as TransferOutcome,
    });
  }
}

/** The ids of sent transfers seen held and not seen decided since. */
export function heldTransferIds(): string[] {
  return [...held.keys()];
}

function kycApproved() {
  if (kycUnderReview) {
    kycUnderReview = false;
    add({ key: KYC_APPROVED_KEY, kind: 'kycApproved' });
  }
}

/** The status of `GET /kyc/status`. */
export function observeKycStatus(status: string | undefined, walletCreated?: boolean): void {
  if (status === 'PENDING_REVIEW') {
    kycUnderReview = true;
  } else if (status === 'APPROVED') {
    // "Your wallet is ready" only once the wallet exists; until then the KYC notice says it is
    // being set up, and the wait for the approval notice goes on (UI-B13 review 5).
    if (walletCreated === true) {
      kycApproved();
    }
  } else {
    kycUnderReview = false;
  }
}

/** A wallet exists: it is created only by the KYC approval (MVP-ADR-10). */
export function observeWalletExists(): void {
  kycApproved();
}

function currentSubject(): string | null {
  const token = getAccessToken();
  return token === null ? null : (decodeJwtClaims(token)?.sub ?? null);
}

/**
 * Observes an answer only if the user who sent the request is still the one signed in: an answer
 * that arrives after a sign-out (and perhaps the next user's sign-in) is not theirs to keep
 * (security review L3). A token refresh in between keeps the user, so it keeps the answer.
 */
export function observeForSender<T>(answer: Promise<T>, observe: (value: T) => void): Promise<T> {
  const sender = currentSubject();
  return answer.then((value) => {
    if (sender !== null && currentSubject() === sender) {
      observe(value);
    }
    return value;
  });
}

export function dismissDecisionNotice(key: string): void {
  const next = notices.filter((notice) => notice.key !== key);
  if (next.length !== notices.length) {
    notices = next;
    emit();
  }
}

/** For useSyncExternalStore. */
export function subscribeToDecisions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDecisionNotices(): readonly DecisionNotice[] {
  return notices;
}
