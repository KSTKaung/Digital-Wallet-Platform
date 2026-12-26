import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetActivity } from '../auth/activity';
import { clearSession } from '../auth/tokenStore';
import { resetDecisionWatch } from '../decisions/decisionWatch';

afterEach(() => {
  cleanup();
  // The token store is module state; never let one test's session leak into the next.
  clearSession();
  // The decision notices are module state too (B13-Q3).
  resetDecisionWatch();
  // So is the idle clock (U12).
  resetActivity();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// jsdom 30 has no showModal/close on <dialog>; model the open state and the close event.
const dialogProto = globalThis.HTMLDialogElement?.prototype;
const modals = new Set<HTMLDialogElement>();
if (dialogProto && !dialogProto.showModal) {
  dialogProto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
    modals.add(this);
  };
  dialogProto.close = function close(this: HTMLDialogElement) {
    modals.delete(this);
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

// As in browsers, an open modal makes the rest of the page inert: focus() outside it does nothing.
// Without this, a focus move made while a modal is still open passes in jsdom and fails in a real
// browser (documentations/08a UI-B8 round 1, M1).
const elementProto = globalThis.HTMLElement?.prototype;
if (elementProto) {
  const focus = elementProto.focus;
  elementProto.focus = function inertAwareFocus(this: HTMLElement, options?: FocusOptions) {
    for (const modal of modals) {
      if (!modal.isConnected) {
        modals.delete(modal);
      } else if (!modal.contains(this)) {
        return;
      }
    }
    focus.call(this, options);
  };
}
