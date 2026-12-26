import { AuthProvider } from '../auth/AuthProvider';
import { useAuth } from '../auth/authContext';
import { IdleSessionWarning } from '../auth/IdleSessionWarning';
import { isStaff } from '../auth/roles';
import { Frame, type FrameMode } from '../shell/AppShell';
import { RouteFocus } from './RouteFocus';

/**
 * Shared page frame: the skip link, then the frame chosen by the session (not by the URL;
 * documentations/08 §4H.4 B2-1) with the routed page in <main>. The session provider wraps
 * everything inside the router, so every page can use useAuth().
 */
export function RootLayout() {
  return (
    <AuthProvider>
      <Layout />
    </AuthProvider>
  );
}

function Layout() {
  const { status, user, hasRole } = useAuth();

  let mode: FrameMode;
  if (status !== 'signedIn' || user === null) {
    mode = status === 'signedOut' ? 'signedOut' : 'restoring';
  } else if (hasRole('CUSTOMER')) {
    mode = 'customer';
  } else if (isStaff(user.roles)) {
    mode = 'staff';
  } else {
    mode = 'noRole';
  }

  return (
    <div className="font-sans text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900 focus:shadow"
      >
        Skip to main content
      </a>
      <Frame mode={mode} />
      <RouteFocus />
      {/* Every signed-in user, customer or staff (U12). */}
      {status === 'signedIn' && <IdleSessionWarning />}
    </div>
  );
}
