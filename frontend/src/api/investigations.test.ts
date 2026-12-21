import { describe, expect, it } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { errorResponse, jsonResponse, stubFetch } from '../test/http';
import {
  CLOSED_DETAIL,
  INVESTIGATION_ID,
  OPEN_DETAIL,
  OPEN_ITEM,
} from '../test/investigationFixtures';
import { COMPLIANCE } from '../test/kycReviewFixtures';
import { page } from '../test/transferFixtures';
import { ApiError } from './client';
import {
  closeInvestigation,
  getInvestigation,
  INVESTIGATION_OUTCOME_MAX_LENGTH,
  listInvestigations,
} from './investigations';

const LIST = '/api/v1/admin/investigations';
const DETAIL = `${LIST}/${INVESTIGATION_ID}`;

describe('listInvestigations', () => {
  it('asks for all statuses when none is given: page and size only, bearer, no body or key', async () => {
    setSession(COMPLIANCE, 900);
    const body = page([OPEN_ITEM]);
    const http = stubFetch({ [`GET ${LIST}`]: () => jsonResponse(200, body) });

    await expect(listInvestigations({ page: 0 })).resolves.toEqual(body);
    const [call] = http.calls;
    expect(call!.method).toBe('GET');
    expect(call!.search).toBe('?page=0&size=20');
    expect(call!.headers.get('Authorization')).toBe(`Bearer ${COMPLIANCE}`);
    expect(call!.headers.has('Idempotency-Key')).toBe(false);
    expect(call!.body).toBeUndefined();
  });

  it('sends the status filter with the page and size', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({ [`GET ${LIST}`]: () => jsonResponse(200, page([])) });

    await listInvestigations({ page: 2, size: 50, status: 'CLOSED' });
    expect(http.calls[0]!.search).toBe('?page=2&size=50&status=CLOSED');
  });

  it('surfaces a 403 as an ApiError', async () => {
    setSession(COMPLIANCE, 900);
    stubFetch({ [`GET ${LIST}`]: () => errorResponse(403, 'FORBIDDEN') });

    const error = await listInvestigations({ page: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(403);
  });
});

describe('getInvestigation', () => {
  it('reads one investigation by id', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({ [`GET ${DETAIL}`]: () => jsonResponse(200, OPEN_DETAIL) });

    await expect(getInvestigation(INVESTIGATION_ID)).resolves.toEqual(OPEN_DETAIL);
    expect(http.calls[0]!.method).toBe('GET');
    expect(http.calls[0]!.headers.has('Idempotency-Key')).toBe(false);
  });

  it('surfaces the 404 for an unknown id', async () => {
    setSession(COMPLIANCE, 900);
    stubFetch({ [`GET ${DETAIL}`]: () => errorResponse(404, 'NOT_FOUND') });

    const error = await getInvestigation(INVESTIGATION_ID).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(404);
  });

  it('keeps a path-like id inside one path segment', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({});

    await getInvestigation('../x?y').catch(() => undefined);
    expect(http.calls[0]!.path).toBe(`${LIST}/..%2Fx%3Fy`);
    expect(http.calls[0]!.search).toBe('');
  });
});

describe('closeInvestigation', () => {
  it('posts {outcome} exactly as typed, as JSON, with no Idempotency-Key, and returns the detail', async () => {
    setSession(COMPLIANCE, 900);
    const http = stubFetch({
      [`POST ${DETAIL}/close`]: () => jsonResponse(200, CLOSED_DETAIL),
    });

    await expect(closeInvestigation(INVESTIGATION_ID, '  Confirmed fraud ')).resolves.toEqual(
      CLOSED_DETAIL,
    );
    const [call] = http.calls;
    expect(call!.method).toBe('POST');
    expect(JSON.parse(call!.body!)).toEqual({ outcome: '  Confirmed fraud ' });
    expect(call!.headers.get('Content-Type')).toBe('application/json');
    expect(call!.headers.has('Idempotency-Key')).toBe(false);
  });

  it.each([
    [400, 'VALIDATION_ERROR'],
    [404, 'NOT_FOUND'],
    [409, 'INVALID_INVESTIGATION_STATE'],
  ])('surfaces %i %s', async (status, code) => {
    setSession(COMPLIANCE, 900);
    stubFetch({ [`POST ${DETAIL}/close`]: () => errorResponse(status, code) });

    const error = await closeInvestigation(INVESTIGATION_ID, 'x').catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(status);
    expect((error as ApiError).errorCode).toBe(code);
  });

  it('uses the server outcome size', () => {
    expect(INVESTIGATION_OUTCOME_MAX_LENGTH).toBe(500);
  });
});
