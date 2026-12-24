// The signed-in navigation (documentations/08 §4H.4 B2-3): existing screens only. UI only: the
// route guards and the server decide what a role may do; staff items come from staffNav.ts, which
// filters them by the same role lists as the route guards.

import type { ComponentType } from 'react';
import type { Role } from '../auth/tokenStore';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  HomeIcon,
  ReceiptIcon,
  ShieldCheckIcon,
  ShieldIcon,
  TransferIcon,
  UserIcon,
  WalletIcon,
  type IconProps,
} from '../components/icons';
import { staffItemsFor } from '../pages/admin/staffNav';

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<IconProps>;
  /** Active only on exactly this path (not on its sub-paths). */
  end?: boolean;
  /** Other paths (and their sub-paths) on which the item is also current. */
  alsoCurrentOn?: readonly string[];
}

export interface NavSection {
  /** Small heading above the items; the first section may have none. */
  heading?: string;
  items: NavItem[];
}

export const CUSTOMER_SECTIONS: readonly NavSection[] = [
  {
    items: [
      { to: '/', label: 'Overview', icon: HomeIcon, end: true },
      { to: '/wallet', label: 'My Wallet', icon: WalletIcon },
      { to: '/deposit', label: 'Deposit', icon: ArrowDownIcon },
      { to: '/withdraw', label: 'Withdrawal', icon: ArrowUpIcon },
      { to: '/transfer', label: 'Transfer', icon: TransferIcon, end: true },
    ],
  },
  {
    heading: 'Activity',
    items: [
      // One section with Activity and Transfers tabs (documentations/08 B7-Q1); current on the
      // transfer receipt too.
      {
        to: '/transactions',
        label: 'Transactions',
        icon: ReceiptIcon,
        alsoCurrentOn: ['/transfers'],
      },
    ],
  },
  {
    heading: 'Account',
    items: [
      { to: '/profile', label: 'Profile', icon: UserIcon },
      { to: '/kyc', label: 'Verification', icon: ShieldCheckIcon },
      { to: '/settings/password', label: 'Security', icon: ShieldIcon },
    ],
  },
];

/** The staff sections the role may use (grouped by `section`, in order), then Account. */
export function staffSections(hasRole: (role: Role) => boolean): NavSection[] {
  const sections: NavSection[] = [];
  for (const item of staffItemsFor(hasRole)) {
    const entry: NavItem = { to: item.to, label: item.label, icon: item.icon, end: item.end };
    const existing = sections.find((section) => section.heading === item.section);
    if (existing) {
      existing.items.push(entry);
    } else {
      sections.push({ heading: item.section, items: [entry] });
    }
  }
  sections.push({
    heading: 'Account',
    items: [{ to: '/settings/password', label: 'Account settings', icon: UserIcon }],
  });
  return sections;
}

/** The label for the account menu; the session carries no name or email (documentations/08 B2-2). */
export function roleLabel(roles: readonly Role[]): string {
  // CUSTOMER first, as the frame choice: a customer always gets the customer shell.
  if (roles.includes('CUSTOMER')) return 'Customer';
  if (roles.includes('ADMIN')) return 'Administrator';
  if (roles.includes('COMPLIANCE_OFFICER')) return 'Compliance officer';
  return 'Customer';
}
