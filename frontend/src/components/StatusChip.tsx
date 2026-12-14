export type ChipTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Readonly<Record<ChipTone, string>> = {
  success: 'border-success-600 bg-success-50 text-success-700',
  warning: 'border-warning-500 bg-warning-50 text-warning-800',
  danger: 'border-danger-600 bg-danger-50 text-danger-700',
  info: 'border-primary-600 bg-primary-50 text-primary-700',
  neutral: 'border-slate-400 bg-slate-100 text-slate-800',
};

/**
 * A small status label. The meaning is in the text, never in the colour alone (WCAG 1.4.1); the
 * border keeps the chip visible for users who cannot tell the tones apart.
 */
export function StatusChip({ tone, children }: { tone: ChipTone; children: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-sm font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
