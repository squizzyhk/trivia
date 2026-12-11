/**
 * Shared Countdown component — preserves frozen T01 prop contract.
 * Arcade scoreboard timer block that flashes urgently in the last 5 seconds and never goes negative.
 */

import type { ClockState } from '../../shared/types';
import { useCountdown } from '../lib/useCountdown';

export interface CountdownProps {
  clock: ClockState | null;
  serverOffsetMs?: number;
  size?: 'sm' | 'md' | 'lg' | 'tv';
  label?: string;
  className?: string;
}

const NUMBER_SIZE: Record<NonNullable<CountdownProps['size']>, string> = {
  sm: 'text-xl',
  md: 'text-2xl',
  lg: 'text-4xl',
  tv: 'text-6xl lg:text-7xl',
};

const CONTAINER_PADDING: Record<NonNullable<CountdownProps['size']>, string> = {
  sm: 'px-2.5 py-1 gap-1.5 pixel-frame-sm',
  md: 'px-3.5 py-1.5 gap-2.5 pixel-frame-sm',
  lg: 'px-5 py-2.5 gap-3 pixel-frame',
  tv: 'px-6 py-3 gap-4 pixel-frame',
};

const LABEL_SIZE: Record<NonNullable<CountdownProps['size']>, string> = {
  sm: 'text-[9px]',
  md: 'text-[10px]',
  lg: 'text-xs',
  tv: 'text-sm',
};

const PAUSED_SIZE: Record<NonNullable<CountdownProps['size']>, string> = {
  sm: 'text-[9px] px-1.5 py-0.5',
  md: 'text-[10px] px-2 py-0.5',
  lg: 'text-xs px-2.5 py-1',
  tv: 'text-base px-3 py-1',
};

export function Countdown({
  clock,
  serverOffsetMs = 0,
  size = 'md',
  label,
  className = '',
}: CountdownProps) {
  const { secondsLeft, paused, urgent, expired } = useCountdown(clock, serverOffsetMs);
  const safeSeconds = Math.max(0, secondsLeft);
  const isWarning = Boolean(clock) && !paused && (urgent || expired);

  const colourClass = !clock
    ? 'text-pub-muted'
    : paused
      ? 'text-brand-gold-bright'
      : isWarning
        ? 'text-brand-red'
        : 'text-brand-gold';

  const frameClass = !clock
    ? 'bg-[#120d2d]'
    : paused
      ? 'bg-[#2c1d0c] ![box-shadow:inset_0_0_0_2px_#ff9214,3px_3px_0_0_#090617]'
      : isWarning
        ? 'bg-[#360c1b] ![box-shadow:inset_0_0_0_3px_#ff385c,4px_4px_0_0_#090617]'
        : 'bg-[#0e0a26] ![box-shadow:inset_0_0_0_3px_#ffd426,4px_4px_0_0_#090617]';

  return (
    <div
      role="timer"
      aria-live="polite"
      data-urgent={isWarning ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
      className={[
        'inline-flex items-center tabular-nums transition-colors duration-75',
        CONTAINER_PADDING[size],
        frameClass,
        urgent ? 'countdown-urgent' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {label && (
        <span
          className={[
            'font-pixel uppercase tracking-wider text-pub-muted leading-none',
            LABEL_SIZE[size],
          ].join(' ')}
        >
          {label}
        </span>
      )}
      <span
        className={[
          'font-display leading-none tracking-tight pixel-shadow',
          NUMBER_SIZE[size],
          colourClass,
        ].join(' ')}
      >
        {clock ? `${safeSeconds}s` : '--'}
      </span>
      {paused && (
        <span
          className={[
            'pixel-tag bg-brand-amber text-ink-black font-pixel font-bold uppercase tracking-wider leading-none -rotate-2',
            PAUSED_SIZE[size],
          ].join(' ')}
        >
          Paused
        </span>
      )}
    </div>
  );
}
