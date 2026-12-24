import type { ButtonHTMLAttributes } from 'react';

const VARIANTS = {
  primary: 'bg-accent-strong text-white shadow-button hover:bg-[#b33a0e]',
  secondary: 'bg-white text-ink shadow-card hover:bg-canvas',
  ghost: 'text-graphite-400 hover:text-white hover:bg-graphite-800',
  danger: 'bg-danger-bg text-danger-fg hover:bg-[#f9dada]',
  soft: 'bg-canvas text-ink hover:bg-[#ececea]',
} as const;

export const buttonClass = (variant: keyof typeof VARIANTS = 'primary') =>
  `inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${VARIANTS[variant]}`;

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return <button className={`${buttonClass(variant)} ${className}`} {...props} />;
}
