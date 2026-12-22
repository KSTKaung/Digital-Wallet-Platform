import { useId, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { describeError, LOGIN_FAILED_MESSAGE, type DescribedError } from '../../api/errorMessages';
import {
  LOGIN_NOTICE_MESSAGES,
  LOGOUT_UNCONFIRMED_GUIDANCE,
  LOGOUT_UNCONFIRMED_MESSAGE,
  SESSION_ENDED_MESSAGE,
  useAuth,
  type LoginLocationState,
} from '../../auth/authContext';
import { afterLoginPath } from '../../auth/redirect';
import { ErrorNotice, InfoNotice } from '../../components/ErrorNotice';
import { useFocusFirstInvalid, useSubmitGuard } from '../../components/formHooks';
import { PasswordField } from '../../components/PasswordField';
import { RequiredLegend } from '../../components/RequiredLegend';
import { LINK_CLASSES, SubmitButton } from '../../components/SubmitButton';
import { TextField } from '../../components/TextField';
import { AuthPage, FORM_CLASSES } from './AuthPage';
import { serverFieldError } from './serverFieldError';
import { collectErrors, EMAIL_MAX_LENGTH, emailError, requiredError } from './validation';

type Field = 'email' | 'password';

/** Request fields a server VALIDATION_ERROR may name that this form shows on the field. */
const SERVER_FIELDS = { email: 'email', password: 'password' } as const;

/** Stable, so ErrorNotice focuses it once when /login opens, not on every render. */
const LOGOUT_UNCONFIRMED: DescribedError = { message: LOGOUT_UNCONFIRMED_MESSAGE };

function readLoginState(state: unknown): LoginLocationState {
  return typeof state === 'object' && state !== null ? (state as LoginLocationState) : {};
}

/**
 * Sign in (doc 05 §5.1 step 3). Every failed sign-in is the same 401 (wrong password, unknown or
 * locked account, MVP-ADR-23), so the page shows one generic message and never says which.
 * After success it returns to `from` only if that is a safe in-app path for this kind of account;
 * otherwise staff land on /admin and customers on the dashboard (afterLoginPath).
 */
export function LoginPage() {
  const { status, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const routerState = readLoginState(location.state);
  const formRef = useRef<HTMLFormElement>(null);
  const legendId = useId();
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const { busy, run } = useSubmitGuard();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<DescribedError | null>(null);

  const notice = routerState.sessionEnded
    ? SESSION_ENDED_MESSAGE
    : routerState.notice
      ? LOGIN_NOTICE_MESSAGES[routerState.notice]
      : undefined;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const errors = collectErrors<Field>({
        email: emailError(email),
        password: requiredError(password, 'password'),
      });
      setFieldErrors(errors ?? {});
      if (errors) {
        setError(null);
        focusFirstInvalid();
        return;
      }
      try {
        const user = await login({ email: email.trim(), password });
        setPassword('');
        navigate(afterLoginPath(routerState.from, user.roles), { replace: true });
      } catch (caught) {
        setPassword('');
        const onField = serverFieldError<Field>(caught, SERVER_FIELDS);
        if (onField) {
          setFieldErrors({ [onField.field]: onField.message });
          setError(null);
          focusFirstInvalid();
        } else {
          setError(describeError(caught, { UNAUTHORIZED: LOGIN_FAILED_MESSAGE }));
        }
      }
    });
  };

  if (status === 'signedIn' && !busy) {
    return (
      <AuthPage id="login" title="Sign in">
        <p>
          You are signed in.{' '}
          <Link to="/" className={LINK_CLASSES}>
            Go to the home page
          </Link>
          .
        </p>
      </AuthPage>
    );
  }

  return (
    <AuthPage
      id="login"
      title="Sign in"
      footer={
        <ul className="space-y-1">
          <li>
            <Link to="/forgot-password" className={LINK_CLASSES}>
              Forgot your password?
            </Link>
          </li>
          <li>
            New here?{' '}
            <Link to="/register" className={LINK_CLASSES}>
              Create an account
            </Link>
          </li>
        </ul>
      }
    >
      {routerState.logoutUnconfirmed && (
        <ErrorNotice error={LOGOUT_UNCONFIRMED}>
          <p className="text-sm">{LOGOUT_UNCONFIRMED_GUIDANCE}</p>
        </ErrorNotice>
      )}
      {notice && <InfoNotice>{notice}</InfoNotice>}
      {error && <ErrorNotice error={error} />}
      <form
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        aria-labelledby="login-heading"
        aria-describedby={legendId}
        className={FORM_CLASSES}
      >
        <RequiredLegend id={legendId} />
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          maxLength={EMAIL_MAX_LENGTH}
          error={fieldErrors.email}
          required
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
          required
        />
        <SubmitButton busy={busy} busyText="Signing in…" className="w-full sm:w-auto">
          Sign in
        </SubmitButton>
      </form>
    </AuthPage>
  );
}
