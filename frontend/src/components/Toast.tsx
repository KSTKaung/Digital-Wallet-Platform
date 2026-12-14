// The shared class helpers / hook live beside the components they style, as the spec requires.
/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon, XCircleIcon } from './icons';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastInput {
  tone: ToastTone;
  message: string;
}

interface ToastItem extends ToastInput {
  id: number;
}

interface ToastApi {
  show: (toast: ToastInput) => number;
  dismiss: (id: number) => void;
}

const AUTO_DISMISS_MS = 5000;
const MAX_VISIBLE = 3;

const ToastContext = createContext<ToastApi | null>(null);

const TONE_CLASSES: Readonly<Record<ToastTone, string>> = {
  info: 'border-primary-600 text-primary-700',
  success: 'border-success-600 text-success-700',
  warning: 'border-warning-500 text-warning-800',
  danger: 'border-danger-600 text-danger-700',
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  const className = 'mt-0.5 h-5 w-5 shrink-0';
  if (tone === 'success') return <CheckIcon className={className} />;
  if (tone === 'warning') return <AlertIcon className={className} />;
  if (tone === 'danger') return <XCircleIcon className={className} />;
  return <InfoIcon className={className} />;
}

/**
 * Transient, non-critical feedback ("Copied"). Never use a toast to announce a money result or as
 * the only error feedback: it disappears after a few seconds and is easy to miss. Money results
 * stay on the flow's result step, shown only after the backend confirms.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const startTimer = useCallback(
    (id: number) => {
      const old = timers.current.get(id);
      if (old !== undefined) clearTimeout(old);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), AUTO_DISMISS_MS),
      );
    },
    [dismiss],
  );

  // A toast the user is reading (pointer over it) or on (keyboard focus inside it) stays; its full
  // time starts again when they leave, so the focused Dismiss button never disappears under them.
  const pauseTimer = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const show = useCallback(
    (input: ToastInput) => {
      const id = nextId.current++;
      startTimer(id);
      setToasts((current) => {
        const next = [...current, { ...input, id }];
        const dropped = next.slice(0, Math.max(0, next.length - MAX_VISIBLE));
        for (const old of dropped) {
          const timer = timers.current.get(old.id);
          if (timer !== undefined) clearTimeout(timer);
          timers.current.delete(old.id);
        }
        return next.slice(-MAX_VISIBLE);
      });
      return id;
    },
    [startTimer],
  );

  useEffect(() => {
    const active = timers.current;
    return () => {
      active.forEach((timer) => clearTimeout(timer));
      active.clear();
    };
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* A polite live region, not role="status", so pages keep a single status element. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            onMouseEnter={() => pauseTimer(toast.id)}
            onMouseLeave={() => startTimer(toast.id)}
            onFocus={() => pauseTimer(toast.id)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) startTimer(toast.id);
            }}
            className={`pointer-events-auto flex items-start gap-3 rounded-md border border-l-4 bg-white p-3 shadow-card ${TONE_CLASSES[toast.tone]}`}
          >
            <ToastIcon tone={toast.tone} />
            <p className="min-w-0 flex-1 text-sm text-slate-900">{toast.message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="rounded p-0.5 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside a <ToastProvider>.');
  return api;
}
