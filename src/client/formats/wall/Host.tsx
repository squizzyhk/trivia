/**
 * Connecting Wall ("The Wall") Host Console component (`/host` and `/dev`).
 *
 * Shows the complete solved wall (all 4 colour-coded groups + connections + host note)
 * and live per-team progress (which groups solved, lives remaining, wrong guesses,
 * cleared/frozen status) with quick point override controls.
 */

import { Button } from '../../components/Button';
import type { HostFormatProps } from '../contract';
import { getWallGroupTheme } from './wallTheme';

export function WallHost({
  question,
  teams,
  answers,
  markings,
  phase,
  onOverride,
}: HostFormatProps<'wall'>) {
  const canOverride = phase === 'question_locked' || phase === 'question_revealed';
  const groupCount = question.groups.length;
  const maxPoints = groupCount * question.pointsPerGroup + question.clearBonus;

  const clearedCount = teams.filter(
    (t) => (answers[t.id]?.foundGroups.length ?? 0) >= groupCount,
  ).length;
  const frozenCount = teams.filter((t) => {
    const ans = answers[t.id];
    return Boolean(ans && ans.foundGroups.length < groupCount && ans.livesLeft <= 0);
  }).length;

  return (
    <div className="flex flex-col gap-4 text-sm">
      {/* Rules summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-pink">
          Solved Wall
        </span>
        <span className="text-xs font-semibold text-pub-muted tabular-nums">
          {question.pointsPerGroup} pt/group · +{question.clearBonus} clear (max {maxPoints}) ·{' '}
          {question.lives} lives
        </span>
      </div>

      {/* Solved groups */}
      <div className="flex flex-col gap-2">
        {question.groups.map((group, groupIndex) => {
          const theme = getWallGroupTheme(groupIndex);
          return (
            <div key={groupIndex} className={`p-2.5 ${theme.card}`}>
              <div className="mb-1.5 flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 border border-ink-black shrink-0 ${theme.dot}`}
                  aria-hidden="true"
                />
                <span className={`text-xs font-bold leading-snug ${theme.heading}`}>
                  {group.connection}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {group.tiles.map((tile) => (
                  <div
                    key={tile}
                    className={`min-w-0 px-1 py-1 text-center text-[11px] font-bold uppercase tracking-tight leading-tight [overflow-wrap:anywhere] ${theme.tileSolid}`}
                  >
                    {tile}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {question.hostNote && (
        <div className="pixel-well px-3 py-2 text-xs text-pub-muted">
          <span className="font-bold text-brand-teal">Host note: </span>
          {question.hostNote}
        </div>
      )}

      {/* Per-team progress & marking overrides */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
            Team progress ({teams.length})
          </span>
          <span className="text-xs font-semibold text-pub-muted tabular-nums">
            {clearedCount} cleared · {frozenCount} frozen
          </span>
        </div>

        {teams.length === 0 ? (
          <div className="pixel-well px-3 py-4 text-center text-xs text-pub-muted">
            No teams in the room yet.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {teams.map((team) => {
              const ans = answers[team.id];
              const mark = markings[team.id];
              const foundByGroup = new Map(
                (ans?.foundGroups ?? []).map((fg) => [fg.groupIndex, fg]),
              );
              const foundCount = foundByGroup.size;
              const livesLeft = ans?.livesLeft ?? question.lives;
              const wrongCount = ans?.wrongGuesses.length ?? 0;
              const cleared = foundCount >= groupCount;
              const frozen = !cleared && livesLeft <= 0;

              const computedPoints =
                foundCount * question.pointsPerGroup + (cleared ? question.clearBonus : 0);
              const currentPoints = mark ? mark.points : computedPoints;

              return (
                <div
                  key={team.id}
                  className="flex flex-col gap-2 pixel-frame-sm bg-pub-elevated px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-pub-ink truncate">
                          {team.name}
                        </span>
                        {!team.connected && (
                          <span className="border border-ink-black bg-ink-black px-1.5 py-0.5 font-pixel text-[9px] uppercase text-pub-muted leading-none">
                            Offline
                          </span>
                        )}
                        {cleared ? (
                          <span className="border border-ink-black bg-brand-green px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase text-ink-black leading-none">
                            Cleared
                          </span>
                        ) : frozen ? (
                          <span className="border border-ink-black bg-brand-red px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase text-pub-ink leading-none">
                            Frozen
                          </span>
                        ) : ans?.locked ? (
                          <span className="border border-ink-black bg-ink-black px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase text-pub-muted leading-none">
                            Locked
                          </span>
                        ) : null}
                      </div>

                      {/* Colour-coded pips showing exactly which groups this team found */}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-pub-muted">
                        <div className="flex items-center gap-1">
                          {question.groups.map((g, gIdx) => {
                            const theme = getWallGroupTheme(gIdx);
                            const solved = foundByGroup.get(gIdx);
                            return (
                              <span
                                key={gIdx}
                                title={`${g.connection}: ${
                                  solved
                                    ? solved.autoCompleted
                                      ? 'Auto-completed'
                                      : 'Found'
                                    : 'Not found'
                                }`}
                                className={[
                                  'h-3 w-3 border border-ink-black transition-colors',
                                  solved ? theme.dot : 'bg-[#120d2d]',
                                ].join(' ')}
                              />
                            );
                          })}
                        </div>
                        <span className="tabular-nums">
                          {foundCount}/{groupCount} groups · {livesLeft}/{question.lives} lives
                          {wrongCount > 0 ? ` · ${wrongCount} wrong` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-bold tabular-nums text-brand-gold">
                        {currentPoints}/{mark?.max ?? maxPoints}
                      </div>
                      {mark?.overridden && (
                        <div className="text-[10px] uppercase tracking-wider text-brand-teal">
                          Override
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Compact override controls */}
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Decrease ${team.name} points`}
                      disabled={!canOverride || currentPoints <= 0}
                      title={canOverride ? 'Decrease points by 1' : 'Lock answers before overriding markings'}
                      onClick={() => onOverride(team.id, Math.max(0, currentPoints - 1))}
                      className="px-2 min-h-7 text-xs"
                    >
                      −1
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Increase ${team.name} points`}
                      disabled={!canOverride || currentPoints >= maxPoints}
                      title={canOverride ? 'Increase points by 1' : 'Lock answers before overriding markings'}
                      onClick={() => onOverride(team.id, Math.min(maxPoints, currentPoints + 1))}
                      className="px-2 min-h-7 text-xs"
                    >
                      +1
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canOverride}
                      title={canOverride ? 'Set 0 points' : 'Lock answers before overriding markings'}
                      onClick={() => onOverride(team.id, 0)}
                      className="px-2 min-h-7 text-xs"
                    >
                      0
                    </Button>
                    <Button
                      size="sm"
                      variant="success"
                      disabled={!canOverride}
                      title={
                        canOverride
                          ? `Set full ${maxPoints} points`
                          : 'Lock answers before overriding markings'
                      }
                      onClick={() => onOverride(team.id, maxPoints)}
                      className="px-2.5 min-h-7 text-xs"
                    >
                      +{maxPoints}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
