import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { AlertIcon, CheckIcon, InfoIcon, XCircleIcon } from './icons';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Readonly<Record<NoticeTone, string>> = {
  info: 'border-primary-600 bg-primary-50 text-slate-900',
  success: 'border-success-600 bg-success-50 text-slate-900',
  warning: 'border-warning-500 bg-warning-50 text-slate-900',
  danger: 'border-danger-600 bg-danger-50 text-slate-900',
};

const ICON_CLASSES: Readonly<Record<NoticeTone, string>> = {
  info: 'text-primary-700',
  success: 'text-success-700',
  warning: 'text-warning-800',
  danger: 'text-danger-700',
};

const TITLE_CLASSES: Readonly<Record<NoticeTone, string>> = {
  info: 'text-primary-700',
  success: 'text-success-700',
  warning: 'text-warning-800',
  danger: 'text-danger-700',
};

function ToneIcon({ tone }: { tone: NoticeTone }) {
  const className = `mt-0.5 h-5 w-5 shrink-0 ${ICON_CLASSES[tone]}`;
  switch (tone) {
    case 'success':
      return <CheckIcon className={className} />;
    case 'warning':
      return <AlertIcon className={className} />;
    case 'danger':
      return <XCircleIcon className={className} />;
    default:
      return <InfoIcon className={className} />;
  }
}

export interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone: NoticeTone;
  title?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * A tinted message box. The meaning is in the text and the icon shape, never the colour alone.
 * `danger` is an alert (announced at once); the other tones are polite status messages.
 */
export function Notice({ tone, title, children, role, className, ref, ...rest }: NoticeProps) {
  const base = `flex gap-3 rounded-md border border-l-4 p-3 ${TONE_CLASSES[tone]}`;
  return (
    <div
      {...rest}
      ref={ref}
      role={role ?? (tone === 'danger' ? 'alert' : 'status')}
      className={className ? `${base} ${className}` : base}
    >
      <ToneIcon tone={tone} />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className={`font-semibold ${TITLE_CLASSES[tone]}`}>{title}</p>}
        {children}
      </div>
    </div>
  );
}
