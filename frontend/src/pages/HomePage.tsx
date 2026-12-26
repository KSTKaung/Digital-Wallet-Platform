import { Link, Navigate } from 'react-router';
import { useAuth } from '../auth/authContext';
import { STAFF_HOME } from '../auth/redirect';
import { isStaff } from '../auth/roles';
import { buttonClasses } from '../components/Button';
import { Card, CardHeader } from '../components/Card';
import { HealthStatus } from '../components/HealthStatus';
import { WELCOME_STEPS } from './homeText';
import { OverviewDashboard } from './wallet/OverviewDashboard';
import { SIMULATED_MONEY_NOTE } from './wallet/walletText';

/**
 * `/`: the customer Overview, the public home when signed out; staff go to their Dashboard at
 * /admin (documentations/08 §4H.11 B9-Q4).
 */
export function HomePage() {
  const { status, user, hasRole } = useAuth();
  const signedIn = status === 'signedIn';
  const isCustomer = signedIn && hasRole('CUSTOMER');
  if (signedIn && user !== null && isStaff(user.roles)) {
    return <Navigate to={STAFF_HOME} replace />;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{isCustomer ? 'Overview' : 'Home'}</h1>
      {isCustomer && <OverviewDashboard />}
      {/* Not while a session is being restored, so a returning customer sees no flash. */}
      {status === 'signedOut' && <Welcome />}
      <HealthStatus />
    </div>
  );
}

function Welcome() {
  return (
    <Card aria-labelledby="welcome-heading" className="space-y-4">
      <CardHeader id="welcome-heading" title="Welcome to Digital Wallet" />
      <ol className="list-decimal space-y-1 pl-5">
        {WELCOME_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="text-sm text-slate-600">{SIMULATED_MONEY_NOTE}</p>
      <div className="flex flex-wrap gap-3">
        <Link to="/register" className={buttonClasses({ variant: 'primary' })}>
          Create an account
        </Link>
        <Link to="/login" className={buttonClasses({ variant: 'secondary' })}>
          Sign in
        </Link>
      </div>
    </Card>
  );
}
