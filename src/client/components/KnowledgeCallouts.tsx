/**
 * Shared rendering for perfect-streak and sharpest-lock callouts.
 * Rendered as bold slightly tilted retro award ribbon stamps.
 */

import type { KnowledgeCallout } from '../../shared/types';
import { PixelBolt } from './PixelArt';

export function calloutLabel(callout: KnowledgeCallout, includeName = true): string {
  const name = includeName ? `${callout.teamName} · ` : '';
  if (callout.type === 'perfect_streak') {
    return `${name}${callout.count} perfect in a row`;
  }
  return `${name}sharpest lock · first clue`;
}

export function KnowledgeCallouts({
  callouts,
  variant,
  heldForReveal = false,
}: {
  callouts: KnowledgeCallout[];
  variant: 'tv' | 'compact';
  /** Host marking review: the TV does not have this yet. */
  heldForReveal?: boolean;
}) {
  if (callouts.length === 0) return null;
  const isTv = variant === 'tv';

  return (
    <div
      data-testid="knowledge-callouts"
      className={isTv ? 'shrink-0 flex flex-col items-center gap-1.5' : 'flex flex-col gap-1'}
    >
      {heldForReveal && (
        <p className="font-pixel text-[9px] uppercase tracking-wider text-brand-gold-bright">
          Not on the TV until reveal
        </p>
      )}
      <ul
        className={[
          'flex flex-wrap gap-2',
          isTv ? 'justify-center' : '',
        ].join(' ')}
      >
        {callouts.map((callout, idx) => (
          <li
            key={`${callout.type}:${callout.teamId}`}
            className={[
              'inline-flex items-center gap-1.5 pixel-tag bg-brand-gold text-ink-black font-bold uppercase tracking-wide pixel-pop',
              idx % 2 === 0 ? '-rotate-1' : 'rotate-1',
              isTv ? 'px-4 py-1 tv-meta shadow-[4px_4px_0_0_#090617]' : 'px-2.5 py-1 text-xs',
            ].join(' ')}
          >
            <PixelBolt
              color={callout.type === 'perfect_streak' ? '#ff3b9a' : '#18e6d5'}
              className={isTv ? 'w-4 h-5 shrink-0' : 'w-3 h-3.5 shrink-0'}
            />
            <span>{calloutLabel(callout)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
