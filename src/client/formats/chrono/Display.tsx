/**
 * Chronology ("Timeline") Venue Display UI (`/display` and `/dev`).
 *
 * - During open/locked play: shows the prompt and unordered items (never numbered,
 *   never leaking dates) plus the team locked-in strip.
 * - At reveal: shows the true chronological timeline with dates, earliest to latest,
 *   plus each team's awarded score and LIS detail.
 */

import type { Verdict } from '../../../shared/formats/contract';
import type { DisplayFormatProps } from '../contract';

function scoreBadgeClasses(verdict: Verdict): string {
  switch (verdict) {
    case 'correct':
      return 'bg-brand-green text-ink-black';
    case 'partial':
      return 'bg-brand-gold text-ink-black';
    case 'wrong':
      return 'bg-brand-red text-pub-ink';
    case 'none':
      return 'bg-[#120d2d] text-pub-muted';
  }
}

export function ChronoDisplay({
  question,
  phase,
  reveal,
  teamStatuses,
  teamResults,
}: DisplayFormatProps<'chrono'>) {
  const isRevealed = phase === 'question_revealed' && Boolean(reveal);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center pixel-tag bg-brand-gold text-ink-black px-3 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1">
          Timeline · Earliest to Latest
        </span>
        <span className="pixel-tag bg-ink-black px-2.5 py-1 font-pixel text-[10px] font-bold uppercase text-brand-teal">
          Up to {question.maxPoints} pts
        </span>
      </div>

      {/* Prompt */}
      <p className="font-display text-2xl sm:text-3xl leading-tight text-pub-ink pixel-shadow">
        {question.prompt}
      </p>

      {isRevealed && reveal ? (
        <div className="flex flex-col gap-4">
          {/* Revealed Timeline */}
          <div className="relative flex flex-col gap-2">
            <div className="flex items-center justify-between font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-gold">
              <span className="pixel-tag bg-brand-teal text-ink-black px-2.5 py-0.5">▲ Earliest</span>
              <span>Correct Timeline</span>
            </div>

            <ol className="relative flex flex-col gap-2 pl-4 before:absolute before:left-[6px] before:top-3 before:bottom-3 before:w-1 before:bg-brand-gold before:border-x before:border-ink-black">
              {reveal.correctOrder.map((item, idx) => (
                <li
                  key={item.id}
                  className="relative flex items-center justify-between gap-4 pixel-frame-sm bg-pub-elevated px-4 py-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[16px] h-3.5 w-3.5 border-2 border-ink-black bg-brand-pink"
                  />
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center border-2 border-ink-black bg-ink-black font-pixel text-xs font-bold tabular-nums text-brand-gold">
                      {idx + 1}
                    </span>
                    <span className="text-base sm:text-lg font-bold leading-snug text-pub-ink">
                      {item.label}
                    </span>
                  </div>
                  <span className="shrink-0 pixel-tag bg-stage-cream text-ink-black px-3 py-1 font-pixel text-xs sm:text-sm font-bold tabular-nums">
                    {item.displayDate}
                  </span>
                </li>
              ))}
            </ol>

            <div>
              <span className="inline-block pixel-tag bg-brand-pink text-pub-ink px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase">
                ▼ Latest
              </span>
            </div>
          </div>

          {/* Team scores */}
          {teamResults && teamResults.length > 0 && (
            <div className="pixel-well p-3.5">
              <div className="mb-2.5 font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
                Table scores
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[...teamResults]
                  .sort((a, b) => b.marking.points - a.marking.points)
                  .map((r) => (
                    <li
                      key={r.teamId}
                      className="flex items-center justify-between gap-3 pixel-frame-sm bg-pub-elevated px-3.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm sm:text-base font-bold text-pub-ink">
                          {r.teamName}
                        </div>
                        {r.marking.detail && (
                          <div className="truncate text-xs text-pub-muted">
                            {r.marking.detail}
                          </div>
                        )}
                      </div>
                      <span
                        className={[
                          'shrink-0 pixel-tag px-2.5 py-1 font-pixel text-xs sm:text-sm font-bold tabular-nums',
                          scoreBadgeClasses(r.marking.verdict),
                        ].join(' ')}
                      >
                        +{r.marking.points}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
            {phase === 'question_locked'
              ? 'Locked — answers are in'
              : 'Items to order (shown shuffled)'}
          </div>

          {/* Unordered items — deliberately unnumbered so no order is implied */}
          <ul className="grid grid-cols-1 gap-2.5">
            {question.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-3 pixel-frame-sm bg-pub-elevated px-4 py-3 text-base sm:text-xl font-bold text-pub-ink"
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 border-2 border-ink-black bg-brand-gold"
                />
                <span className="leading-snug">{item.label}</span>
              </li>
            ))}
          </ul>

          {/* Locked-in team status strip */}
          {teamStatuses.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {teamStatuses.map((s) => (
                <span
                  key={s.teamId}
                  className={[
                    'pixel-tag px-3 py-1 text-xs sm:text-sm font-bold transition-colors',
                    s.locked
                      ? 'bg-brand-green text-ink-black'
                      : 'bg-[#17113b] text-pub-muted',
                  ].join(' ')}
                >
                  {s.teamName} {s.locked ? '✓' : '…'}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
