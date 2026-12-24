import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HealthStatus } from './HealthStatus';

function stubFetch(response: Response | Error) {
  vi.stubGlobal(
    'fetch',
    response instanceof Error
      ? vi.fn().mockRejectedValue(response)
      : vi.fn().mockResolvedValue(response),
  );
}

describe('HealthStatus', () => {
  it('shows a loading state, then up, in a Service status card', async () => {
    stubFetch(new Response(JSON.stringify({ status: 'UP' }), { status: 200 }));
    render(<HealthStatus />);

    expect(screen.getByRole('region', { name: 'Service status' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Checking the service…');
    expect(await screen.findByText('The service is up')).toBeInTheDocument();
  });

  // Plain wording, no status names or error codes (spec 06 R16, documentations/08 B9-Q5).
  it.each([
    ['a non-UP status', () => new Response(JSON.stringify({ status: 'DOWN' }), { status: 200 })],
    ['an error response', () => new Response('', { status: 503 })],
  ])('says the service is unavailable for %s, without the status or code', async (_, response) => {
    stubFetch(response());
    render(<HealthStatus />);

    expect(await screen.findByText('The service is unavailable')).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).not.toMatch(/DOWN|503|SYSTEM_ERROR|Gateway/);
  });

  it('says the service is unavailable when the request fails', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    render(<HealthStatus />);

    expect(await screen.findByText('The service is unavailable')).toBeInTheDocument();
  });
});
