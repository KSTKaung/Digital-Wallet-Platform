import { Link } from 'react-router';
import { LINK_CLASSES } from '../components/SubmitButton';

export function NotFoundPage() {
  return (
    <section aria-labelledby="not-found-heading" className="space-y-3">
      <h1 id="not-found-heading" className="text-xl font-semibold">
        Page not found
      </h1>
      <p className="text-slate-700">This page does not exist.</p>
      <Link to="/" className={`inline-block ${LINK_CLASSES}`}>
        Go to the home page
      </Link>
    </section>
  );
}
