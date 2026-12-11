/**
 * Classic ("Quick Squiz") Venue Display UI (`/display` and `/dev`).
 *
 * Uses CSS container queries (`@container`) so typography scales from the `/dev`
 * side-by-side preview pane up to 1920x1080 pub TV screens readable from 8 metres.
 * Never reveals answers or right/wrong markings before `question_revealed`.
 */

import type { DisplayFormatProps } from '../contract';

export function ClassicDisplay({
  question,
  phase,
  reveal,
  teamStatuses,
  teamResults,
}: DisplayFormatProps<'classic'>) {
  const lockedCount = teamStatuses.filter((t) => t.locked).length;
  const isRevealed = phase === 'question_revealed' && reveal !== null;
  const isLocked = phase === 'question_locked';

  return (
    <div className="@container flex flex-col gap-5 @3xl:gap-7">
      {/* Header metadata stamps */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 @3xl:gap-3">
          <span className="pixel-tag bg-brand-pink px-3 py-1 text-[11px] @3xl:px-5 @3xl:py-1.5 @3xl:text-base font-pixel font-bold uppercase tracking-wider text-pub-ink pixel-shadow -rotate-1">
            Quick Squiz
          </span>
          {question.category && (
            <span className="pixel-tag bg-brand-teal px-3 py-1 text-[11px] @3xl:px-4 @3xl:py-1.5 @3xl:text-base font-pixel font-bold uppercase text-ink-black rotate-1">
              {question.category}
            </span>
          )}
        </div>
        <span className="pixel-tag bg-ink-black px-3 py-1 @3xl:px-4 @3xl:py-1.5 font-pixel text-xs @3xl:text-xl font-bold uppercase tracking-wider text-brand-gold tabular-nums">
          {question.points} {question.points === 1 ? 'pt' : 'pts'}
        </span>
      </div>

      {/* Question prompt cue card */}
      <div className="pixel-frame-sm bg-[#2c206b] px-4 py-4 @3xl:px-7 @3xl:py-6 border-l-[6px] @3xl:border-l-[10px] border-l-brand-gold">
        <p className="font-display text-2xl @lg:text-3xl @3xl:text-5xl @5xl:text-6xl leading-tight text-pub-ink pixel-shadow">
          {question.prompt}
        </p>
      </div>

      {/* Locked notice (no answer yet) */}
      {isLocked && (
        <div className="pixel-frame bg-brand-amber text-ink-black px-5 py-3.5 @3xl:px-8 @3xl:py-5 -rotate-[0.5deg] pixel-pop">
          <div className="font-display text-xl @3xl:text-4xl leading-none">
            Locked. Answers are in.
          </div>
          <p className="mt-1 font-pixel text-[11px] @3xl:text-lg uppercase tracking-wider text-ink-black/80">
            Stand by for the reveal…
          </p>
        </div>
      )}

      {/* Open / Locked team lock-in strip (zero answer leakage) */}
      {!isRevealed && teamStatuses.length > 0 && (
        <div className="flex flex-col gap-2.5 @3xl:gap-3.5">
          <div className="flex items-center justify-between font-pixel text-[10px] @3xl:text-base uppercase tracking-wider text-pub-muted">
            <span>Teams locked in</span>
            <span className="font-bold tabular-nums text-brand-gold">
              {lockedCount} / {teamStatuses.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 @3xl:gap-3">
            {teamStatuses.map((team) => (
              <span
                key={team.teamId}
                className={[
                  'inline-flex items-center gap-2 pixel-tag px-3 py-1 text-xs @3xl:px-4 @3xl:py-2 @3xl:text-2xl font-bold transition-colors',
                  team.locked
                    ? 'bg-brand-green text-ink-black'
                    : 'bg-[#17113b] text-pub-muted',
                ].join(' ')}
              >
                <span
                  aria-hidden="true"
                  className="font-pixel text-[10px] @3xl:text-lg"
                >
                  {team.locked ? '✓' : '□'}
                </span>
                <span className="truncate max-w-[14rem] @3xl:max-w-[22rem]">
                  {team.teamName}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Reveal: punchy cream Quiplash answer placard + explanation + per-team results */}
      {isRevealed && (
        <div className="flex flex-col gap-4 @3xl:gap-6">
          <div className="pixel-frame-cream px-5 py-4 @3xl:px-8 @3xl:py-6 shadow-[6px_6px_0_0_#ff3b9a] pixel-pop">
            <span className="inline-block border-2 border-ink-black bg-brand-gold px-2.5 py-0.5 font-pixel text-[10px] @3xl:text-sm font-bold uppercase tracking-widest text-ink-black">
              Answer
            </span>
            <div className="mt-2 font-display text-3xl @lg:text-4xl @3xl:text-6xl text-ink-black leading-tight break-words">
              {reveal.answer}
            </div>
            {reveal.explanation && (
              <p className="mt-2 text-sm @lg:text-base @3xl:text-2xl font-semibold leading-snug text-ink-black/80">
                {reveal.explanation}
              </p>
            )}
          </div>

          {teamResults && teamResults.length > 0 && (
            <div className="grid grid-cols-1 @xl:grid-cols-2 gap-2.5 @3xl:gap-4">
              {teamResults.map((result) => {
                const isCorrect = result.marking.verdict === 'correct';
                const isWrong = result.marking.verdict === 'wrong';
                const answerText = result.answer?.text.trim() ?? '';
                return (
                  <div
                    key={result.teamId}
                    className={[
                      'flex items-center justify-between gap-3 pixel-frame-sm px-4 py-2.5 @3xl:px-5 @3xl:py-3.5',
                      isCorrect
                        ? 'bg-[#173b29] border-l-[6px] border-l-brand-green'
                        : isWrong
                          ? 'bg-[#361529] border-l-[6px] border-l-brand-red'
                          : 'bg-[#1a133f]',
                    ].join(' ')}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm @3xl:text-2xl text-pub-ink truncate">
                        {result.teamName}
                      </div>
                      <div className="text-xs @3xl:text-xl font-medium text-pub-muted truncate">
                        {answerText ? `"${answerText}"` : 'No answer'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 @3xl:gap-3 shrink-0">
                      <span
                        aria-label={result.marking.verdict}
                        className={[
                          'inline-flex h-7 w-7 @3xl:h-11 @3xl:w-11 items-center justify-center border-2 border-ink-black font-pixel text-xs @3xl:text-xl font-bold',
                          isCorrect
                            ? 'bg-brand-green text-ink-black'
                            : isWrong
                              ? 'bg-brand-red text-pub-ink'
                              : 'bg-ink-black text-pub-muted',
                        ].join(' ')}
                      >
                        {isCorrect ? '✓' : isWrong ? '✗' : '—'}
                      </span>
                      <span
                        className={[
                          'font-display text-lg @3xl:text-3xl pixel-shadow tabular-nums min-w-[2.5rem] text-right',
                          isCorrect ? 'text-brand-gold-bright' : 'text-pub-muted',
                        ].join(' ')}
                      >
                        +{result.marking.points}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
