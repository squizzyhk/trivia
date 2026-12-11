/**
 * Shared Button component — preserves frozen T01 prop contract.
 * Styled as chunky tactile 16-bit arcade push buttons with thick black outlines
 * and solid stepped drop shadows.
 */

import type React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-gold text-ink-black font-bold [--btn-hi:#fff3a6] [--btn-lo:#d97f00] hover:bg-brand-gold-bright active:bg-brand-amber disabled:opacity-45',
  secondary:
    'bg-pub-elevated text-pub-ink font-bold [--btn-hi:#6f5be0] [--btn-lo:#18103e] hover:bg-[#3d2e8f] active:bg-pub-surface disabled:opacity-45',
  danger:
    'bg-brand-red text-pub-ink font-bold [--btn-hi:#ff859d] [--btn-lo:#a8102d] hover:bg-[#ff5272] active:bg-[#d91f42] disabled:opacity-45',
  success:
    'bg-brand-green text-ink-black font-bold [--btn-hi:#9effab] [--btn-lo:#169c2c] hover:bg-[#5cf273] active:bg-[#27c940] disabled:opacity-45',
  ghost:
    'bg-pub-surface/60 text-pub-muted font-bold border-2 border-transparent hover:border-ink-black hover:text-pub-ink hover:bg-pub-elevated active:bg-pub-surface disabled:opacity-40 !shadow-none hover:![box-shadow:2px_2px_0_0_#090617]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs uppercase tracking-wider min-h-9',
  md: 'px-4 py-2 text-sm uppercase tracking-wider min-h-11',
  lg: 'px-6 py-3 text-base uppercase tracking-wider min-h-12',
  xl: 'px-7 py-4 text-xl min-h-14 tracking-tight',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  const chromeClass =
    variant === 'ghost'
      ? 'rounded-none transition-colors duration-75'
      : size === 'sm'
        ? 'pixel-btn-sm'
        : 'pixel-btn';

  return (
    <button
      type={type}
      className={[
        'inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed select-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-gold',
        chromeClass,
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    />
  );
}
