/**
 * Shared brand Logo component — preserves frozen T01 prop contract.
 * Always reads brand copy from `src/shared/brand.ts`.
 */

import { BRAND } from '../../shared/brand';
import { PixelSpark } from './PixelArt';

export interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'tv';
  showTagline?: boolean;
  className?: string;
}

const TITLE_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-xl sm:text-2xl pixel-shadow',
  md: 'text-3xl sm:text-4xl pixel-shadow-logo',
  lg: 'text-5xl sm:text-6xl md:text-7xl pixel-shadow-hero',
  tv: 'text-6xl lg:text-7xl 2xl:text-8xl pixel-shadow-hero',
};

const MARK_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-7 w-7',
  md: 'h-10 w-10',
  lg: 'h-12 w-12 sm:h-16 sm:w-16',
  tv: 'h-14 w-14 lg:h-18 lg:w-18',
};

const TAGLINE_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-[9px] px-2 py-0.5 mt-1.5',
  md: 'text-[10px] px-2.5 py-1 mt-2',
  lg: 'text-xs sm:text-sm px-3.5 py-1 mt-3.5',
  tv: 'text-base lg:text-lg px-4 py-1.5 mt-4',
};

const GAP_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'gap-2',
  md: 'gap-2.5',
  lg: 'gap-3.5',
  tv: 'gap-4',
};

export function Logo({ size = 'md', showTagline = false, className = '' }: LogoProps) {
  const isHero = size === 'lg' || size === 'tv';

  return (
    <div className={['inline-flex flex-col', className].filter(Boolean).join(' ')}>
      <div
        className={[
          'relative inline-flex items-center',
          GAP_SIZE[size],
          isHero ? '-rotate-2' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {isHero && (
          <PixelSpark
            color="#18e6d5"
            className="hidden sm:block absolute -top-3 -right-5 w-5 h-5 pixel-twinkle"
          />
        )}
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          data-pixel-art="true"
          className={['shrink-0', isHero ? 'rotate-3' : '', MARK_SIZE[size]].filter(Boolean).join(' ')}
        >
          {/* Hard pixel shadow */}
          <rect x="3" y="3" width="12" height="10" fill="#090617" />
          <rect x="2" y="4" width="14" height="8" fill="#090617" />
          <rect x="4" y="13" width="3" height="2" fill="#090617" />
          {/* Ink outline */}
          <rect x="2" y="1" width="11" height="1" fill="#090617" />
          <rect x="1" y="2" width="13" height="9" fill="#090617" />
          <rect x="2" y="11" width="11" height="1" fill="#090617" />
          <rect x="3" y="12" width="3" height="2" fill="#090617" />
          <rect x="2" y="13" width="2" height="2" fill="#090617" />
          {/* Speech bubble fill */}
          <rect x="2" y="2" width="11" height="9" fill="#ffd426" />
          <rect x="2" y="2" width="11" height="1" fill="#ffec7a" />
          <rect x="2" y="10" width="11" height="1" fill="#ff9214" />
          <rect x="3" y="11" width="2" height="2" fill="#ffd426" />
          <rect x="3" y="13" width="1" height="1" fill="#ff9214" />
          {/* Crisp pixel ? glyph */}
          <rect x="5" y="3" width="5" height="1" fill="#090617" />
          <rect x="4" y="4" width="2" height="1" fill="#090617" />
          <rect x="9" y="4" width="2" height="2" fill="#090617" />
          <rect x="7" y="6" width="2" height="1" fill="#090617" />
          <rect x="6" y="7" width="2" height="1" fill="#090617" />
          <rect x="6" y="9" width="2" height="1" fill="#ff3b9a" />
          {/* Cyan corner gleam */}
          <rect x="13" y="1" width="2" height="2" fill="#18e6d5" />
        </svg>
        <span
          className={[
            'font-display tracking-tight leading-none text-brand-gold select-none',
            TITLE_SIZE[size],
          ].join(' ')}
        >
          {BRAND.name}
        </span>
      </div>
      {showTagline && (
        <span
          className={[
            'inline-flex items-center pixel-tag bg-brand-teal text-ink-black font-pixel font-bold uppercase tracking-wider rotate-1',
            TAGLINE_SIZE[size],
          ].join(' ')}
        >
          {BRAND.tagline}
        </span>
      )}
    </div>
  );
}
