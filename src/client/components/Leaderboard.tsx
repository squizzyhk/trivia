/**
 * Shared Leaderboard component — preserves frozen T01 prop contract.
 * Features game-show arcade podium pedestals, bouncing pixel crown for #1,
 * falling square pixel confetti, and deterministic pixel contestant avatars.
 */

import type { TeamScore } from '../../shared/types';
import { PixelAvatar, PixelCrown } from './PixelArt';

export interface LeaderboardProps {
  scores: TeamScore[];
  /** Team ID to highlight (e.g. current team on `/play`). */
  highlightTeamId?: string;
  /** Render top-3 podium callout above the table (used on `final`). */
  podium?: boolean;
  /** Density preset: compact for host/phone, tv for 16:9 venue display. */
  variant?: 'compact' | 'tv';
  /** Display round points column alongside total score. */
  showRoundPoints?: boolean;
  className?: string;
}

function podiumStyleForRank(rank: number): {
  card: string;
  band: string;
  badge: string;
  score: string;
  pedestalPad: string;
} {
  if (rank === 1) {
    return {
      card: 'bg-[#2e1f6e] ![box-shadow:inset_0_0_0_3px_#ffd426,6px_6px_0_0_#090617]',
      band: 'bg-brand-gold text-ink-black',
      badge: 'bg-ink-black text-brand-gold',
      score: 'text-brand-gold-bright',
      pedestalPad: 'sm:pb-7',
    };
  }
  if (rank === 2) {
    return {
      card: 'bg-[#251b5c] ![box-shadow:inset_0_0_0_3px_#18e6d5,5px_5px_0_0_#090617]',
      band: 'bg-brand-teal text-ink-black',
      badge: 'bg-ink-black text-brand-teal',
      score: 'text-brand-teal',
      pedestalPad: 'sm:pb-3',
    };
  }
  return {
    card: 'bg-[#271954] ![box-shadow:inset_0_0_0_3px_#ff3b9a,5px_5px_0_0_#090617]',
    band: 'bg-brand-pink text-pub-ink',
    badge: 'bg-ink-black text-brand-pink',
    score: 'text-pub-ink',
    pedestalPad: '',
  };
}

function rankPlateClass(rank: number): string {
  if (rank === 1) return 'bg-brand-gold text-ink-black';
  if (rank === 2) return 'bg-brand-teal text-ink-black';
  if (rank === 3) return 'bg-brand-pink text-pub-ink';
  return 'bg-[#120d2d] text-brand-gold';
}

function podiumOrderClass(index: number, count: number): string {
  if (count !== 3) return '';
  if (index === 0) return 'sm:order-2';
  if (index === 1) return 'sm:order-1';
  return 'sm:order-3';
}

function PodiumFlourish() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-2 h-20 overflow-hidden z-10">
      {Array.from({ length: 14 }, (_, index) => (
        <span
          key={index}
          className="podium-spark"
          style={{
            left: `${3 + index * 7}%`,
            animationDelay: `${(index * 0.13) % 1.2}s`,
          }}
        />
      ))}
    </div>
  );
}

export function Leaderboard({
  scores,
  highlightTeamId,
  podium = false,
  variant = 'compact',
  showRoundPoints = false,
  className = '',
}: LeaderboardProps) {
  const isTv = variant === 'tv';

  if (scores.length === 0) {
    return (
      <div
        className={[
          'pixel-well text-pub-muted text-center font-pixel uppercase tracking-wider',
          isTv ? 'py-12 text-2xl' : 'py-6 text-xs',
          className,
        ].join(' ')}
      >
        No teams on the board yet.
      </div>
    );
  }

  const winners = podium ? scores.filter((s) => s.rank <= 3) : [];
  const medals =
    winners.length <= 6
      ? winners.map((s) => [s])
      : [1, 2, 3].map((rank) => winners.filter((s) => s.rank === rank)).filter((group) => group.length);

  return (
    <div className={['flex flex-col', isTv ? 'gap-6' : 'gap-4', className].filter(Boolean).join(' ')}>
      {medals.length > 0 && (
        <div className="relative">
          {isTv && <PodiumFlourish />}
          <div
            className={[
              'grid grid-cols-1 items-end',
              medals.length === 1 ? '' : medals.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
              isTv ? 'gap-5 pt-9' : 'gap-3 pt-6',
            ].join(' ')}
          >
            {medals.map((group, index) => {
              const entry = group[0];
              const style = podiumStyleForRank(entry.rank);
              const highlighted = group.some((s) => s.teamId === highlightTeamId);
              const isChamp = entry.rank === 1;
              return (
                <div
                  key={entry.teamId}
                  className={[
                    'relative border-[3px] border-ink-black text-center podium-rise flex flex-col',
                    style.card,
                    medals.every((g, i) => g[0].rank === i + 1) ? podiumOrderClass(index, medals.length) : '',
                    highlighted ? 'outline-3 outline-offset-2 outline-brand-gold-bright' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ animationDelay: `${index * 90}ms` }}
                >
                  {isChamp && (
                    <div
                      className={[
                        'absolute left-1/2 -translate-x-1/2 pixel-bob',
                        isTv ? '-top-11' : '-top-7',
                      ].join(' ')}
                    >
                      <PixelCrown className={isTv ? 'w-14 h-10' : 'w-9 h-6'} />
                    </div>
                  )}

                  {/* Colored header ribbon inside pedestal */}
                  <div
                    className={[
                      'border-b-[3px] border-ink-black flex items-center justify-center',
                      style.band,
                      isTv ? 'py-1.5 px-4' : 'py-1 px-2.5',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'inline-flex items-center justify-center font-pixel font-bold tabular-nums border border-ink-black',
                        isTv ? 'px-3 py-0.5 text-lg' : 'px-2 py-0.5 text-[11px]',
                        style.badge,
                      ].join(' ')}
                    >
                      #{entry.rank}
                    </span>
                  </div>

                  <div
                    className={[
                      'flex flex-col items-center',
                      isTv ? 'px-5 pt-4 pb-5' : 'px-3 pt-3 pb-3.5',
                      style.pedestalPad,
                    ].join(' ')}
                  >
                    {group.length === 1 && (
                      <PixelAvatar
                        seed={entry.teamName}
                        className={isTv ? 'w-12 h-12 mb-2 shadow-[3px_3px_0_0_#090617]' : 'w-8 h-8 mb-1.5 shadow-[2px_2px_0_0_#090617]'}
                      />
                    )}
                    <div
                      className={[
                        'font-display text-pub-ink pixel-shadow truncate max-w-full',
                        isTv ? 'text-3xl lg:text-4xl' : 'text-lg',
                      ].join(' ')}
                    >
                      {group.length === 1
                        ? entry.teamName
                        : group.length > 3
                          ? `${group.length} teams tied`
                          : group.map((s) => s.teamName).join(' · ')}
                    </div>
                    <div
                      className={[
                        'font-display tabular-nums leading-none mt-1.5 pixel-shadow-md',
                        isTv ? 'text-5xl lg:text-6xl' : 'text-2xl',
                        style.score,
                      ].join(' ')}
                    >
                      {entry.total}
                      <span
                        className={[
                          'font-pixel text-pub-muted ml-1.5 [text-shadow:none]',
                          isTv ? 'text-base' : 'text-[10px]',
                        ].join(' ')}
                      >
                        pts
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ol
        className={[
          isTv && scores.length > 8
            ? `grid ${scores.length > 16 ? 'grid-cols-3' : 'grid-cols-2'}`
            : 'flex flex-col',
          isTv ? 'gap-2.5' : 'gap-2',
        ].join(' ')}
      >
        {scores.map((entry) => {
          const highlighted = highlightTeamId === entry.teamId;
          const isLeader = entry.rank === 1;
          return (
            <li
              key={entry.teamId}
              data-rank={entry.rank}
              className={[
                'flex items-stretch justify-between gap-3 pixel-frame-sm overflow-hidden transition-colors',
                isTv ? 'text-3xl' : 'text-sm',
                highlighted
                  ? 'bg-[#3c2a8c] ![box-shadow:inset_0_0_0_2px_#ffd426,3px_3px_0_0_#090617] text-pub-ink'
                  : isLeader
                    ? 'bg-[#2f2272] text-pub-ink'
                    : 'bg-pub-surface text-pub-ink',
              ].join(' ')}
            >
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <span
                  className={[
                    'self-stretch flex items-center justify-center font-pixel font-bold shrink-0 tabular-nums border-r-2 border-ink-black',
                    isTv ? 'w-20 text-2xl px-2' : 'w-11 text-xs px-1.5',
                    rankPlateClass(entry.rank),
                  ].join(' ')}
                >
                  #{entry.rank}
                </span>
                <PixelAvatar
                  seed={entry.teamName}
                  className={isTv ? 'w-10 h-10 my-2' : 'w-6 h-6 my-2'}
                />
                <span className="font-bold truncate py-2">{entry.teamName}</span>
                {highlighted && (
                  <span
                    className={[
                      'shrink-0 pixel-tag bg-brand-pink text-pub-ink font-pixel font-bold uppercase tracking-wider leading-none -rotate-2',
                      isTv ? 'px-2.5 py-1 text-sm' : 'px-1.5 py-0.5 text-[9px]',
                    ].join(' ')}
                  >
                    You
                  </span>
                )}
              </div>

              <div
                className={[
                  'flex items-center shrink-0 tabular-nums',
                  isTv ? 'gap-4 pr-5' : 'gap-2 pr-3',
                ].join(' ')}
              >
                {showRoundPoints && (
                  <span
                    className={[
                      'border-2 border-ink-black bg-[#120d2d] font-pixel font-bold leading-none',
                      entry.roundTotal > 0 ? 'text-brand-green' : 'text-pub-muted',
                      isTv ? 'px-3 py-1.5 text-base' : 'px-1.5 py-1 text-[10px]',
                    ].join(' ')}
                  >
                    {entry.roundTotal >= 0 ? `+${entry.roundTotal}` : entry.roundTotal}
                  </span>
                )}
                <span
                  className={[
                    'font-display text-right pixel-shadow',
                    isTv
                      ? 'min-w-[4.5rem] text-4xl text-brand-gold-bright'
                      : 'min-w-[2.25rem] text-lg text-brand-gold',
                  ].join(' ')}
                >
                  {entry.total}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
