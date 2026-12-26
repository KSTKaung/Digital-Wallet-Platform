import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { setSession } from '../../auth/tokenStore';
import {
  deferred,
  errorResponse,
  jsonResponse,
  makeJwt,
  stubFetch,
  type RecordedRequest,
} from '../../test/http';
import { renderRoute } from '../../test/render';
import {
  ALREADY_ACTIVE_MESSAGE,
  DETAILS_LOAD_FAILED_MESSAGE,
  DETAILS_UNAVAILABLE_MESSAGE,
  DRAFT_SAVED_MESSAGE,
  APPLICATION_GONE_MESSAGE,
  NOT_CHANGEABLE_MESSAGE,
  SUBMITTED_MESSAGE,
} from './KycPage';
import { kycSteps } from './kycSteps';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const STAFF = makeJwt({ sub: 'staff-1', roles: ['COMPLIANCE_OFFICER'], sid: 's2' });
const REFERENCE = 'AB1234567';
const DETAIL_PATH = '/api/v1/kyc/applications/app-1';

type Status = {
  status: string;
  applicationId: string | null;
  verificationLevel: string | null;
  walletCreated: boolean;
};
type Handler = (request: RecordedRequest) => Response | Promise<Response>;

const DRAFT = {
  id: 'app-1',
  status: 'DRAFT',
  verificationLevel: 'BASIC',
  documentType: 'PASSPORT',
  documentReference: '*****4567',
  firstName: 'Ada',
  lastName: 'Lovelace',
  rejectionReason: null,
  submittedAt: null,
  decidedAt: null,
  createdAt: '2026-11-19T03:00:00Z',
  updatedAt: '2026-11-19T03:00:00Z',
};
const PENDING = { ...DRAFT, status: 'PENDING_REVIEW', submittedAt: '2026-11-19T10:30:00Z' };
const APPROVED = { ...PENDING, status: 'APPROVED', decidedAt: '2026-11-19T18:05:00Z' };
const REJECTED = {
  ...PENDING,
  status: 'REJECTED',
  rejectionReason: 'The name does not match the document.',
  decidedAt: '2026-11-19T18:05:00Z',
};
const DETAIL_BY_STATUS: Record<string, Record<string, unknown>> = {
  DRAFT,
  PENDING_REVIEW: PENDING,
  APPROVED,
  REJECTED,
};

/** As GET /kyc/status sends it: an application id with every status but NONE (D11). */
const status = (
  s: string,
  level: string | null = 'BASIC',
  walletCreated = false,
  applicationId: string | null = s === 'NONE' ? null : 'app-1',
): Status => ({
  status: s,
  applicationId,
  verificationLevel: s === 'NONE' ? null : level,
  walletCreated,
});

/**
 * Stubs the KYC endpoints, like a fresh page load: no state survives between renders except what
 * the stubs return. `state.status` and `state.application` can change mid-test.
 */
function stubKyc(
  initial: Status,
  overrides: Record<string, Handler | Handler[]> = {},
  application: Record<string, unknown> = DETAIL_BY_STATUS[initial.status] ?? DRAFT,
) {
  const state = { status: initial, application };
  const http = stubFetch({
    'GET /api/v1/kyc/status': () => jsonResponse(200, state.status),
    [`GET ${DETAIL_PATH}`]: () => jsonResponse(200, state.application),
    ...overrides,
  });
  return { http, state };
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText('Document type'), 'PASSPORT');
  await user.type(screen.getByLabelText('Document reference'), REFERENCE);
  await user.type(screen.getByLabelText('First name'), 'Ada');
  await user.type(screen.getByLabelText('Last name'), 'Lovelace');
}

function statusPanel() {
  return within(screen.getByRole('region', { name: 'Current status' }));
}

describe('KycPage by status', () => {
  it('NONE: shows the status and the form to start an application', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'));
    renderRoute('/kyc');

    expect(screen.getByRole('status')).toHaveTextContent('Loading your KYC status…');
    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
    expect(statusPanel().getByText('Not started')).toBeInTheDocument();
    expect(statusPanel().getByText('Not created yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Verification level')).toHaveValue('BASIC');
    expect(screen.getByLabelText('Document type')).toHaveValue('ID_CARD');
    expect(screen.getByLabelText('Document reference')).toHaveAttribute('maxlength', '50');
    expect(screen.getByLabelText('First name')).toHaveAttribute('autocomplete', 'given-name');
    expect(screen.getByLabelText('Verification level')).toHaveAccessibleDescription(
      /no upload and no selfie/,
    );
  });

  it('NONE: loads no application detail', async () => {
    setSession(CUSTOMER, 900);
    const { http } = stubKyc(status('NONE'));
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    expect(http.calls.filter((c) => c.path.startsWith('/api/v1/kyc/applications'))).toHaveLength(0);
  });

  it('DRAFT after a reload: loads the draft by the status id, then edits and submits it', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('DRAFT'), {
      [`PUT ${DETAIL_PATH}`]: () => jsonResponse(200, { ...DRAFT, lastName: 'King' }),
      [`POST ${DETAIL_PATH}/submit`]: () => {
        state.status = status('PENDING_REVIEW');
        return jsonResponse(200, { ...PENDING, lastName: 'King' });
      },
    });
    renderRoute('/kyc');

    const draft = within(await screen.findByRole('region', { name: 'Your draft application' }));
    expect(statusPanel().getByText('Draft (not submitted)')).toBeInTheDocument();
    expect(draft.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(draft.getByText('*****4567')).toBeInTheDocument();
    expect(draft.getByText('Created').closest('dl')).toHaveTextContent(
      'Created19 Nov 2026, 10:00 (Bangkok time)',
    );
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(1);

    await user.click(draft.getByRole('button', { name: 'Edit draft' }));
    await user.clear(screen.getByLabelText('Last name'));
    await user.type(screen.getByLabelText('Last name'), 'King');
    await user.type(screen.getByLabelText('Document reference'), REFERENCE);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Ada King')).toBeInTheDocument();
    expect(http.callsTo('PUT', DETAIL_PATH)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(http.callsTo('POST', `${DETAIL_PATH}/submit`)).toHaveLength(1);
  });

  it('PENDING_REVIEW: waiting for review, with the application details', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('PENDING_REVIEW', 'FULL'));
    renderRoute('/kyc');

    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(statusPanel().getByText('Verification under review')).toBeInTheDocument();
    expect(statusPanel().getByText('Full')).toBeInTheDocument();
    expect(screen.getByText('Submitted').closest('dl')).toHaveTextContent(
      '19 Nov 2026, 17:30 (Bangkok time)',
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit draft|Submit/ })).not.toBeInTheDocument();
  });

  it('APPROVED with a wallet: links to the wallet', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('APPROVED', 'BASIC', true));
    renderRoute('/kyc');

    expect(await screen.findByRole('link', { name: 'Go to your wallet' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(statusPanel().getByText('Created')).toBeInTheDocument();
  });

  it('APPROVED without a wallet yet: says so and offers no link', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('APPROVED', 'BASIC', false));
    renderRoute('/kyc');

    expect(await screen.findByText(/Your wallet is not shown yet/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to your wallet' })).not.toBeInTheDocument();
  });

  it('REJECTED after a reload: shows the reason, Bangkok times and offers to apply again', async () => {
    setSession(CUSTOMER, 900);
    const { http } = stubKyc(status('REJECTED'));
    renderRoute('/kyc');

    expect(await screen.findByText(REJECTED.rejectionReason)).toBeInTheDocument();
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'profile' })).toHaveAttribute('href', '/profile');
    const reapply = within(screen.getByRole('region', { name: 'Apply again' }));
    expect(reapply.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
    const details = screen.getByText('Decided').closest('dl')!;
    expect(details).toHaveTextContent('Submitted19 Nov 2026, 17:30 (Bangkok time)');
    expect(details).toHaveTextContent('Decided20 Nov 2026, 01:05 (Bangkok time)');
    expect(details).toHaveTextContent('*****4567');
    expect(details).not.toHaveTextContent(REFERENCE);
    expect(within(details).getByText('20 Nov 2026, 01:05', { exact: false })).toHaveAttribute(
      'datetime',
      REJECTED.decidedAt,
    );
  });

  it('REJECTED without a reason: says none was given', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('REJECTED'), {}, { ...REJECTED, rejectionReason: null });
    renderRoute('/kyc');

    expect(await screen.findByText('No reason was given.')).toBeInTheDocument();
  });

  it.each(['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'])(
    '%s with no application id: shows a generic message and loads no detail',
    async (s) => {
      setSession(CUSTOMER, 900);
      const { http } = stubKyc(status(s, 'BASIC', false, null));
      renderRoute('/kyc');

      expect(await screen.findByText(DETAILS_UNAVAILABLE_MESSAGE)).toBeInTheDocument();
      expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(0);
      expect(screen.queryByRole('button', { name: /Edit draft|Submit/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('shows a detail load error with its reference, keeps the status and retries', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('DRAFT'), {
      [`GET ${DETAIL_PATH}`]: [
        () => errorResponse(503, 'SERVICE_DEGRADED'),
        () => jsonResponse(200, DRAFT),
      ],
    });
    renderRoute('/kyc');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(DETAILS_LOAD_FAILED_MESSAGE);
    expect(alert).toHaveTextContent('Service busy, try again.');
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(alert).toHaveFocus();
    expect(statusPanel().getByText('Draft (not submitted)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit for review' })).not.toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(2);
  });

  it('an unknown status is shown as sent and loads no detail', async () => {
    setSession(CUSTOMER, 900);
    const { http } = stubKyc(status('ON_HOLD'));
    renderRoute('/kyc');

    expect(await screen.findByText('Your application status is ON_HOLD.')).toBeInTheDocument();
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(0);
  });

  it('shows a load error with its reference and retries', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('NONE'), {
      'GET /api/v1/kyc/status': [
        () => errorResponse(503, 'SERVICE_DEGRADED'),
        () => jsonResponse(200, status('NONE')),
      ],
    });
    renderRoute('/kyc');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Service busy, try again.');
    expect(alert).toHaveTextContent('Reference: srv-1');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
  });

  it('is not available for a staff role and makes no KYC call', () => {
    setSession(STAFF, 900);
    const { http } = stubKyc(status('NONE'));
    renderRoute('/kyc');

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(http.calls).toHaveLength(0);
  });
});

describe('KycPage create, edit and submit', () => {
  it('creates a draft, edits it, confirms and submits it', async () => {
    setSession(CUSTOMER, 900);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () => jsonResponse(201, DRAFT),
      'PUT /api/v1/kyc/applications/app-1': () =>
        jsonResponse(200, { ...DRAFT, verificationLevel: 'FULL', lastName: 'King' }),
      'POST /api/v1/kyc/applications/app-1/submit': () => {
        state.status = status('PENDING_REVIEW', 'FULL');
        return jsonResponse(200, { ...PENDING, verificationLevel: 'FULL', lastName: 'King' });
      },
    });
    const router = renderRoute('/kyc');

    // Create.
    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByText(DRAFT_SAVED_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Current status' })).toHaveFocus();
    expect(statusPanel().getByText('Draft (not submitted)')).toBeInTheDocument();
    const [created] = http.callsTo('POST', '/api/v1/kyc/applications');
    expect(JSON.parse(created!.body!)).toEqual({
      verificationLevel: 'BASIC',
      documentType: 'PASSPORT',
      documentReference: REFERENCE,
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    const draft = within(screen.getByRole('region', { name: 'Your draft application' }));
    expect(draft.getByText('*****4567')).toBeInTheDocument();
    expect(draft.getByText('Passport')).toBeInTheDocument();
    expect(draft.getByText(/19 Nov 2026, 10:00/)).toBeInTheDocument();

    // Edit: the masked reference is never prefilled, so it is entered again.
    await user.click(draft.getByRole('button', { name: 'Edit draft' }));
    expect(screen.getByLabelText('First name')).toHaveValue('Ada');
    expect(screen.getByLabelText('Document type')).toHaveValue('PASSPORT');
    expect(screen.getByLabelText('Document reference')).toHaveValue('');
    expect(screen.getByLabelText('Document reference')).toHaveAccessibleDescription(
      /Enter the reference again/,
    );
    await user.selectOptions(screen.getByLabelText('Verification level'), 'FULL');
    await user.clear(screen.getByLabelText('Last name'));
    await user.type(screen.getByLabelText('Last name'), 'King');
    await user.type(screen.getByLabelText('Document reference'), REFERENCE);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Ada King')).toBeInTheDocument();
    const [edited] = http.callsTo('PUT', '/api/v1/kyc/applications/app-1');
    expect(JSON.parse(edited!.body!)).toEqual({
      verificationLevel: 'FULL',
      documentType: 'PASSPORT',
      documentReference: REFERENCE,
      firstName: 'Ada',
      lastName: 'King',
    });

    // Confirm, step back, confirm again and submit with a double click.
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    const dialog = screen.getByRole('dialog', { name: 'Submit your application?' });
    expect(within(dialog).getByRole('button', { name: 'Not yet' })).toHaveFocus();
    expect(within(dialog).getByText(/cannot be changed/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(screen.getByRole('button', { name: 'Submit for review' })).toHaveFocus();
    expect(http.callsTo('POST', '/api/v1/kyc/applications/app-1/submit')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    await user.dblClick(screen.getByRole('button', { name: 'Yes, submit' }));

    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(screen.getByText(SUBMITTED_MESSAGE)).toBeInTheDocument();
    expect(statusPanel().getByText('Verification under review')).toBeInTheDocument();
    expect(statusPanel().getByText('Full')).toBeInTheDocument();
    expect(screen.getByText('Submitted').closest('dl')).toHaveTextContent(
      '19 Nov 2026, 17:30 (Bangkok time)',
    );
    expect(http.callsTo('POST', '/api/v1/kyc/applications/app-1/submit')).toHaveLength(1);

    // KYC content never reaches storage or the URL.
    expect(setItem).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/kyc');
    expect(router.state.location.search).toBe('');
    expect(router.state.location.state).toBeNull();
  });

  it('asks before leaving a filled form, and not once the draft is saved (UI-B11 B11-Q4)', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () => jsonResponse(201, DRAFT),
    });
    const router = renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await act(() => router.navigate('/settings/password'));
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe('/kyc');
    expect(screen.getByLabelText('First name')).toHaveValue('Ada');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(DRAFT_SAVED_MESSAGE)).toBeInTheDocument();
    await act(() => router.navigate('/settings/password'));
    expect(router.state.location.pathname).toBe('/settings/password');
    expect(screen.queryByRole('dialog', { name: 'Leave this page?' })).not.toBeInTheDocument();
  });

  it('checks the form before sending', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('NONE'));
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Save draft' }));

    expect(screen.getByLabelText('Document reference')).toHaveFocus();
    expect(screen.getByLabelText('First name')).toHaveAccessibleDescription(
      /Enter the first name\./,
    );
    expect(http.callsTo('POST', '/api/v1/kyc/applications')).toHaveLength(0);
  });

  it('marks the field a server validation error names', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () =>
        errorResponse(400, 'VALIDATION_ERROR', 'firstName: must contain a letter'),
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('First name must contain a letter.');
    expect(screen.getByLabelText('First name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('First name')).toHaveFocus();
  });

  it('409 KYC_ALREADY_ACTIVE on create: explains it and reloads the status', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () => {
        state.status = status('PENDING_REVIEW');
        return errorResponse(409, 'KYC_ALREADY_ACTIVE', 'An active KYC application already exists');
      },
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ALREADY_ACTIVE_MESSAGE);
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
  });

  it('409 INVALID_KYC_STATE on submit: explains it and shows the latest status', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { state } = stubKyc(status('DRAFT'), {
      'POST /api/v1/kyc/applications/app-1/submit': () => {
        state.status = status('PENDING_REVIEW');
        state.application = PENDING;
        return errorResponse(409, 'INVALID_KYC_STATE', 'KYC application is PENDING_REVIEW');
      },
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_CHANGEABLE_MESSAGE);
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(screen.queryByText(/KYC application is PENDING_REVIEW/)).not.toBeInTheDocument();
  });

  it('409 INVALID_KYC_STATE on edit: explains it and shows the latest status', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { state } = stubKyc(status('DRAFT'), {
      'PUT /api/v1/kyc/applications/app-1': () => {
        state.status = status('APPROVED', 'BASIC', true);
        state.application = { ...PENDING, status: 'APPROVED' };
        return errorResponse(409, 'INVALID_KYC_STATE');
      },
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Edit draft' }));
    await user.type(screen.getByLabelText('Document reference'), REFERENCE);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_CHANGEABLE_MESSAGE);
    expect(await screen.findByRole('link', { name: 'Go to your wallet' })).toBeInTheDocument();
  });

  it('404 on submit: explains it and reloads the status and its application', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('DRAFT'), {
      [`POST ${DETAIL_PATH}/submit`]: () => {
        state.status = status('NONE');
        return errorResponse(404, 'NOT_FOUND');
      },
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(APPLICATION_GONE_MESSAGE);
    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(1);
  });

  it('submit without date of birth: explains it and links to the profile', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('DRAFT'), {
      'POST /api/v1/kyc/applications/app-1/submit': () =>
        errorResponse(
          400,
          'VALIDATION_ERROR',
          'dateOfBirth: must be set in the profile before submitting',
        ),
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Date of birth must be set in the profile before submitting.');
    expect(within(alert).getByRole('link', { name: 'Update your profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(screen.getByRole('button', { name: 'Yes, submit' })).toBeEnabled();
  });

  it('keeps the draft reachable when moving to another page and back', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () => {
        state.status = status('DRAFT');
        return jsonResponse(201, DRAFT);
      },
      'GET /api/v1/customers/me': () => jsonResponse(200, { email: 'a***@example.com' }),
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(DRAFT_SAVED_MESSAGE);

    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    await user.click(nav.getByRole('link', { name: 'Profile' }));
    await screen.findByText('a***@example.com');
    await user.click(nav.getByRole('link', { name: 'Verification' }));

    expect(await screen.findByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/applications/app-1')).toHaveLength(1);
  });

  it('after a create, a focus refetch loads the application the status reports', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http, state } = stubKyc(status('NONE'), {
      'POST /api/v1/kyc/applications': () => {
        state.status = status('DRAFT');
        return jsonResponse(201, DRAFT);
      },
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(DRAFT_SAVED_MESSAGE);
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(0);

    state.application = { ...DRAFT, firstName: 'Grace' };
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(await screen.findByText('Grace Lovelace')).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
    expect(http.callsTo('GET', DETAIL_PATH)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Submit for review' })).toBeInTheDocument();
  });

  it('a 404 for the reported application is shown as an error, with no draft actions', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('DRAFT'), {
      [`GET ${DETAIL_PATH}`]: () => errorResponse(404, 'NOT_FOUND'),
    });
    renderRoute('/kyc');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(DETAILS_LOAD_FAILED_MESSAGE);
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(screen.queryByRole('button', { name: 'Submit for review' })).not.toBeInTheDocument();
  });
});

describe('KycPage freshness (no polling)', () => {
  it('refreshes with the button, keeping the page while it loads', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const second = deferred<Response>();
    const { http } = stubKyc(status('PENDING_REVIEW'), {
      'GET /api/v1/kyc/status': [
        () => jsonResponse(200, status('PENDING_REVIEW')),
        () => second.promise,
      ],
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Waiting for review' });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    second.resolve(jsonResponse(200, status('APPROVED', 'BASIC', true)));

    expect(await screen.findByRole('link', { name: 'Go to your wallet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
  });

  it('refetches when the window regains focus, and never on a timer', async () => {
    setSession(CUSTOMER, 900);
    const { http, state } = stubKyc(status('PENDING_REVIEW'));
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Waiting for review' });
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(1);

    state.status = status('REJECTED');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(await screen.findByRole('heading', { name: 'Not approved' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
  });

  it('a refetch still in flight when a submit answers cannot bring the draft back', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const stale = deferred<Response>();
    const { http } = stubKyc(status('DRAFT'), {
      'GET /api/v1/kyc/status': [() => jsonResponse(200, status('DRAFT')), () => stale.promise],
      [`POST ${DETAIL_PATH}/submit`]: () => jsonResponse(200, PENDING),
    });
    renderRoute('/kyc');

    await screen.findByRole('region', { name: 'Your draft application' });
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();

    await act(async () => {
      stale.resolve(jsonResponse(200, status('DRAFT')));
      await stale.promise;
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(screen.getByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit for review' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  });

  it('keeps the last status and shows the error when a refresh fails', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('PENDING_REVIEW'), {
      'GET /api/v1/kyc/status': [
        () => jsonResponse(200, status('PENDING_REVIEW')),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Waiting for review' });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(/The status could not be refreshed/)).toHaveTextContent(
      'Reference: srv-1',
    );
    expect(screen.getByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
  });
});

const ME = '/api/v1/customers/me';
const PROFILE_FULL = { email: 'a***@example.com', dateOfBirth: '1990-05-01', countryCode: 'TH' };
const PROFILE_PARTIAL = { email: 'a***@example.com', dateOfBirth: null, countryCode: 'TH' };
const asProfile = (body: Record<string, unknown>) => ({
  [`GET ${ME}`]: () => jsonResponse(200, body),
});

/** "Label|State" of each step of the stepper. */
function stepTexts(): string[] {
  const list = screen.getByRole('list', { name: 'KYC progress' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => (item.querySelector('div')?.textContent ?? '').replace('State: ', '|'));
}

function currentStep(): string[] {
  const list = screen.getByRole('list', { name: 'KYC progress' });
  return within(list)
    .getAllByRole('listitem')
    .filter((item) => item.getAttribute('aria-current') === 'step')
    .map((item) => item.querySelector('div')?.textContent ?? '');
}

const NS = 'Not started';
const status_ = (s: string) => status(s);

describe('KycPage stepper (step 1 from the profile, steps 2-4 from the status)', () => {
  const CASES: [string, 'full' | 'partial' | 'unreadable', string[], string | null][] = [
    [
      'NONE',
      'full',
      ['Personal details|Done', `Application|Current`, `Submit|${NS}`, `Review and decision|${NS}`],
      'Application',
    ],
    [
      'NONE',
      'partial',
      [
        'Personal details|Current',
        `Application|${NS}`,
        `Submit|${NS}`,
        `Review and decision|${NS}`,
      ],
      'Personal details',
    ],
    [
      'NONE',
      'unreadable',
      [
        'Personal details|Unknown',
        'Application|Current',
        `Submit|${NS}`,
        `Review and decision|${NS}`,
      ],
      'Application',
    ],
    [
      'DRAFT',
      'full',
      ['Personal details|Done', 'Application|Done', 'Submit|Current', `Review and decision|${NS}`],
      'Submit',
    ],
    [
      'DRAFT',
      'partial',
      ['Personal details|Current', 'Application|Done', `Submit|${NS}`, `Review and decision|${NS}`],
      'Personal details',
    ],
    [
      'DRAFT',
      'unreadable',
      [
        'Personal details|Unknown',
        'Application|Done',
        'Submit|Current',
        `Review and decision|${NS}`,
      ],
      'Submit',
    ],
    [
      'PENDING_REVIEW',
      'full',
      [
        'Personal details|Done',
        'Application|Done',
        'Submit|Done',
        'Review and decision|Under review',
      ],
      'Review and decision',
    ],
    [
      'PENDING_REVIEW',
      'partial',
      [
        'Personal details|Done',
        'Application|Done',
        'Submit|Done',
        'Review and decision|Under review',
      ],
      'Review and decision',
    ],
    [
      'PENDING_REVIEW',
      'unreadable',
      [
        'Personal details|Done',
        'Application|Done',
        'Submit|Done',
        'Review and decision|Under review',
      ],
      'Review and decision',
    ],
    [
      'APPROVED',
      'full',
      ['Personal details|Done', 'Application|Done', 'Submit|Done', 'Review and decision|Approved'],
      null,
    ],
    [
      'APPROVED',
      'unreadable',
      ['Personal details|Done', 'Application|Done', 'Submit|Done', 'Review and decision|Approved'],
      null,
    ],
    [
      'REJECTED',
      'full',
      [
        'Personal details|Done',
        'Application|Current',
        `Submit|${NS}`,
        'Review and decision|Not approved',
      ],
      'Application',
    ],
    [
      'REJECTED',
      'partial',
      [
        'Personal details|Current',
        `Application|${NS}`,
        `Submit|${NS}`,
        'Review and decision|Not approved',
      ],
      'Personal details',
    ],
    [
      'REJECTED',
      'unreadable',
      [
        'Personal details|Unknown',
        'Application|Current',
        `Submit|${NS}`,
        'Review and decision|Not approved',
      ],
      'Application',
    ],
  ];

  it.each(CASES)(
    '%s with the profile %s: %j, current %s',
    async (status, profile, texts, current) => {
      setSession(CUSTOMER, 900);
      const overrides =
        profile === 'full'
          ? asProfile(PROFILE_FULL)
          : profile === 'partial'
            ? asProfile(PROFILE_PARTIAL)
            : { [`GET ${ME}`]: () => errorResponse(500, 'SYSTEM_ERROR') };
      stubKyc(status_(status), overrides);
      renderRoute('/kyc');

      await screen.findByRole('region', { name: 'Current status' });
      // Step 1 is filled in when the profile read settles, which may be after the status panel.
      await waitFor(() => expect(stepTexts()).toEqual(texts));
      expect(currentStep().map((t) => t.split('State:')[0])).toEqual(current ? [current] : []);
    },
  );

  it('links step 1 to /profile only while it is not done', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'), asProfile(PROFILE_PARTIAL));
    renderRoute('/kyc');

    const list = within(await screen.findByRole('list', { name: 'KYC progress' }));
    expect(list.getByRole('link', { name: 'Personal details' })).toHaveAttribute(
      'href',
      '/profile',
    );
  });

  it('has no link on step 1 when it is done, and no progressbar', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'), asProfile(PROFILE_FULL));
    renderRoute('/kyc');

    const list = within(await screen.findByRole('list', { name: 'KYC progress' }));
    await waitFor(() => expect(stepTexts()[0]).toBe('Personal details|Done'));
    expect(list.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('an unknown KYC status shows no stepper', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('ON_HOLD'), asProfile(PROFILE_FULL));
    renderRoute('/kyc');

    await screen.findByText('Your application status is ON_HOLD.');
    expect(screen.queryByRole('list', { name: 'KYC progress' })).not.toBeInTheDocument();
  });

  it('shows step 1 as Unknown, and no error, when the profile cannot be read', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'), { [`GET ${ME}`]: () => errorResponse(503, 'SERVICE_DEGRADED') });
    renderRoute('/kyc');

    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(stepTexts()[0]).toBe('Personal details|Unknown');
  });

  it('never waits for the profile: a read that does not answer blocks neither the page nor Refresh', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const never = deferred<Response>();
    const { http } = stubKyc(status('PENDING_REVIEW'), { [`GET ${ME}`]: () => never.promise });
    renderRoute('/kyc');

    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(statusPanel().getByText('Verification under review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled());
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Step 1 is Done after a submit whatever the profile read says.
    expect(stepTexts()[0]).toBe('Personal details|Done');
    never.resolve(jsonResponse(200, PROFILE_PARTIAL));
  });

  it('step 1 is Unknown while the profile read is pending, then follows it', async () => {
    setSession(CUSTOMER, 900);
    const late = deferred<Response>();
    stubKyc(status('NONE'), { [`GET ${ME}`]: () => late.promise });
    renderRoute('/kyc');

    expect(await screen.findByRole('heading', { name: 'Apply' })).toBeInTheDocument();
    expect(stepTexts()[0]).toBe('Personal details|Unknown');
    late.resolve(jsonResponse(200, PROFILE_FULL));
    await waitFor(() => expect(stepTexts()[0]).toBe('Personal details|Done'));
  });

  it('reads the profile again with the Refresh button and on focus', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('NONE'), {
      [`GET ${ME}`]: [
        () => jsonResponse(200, PROFILE_PARTIAL),
        () => jsonResponse(200, PROFILE_FULL),
      ],
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await waitFor(() => expect(stepTexts()[0]).toBe('Personal details|Current'));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => expect(stepTexts()[0]).toBe('Personal details|Done'));
    expect(http.callsTo('GET', ME)).toHaveLength(2);
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(2);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(http.callsTo('GET', ME)).toHaveLength(3));
    expect(http.callsTo('GET', '/api/v1/kyc/status')).toHaveLength(3);
  });

  it('moves on when a draft is saved: the application is done and submit is current', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('NONE'), {
      ...asProfile(PROFILE_FULL),
      'POST /api/v1/kyc/applications': () => jsonResponse(201, DRAFT),
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Apply' });
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await screen.findByText(DRAFT_SAVED_MESSAGE);
    expect(stepTexts()).toEqual([
      'Personal details|Done',
      'Application|Done',
      'Submit|Current',
      `Review and decision|${NS}`,
    ]);
  });
});

describe('kycSteps', () => {
  it('has no steps for a status it does not know, or none', () => {
    expect(kycSteps('ON_HOLD', true)).toBeNull();
    expect(kycSteps(undefined, true)).toBeNull();
  });

  it('keeps one current step at most, and the 4 steps in order', () => {
    for (const status of ['NONE', 'DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED']) {
      for (const profile of [true, false, null]) {
        const steps = kycSteps(status, profile)!;
        expect(steps.map((step) => step.key)).toEqual([
          'details',
          'application',
          'submit',
          'review',
        ]);
        expect(steps.filter((step) => step.status === 'current').length).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('KycPage submit confirmation dialog (B4-Q3)', () => {
  function closeWithEscape() {
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  }

  it('opens a dialog with the same title and text, and Not yet returns focus', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('DRAFT'));
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    const dialog = screen.getByRole('dialog', { name: 'Submit your application?' });
    expect(dialog).toHaveAccessibleDescription(
      'After you submit, the application cannot be changed, and your date of birth and country are locked until a decision is made. Both must already be saved in your profile.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Not yet' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit for review' })).toHaveFocus();
    expect(http.callsTo('POST', `${DETAIL_PATH}/submit`)).toHaveLength(0);
  });

  it('Escape closes it and returns focus to Submit for review', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { http } = stubKyc(status('DRAFT'));
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    closeWithEscape();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Submit for review' })).toHaveFocus();
    expect(http.callsTo('POST', `${DETAIL_PATH}/submit`)).toHaveLength(0);
  });

  it('is busy while submitting: both buttons disabled and Escape does not close it', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const pending = deferred<Response>();
    stubKyc(status('DRAFT'), { [`POST ${DETAIL_PATH}/submit`]: () => pending.promise });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    const busy = screen.getByRole('button', { name: 'Submitting…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Not yet' })).toBeDisabled();
    closeWithEscape();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    pending.resolve(jsonResponse(200, PENDING));
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the profile error and its link inside the open dialog, and can be retried', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('DRAFT'), {
      [`POST ${DETAIL_PATH}/submit`]: () =>
        errorResponse(
          400,
          'VALIDATION_ERROR',
          'countryCode: must be set in the profile before submitting',
        ),
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    const dialog = within(screen.getByRole('dialog'));
    const alert = await dialog.findByRole('alert');
    expect(alert).toHaveTextContent('Country must be set in the profile before submitting.');
    expect(within(alert).getByRole('link', { name: 'Update your profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(dialog.getByRole('button', { name: 'Yes, submit' })).toBeEnabled();

    // The error is dropped when the dialog is closed and opened again.
    await user.click(dialog.getByRole('button', { name: 'Not yet' }));
    await user.click(screen.getByRole('button', { name: 'Submit for review' }));
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a refused submit closes the dialog, explains it on the page and reloads', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const { state } = stubKyc(status('DRAFT'), {
      [`POST ${DETAIL_PATH}/submit`]: () => {
        state.status = status('PENDING_REVIEW');
        state.application = PENDING;
        return errorResponse(409, 'INVALID_KYC_STATE', 'KYC application is PENDING_REVIEW');
      },
    });
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Submit for review' }));
    await user.click(screen.getByRole('button', { name: 'Yes, submit' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(NOT_CHANGEABLE_MESSAGE);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(alert).toHaveFocus());
    expect(await screen.findByRole('heading', { name: 'Waiting for review' })).toBeInTheDocument();
    expect(alert).toHaveFocus();
  });
});

describe('KycPage legends, hint, title and chip', () => {
  it('names each form by its panel heading and describes it with the required legend', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'));
    renderRoute('/kyc');

    const form = await screen.findByRole('form', { name: 'Apply' });
    expect(form).toHaveAccessibleDescription('Fields marked * are required.');
  });

  it('the apply-again form and the draft edit form have the legend too', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('REJECTED'));
    renderRoute('/kyc');

    expect(await screen.findByRole('form', { name: 'Apply again' })).toHaveAccessibleDescription(
      'Fields marked * are required.',
    );
    await user.click(screen.getByRole('link', { name: 'profile' }));
  });

  it('the draft edit form is named by the draft heading and has the legend', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('DRAFT'));
    renderRoute('/kyc');

    await user.click(await screen.findByRole('button', { name: 'Edit draft' }));
    expect(
      screen.getByRole('form', { name: 'Your draft application' }),
    ).toHaveAccessibleDescription('Fields marked * are required.');
  });

  it('explains what the Full level gives, without amounts, and keeps the older sentence', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'));
    renderRoute('/kyc');

    const select = await screen.findByLabelText('Verification level');
    expect(select).toHaveAccessibleDescription(/The level sets your wallet limits\./);
    expect(select).toHaveAccessibleDescription(
      /Full gives the "Verified" wallet tier, with higher transfer limits\./,
    );
    expect(select.getAttribute('aria-describedby')).toBeTruthy();
    expect(select).not.toHaveAccessibleDescription(/\d/);
  });

  it('sets the page title to "KYC verification"', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('NONE'));
    renderRoute('/kyc');

    await screen.findByRole('heading', { level: 1, name: 'KYC verification' });
    await waitFor(() => expect(document.title).toBe('KYC verification · Digital Wallet'));
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Verification',
      }),
    ).toHaveAttribute('href', '/kyc');
  });

  it('shows the status as a chip and a failed refresh in the danger colour', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubKyc(status('PENDING_REVIEW'), {
      'GET /api/v1/kyc/status': [
        () => jsonResponse(200, status('PENDING_REVIEW')),
        () => errorResponse(500, 'SYSTEM_ERROR'),
      ],
    });
    renderRoute('/kyc');

    await screen.findByRole('heading', { name: 'Waiting for review' });
    expect(statusPanel().getByText('Verification under review').className).toMatch(/rounded-full/);
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    const line = await screen.findByText(/The status could not be refreshed/);
    expect(line.className).toContain('text-danger-700');
    // The shared polite line, as every refresh failure (UI-B14, F9).
    expect(line).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Refresh' }).querySelector('svg')).not.toBeNull();
  });

  it('has no dark: classes on the page, including one that shows times', async () => {
    setSession(CUSTOMER, 900);
    stubKyc(status('REJECTED'), asProfile(PROFILE_FULL));
    renderRoute('/kyc');

    await screen.findByText('Decided');
    expect(screen.getByRole('main').innerHTML).not.toMatch(/dark:/);
  });
});
