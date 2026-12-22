import type { ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router';
import { useAuth } from './authContext';
import { afterLoginPath } from './redirect';
import { SessionRestoring } from './RequireAuth';

/**
 * UI guard for the signed-out pages (register, verify, password reset): a signed-in user is sent
 * to their home instead. While the session is restoring nothing of the page is rendered, so the
 * form never flashes. /login is not wrapped: it keeps its "You are signed in" view.
 */
export function RedirectSignedIn({ children }: { children?: ReactNode }) {
  const { status, user } = useAuth();

  if (status === 'restoring') {
    return <SessionRestoring />;
  }
  if (status === 'signedIn' && user) {
    return <Navigate to={afterLoginPath(undefined, user.roles)} replace />;
  }
  return children ?? <Outlet />;
}
