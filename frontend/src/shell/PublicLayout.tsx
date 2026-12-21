import { NavLink } from 'react-router';
import { buttonClasses } from '../components/Button';
import type { FrameMode } from './AppShell';
import { Brand, DemoBadge } from './parts';
import { SignOutButton } from './SignOutButton';

const SIGN_IN = buttonClasses({ variant: 'ghost', size: 'sm' });
const REGISTER = buttonClasses({ variant: 'primary', size: 'sm' });

/**
 * The header outside the shells: the brand and the demo badge, plus Sign in and Register once
 * the session is known to be absent (no links while restoring, so the header does not flicker).
 * A signed-in user with no role the UI knows still gets Sign out, as the old navigation gave
 * every signed-in user.
 */
export function PublicHeader({ mode }: { mode: FrameMode }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Brand tone="light" />
        <div className="flex flex-wrap items-center gap-3">
          <DemoBadge />
          {mode === 'signedOut' && (
            <nav aria-label="Main">
              <ul className="flex items-center gap-2">
                <li>
                  <NavLink to="/login" className={SIGN_IN}>
                    Sign in
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/register" className={REGISTER}>
                    Register
                  </NavLink>
                </li>
              </ul>
            </nav>
          )}
          {mode === 'noRole' && <SignOutButton className={SIGN_IN} />}
        </div>
      </div>
    </header>
  );
}
