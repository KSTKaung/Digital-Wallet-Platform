import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

const TAB_BASE =
  'inline-block border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';
const TAB_IDLE = 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900';
const TAB_CURRENT = 'border-primary-600 text-primary-700';

/**
 * The Transactions section (documentations/08 §4H.9 B7-Q1): one `h1` and two tabs that are links,
 * Activity (`/transactions`, the ledger history) and Transfers (`/transfers`), so each keeps its
 * URL and its own `?page=`. The current tab has `aria-current="page"`.
 */
export function TransactionsLayout({
  actions,
  children,
}: {
  /** Shown beside the heading (e.g. "Make a transfer"). */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="transactions-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="transactions-heading" className="text-xl font-semibold">
          Transactions
        </h1>
        {actions}
      </div>
      <nav aria-label="Transactions views" className="border-b border-slate-200">
        <ul className="-mb-px flex gap-2">
          {[
            { to: '/transactions', label: 'Activity' },
            { to: '/transfers', label: 'Transfers' },
          ].map((tab) => (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                end
                className={({ isActive }) => `${TAB_BASE} ${isActive ? TAB_CURRENT : TAB_IDLE}`}
              >
                {tab.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </section>
  );
}
