/**
 * Progressive Clues ("Slow Reveal") Venue Display UI (T08).
 *
 * Stacks clues hardest-first with the active clue value prominent ("Worth 3"),
 * shows which teams have locked in without leaking correctness, and reveals
 * the answer + per-team breakdown at `question_revealed`.
 */

import type { DisplayFormatProps } from '../contract';

function formatPts(n: number): string {
  return `${n} ${n === 1 ? 'pt' : 'pts'}`;
}

export function CluesDisplay({
  question,
  phase,
  reveal,
  teamStatuses,
  teamResults,
}: DisplayFormatProps<'clues'>) {
  const lockedCount = teamStatuses.filter((s) => s.locked).length;
  const remainingClueCount = Math.max(0, question.totalClues - question.clues.length);

  return (
    <div className="flex flex-col gap-5">
      {/* Header: Category + arcade value ladder */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col items-start gap-1">
          <span className="pixel-tag bg-brand-teal text-ink-black px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1">
            Slow Reveal
          </span>
          <h2 className="font-display text-2xl lg:text-3xl text-pub-ink pixel-shadow leading-tight">
            {question.category}
          </h2>
        </div>

        {phase === 'question_open' && (
          <div className="flex items-center gap-3">
            {/* Value ladder */}
            <div className="hidden sm:flex items-center gap-1.5" aria-label="Value ladder">
              {question.values.map((val, idx) => {
                const isActive = idx === question.stageIndex;
                const isPast = idx < question.stageIndex;
                return (
                  <span
                    key={idx}
                    className={[
                      'inline-flex items-center justify-center border-2 border-ink-black px-2.5 py-1.5 font-pixel text-sm font-bold tabular-nums leading-none',
                      isActive
                        ? 'bg-brand-gold text-ink-black -translate-y-0.5 shadow-[3px_3px_0_0_#090617]'
                        : isPast
                          ? 'bg-[#130e2f] text-pub-muted/40 line-through'
                          : 'bg-pub-elevated text-pub-muted',
                    ].join(' ')}
                  >
                    {val}
                  </span>
                );
              })}
            </div>

            {/* Prominent current value marquee badge */}
            <div className="pixel-ribbon bg-brand-gold text-ink-black px-4 py-2 text-center rotate-1">
              <div className="font-display text-2xl lg:text-3xl leading-none tabular-nums">
                Worth {question.currentValue}
              </div>
              <div className="mt-1 font-pixel text-[9px] font-bold uppercase tracking-wider text-ink-black/80">
                Clue {question.stageIndex + 1} of {question.totalClues}
              </div>
            </div>
          </div>
        )}

        {phase === 'question_locked' && (
          <span className="pixel-tag bg-brand-amber text-ink-black px-4 py-1.5 font-pixel text-xs font-bold uppercase tracking-wider -rotate-1">
            Locked · Answers are in
          </span>
        )}

        {phase === 'question_revealed' && (
          <span className="pixel-tag bg-brand-green text-ink-black px-4 py-1.5 font-pixel text-xs font-bold uppercase tracking-wider rotate-1">
            Answer Revealed
          </span>
        )}
      </div>

      {/* Play / Locked view: stacking clues + mystery slots + lock-in strip */}
      {phase !== 'question_revealed' && (
        <>
          <ol className="flex flex-col gap-3">
            {question.clues.map((clue, idx) => {
              const isLatest = idx === question.clues.length - 1;
              const value = question.values[idx] ?? 0;
              return (
                <li
                  key={idx}
                  className={[
                    'flex items-stretch overflow-hidden transition-colors',
                    isLatest
                      ? 'pixel-frame-gold bg-[#32247a] text-pub-ink pixel-pop'
                      : 'pixel-frame-sm bg-[#1c1447] text-pub-muted',
                  ].join(' ')}
                >
                  <div
                    className={[
                      'shrink-0 flex flex-col items-center justify-center border-r-[3px] border-ink-black px-3.5 py-2.5 min-w-[70px] text-center tabular-nums',
                      isLatest
                        ? 'bg-brand-gold text-ink-black'
                        : 'bg-[#120d2d] text-brand-gold/80',
                    ].join(' ')}
                  >
                    <span className="font-display text-2xl leading-none">{value}</span>
                    <span className="font-pixel text-[9px] font-bold uppercase leading-none mt-0.5">
                      {value === 1 ? 'pt' : 'pts'}
                    </span>
                  </div>
                  <p
                    className={[
                      'px-4 py-3 leading-snug flex items-center',
                      isLatest ? 'text-lg lg:text-xl font-bold text-pub-ink' : 'text-base lg:text-lg font-medium',
                    ].join(' ')}
                  >
                    {clue}
                  </p>
                </li>
              );
            })}

            {/* Unrevealed future clue placeholders (NO clue text) */}
            {remainingClueCount > 0 && (
              <li className="flex flex-wrap gap-2 pt-0.5" aria-label="Upcoming clues">
                {Array.from({ length: remainingClueCount }, (_, offset) => {
                  const idx = question.clues.length + offset;
                  const val = question.values[idx] ?? 0;
                  return (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 border-2 border-dashed border-pub-border bg-[#140e35] px-3 py-1.5 font-pixel text-[10px] uppercase text-pub-muted"
                    >
                      <span className="text-pub-ink">? Clue {idx + 1}</span>
                      <span>·</span>
                      <span className="tabular-nums text-brand-gold">{formatPts(val)}</span>
                    </span>
                  );
                })}
              </li>
            )}
          </ol>

          {/* Team lock-in strip (shows who locked, never right/wrong) */}
          {teamStatuses.length > 0 && (
            <div className="flex flex-col gap-2 border-t-2 border-ink-black pt-3">
              <div className="flex items-center justify-between font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
                <span>Teams</span>
                <span className="tabular-nums font-bold text-brand-gold">
                  {lockedCount} / {teamStatuses.length} locked in
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {teamStatuses.map((s) => (
                  <span
                    key={s.teamId}
                    className={[
                      'inline-flex items-center gap-1.5 pixel-tag px-3 py-1 text-sm font-bold',
                      s.locked
                        ? 'bg-brand-green text-ink-black'
                        : 'bg-[#17113b] text-pub-muted',
                    ].join(' ')}
                  >
                    <span aria-hidden="true" className="font-pixel text-[10px]">
                      {s.locked ? '✓' : '□'}
                    </span>
                    <span className="truncate max-w-[180px]">{s.teamName}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Reveal view: punchy cream answer hero + clues recap + team results */}
      {phase === 'question_revealed' && reveal && (
        <div className="flex flex-col gap-4">
          <div className="pixel-frame-cream p-5 shadow-[6px_6px_0_0_#18e6d5] pixel-pop">
            <span className="inline-block border-2 border-ink-black bg-brand-pink px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tracking-widest text-pub-ink">
              The Answer Is
            </span>
            <div className="mt-2 font-display text-3xl lg:text-4xl text-ink-black leading-tight">
              {reveal.answer}
            </div>
            {reveal.explanation && (
              <p className="mt-2 text-sm lg:text-base font-semibold text-ink-black/80 leading-snug">
                {reveal.explanation}
              </p>
            )}
          </div>

          {/* Compact recap of all clues */}
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {reveal.clues.map((clue, idx) => (
              <li
                key={idx}
                className="pixel-well px-3 py-2 text-xs text-pub-muted leading-snug"
              >
                <span className="font-pixel text-[10px] font-bold text-brand-gold mr-1.5 tabular-nums">
                  {reveal.values[idx] ?? 0}pt:
                </span>
                {clue}
              </li>
            ))}
          </ol>

          {/* Per-team reveal results */}
          {teamResults && teamResults.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
                Team Results
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {teamResults.map((r) => {
                  const scored = r.marking.points > 0;
                  const stageNum =
                    r.answer?.lockedStage !== undefined ? r.answer.lockedStage + 1 : null;
                  return (
                    <li
                      key={r.teamId}
                      className={[
                        'flex items-center justify-between gap-3 pixel-frame-sm px-3.5 py-2.5',
                        scored
                          ? 'bg-[#173b29] border-l-[5px] border-l-brand-green'
                          : r.marking.verdict === 'wrong'
                            ? 'bg-[#361529] border-l-[5px] border-l-brand-red'
                            : 'bg-[#1a133f]',
                      ].join(' ')}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-pub-ink truncate">
                          {r.teamName}
                        </div>
                        <div className="text-xs text-pub-muted truncate">
                          {r.answer?.text ? `"${r.answer.text}"` : 'No answer'}
                          {stageNum !== null ? ` · Clue ${stageNum}` : ''}
                        </div>
                      </div>
                      <span
                        className={[
                          'shrink-0 font-display text-xl pixel-shadow tabular-nums',
                          scored
                            ? 'text-brand-green'
                            : r.marking.verdict === 'wrong'
                              ? 'text-brand-red'
                              : 'text-pub-muted',
                        ].join(' ')}
                      >
                        {scored ? `+${r.marking.points}` : '0'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
