import { Navigate } from 'react-router';
import { useAuth } from '../auth/authContext';
import { STAFF_HOME } from '../auth/redirect';
import { isStaff } from '../auth/roles';
import { HealthStatus } from '../components/HealthStatus';
import { OverviewDashboard } from './wallet/OverviewDashboard';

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
      <HealthStatus />
    </div>
  );
}
