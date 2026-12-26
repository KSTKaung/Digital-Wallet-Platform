// The shared class helpers / hook live beside the components they style, as the spec requires.
/* eslint-disable react-refresh/only-export-components */
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed';

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    'bg-primary-600 font-semibold text-white hover:bg-primary-700 disabled:bg-slate-500 disabled:hover:bg-slate-500',
  secondary:
    'border border-border-input bg-white font-medium text-slate-800 hover:bg-slate-50 disabled:text-slate-500 disabled:hover:bg-white',
  ghost:
    'bg-transparent font-medium text-slate-700 hover:bg-slate-100 disabled:text-slate-500 disabled:hover:bg-transparent',
  danger:
    'bg-danger-600 font-semibold text-white hover:bg-danger-700 disabled:bg-slate-500 disabled:hover:bg-slate-500',
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
};

/** Class string shared by Button, ButtonLink and the few controls styled as buttons (NavLink). */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
}: ButtonStyleOptions = {}): string {
  return [BASE, VARIANT_CLASSES[variant], SIZE_CLASSES[size], fullWidth ? 'w-full' : '']
    .filter(Boolean)
    .join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {
  /** While busy the button is disabled, aria-busy, and shows `busyText` (or its children). */
  busy?: boolean;
  busyText?: ReactNode;
  /** React 19 passes `ref` as a prop; it reaches the `<button>` (focus returns, spec 07 F8). */
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant,
  size,
  fullWidth,
  busy = false,
  busyText,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = buttonClasses({ variant, size, fullWidth });
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={className ? `${classes} ${className}` : classes}
    >
      {busy ? (busyText ?? children) : children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  fullWidth,
  className,
  ...rest
}: LinkProps & ButtonStyleOptions) {
  const classes = buttonClasses({ variant, size, fullWidth });
  return <Link {...rest} className={className ? `${classes} ${className}` : classes} />;
}
