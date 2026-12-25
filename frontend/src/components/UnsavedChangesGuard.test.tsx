import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { UnsavedChangesGuard } from './UnsavedChangesGuard';

/** A page with one text field; it has unsent input while the field is not empty. */
function FormPage() {
  const [text, setText] = useState('');
  return (
    <main>
      <UnsavedChangesGuard dirty={text !== ''} />
      <label>
        Note
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" onClick={() => setText('')}>
        Send
      </button>
      <Link to="/other">Other page</Link>
      <Link to="/form?page=2">Next page</Link>
    </main>
  );
}

function renderGuarded() {
  const router = createMemoryRouter(
    [
      { path: '/form', element: <FormPage /> },
      { path: '/other', element: <h1>Other</h1> },
      { path: '/login', element: <h1>Sign in</h1> },
    ],
    { initialEntries: ['/start', '/form'], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const user = () => userEvent.setup({ delay: null });

function leaveDialog() {
  return within(screen.getByRole('dialog', { name: 'Leave this page?' }));
}

function beforeUnloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('UnsavedChangesGuard (spec 06 R20, UI-B11 B11-Q4, Q5)', () => {
  it('lets a page without unsent input go anywhere, without asking', async () => {
    const u = user();
    const router = renderGuarded();
    await u.click(screen.getByRole('link', { name: 'Other page' }));
    expect(router.state.location.pathname).toBe('/other');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before leaving with unsent input; Stay keeps it, Leave goes on', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'half written');

    await u.click(screen.getByRole('link', { name: 'Other page' }));
    expect(
      leaveDialog().getByText('What you entered on this page has not been sent and will be lost.'),
    ).toBeInTheDocument();
    expect(leaveDialog().getByRole('button', { name: 'Stay on this page' })).toHaveFocus();
    expect(leaveDialog().getByRole('button', { name: 'Leave' })).toBeInTheDocument();

    await u.click(leaveDialog().getByRole('button', { name: 'Stay on this page' }));
    expect(router.state.location.pathname).toBe('/form');
    expect(screen.getByLabelText('Note')).toHaveValue('half written');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await u.click(screen.getByRole('link', { name: 'Other page' }));
    await u.click(leaveDialog().getByRole('button', { name: 'Leave' }));
    expect(router.state.location.pathname).toBe('/other');
  });

  it('stays on Escape', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');
    await u.click(screen.getByRole('link', { name: 'Other page' }));

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/form');
  });

  it('asks on the browser Back button too', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');

    await act(() => router.navigate(-1));
    expect(screen.getByRole('dialog', { name: 'Leave this page?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/form');
  });

  it('never holds back a change of the search parameters only', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');

    await u.click(screen.getByRole('link', { name: 'Next page' }));
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('never holds back the way to the sign-in page (session end, sign-out)', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');

    await act(() => router.navigate('/login', { replace: true }));
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not ask once the input is sent', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');
    await u.click(screen.getByRole('button', { name: 'Send' }));

    await u.click(screen.getByRole('link', { name: 'Other page' }));
    expect(router.state.location.pathname).toBe('/other');
  });

  it('goes on with the navigation when the input is sent while the question is open', async () => {
    const u = user();
    const router = renderGuarded();
    await u.type(screen.getByLabelText('Note'), 'x');
    await u.click(screen.getByRole('link', { name: 'Other page' }));
    expect(screen.getByRole('dialog', { name: 'Leave this page?' })).toBeInTheDocument();

    // The send finishes behind the dialog (the page clears its input).
    fireEvent.click(screen.getByRole('button', { name: 'Send', hidden: true }));
    expect(router.state.location.pathname).toBe('/other');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks the browser before a reload or tab close only while input is unsent', async () => {
    const u = user();
    const router = renderGuarded();
    expect(beforeUnloadPrevented()).toBe(false);

    await u.type(screen.getByLabelText('Note'), 'x');
    expect(beforeUnloadPrevented()).toBe(true);

    await u.click(screen.getByRole('button', { name: 'Send' }));
    expect(beforeUnloadPrevented()).toBe(false);

    await u.type(screen.getByLabelText('Note'), 'y');
    await act(() => router.navigate('/login'));
    // The page is gone, and its listener with it.
    expect(beforeUnloadPrevented()).toBe(false);
  });
});
