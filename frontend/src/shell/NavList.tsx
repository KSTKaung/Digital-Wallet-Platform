import { NavLink } from 'react-router';
import type { NavSection } from './navModel';

const LINK_BASE =
  'flex items-center gap-3 rounded-md border-l-4 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const LINK_IDLE = 'border-transparent text-slate-300 hover:bg-navy-800 hover:text-white';
const LINK_ACTIVE = 'border-primary-600 bg-navy-700 text-white';

/**
 * The signed-in navigation on the navy surface (sidebar and mobile drawer). `label` names the
 * landmark: the sidebar is "Main", the drawer "Mobile", so only one "Main" navigation exists.
 */
export function NavList({
  label,
  sections,
  onNavigate,
}: {
  label: string;
  sections: readonly NavSection[];
  /** Called when an item is chosen (the drawer closes). */
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label={label} className="space-y-5">
      {sections.map((section) => (
        <div key={section.heading ?? 'primary'} className="space-y-1">
          {section.heading && (
            <p className="px-3 text-xs font-semibold tracking-wider text-slate-300 uppercase">
              {section.heading}
            </p>
          )}
          <ul className="space-y-1">
            {section.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) => `${LINK_BASE} ${isActive ? LINK_ACTIVE : LINK_IDLE}`}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
