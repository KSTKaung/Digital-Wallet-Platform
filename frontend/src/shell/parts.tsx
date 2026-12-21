import { Link, Outlet } from 'react-router';
import { StatusChip } from '../components/StatusChip';

/** Shown in every frame: the MVP moves no real money (documentations/06 MVP-ADR-03). */
export function DemoBadge() {
  return <StatusChip tone="info">Demo — simulated money</StatusChip>;
}

/** The product name, linking home. `tone` follows the surface it sits on. */
export function Brand({ tone }: { tone: 'light' | 'dark' }) {
  const color = tone === 'dark' ? 'text-white' : 'text-slate-900';
  const outline =
    tone === 'dark' ? 'focus-visible:outline-white' : 'focus-visible:outline-primary-600';
  return (
    <Link
      to="/"
      className={`rounded text-lg font-semibold ${color} focus-visible:outline-2 focus-visible:outline-offset-2 ${outline}`}
    >
      Digital Wallet
    </Link>
  );
}

/** The skip link's target and the routed page; focus moves here on a page change (RouteFocus). */
export function MainContent({ className }: { className: string }) {
  return (
    <main id="main-content" tabIndex={-1} className={`${className} focus:outline-none`}>
      <Outlet />
    </main>
  );
}
