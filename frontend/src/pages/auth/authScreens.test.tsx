// B3 behaviour shared by the five auth forms: the required-fields legend, the reset step text,
// server field errors shown on the field (B3-Q3) and the current-password rule (B3-Q1).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { getAccessToken, setSession } from '../../auth/tokenStore';
import { emptyResponse, errorResponse, jsonResponse, makeJwt, stubFetch } from '../../test/http';
import { renderRouteReady } from '../../test/render';
import { putRegistration } from './registrationHandoff';

const CUSTOMER = makeJwt({ sub: 'cust-1', roles: ['CUSTOMER'], sid: 's1' });
const PASSWORD = 'a long enough passphrase';

function stubs(routes: Parameters<typeof stubFetch>[0] = {}) {
  return stubFetch({
    'POST /api/v1/auth/refresh': () => errorResponse(401, 'UNAUTHORIZED'),
    'POST /api/v1/auth/resend-otp': () => emptyResponse(202),
    ...routes,
  });
}

const validation = (message: string) => () => errorResponse(400, 'VALIDATION_ERROR', message);

function form() {
  return document.querySelector('form')!;
}

describe('required-fields legend', () => {
  it.each([
    ['/register', 'Create an account'],
    ['/verify', 'Verify your account'],
    ['/login', 'Sign in'],
    ['/forgot-password', 'Reset your password'],
    ['/reset-password', 'Enter your code'],
  ])('is shown on %s and linked to the form by aria-describedby', async (path, title) => {
    stubs();
    await renderRouteReady(path);

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(form()).toHaveAccessibleName(title);
    const legend = screen.getByText(/Fields marked/);
    expect(legend).toHaveTextContent('Fields marked * are required.');
    expect(form()).toHaveAttribute('aria-describedby', legend.id);
    expect(form()).toHaveAccessibleDescription('Fields marked * are required.');
  });

  it('is shown on the change-password form too', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    await renderRouteReady('/settings/password');

    expect(form()).toHaveAccessibleName('Change password');
    expect(form()).toHaveAccessibleDescription('Fields marked * are required.');
  });
});

describe('change password page', () => {
  it('shows the sign-out warning as a polite warning, not an alert, without taking focus', async () => {
    setSession(CUSTOMER, 900);
    stubs();
    await renderRouteReady('/settings/password');

    const warning = screen.getByText(
      'Changing your password signs you out everywhere, including this browser.',
    );
    expect(warning.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(warning.closest('[role="status"]')).not.toHaveFocus();
  });

  it('keeps the current password on a server error other than 401', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/change-password': () => errorResponse(500, 'SYSTEM_ERROR', 'Boom'),
    });
    await renderRouteReady('/settings/password');

    await user.type(screen.getByLabelText('Current password'), PASSWORD);
    await user.type(screen.getByLabelText('New password'), 'another long passphrase');
    await user.type(screen.getByLabelText('Confirm new password'), 'another long passphrase');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveValue(PASSWORD);
  });

  it('shows a refusal naming the current password on that field and keeps the value', async () => {
    setSession(CUSTOMER, 900);
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/change-password': validation('currentPassword: must not be blank'),
    });
    await renderRouteReady('/settings/password');

    await user.type(screen.getByLabelText('Current password'), PASSWORD);
    await user.type(screen.getByLabelText('New password'), 'another long passphrase');
    await user.type(screen.getByLabelText('Confirm new password'), 'another long passphrase');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    const field = screen.getByLabelText('Current password');
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field).toHaveValue(PASSWORD);
    expect(getAccessToken()).toBe(CUSTOMER);
  });
});

describe('password reset step text', () => {
  it('counts the three steps in plain text', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/forgot-password': () => emptyResponse(202),
      'POST /api/v1/auth/verify-otp': () => jsonResponse(200, { resetToken: 'tok' }),
    });
    await renderRouteReady('/forgot-password');

    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('Step 2 of 3')).toBeInTheDocument();
    expect(screen.queryByText('Step 1 of 3')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Verification code'), '654321');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Step 3 of 3')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('starts /reset-password at step 2 of 3', async () => {
    stubs();
    await renderRouteReady('/reset-password');

    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
  });

  it('shows the one-time-code input as one monospace input', async () => {
    stubs();
    await renderRouteReady('/reset-password');

    const otp = screen.getByLabelText('Verification code');
    expect(otp).toHaveClass('tabular-nums');
    expect(otp).toHaveAttribute('autocomplete', 'one-time-code');
    expect(screen.getAllByLabelText('Verification code')).toHaveLength(1);
  });
});

describe('server field errors are shown on the field (B3-Q3)', () => {
  it('sign in: a refusal naming the email marks it, a 401 stays in the top notice', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/login': [
        validation('email: must be a well-formed email address'),
        () => errorResponse(401, 'UNAUTHORIZED', 'Bad credentials'),
      ],
    });
    await renderRouteReady('/login');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveFocus();
    expect(alert).toHaveTextContent('Reference: srv-1');
  });

  it('register: a 500 stays in the top notice, not on a field', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({ 'POST /api/v1/auth/register': () => errorResponse(500, 'SYSTEM_ERROR', 'Boom') });
    await renderRouteReady('/register');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Mobile number'), '+66812345678');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it('register: a refusal naming the password marks the password field', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/register': validation('password: size must be between 12 and 128'),
    });
    await renderRouteReady('/register');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Mobile number'), '+66812345678');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const field = screen.getByLabelText('Password');
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('verify: identifier marks the email field and otp marks the code field', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/verify-otp': [
        validation('identifier: must not be blank'),
        validation('otp: invalid'),
      ],
    });
    await renderRouteReady('/verify');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Verify' }));
    const otp = screen.getByLabelText('Verification code');
    await waitFor(() => expect(otp).toHaveFocus());
    expect(otp).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('verify from the hand-off: a refusal naming a hidden field stays in the top notice', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({ 'POST /api/v1/auth/verify-otp': validation('password: must not be blank') });
    putRegistration({ email: 'a@example.com', password: PASSWORD });
    await renderRouteReady('/verify');

    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it('verify from the hand-off: a refusal naming otp marks the code field', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({ 'POST /api/v1/auth/verify-otp': validation('otp: invalid') });
    putRegistration({ email: 'a@example.com', password: PASSWORD });
    await renderRouteReady('/verify');

    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    const otp = screen.getByLabelText('Verification code');
    await waitFor(() => expect(otp).toHaveFocus());
    expect(otp).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('verify: INVALID_OTP stays in the top notice', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({ 'POST /api/v1/auth/verify-otp': () => errorResponse(400, 'INVALID_OTP', 'Invalid') });
    await renderRouteReady('/verify');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it('reset: a refusal naming otp on the code step marks the code field', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/forgot-password': () => emptyResponse(202),
      'POST /api/v1/auth/verify-otp': validation('otp: invalid'),
    });
    await renderRouteReady('/reset-password');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.type(screen.getByLabelText('Verification code'), '654321');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    const otp = screen.getByLabelText('Verification code');
    await waitFor(() => expect(otp).toHaveFocus());
    expect(otp).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
  });

  it('reset: a refusal naming the email on the request step marks the email', async () => {
    const user = userEvent.setup({ delay: null });
    stubs({
      'POST /api/v1/auth/forgot-password': validation('email: must be a well-formed email address'),
    });
    await renderRouteReady('/forgot-password');

    await user.type(screen.getByLabelText('Email'), 'a@example.com');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
  });
});
