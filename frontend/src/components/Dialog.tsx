import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Element to focus on open; defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** When false, Escape does nothing (a request is in flight). */
  dismissible?: boolean;
  /** `drawer` is a full-height panel against the left edge (the mobile navigation). */
  variant?: 'center' | 'drawer';
}

const PANEL_CLASSES: Readonly<Record<'center' | 'drawer', string>> = {
  center:
    'm-auto w-full max-w-md rounded-card bg-white p-6 text-slate-900 shadow-xl backdrop:bg-navy-900/50',
  drawer:
    'm-0 mr-auto h-dvh max-h-none w-72 max-w-[85vw] overflow-y-auto rounded-r-card bg-navy-900 p-4 text-white shadow-xl backdrop:bg-navy-900/50',
};

/**
 * A modal dialog on the native `<dialog>`: the browser makes the rest of the page inert and traps
 * Tab. Focus moves in on open and returns to the opener on close. Opening and closing happen in a
 * layout effect, whose cleanup React runs before any layout effect of the same commit: a page that
 * closes the dialog and focuses a result or a field in one update (useFocusOn) therefore focuses it
 * after the dialog is closed, when the rest of the page is no longer inert. Escape calls `onClose` only
 * when `dismissible`. The content is mounted only while open.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  initialFocusRef,
  dismissible = true,
  variant = 'center',
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // True while this component wants the dialog shown; a native `close` outside that is unasked.
  const shownRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  // One effect owns open → close: its cleanup closes the dialog and hands the focus back, whether
  // `open` turns false or the component unmounts (and StrictMode's re-run reopens it cleanly).
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    shownRef.current = true;
    if (!dialog.open) dialog.showModal();
    const target = initialFocusRef?.current ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
    return () => {
      shownRef.current = false;
      // Read before close(): the focus is in the dialog, or was lost with its content. Anywhere else
      // (for example the new page's heading, when the drawer closes after a navigation) it stays.
      const active = document.activeElement;
      const lost = active === null || active === document.body || dialog.contains(active);
      if (dialog.open) dialog.close();
      if (lost && opener?.isConnected) opener.focus();
    };
  }, [open, initialFocusRef]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      // The browser can close a modal without a `cancel` event (Chromium does on a repeated
      // Escape without user activation). Keep React's state and the element in step: report it,
      // or reopen while the dialog may not be dismissed (a request is in flight).
      onClose={() => {
        const dialog = ref.current;
        if (!shownRef.current || !dialog) return;
        if (dismissible) {
          onClose();
        } else {
          dialog.showModal();
          dialog.querySelector<HTMLElement>(FOCUSABLE)?.focus();
        }
      }}
      className={PANEL_CLASSES[variant]}
    >
      {open && (
        <div className="space-y-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          {description && (
            <div id={descriptionId} className="text-sm text-slate-600">
              {description}
            </div>
          )}
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2 pt-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
