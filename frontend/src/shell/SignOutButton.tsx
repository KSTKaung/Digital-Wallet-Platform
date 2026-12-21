import { useRef, useState } from 'react';
import { useAuth } from '../auth/authContext';
import { LogOutIcon } from '../components/icons';

/**
 * Ends the session (server and local) and goes to /login. One request however often it is
 * clicked: the ref guards the double click that React state alone would let through.
 */
export function SignOutButton({ className }: { className?: string }) {
  const { logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const inFlight = useRef(false);

  const onSignOut = () => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setSigningOut(true);
    // logout() never throws and navigates to /login; the layout stays mounted, so reset after.
    void logout().finally(() => {
      inFlight.current = false;
      setSigningOut(false);
    });
  };

  return (
    <button
      type="button"
      onClick={onSignOut}
      disabled={signingOut}
      className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:text-slate-500 ${className ?? ''}`}
    >
      <LogOutIcon className="h-5 w-5 shrink-0" />
      {signingOut ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
