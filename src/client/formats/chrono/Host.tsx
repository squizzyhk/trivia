/**
 * Chronology ("Timeline") Host console UI (`/host` and `/dev`).
 *
 * Shows the authoritative chronological answer (with dates and host note) and
 * every team's submitted order with LIS in-sequence highlighting and quick
 * per-tier point overrides.
 */

import { getCorrectOrder, getInSequenceIds } from '../../../shared/formats/chrono/logic';
import type { Verdict } from '../../../shared/formats/contract';
import { Button } from '../../components/Button';
import type { HostFormatProps } from '../contract';

function verdictBadgeClass(verdict: Verdict): string {
  switch (verdict) {
    case 'correct':
      return 'bg-brand-green text-ink-black';
    case 'partial':
      return 'bg-brand-gold text-ink-black';
    case 'wrong':
      return 'bg-brand-red text-pub-ink';
    case 'none':
      return 'bg-ink-black text-pub-muted';
  }
}

export function ChronoHost({
  question,
  teams,
  answers,
  markings,
  phase,
  onOverride,
}: HostFormatProps<'chrono'>) {
  const canOverride = phase === 'question_locked' || phase === 'question_revealed';
  const sorted = getCorrectOrder(question);
  const byId = new Map(question.items.map((item) => [item.id, item]));
  const sortById = new Map(question.items.map((item) => [item.id, item.sortValue]));

  // Distinct score tiers offered as one-tap host overrides (e.g. 5, 3, 1, 0)
  const scoreTiers = Array.from(
    new Set([
      question.scoring.exact,
      question.scoring.oneOut,
      question.scoring.twoOut,
      0,
    ]),
  ).sort((a, b) => b - a);

  return (
    <div className="flex flex-col gap-4 text-sm">
      {/* Header & prompt */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-gold">
          Timeline · {question.timeSeconds}s
        </span>
        <span className="font-mono text-xs font-bold text-brand-teal">
          Scoring: {question.scoring.exact}/{question.scoring.oneOut}/{question.scoring.twoOut}/0
        </span>
      </div>

      <p className="font-bold text-base text-pub-ink leading-snug">{question.prompt}</p>

      {/* Authoritative correct order */}
      <div className="pixel-well border-l-[4px] border-l-brand-gold p-3">
        <div className="mb-2 flex items-center justify-between font-pixel text-[9px] font-bold uppercase tracking-wider text-brand-gold">
          <span>Correct order</span>
          <span>Earliest → Latest</span>
        </div>
        <ol className="flex flex-col gap-1.5 text-xs">
          {sorted.map((item, idx) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 border border-ink-black bg-pub-surface px-2.5 py-1.5"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="font-pixel text-[10px] text-pub-muted">{idx + 1}.</span>
                <span className="font-semibold text-pub-ink break-words">{item.label}</span>
              </span>
              <span className="shrink-0 font-pixel text-[10px] font-bold text-brand-gold tabular-nums">
                {item.displayDate}
              </span>
            </li>
          ))}
        </ol>
        {question.hostNote && (
          <p className="mt-2.5 border-t-2 border-ink-black pt-2 text-xs text-pub-muted">
            <span className="font-bold text-brand-teal">Host note:</span> {question.hostNote}
          </p>
        )}
      </div>

      {/* Per-team orders & override controls */}
      <div className="flex flex-col gap-2">
        <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
          Team orders ({teams.length})
        </div>

        {teams.length === 0 ? (
          <p className="text-xs text-pub-muted">No teams have joined yet.</p>
        ) : (
          teams.map((team) => {
            const ans = answers[team.id];
            const mark = markings[team.id];
            const hasOrder = Boolean(ans?.order && ans.order.length > 0);
            const inSeqIds = hasOrder
              ? getInSequenceIds(ans.order, sortById)
              : new Set<string>();

            return (
              <div
                key={team.id}
                className="flex flex-col gap-2 pixel-frame-sm bg-pub-elevated p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-bold text-pub-ink">{team.name}</span>
                    {ans?.locked ? (
                      <span className="border border-ink-black bg-brand-green text-ink-black px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none">
                        Locked
                      </span>
                    ) : hasOrder ? (
                      <span className="border border-ink-black bg-ink-black px-1.5 py-0.5 font-pixel text-[9px] uppercase text-pub-muted leading-none">
                        Draft
                      </span>
                    ) : (
                      <span className="text-[11px] text-pub-muted">Waiting</span>
                    )}
                    {team.awayCount > 0 && (
                      <span className="border border-ink-black bg-brand-amber px-1.5 py-0.5 text-[10px] font-bold text-ink-black leading-none">
                        left ×{team.awayCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {mark ? (
                      <span
                        className={[
                          'border border-ink-black px-2 py-0.5 font-pixel text-[10px] font-bold tabular-nums leading-none',
                          verdictBadgeClass(mark.verdict),
                        ].join(' ')}
                      >
                        {mark.points}/{mark.max}
                        {mark.overridden ? ' *' : ''}
                      </span>
                    ) : (
                      <span className="font-mono text-xs text-pub-muted">—</span>
                    )}
                  </div>
                </div>

                {/* Team's submitted order with dates and LIS coloring */}
                {hasOrder ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {ans.order.map((id, idx) => {
                      const item = byId.get(id);
                      const inSeq = inSeqIds.has(id);
                      return (
                        <span key={`${id}-${idx}`} className="inline-flex items-center gap-1">
                          <span
                            title={item ? `${item.label} (${item.displayDate})` : id}
                            className={[
                              'inline-flex items-center gap-1 border border-ink-black px-2 py-0.5 text-xs',
                              inSeq
                                ? 'bg-[#173b29] text-brand-green'
                                : 'bg-[#3c1121] text-[#ff8aa0]',
                            ].join(' ')}
                          >
                            <span className="font-mono font-semibold tabular-nums">
                              {item?.displayDate ?? id}
                            </span>
                            <span className="max-w-[100px] truncate text-[11px] opacity-80">
                              {item?.label}
                            </span>
                          </span>
                          {idx < ans.order.length - 1 && (
                            <span aria-hidden="true" className="text-xs text-pub-muted">
                              →
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-pub-muted italic">No order submitted yet</div>
                )}

                {mark?.detail && (
                  <div className="text-[11px] text-pub-muted">{mark.detail}</div>
                )}

                {/* Quick override buttons */}
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="mr-1 text-[11px] text-pub-muted">Set pts:</span>
                  {scoreTiers.map((pts) => {
                    const isCurrent = mark?.points === pts;
                    return (
                      <Button
                        key={pts}
                        size="sm"
                        disabled={!canOverride}
                        title={
                          canOverride
                            ? `Override ${team.name} to ${pts} points`
                            : 'Lock answers before overriding markings'
                        }
                        variant={
                          isCurrent
                            ? pts === question.scoring.exact
                              ? 'success'
                              : pts > 0
                                ? 'primary'
                                : 'danger'
                            : 'ghost'
                        }
                        onClick={() => onOverride(team.id, pts)}
                        className="!min-h-7 !px-2.5 !py-0.5 !text-xs"
                      >
                        {pts}
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
