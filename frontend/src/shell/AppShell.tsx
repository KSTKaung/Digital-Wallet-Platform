import { useState } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../auth/authContext';
import { Button } from '../components/Button';
import { MenuIcon } from '../components/icons';
import { MobileNavDrawer } from './MobileNavDrawer';
import { NavList } from './NavList';
import { CUSTOMER_SECTIONS, roleLabel, staffSections } from './navModel';
import { ProfileMenu } from './ProfileMenu';
import { PublicHeader } from './PublicLayout';
import { Brand, DemoBadge, MainContent } from './parts';

/**
 * Which frame the session gets (documentations/08 §4H.4 B2-1): the public header while the
 * session is restoring, signed out, or signed in with no role the UI knows; the customer or the
 * staff shell otherwise.
 */
export type FrameMode = 'restoring' | 'signedOut' | 'noRole' | 'customer' | 'staff';

/**
 * Every frame in one component, so `<main>` and the routed page keep their place in the tree
 * when the frame changes (signing in or out): the page is not remounted, and its state (a busy
 * flag, a loaded panel) survives the switch. Only the chrome around it changes: in the shells a
 * navy sidebar from `lg` up and a top bar (menu button below `lg`, demo badge, profile menu).
 */
export function Frame({ mode }: { mode: FrameMode }) {
  const { user, hasRole } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Any navigation closes the drawer, including Back/Forward that did not come from an item.
  const [drawerLocation, setDrawerLocation] = useState(location);
  if (drawerLocation !== location) {
    setDrawerLocation(location);
    setDrawerOpen(false);
  }

  const shell = mode === 'customer' || mode === 'staff';
  const staff = mode === 'staff';
  const sections = staff ? staffSections(hasRole) : CUSTOMER_SECTIONS;

  return (
    <div className="flex min-h-screen bg-canvas print:bg-white">
      {shell && (
        <aside
          aria-label="Sidebar"
          className="hidden w-64 shrink-0 flex-col gap-6 overflow-y-auto bg-navy-900 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen print:hidden!"
        >
          <div className="px-3 pt-1">
            <Brand tone="dark" />
            {staff && <p className="text-sm font-medium text-slate-300">Staff console</p>}
          </div>
          <NavList label="Main" sections={sections} />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {shell ? (
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white print:hidden">
            <div className="flex items-center gap-3 px-4 py-2 lg:px-8">
              <Button
                variant="secondary"
                size="sm"
                aria-label="Open menu"
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </Button>
              <div className="flex flex-col lg:hidden">
                <Brand tone="light" />
                {staff && <p className="text-xs font-medium text-slate-600">Staff console</p>}
              </div>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                <DemoBadge />
                <ProfileMenu
                  label={roleLabel(user?.roles ?? [])}
                  settingsLabel={staff ? 'Account settings' : 'Security'}
                />
              </div>
            </div>
          </header>
        ) : (
          <PublicHeader mode={mode} />
        )}
        <MainContent
          className={
            shell ? 'flex-1 px-4 py-6 lg:px-8' : 'mx-auto w-full max-w-5xl flex-1 px-4 py-6'
          }
        />
      </div>
      {shell && (
        <MobileNavDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          sections={sections}
        />
      )}
    </div>
  );
}
