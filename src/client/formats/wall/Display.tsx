/**
 * Connecting Wall ("The Wall") Venue Display component (`/display` and `/dev`).
 *
 * - Open / locked: shows the 16 shuffled beveled arcade tiles in a crisp 4x4 grid plus
 *   each team's groups-found count (never which groups or tiles).
 * - Reveal: shows all 4 solved groups colour-coded with their connections and per-team results.
 */

import type { DisplayFormatProps } from '../contract';
import { getWallGroupTheme } from './wallTheme';

export function WallDisplay({
  question,
  phase,
  reveal,
  teamStatuses,
  teamResults,
}: DisplayFormatProps<'wall'>) {
  const isRevealed = phase === 'question_revealed' && reveal !== null;
  const maxPoints = question.groupCount * question.pointsPerGroup + question.clearBonus;

  const sortedResults = teamResults
    ? [...teamResults].sort((a, b) => b.marking.points - a.marking.points)
    : null;

  return (
    <div className="@container flex flex-col gap-4 @2xl:gap-5">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-block pixel-tag bg-brand-pink text-pub-ink px-2.5 py-0.5 text-[10px] @2xl:text-sm font-pixel font-bold uppercase tracking-wider -rotate-1">
            The Wall
          </span>
          <p className="mt-1.5 font-display text-lg @xl:text-2xl @3xl:text-4xl text-pub-ink pixel-shadow leading-tight">
            {isRevealed
              ? 'Solved Wall'
              : (question.prompt ?? 'Sort 16 tiles into 4 connected groups of 4.')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {phase === 'question_locked' && (
            <span className="pixel-tag bg-brand-amber text-ink-black px-3 py-1 font-pixel text-[10px] @2xl:text-sm font-bold uppercase tracking-wider -rotate-1">
              Locked
            </span>
          )}
          <span className="pixel-tag bg-ink-black px-3 py-1 font-pixel text-[10px] @2xl:text-sm font-bold uppercase text-brand-gold tabular-nums">
            {question.maxLives} lives · max {maxPoints} pts
          </span>
        </div>
      </div>

      {/* Main wall area */}
      {isRevealed ? (
        <div className="flex flex-col gap-2.5 @2xl:gap-3.5">
          {reveal.groups.map((g) => {
            const theme = getWallGroupTheme(g.groupIndex);
            return (
              <div key={g.groupIndex} className={`p-2.5 @2xl:p-3.5 ${theme.card}`}>
                <div className="mb-2 flex items-center gap-2">
                  <span
                    className={`h-3 w-3 @2xl:h-4 @2xl:w-4 border border-ink-black shrink-0 ${theme.dot}`}
                    aria-hidden="true"
                  />
                  <h3
                    className={`font-display text-sm @md:text-base @xl:text-2xl @3xl:text-3xl pixel-shadow leading-tight ${theme.heading}`}
                  >
                    {g.connection}
                  </h3>
                </div>
                <div className="grid grid-cols-4 gap-1.5 @xl:gap-3">
                  {g.tiles.map((tile) => (
                    <div
                      key={tile.id}
                      className={`min-w-0 px-1.5 py-2 @xl:py-3 text-center text-[11px] @md:text-xs @xl:text-xl @3xl:text-2xl font-bold uppercase tracking-tight leading-tight [overflow-wrap:anywhere] flex items-center justify-center ${theme.tileSolid}`}
                    >
                      {tile.text}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={[
            'grid grid-cols-4 gap-2 @xl:gap-3 @3xl:gap-3.5 transition-opacity',
            phase === 'question_locked' ? 'opacity-75' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {question.tiles.map((tile) => (
            <div
              key={tile.id}
              className="min-w-0 min-h-14 @xl:min-h-24 @3xl:min-h-30 pixel-frame-sm bg-[#372882] ![box-shadow:inset_0_3px_0_rgb(255_248_231/0.22),inset_0_-4px_0_#1a1147,4px_4px_0_0_#090617] px-1.5 py-2.5 @xl:px-3 @xl:py-4 flex items-center justify-center text-center text-xs @md:text-sm @xl:text-xl @3xl:text-3xl font-bold uppercase tracking-tight leading-tight text-pub-ink pixel-shadow [overflow-wrap:anywhere]"
            >
              {tile.text}
            </div>
          ))}
        </div>
      )}

      {/* Team results (at reveal) or safe groups-found count strip (during play) */}
      {isRevealed && sortedResults && sortedResults.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="font-pixel text-[10px] @2xl:text-sm uppercase tracking-wider text-pub-muted">
            Team results
          </div>
          <div className="grid grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-4 gap-2 @2xl:gap-3">
            {sortedResults.map((r) => {
              const foundCount = r.answer?.foundGroups.length ?? 0;
              const cleared = foundCount === question.groupCount;
              return (
                <div
                  key={r.teamId}
                  className={[
                    'flex items-center justify-between gap-2 pixel-frame-sm px-3 py-2 @2xl:px-4 @2xl:py-3',
                    cleared
                      ? 'bg-[#173b29] border-l-[5px] border-l-brand-green'
                      : r.marking.points > 0
                        ? 'bg-pub-elevated border-l-[5px] border-l-brand-gold'
                        : 'bg-[#1a133f]',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs @xl:text-lg @3xl:text-xl font-bold text-pub-ink">
                      {r.teamName}
                    </div>
                    <div className="font-mono text-[11px] @xl:text-base text-pub-muted tabular-nums">
                      {foundCount}/{question.groupCount} groups
                    </div>
                  </div>
                  <div
                    className={[
                      'shrink-0 font-display text-lg @xl:text-2xl @3xl:text-3xl pixel-shadow tabular-nums',
                      cleared
                        ? 'text-brand-green'
                        : r.marking.points > 0
                          ? 'text-brand-gold-bright'
                          : 'text-pub-muted',
                    ].join(' ')}
                  >
                    +{r.marking.points}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : teamStatuses.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="font-pixel text-[10px] @2xl:text-sm uppercase tracking-wider text-pub-muted">
            Groups found
          </div>
          <div className="flex flex-wrap gap-2 @2xl:gap-3">
            {teamStatuses.map((s) => {
              const count = s.progress?.count ?? 0;
              const max = s.progress?.max ?? question.groupCount;
              const cleared = count >= max && max > 0;
              return (
                <div
                  key={s.teamId}
                  className={[
                    'flex items-center gap-2 pixel-tag px-3 py-1.5 @2xl:px-4 @2xl:py-2 text-xs @xl:text-lg @3xl:text-2xl',
                    cleared
                      ? 'bg-[#173b29] text-pub-ink'
                      : s.locked
                        ? 'bg-[#17113b] text-pub-muted'
                        : 'bg-pub-elevated text-pub-ink',
                  ].join(' ')}
                >
                  <span className="font-bold truncate max-w-[140px] @2xl:max-w-[260px]">
                    {s.teamName}
                  </span>
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {Array.from({ length: max }, (_, idx) => (
                      <span
                        key={idx}
                        className={[
                          'h-2.5 w-2.5 @2xl:h-3.5 @2xl:w-3.5 border border-ink-black',
                          idx < count
                            ? cleared
                              ? 'bg-brand-green'
                              : 'bg-brand-gold'
                            : 'bg-[#120d2d]',
                        ].join(' ')}
                      />
                    ))}
                  </span>
                  <span className="font-pixel text-[10px] @2xl:text-base font-bold tabular-nums text-brand-gold">
                    {count}/{max}
                  </span>
                  {cleared && (
                    <span className="bg-brand-green text-ink-black border border-ink-black px-1.5 py-0.5 font-pixel text-[9px] @2xl:text-xs font-bold uppercase leading-none">
                      Cleared
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
