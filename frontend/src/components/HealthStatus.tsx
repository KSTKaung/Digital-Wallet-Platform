import { useEffect, useState } from 'react';
import { getGatewayHealth, type HealthResponse } from '../api/health';
import { Card } from './Card';

type State = { kind: 'loading' } | { kind: 'loaded'; health: HealthResponse } | { kind: 'error' };

export function HealthStatus() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    getGatewayHealth(controller.signal)
      .then((health) => setState({ kind: 'loaded', health }))
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({ kind: 'error' });
      });
    return () => controller.abort();
  }, []);

  return (
    <Card aria-labelledby="health-heading">
      <h2 id="health-heading" className="mb-2 text-lg font-semibold text-slate-900">
        Service status
      </h2>
      <p
        role="status"
        aria-live="polite"
        className={`font-semibold ${STATUS_CLASSES[statusKind(state)]}`}
      >
        {statusText(state)}
      </p>
    </Card>
  );
}

function statusText(state: State): string {
  switch (state.kind) {
    case 'loading':
      return 'Checking the service…';
    case 'loaded':
      return state.health.status === 'UP' ? SERVICE_UP : SERVICE_UNAVAILABLE;
    case 'error':
      return SERVICE_UNAVAILABLE;
  }
}

// Plain wording, no status names or error codes (spec 06 R16, documentations/08 B9-Q5).
const SERVICE_UP = 'The service is up';
const SERVICE_UNAVAILABLE = 'The service is unavailable';

const STATUS_CLASSES = {
  pending: 'text-slate-600',
  ok: 'text-success-700',
  bad: 'text-danger-700',
} as const;

function statusKind(state: State): keyof typeof STATUS_CLASSES {
  if (state.kind === 'loading') return 'pending';
  if (state.kind === 'loaded' && state.health.status === 'UP') return 'ok';
  return 'bad';
}
