import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { errorResponse, jsonResponse, stubFetch } from '../test/http';
import { ADMIN, CUSTOMER_ID } from '../test/kycReviewFixtures';
import {
  freezeCustomerWallet,
  getCustomerWalletSummary,
  searchCustomer,
  unfreezeCustomerWallet,
  WALLET_STATUS_REASON_MAX_LENGTH,
} from './admin';
import { ApiError } from './client';

const BASE = `/api/v1/admin/customers/${CUSTOMER_ID}`;

describe.each([
  ['freezeCustomerWallet', freezeCustomerWallet, 'freeze', 'FROZEN'],
  ['unfreezeCustomerWallet', unfreezeCustomerWallet, 'unfreeze', 'ACTIVE'],
] as const)('%s', (_name, call, action, status) => {
  const PATH = `${BASE}/${action}`;

  it('posts {reason} exactly as typed, as JSON, with the bearer and no Idempotency-Key', async () => {
    setSession(ADMIN, 900);
    const http = stubFetch({ [`POST ${PATH}`]: () => jsonResponse(200, { status }) });

    await expect(call(CUSTOMER_ID, '  Suspected fraud ')).resolves.toEqual({ status });
    expect(http.calls).toHaveLength(1);
    const [request] = http.calls;
    expect(request!.method).toBe('POST');
    expect(request!.path).toBe(PATH);
    expect(request!.search).toBe('');
    expect(JSON.parse(request!.body!)).toEqual({ reason: '  Suspected fraud ' });
    expect(request!.headers.get('Content-Type')).toBe('application/json');
    expect(request!.headers.get('Authorization')).toBe(`Bearer ${ADMIN}`);
    expect(request!.headers.has('Idempotency-Key')).toBe(false);
  });

  it('encodes the customer id into the path', async () => {
    setSession(ADMIN, 900);
    const http = stubFetch({});

    await call('a/b?c', 'x').catch(() => undefined);
    expect(http.calls[0]!.path).toBe(`/api/v1/admin/customers/a%2Fb%3Fc/${action}`);
    expect(http.calls[0]!.search).toBe('');
  });

  it.each([
    [404, 'NOT_FOUND', 'Not found'],
    [400, 'VALIDATION_ERROR', 'reason: must not be blank'],
    [403, 'FORBIDDEN', 'Forbidden'],
    [500, 'SYSTEM_ERROR', 'Unexpected error'],
  ])('surfaces a %i %s as an ApiError', async (code, errorCode, message) => {
    setSession(ADMIN, 900);
    stubFetch({ [`POST ${PATH}`]: () => errorResponse(code, errorCode, message) });

    const error = await call(CUSTOMER_ID, 'Reason').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(code);
    expect((error as ApiError).errorCode).toBe(errorCode);
    expect((error as ApiError).message).toBe(message);
  });
});

describe('WALLET_STATUS_REASON_MAX_LENGTH', () => {
  it('is the @Size of WalletStatusReasonRequest', () => {
    expect(WALLET_STATUS_REASON_MAX_LENGTH).toBe(500);
  });
});

const SUMMARY = {
  customerId: CUSTOMER_ID,
  maskedEmail: 's***@example.com',
  maskedLegalName: 'Somchai J.',
  accountStatus: 'ACTIVE',
  kycStatus: 'APPROVED',
  wallet: {
    maskedWalletNumber: '*******0123',
    status: 'ACTIVE',
    tier: 'BASIC',
    createdAt: '2026-11-21T03:00:00Z',
  },
};
const SEARCH = '/api/v1/admin/customers/search';

describe('searchCustomer', () => {
  it.each([
    ['email', { email: 'somchai@example.com' }],
    ['walletNumber', { walletNumber: '12345678901' }],
  ] as const)(
    'posts exactly one field (%s) in the body and nothing in the URL',
    async (_n, term) => {
      setSession(ADMIN, 900);
      const http = stubFetch({ [`POST ${SEARCH}`]: () => jsonResponse(200, SUMMARY) });

      await expect(searchCustomer(term)).resolves.toEqual(SUMMARY);
      expect(http.calls).toHaveLength(1);
      const [request] = http.calls;
      expect(request!.path).toBe(SEARCH);
      expect(request!.search).toBe('');
      expect(JSON.parse(request!.body!)).toEqual(term);
      expect(Object.keys(JSON.parse(request!.body!) as object)).toHaveLength(1);
      expect(request!.headers.get('Authorization')).toBe(`Bearer ${ADMIN}`);
      expect(request!.headers.has('Idempotency-Key')).toBe(false);
      expect(request!.path + request!.search).not.toContain(Object.values(term)[0]);
    },
  );

  it('exposes Retry-After seconds on a 429', async () => {
    setSession(ADMIN, 900);
    stubFetch({
      [`POST ${SEARCH}`]: () =>
        jsonResponse(
          429,
          { success: false, errorCode: 'RATE_LIMITED', message: 'Slow down' },
          { 'Retry-After': '42' },
        ),
    });

    const error = await searchCustomer({ email: 'a@b.co' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(429);
    expect((error as ApiError).retryAfterSeconds).toBe(42);
  });

  it.each([
    [404, 'NOT_FOUND'],
    [400, 'VALIDATION_ERROR'],
  ])('surfaces a %i %s as an ApiError', async (code, errorCode) => {
    setSession(ADMIN, 900);
    stubFetch({ [`POST ${SEARCH}`]: () => errorResponse(code, errorCode, 'email: invalid') });

    const error = await searchCustomer({ email: 'a@b.co' }).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(code);
    expect((error as ApiError).errorCode).toBe(errorCode);
  });
});

describe('getCustomerWalletSummary', () => {
  it('gets the wallet summary by id, encoded, with no query', async () => {
    setSession(ADMIN, 900);
    const http = stubFetch({
      [`GET ${BASE}/wallet`]: () => jsonResponse(200, SUMMARY),
      'GET /api/v1/admin/customers/a%2Fb%3Fc/wallet': () => errorResponse(404, 'NOT_FOUND'),
    });

    await expect(getCustomerWalletSummary(CUSTOMER_ID)).resolves.toEqual(SUMMARY);
    expect(http.calls[0]!.method).toBe('GET');
    expect(http.calls[0]!.search).toBe('');
    expect(http.calls[0]!.body).toBeUndefined();

    await getCustomerWalletSummary('a/b?c').catch(() => undefined);
    expect(http.calls[1]!.path).toBe('/api/v1/admin/customers/a%2Fb%3Fc/wallet');
  });

  it('surfaces a 404 as an ApiError', async () => {
    setSession(ADMIN, 900);
    stubFetch({ [`GET ${BASE}/wallet`]: () => errorResponse(404, 'NOT_FOUND') });
    const error = await getCustomerWalletSummary(CUSTOMER_ID).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(404);
  });
});
