/**
 * Shared Panel container component — preserves frozen T01 prop contract.
 * Styled as crisp hard-inked 16-bit broadcast console cards.
 */

import type React from 'react';

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  /** Optional element aligned to the right side of the panel header. */
  headerRight?: React.ReactNode;
  tone?: 'default' | 'elevated' | 'accent';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const TONE_CLASSES: Record<NonNullable<PanelProps['tone']>, string> = {
  default: 'bg-pub-surface pixel-frame',
  elevated: 'bg-[#2c2069] pixel-frame',
  accent: 'bg-[#281b63] pixel-frame-gold',
};

const PADDING_CLASSES: Record<NonNullable<PanelProps['padding']>, string> = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-7',
};

export function Panel({
  title,
  subtitle,
  headerRight,
  tone = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}: PanelProps) {
  const hasHeader = Boolean(title || subtitle || headerRight);
  const pipColor =
    tone === 'accent'
      ? 'bg-brand-gold'
      : tone === 'elevated'
        ? 'bg-brand-teal'
        : 'bg-brand-pink';

  return (
    <section
      className={[
        TONE_CLASSES[tone],
        PADDING_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-3 mb-3.5 pb-2.5 border-b-2 border-ink-black shadow-[0_2px_0_0_rgb(255_248_231/0.08)]">
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 font-display text-lg sm:text-xl tracking-tight text-pub-ink leading-tight pixel-shadow">
                <span
                  aria-hidden="true"
                  className={['h-2.5 w-2.5 shrink-0 border border-ink-black', pipColor].join(' ')}
                />
                <span className="truncate">{title}</span>
              </h2>
            )}
            {subtitle && (
              <p className="mt-1 text-xs sm:text-sm text-pub-muted leading-snug">{subtitle}</p>
            )}
          </div>
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
