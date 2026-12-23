// Renders the real route table (layout, AuthProvider, pages) in a memory router, inside the
// ToastProvider that App.tsx mounts.
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ToastProvider } from '../components/Toast';
import { routes } from '../routes/router';

/** `path` may carry a query string ("/transfers?page=2"). */
export function renderRoute(path: string, state?: unknown) {
  const [pathname = '/', query] = path.split('?', 2);
  const search = query === undefined ? '' : `?${query}`;
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname, search, state }] });
  render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  );
  return router;
}

/**
 * renderRoute, then waits until the session restore has finished and a page heading is shown.
 * The signed-out pages render nothing but "Checking your session…" while the restore runs.
 */
export async function renderRouteReady(path: string, state?: unknown) {
  const router = renderRoute(path, state);
  await screen.findByRole('heading', { level: 1 });
  return router;
}
