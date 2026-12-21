import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { UserIcon } from '../components/icons';
import { SignOutButton } from './SignOutButton';

/**
 * A disclosure button with the role label; its panel holds the password page and Sign out.
 * Escape closes it and returns focus to the button; a click outside, Tab out of it, or a
 * navigation closes it too.
 */
export function ProfileMenu({
  label,
  settingsLabel,
}: {
  label: string;
  /** "Security" for a customer, "Account settings" for staff. */
  settingsLabel: string;
}) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  // Any navigation closes the menu, Back and Forward included (adjusted during render, so the
  // closed state is what the new page first renders with).
  const [openedAt, setOpenedAt] = useState(location);
  if (openedAt !== location) {
    setOpenedAt(location);
    setOpen(false);
  }
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  };

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (open && next instanceof Node && !root.current?.contains(next)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-md border border-border-input bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
      >
        <UserIcon className="h-5 w-5" />
        <span className="sr-only sm:not-sr-only">{label}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 z-40 mt-2 w-56 rounded-card border border-slate-200 bg-white p-1 shadow-card"
      >
        <Link
          to="/settings/password"
          className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          {settingsLabel}
        </Link>
        <SignOutButton />
      </div>
    </div>
  );
}
