import { LINK_CLASSES } from '../components/SubmitButton';

/**
 * Shown when a route fails to render. It deliberately shows no error details (no stack traces or
 * server data in the UI) and logs nothing; a full page load is the recovery path.
 */
export function RouteErrorPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-3 px-4 py-6 font-sans text-slate-900">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-slate-700">This page could not be shown. Please try again.</p>
      <p className="text-sm text-slate-600">Portfolio demo — simulated money only.</p>
      <a href="/" className={`inline-block ${LINK_CLASSES}`}>
        Reload the home page
      </a>
    </main>
  );
}
