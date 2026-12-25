import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { setSession } from '../auth/tokenStore';
import { bangkokToday } from '../format/dateTime';
import { deferred, errorResponse, jsonResponse, makeJwt, stubFetch } from '../test/http';
import { renderRoute } from '../test/render';
import { PROFILE_LOCKED_MESSAGE, PROFILE_SAVED_MESSAGE } from './ProfilePage';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const ADMIN = makeJwt({ sub: 'staff-1', roles: ['ADMIN'], sid: 's2' });

const EMPTY_PROFILE = {
  email: 'a***@example.com',
  phoneNumber: '******5678',
  firstName: null,
  lastName: null,
  dateOfBirth: null,
  countryCode: null,
};
const FULL_PROFILE = {
  ...EMPTY_PROFILE,
  firstName: 'Ada',
  lastName: 'Lovelace',
  dateOfBirth: '1990-05-01',
  countryCode: 'TH',
};

type Handler = Parameters<typeof stubFetch>[0][string];

function stubs(
  put: Handler = () => jsonResponse(200, FULL_PROFILE),
  profile: Record<string, unknown> = EMPTY_PROFILE,
) {
  return stubFetch({
    'GET /api/v1/customers/me': () => jsonResponse(200, profile),
    'PUT /api/v1/customers/me': put,
    // The page also reads the KYC status; without it a RefreshFailed line would be on screen.
    'GET /api/v1/kyc/status': kycStatus('NOT_STARTED'),
  });
}

function detailsCard() {
  return screen.getByRole('region', { name: 'Your details' });
}

describe('ProfilePage', () => {
  it('shows the masked contact details and what is not set yet', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    renderRoute('/profile');

    expect(screen.getByRole('status')).toHaveTextContent('Loading your profile…');
    expect(await screen.findByText('a***@example.com')).toBeInTheDocument();
    expect(screen.getByText('******5678')).toBeInTheDocument();
    expect(screen.getByText(/taken from your approved KYC application/)).toBeInTheDocument();
    expect(screen.getAllByText('Not set')).toHaveLength(2);
    expect(screen.getByLabelText('Date of birth')).toHaveValue('');
    expect(screen.getByLabelText('Date of birth')).toHaveAttribute('max', bangkokToday());
    expect(screen.getByLabelText('Country code')).toHaveAccessibleDescription(
      'The 2-letter ISO country code, for example TH for Thailand.',
    );
  });

  it('shows a saved profile with the legal name, date and country name', async () => {
    setSession(CUSTOMER, 900);
    stubs(undefined, FULL_PROFILE);
    renderRoute('/profile');

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('1 May 1990')).toBeInTheDocument();
    expect(within(detailsCard()).getByText('Thailand (TH)')).toBeInTheDocument();
    expect(screen.getByLabelText('Date of birth')).toHaveValue('1990-05-01');
    expect(screen.getByLabelText('Country code')).toHaveValue('TH');
  });

  it('saves the date of birth and an upper-cased country, then shows the notice', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubs();
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Country code'), 'th');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent(PROFILE_SAVED_MESSAGE);
    const [put] = http.callsTo('PUT', '/api/v1/customers/me');
    expect(JSON.parse(put!.body!)).toEqual({ dateOfBirth: '1990-05-01', countryCode: 'TH' });
    expect(put!.headers.get('Authorization')).toBe(`Bearer ${CUSTOMER}`);
    expect(within(detailsCard()).getByText('Thailand (TH)')).toBeInTheDocument();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('asks before leaving an unsaved change, and not after saving (UI-B11 B11-Q4)', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs();
    const router = renderRoute('/profile');

    await user.type(await screen.findByLabelText('Country code'), 'th');
    await act(() => router.navigate('/settings/password'));
    const leave = within(screen.getByRole('dialog', { name: 'Leave this page?' }));
    await user.click(leave.getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe('/profile');
    expect(screen.getByLabelText('Country code')).toHaveValue('th');

    await user.type(screen.getByLabelText('Date of birth'), '1990-05-01');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent(PROFILE_SAVED_MESSAGE);
    await act(() => router.navigate('/settings/password'));
    expect(router.state.location.pathname).toBe('/settings/password');
    expect(screen.queryByRole('dialog', { name: 'Leave this page?' })).not.toBeInTheDocument();
  });

  it('checks the fields before sending and focuses the first invalid one', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubs();
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Country code'), 'T1');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByLabelText('Date of birth')).toHaveFocus();
    expect(screen.getByLabelText('Date of birth')).toHaveAccessibleDescription(
      'Enter your date of birth.',
    );
    expect(screen.getByLabelText('Country code')).toHaveAccessibleDescription(
      /Enter 2 letters, for example TH\./,
    );
    expect(http.callsTo('PUT', '/api/v1/customers/me')).toHaveLength(0);
  });

  it('refuses a future date of birth before sending', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubs();
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '2999-01-01');
    await user.type(screen.getByLabelText('Country code'), 'TH');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByLabelText('Date of birth')).toHaveAccessibleDescription(
      'Date of birth cannot be in the future.',
    );
    expect(http.callsTo('PUT', '/api/v1/customers/me')).toHaveLength(0);
  });

  it('marks the field a server validation error names', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs(() =>
      errorResponse(400, 'VALIDATION_ERROR', 'countryCode: must be an ISO 3166-1 alpha-2 code'),
    );
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Country code'), 'XX');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Country must be an ISO 3166-1 alpha-2 code.');
    expect(alert).toHaveTextContent('Reference: srv-1');
    expect(screen.getByLabelText('Country code')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Country code')).toHaveAccessibleDescription(
      /Country must be an ISO 3166-1 alpha-2 code\./,
    );
  });

  it('explains the lock on 409 INVALID_KYC_STATE', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs(() => errorResponse(409, 'INVALID_KYC_STATE', 'locked'), FULL_PROFILE);
    renderRoute('/profile');

    await user.clear(await screen.findByLabelText('Country code'));
    await user.type(screen.getByLabelText('Country code'), 'JP');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(PROFILE_LOCKED_MESSAGE);
    expect(alert).not.toHaveTextContent('locked');
    expect(within(detailsCard()).getByText('Thailand (TH)')).toBeInTheDocument();
  });

  it('sends one request for a double click', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const pending = deferred<Response>();
    const http = stubs(() => pending.promise);
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Country code'), 'TH');
    await user.dblClick(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    pending.resolve(jsonResponse(200, FULL_PROFILE));
    expect(await screen.findByText(PROFILE_SAVED_MESSAGE)).toBeInTheDocument();
    expect(http.callsTo('PUT', '/api/v1/customers/me')).toHaveLength(1);
  });

  it('shows a load error with its reference and retries', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubFetch({
      'GET /api/v1/customers/me': [
        () => errorResponse(500, 'SYSTEM_ERROR'),
        () => jsonResponse(200, EMPTY_PROFILE),
      ],
    });
    renderRoute('/profile');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side.');
    expect(alert).toHaveTextContent('Reference: srv-1');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('a***@example.com')).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/customers/me')).toHaveLength(2);
  });

  it('is not available for a staff role and makes no profile call', async () => {
    setSession(ADMIN, 900);
    const http = stubs();
    renderRoute('/profile');

    expect(screen.getByRole('heading', { level: 1, name: 'Not available' })).toBeInTheDocument();
    expect(http.callsTo('GET', '/api/v1/customers/me')).toHaveLength(0);
  });

  it('writes nothing to web storage', async () => {
    setSession(CUSTOMER, 900);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const user = userEvent.setup({ delay: null });
    stubs();
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Country code'), 'TH');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(PROFILE_SAVED_MESSAGE);

    expect(setItem).not.toHaveBeenCalled();
  });
});

const KYC_STATUS = '/api/v1/kyc/status';
const ME = '/api/v1/customers/me';

function kycStatus(status: string) {
  return () =>
    jsonResponse(200, {
      status,
      applicationId: null,
      verificationLevel: null,
      walletCreated: false,
    });
}

/** Profile and KYC status stubs; each may be a queue of handlers (the last one repeats). */
function stubsWithKyc(kyc: Handler, profile: Handler = () => jsonResponse(200, FULL_PROFILE)) {
  return stubFetch({
    [`GET ${ME}`]: profile,
    [`PUT ${ME}`]: () => jsonResponse(200, FULL_PROFILE),
    [`GET ${KYC_STATUS}`]: kyc,
  });
}

function liveCountry() {
  return screen.getByLabelText('Country code').parentElement!.querySelector('[aria-live]')!;
}

describe('ProfilePage page layout and legend', () => {
  it('has the h1 "Profile", two cards and the required legend naming the form', async () => {
    setSession(CUSTOMER, 900);
    stubsWithKyc(kycStatus('NONE'), () => jsonResponse(200, EMPTY_PROFILE));
    renderRoute('/profile');

    expect(await screen.findByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Your details' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Date of birth and country' })).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Date of birth and country' });
    expect(form).toHaveAccessibleDescription('Fields marked * are required.');
    expect(document.body.innerHTML).not.toMatch(/dark:/);
  });

  it('keeps email, mobile number and legal name read-only text', async () => {
    setSession(CUSTOMER, 900);
    stubsWithKyc(kycStatus('NONE'));
    renderRoute('/profile');

    const card = within(await screen.findByRole('region', { name: 'Your details' }));
    expect(card.getByText('a***@example.com')).toBeInTheDocument();
    expect(card.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Mobile number')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Legal name')).not.toBeInTheDocument();
  });
});

describe('ProfilePage country name (B4-Q1)', () => {
  it('shows the name only for a known 2-letter code, trimmed and upper-cased', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubsWithKyc(kycStatus('NONE'), () => jsonResponse(200, EMPTY_PROFILE));
    renderRoute('/profile');

    const input = await screen.findByLabelText('Country code');
    expect(liveCountry()).toHaveAttribute('aria-live', 'polite');
    expect(liveCountry()).toHaveTextContent('');

    await user.type(input, 't');
    expect(liveCountry()).toHaveTextContent('');
    await user.type(input, 'h');
    expect(liveCountry()).toHaveTextContent('Thailand (TH)');

    await user.clear(input);
    await user.type(input, 'jp');
    expect(liveCountry()).toHaveTextContent('Japan (JP)');

    await user.clear(input);
    await user.type(input, 'xx');
    expect(liveCountry()).toHaveTextContent('');
    await user.clear(input);
    await user.type(input, 'zz');
    expect(liveCountry()).toHaveTextContent('');
    await user.clear(input);
    await user.type(input, 't1');
    expect(liveCountry()).toHaveTextContent('');
  });

  it('still sends the code upper-cased', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubsWithKyc(kycStatus('NONE'), () => jsonResponse(200, EMPTY_PROFILE));
    renderRoute('/profile');

    await user.type(await screen.findByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Country code'), 'th');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(PROFILE_SAVED_MESSAGE);

    expect(JSON.parse(http.callsTo('PUT', ME)[0]!.body!)).toEqual({
      dateOfBirth: '1990-05-01',
      countryCode: 'TH',
    });
  });
});

describe('ProfilePage lock while KYC holds the profile (B4-Q2)', () => {
  it.each(['PENDING_REVIEW', 'APPROVED'])(
    'shows the date of birth and country read-only, with the lock message, for %s',
    async (status) => {
      setSession(CUSTOMER, 900);
      stubsWithKyc(kycStatus(status));
      renderRoute('/profile');

      const notice = await screen.findByText(PROFILE_LOCKED_MESSAGE);
      expect(notice.closest('[role="status"]')).not.toBeNull();
      expect(within(detailsCard()).getByText('1 May 1990')).toBeInTheDocument();
      expect(within(detailsCard()).getByText('Thailand (TH)')).toBeInTheDocument();
      expect(screen.queryByLabelText('Date of birth')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Country code')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'See your KYC status' })).toHaveAttribute(
        'href',
        '/kyc',
      );
    },
  );

  it.each(['NONE', 'DRAFT', 'REJECTED', 'ON_HOLD'])(
    'keeps the form editable for %s',
    async (status) => {
      setSession(CUSTOMER, 900);
      stubsWithKyc(kycStatus(status));
      renderRoute('/profile');

      expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(screen.getByLabelText('Country code')).toHaveValue('TH');
      expect(screen.queryByText(PROFILE_LOCKED_MESSAGE)).not.toBeInTheDocument();
    },
  );

  it('keeps the form editable when the status cannot be read, and the 409 stays handled', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubFetch({
      [`GET ${ME}`]: () => jsonResponse(200, FULL_PROFILE),
      [`GET ${KYC_STATUS}`]: () => errorResponse(500, 'SYSTEM_ERROR'),
      [`PUT ${ME}`]: () => errorResponse(409, 'INVALID_KYC_STATE', 'locked'),
    });
    renderRoute('/profile');

    await user.clear(await screen.findByLabelText('Country code'));
    await user.type(screen.getByLabelText('Country code'), 'JP');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(PROFILE_LOCKED_MESSAGE);
    // The refused save reads the status again (N5), which fails again here.
    await waitFor(() => expect(http.callsTo('GET', KYC_STATUS)).toHaveLength(2));
  });

  it('a refresh whose status read fails shows the form again and says so', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubsWithKyc([kycStatus('PENDING_REVIEW'), () => errorResponse(500, 'SYSTEM_ERROR')]);
    renderRoute('/profile');

    await screen.findByText(PROFILE_LOCKED_MESSAGE);
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.queryByText(PROFILE_LOCKED_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByText(/The KYC status could not be refreshed/)).toHaveTextContent(
      'Reference: srv-1',
    );
  });

  it('a save refused with 409 keeps the alert and reads again, so the lock card follows', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubFetch({
      [`GET ${ME}`]: () => jsonResponse(200, FULL_PROFILE),
      [`GET ${KYC_STATUS}`]: [kycStatus('DRAFT'), kycStatus('PENDING_REVIEW')],
      [`PUT ${ME}`]: () => errorResponse(409, 'INVALID_KYC_STATE', 'locked'),
    });
    renderRoute('/profile');

    await user.clear(await screen.findByLabelText('Country code'));
    await user.type(screen.getByLabelText('Country code'), 'JP');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument(),
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(PROFILE_LOCKED_MESSAGE);
    expect(alert).not.toHaveTextContent('locked');
    expect(screen.getByRole('link', { name: 'See your KYC status' })).toBeInTheDocument();
    expect(http.callsTo('GET', ME)).toHaveLength(2);
    expect(http.callsTo('GET', KYC_STATUS)).toHaveLength(2);
  });

  it('an older refetch answered after a save does not bring the old values back', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const old = deferred<Response>();
    const saved = { ...FULL_PROFILE, dateOfBirth: '2000-01-01', countryCode: 'JP' };
    stubFetch({
      [`GET ${ME}`]: [() => jsonResponse(200, FULL_PROFILE), () => old.promise],
      [`GET ${KYC_STATUS}`]: kycStatus('NONE'),
      [`PUT ${ME}`]: () => jsonResponse(200, saved),
    });
    renderRoute('/profile');

    await screen.findByText('Ada Lovelace');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await user.clear(screen.getByLabelText('Date of birth'));
    await user.type(screen.getByLabelText('Date of birth'), '2000-01-01');
    await user.clear(screen.getByLabelText('Country code'));
    await user.type(screen.getByLabelText('Country code'), 'JP');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(PROFILE_SAVED_MESSAGE);

    await act(async () => {
      old.resolve(jsonResponse(200, FULL_PROFILE));
      await old.promise;
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(within(detailsCard()).getByText('Japan (JP)')).toBeInTheDocument();
    expect(within(detailsCard()).getByText('1 Jan 2000')).toBeInTheDocument();
    expect(screen.getByLabelText('Country code')).toHaveValue('JP');
    expect(screen.getByLabelText('Date of birth')).toHaveValue('2000-01-01');
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  });

  it('a refresh that brings PENDING_REVIEW replaces the form with the lock message', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubsWithKyc([kycStatus('DRAFT'), kycStatus('PENDING_REVIEW')]);
    renderRoute('/profile');

    await screen.findByRole('button', { name: 'Save' });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(PROFILE_LOCKED_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});

describe('ProfilePage refresh (B4-Q4)', () => {
  const CHANGED = {
    ...FULL_PROFILE,
    firstName: 'Grace',
    dateOfBirth: '1985-12-09',
    countryCode: 'FR',
  };

  it('the Refresh button shows a busy state and updates the details card', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const second = deferred<Response>();
    stubsWithKyc(kycStatus('NONE'), [() => jsonResponse(200, FULL_PROFILE), () => second.promise]);
    renderRoute('/profile');

    await screen.findByText('Ada Lovelace');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    const busy = screen.getByRole('button', { name: 'Refreshing…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    second.resolve(jsonResponse(200, CHANGED));

    expect(await screen.findByText('Grace Lovelace')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  });

  it('re-initialises the form from a refetch while nothing was edited', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    const http = stubsWithKyc(kycStatus('NONE'), [
      () => jsonResponse(200, FULL_PROFILE),
      () => jsonResponse(200, CHANGED),
    ]);
    renderRoute('/profile');

    await screen.findByText('Ada Lovelace');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await within(detailsCard()).findByText('Grace Lovelace')).toBeInTheDocument();
    expect(within(detailsCard()).getByText('France (FR)')).toBeInTheDocument();
    expect(screen.getByLabelText('Date of birth')).toHaveValue('1985-12-09');
    expect(screen.getByLabelText('Country code')).toHaveValue('FR');
    expect(http.callsTo('GET', ME)).toHaveLength(2);
    expect(http.callsTo('GET', KYC_STATUS)).toHaveLength(2);
  });

  it('updates the details card but never overwrites a field the user edited', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubsWithKyc(kycStatus('NONE'), [
      () => jsonResponse(200, FULL_PROFILE),
      () => jsonResponse(200, CHANGED),
    ]);
    renderRoute('/profile');

    const country = await screen.findByLabelText('Country code');
    await user.clear(country);
    await user.type(country, 'JP');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await within(detailsCard()).findByText('France (FR)')).toBeInTheDocument();
    expect(within(detailsCard()).getByText('Grace Lovelace')).toBeInTheDocument();
    expect(screen.getByLabelText('Country code')).toHaveValue('JP');
    // The form counts as edited as a whole: the untouched date of birth is kept as well.
    expect(screen.getByLabelText('Date of birth')).toHaveValue('1990-05-01');
  });

  it('refetches when the window regains focus', async () => {
    setSession(CUSTOMER, 900);
    const http = stubsWithKyc(kycStatus('NONE'));
    renderRoute('/profile');

    await screen.findByText('Ada Lovelace');
    expect(http.callsTo('GET', ME)).toHaveLength(1);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => expect(http.callsTo('GET', ME)).toHaveLength(2));
    expect(http.callsTo('GET', KYC_STATUS)).toHaveLength(2);
  });

  it('keeps the data and says so when a refresh fails', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubsWithKyc(kycStatus('NONE'), [
      () => jsonResponse(200, FULL_PROFILE),
      () => errorResponse(500, 'SYSTEM_ERROR'),
    ]);
    renderRoute('/profile');

    await screen.findByText('Ada Lovelace');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText(/The profile could not be refreshed/)).toHaveTextContent(
      'Reference: srv-1',
    );
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('does not show Refresh before the profile has loaded', async () => {
    setSession(CUSTOMER, 900);
    const first = deferred<Response>();
    stubsWithKyc(kycStatus('NONE'), () => first.promise);
    renderRoute('/profile');

    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();
    first.resolve(jsonResponse(200, FULL_PROFILE));
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });
});
