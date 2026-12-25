import type { ButtonHTMLAttributes, MouseEvent } from 'react';
import { useSubmitPending } from '../../lib/pending';
import { Spinner } from './spinner';

const VARIANTS = {
  primary: 'bg-accent-strong text-white shadow-button hover:bg-[#b33a0e]',
  secondary: 'bg-white text-ink shadow-card hover:bg-canvas',
  ghost: 'text-graphite-400 hover:text-white hover:bg-graphite-800',
  danger: 'bg-danger-bg text-danger-fg hover:bg-[#f9dada]',
  soft: 'bg-canvas text-ink hover:bg-[#ececea]',
} as const;

export const buttonClass = (variant: keyof typeof VARIANTS = 'primary') =>
  `inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${VARIANTS[variant]}`;

interface PendingButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Marks work outside the button's own form; its form's submission is detected. */
  pending?: boolean;
  spinnerClassName?: string;
}

/** An unstyled button that shows a spinner and stops taking presses while its work runs. */
export function PlainButton({
  pending: working = false,
  spinnerClassName = 'mr-1.5 inline size-3 align-[-1px]',
  disabled,
  onClick,
  children,
  ...props
}: PendingButtonProps) {
  const submit = useSubmitPending();
  const pending = working || submit.pending;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    submit.press(event);
    onClick?.(event);
  };

  return (
    <button {...props} disabled={disabled || pending} aria-busy={pending || undefined} onClick={handleClick}>
      {pending && <Spinner className={spinnerClassName} />}
      {children}
    </button>
  );
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: PendingButtonProps & { variant?: keyof typeof VARIANTS }) {
  return <PlainButton spinnerClassName="size-4" className={`${buttonClass(variant)} ${className}`} {...props} />;
}
