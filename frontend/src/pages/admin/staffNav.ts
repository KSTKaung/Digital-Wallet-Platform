// The staff navigation (doc 05 §7.1: items a role may not use are hidden; documentations/08 §4D.3
// routes 6b). An item is listed only once its screen exists, so there are no dead links. UI only:
// the server refuses every call the role may not make. Every staff role has at least one item, so
// a staff user always lands on a screen at /admin.

import type { ComponentType } from 'react';
import type { Role } from '../../auth/tokenStore';
import {
  ListIcon,
  LockIcon,
  SearchIcon,
  ShieldCheckIcon,
  TransferIcon,
  type IconProps,
} from '../../components/icons';

export interface StaffNavItem {
  to: string;
  label: string;
  /** The navigation section heading the item is listed under. */
  section: string;
  icon: ComponentType<IconProps>;
  /** Roles that may use the screen (the same as its route guard). */
  roles: readonly Role[];
}

export const COMPLIANCE_ROLES: readonly Role[] = ['COMPLIANCE_OFFICER'];

/** SecurityConfig admits only ADMIN to /api/v1/admin/customers/**. */
export const ADMIN_ROLES: readonly Role[] = ['ADMIN'];

/** SecurityConfig admits both staff roles to /api/v1/admin/audit-logs (doc 06 MVP-ADR-28). */
export const AUDIT_LOG_ROLES: readonly Role[] = ['ADMIN', 'COMPLIANCE_OFFICER'];

export const STAFF_NAV_ITEMS: readonly StaffNavItem[] = [
  {
    to: '/admin/kyc',
    label: 'KYC reviews',
    section: 'Reviews',
    icon: ShieldCheckIcon,
    roles: COMPLIANCE_ROLES,
  },
  {
    to: '/admin/transfer-reviews',
    label: 'Transfer reviews',
    section: 'Reviews',
    icon: TransferIcon,
    roles: COMPLIANCE_ROLES,
  },
  {
    to: '/admin/investigations',
    label: 'Investigations',
    section: 'Reviews',
    icon: SearchIcon,
    roles: COMPLIANCE_ROLES,
  },
  // Listed as "Wallet management" (documentations/08 §4H U7); since PR 12 the page has the same
  // heading: it searches one customer by exact email or wallet number, shows the wallet and
  // freezes or unfreezes it (documentations/08 §4L; this supersedes §4D D5).
  {
    to: '/admin/customers',
    label: 'Wallet management',
    section: 'Wallets',
    icon: LockIcon,
    roles: ADMIN_ROLES,
  },
  {
    to: '/admin/audit-log',
    label: 'Audit log',
    section: 'Oversight',
    icon: ListIcon,
    roles: AUDIT_LOG_ROLES,
  },
];

/** The items the signed-in user may use, in navigation order. */
export function staffItemsFor(hasRole: (role: Role) => boolean): StaffNavItem[] {
  return STAFF_NAV_ITEMS.filter((item) => item.roles.some(hasRole));
}
