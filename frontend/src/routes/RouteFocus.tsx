import { useEffect, useRef } from 'react';
import { useLocation, useMatches } from 'react-router';
import { routeTitle } from './routeHandle';

const SUFFIX = 'Digital Wallet';

/**
 * Keeps the document title in step with the route and moves focus to the new page after a path
 * change, so a keyboard or screen reader user lands on the page instead of the link they used.
 * It does nothing on the first load, on a query or state-only change, or when the page already
 * put focus inside <main> (for example on an error alert). With no heading yet (a page still
 * loading) the focus goes to <main> itself.
 */
export function RouteFocus() {
  const { pathname } = useLocation();
  const title = routeTitle(useMatches());
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    document.title = title ? `${title} · ${SUFFIX}` : SUFFIX;
  }, [title]);

  useEffect(() => {
    const previous = lastPath.current;
    lastPath.current = pathname;
    if (previous === null || previous === pathname) return;

    const main = document.getElementById('main-content');
    if (!main) return;
    const active = document.activeElement;
    if (active !== main && active instanceof Node && main.contains(active)) return;

    const heading = main.querySelector('h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
    } else {
      main.focus();
    }
  }, [pathname]);

  return null;
}
