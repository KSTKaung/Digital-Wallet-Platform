import { useEffect, useState } from 'react';
import { Button } from './Button';
import { CopyIcon } from './icons';
import { useToast } from './Toast';

/** How long the inline confirmation stays, in ms. */
const INLINE_MESSAGE_MS = 4000;

function clipboardAvailable(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function';
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Copies `value` and says so: "{Label} copied." or "The {label} could not be copied." (spec 06
 * R19; documentations/08 B6-Q7, B7-Q6). A copy is never a money result, so a toast is allowed
 * (U8). Inside a modal dialog the page behind it is inert and below the dialog, so a toast would
 * be hidden: there `inline` shows the message next to the button in a polite live region. Not
 * shown without `navigator.clipboard` (for example an insecure origin) or without a value.
 */
export function CopyButton({
  value,
  label,
  inline = false,
}: {
  value: string | null | undefined;
  label: string;
  inline?: boolean;
}) {
  const toast = useToast();
  // A new object per copy, so a second copy within the timeout restarts the timer and, keyed by
  // `id`, is announced again even when the text is the same.
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    if (message === null) return;
    const timer = window.setTimeout(() => setMessage(null), INLINE_MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [message]);

  if (!value || !clipboardAvailable()) {
    return null;
  }
  const say = (tone: 'success' | 'danger', text: string) => {
    if (inline) {
      setMessage((previous) => ({ id: (previous?.id ?? 0) + 1, text }));
    } else {
      toast.show({ tone, message: text });
    }
  };
  const copy = () => {
    navigator.clipboard.writeText(value).then(
      () => say('success', `${capitalise(label)} copied.`),
      () => say('danger', `The ${label} could not be copied.`),
    );
  };
  return (
    <span className="inline-flex items-center gap-2 print:hidden">
      <Button variant="ghost" size="sm" onClick={copy} aria-label={`Copy ${label}`}>
        <CopyIcon className="h-4 w-4" />
        Copy
      </Button>
      {inline && (
        <span aria-live="polite" className="text-sm text-slate-600">
          {message && <span key={message.id}>{message.text}</span>}
        </span>
      )}
    </span>
  );
}
