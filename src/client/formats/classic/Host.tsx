/**
 * Classic ("Quick Squiz") Host Console UI (`/host` and `/dev`).
 *
 * Shows the full question, canonical answer, accepted variants, host notes,
 * and team submissions grouped by normalised text with one-tap Accept / Reject
 * per group for rapid marking review.
 */

import { useMemo } from 'react';
import {
  type ClassicSubmissionGroup,
  groupClassicSubmissions,
} from '../../../shared/formats/classic/logic';
import { normalizeAnswer } from '../../../shared/util/answer-match';
import { Button } from '../../components/Button';
import type { HostFormatProps } from '../contract';

function renderGroupBadge(group: ClassicSubmissionGroup, points: number, canOverride: boolean) {
  if (group.status === 'accepted') {
    return (
      <span className="inline-flex items-center gap-1 border border-ink-black bg-brand-green text-ink-black px-2 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none">
        Accepted (+{points})
        {!group.anyOverridden && !group.autoMatch.exact && group.autoMatch.matched && (
          <span>· fuzzy</span>
        )}
        {group.anyOverridden && <span>· override</span>}
      </span>
    );
  }

  if (group.status === 'rejected') {
    return (
      <span
        className={[
          'inline-flex items-center gap-1 border border-ink-black px-2 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none',
          group.isEmpty
            ? 'bg-[#120d2d] text-pub-muted'
            : 'bg-brand-red text-pub-ink',
        ].join(' ')}
      >
        {group.isEmpty ? 'No answer (0)' : 'Wrong (0)'}
        {group.anyOverridden && <span className="text-brand-gold">· override</span>}
      </span>
    );
  }

  if (group.status === 'mixed') {
    return (
      <span className="inline-flex items-center border border-ink-black bg-brand-amber text-ink-black px-2 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none">
        Mixed marks
      </span>
    );
  }

  // Pending (during question_open before lock): show live auto-match preview
  if (group.isEmpty) {
    return (
      <span className="inline-flex items-center border border-ink-black bg-[#120d2d] px-2 py-0.5 font-pixel text-[9px] uppercase text-pub-muted leading-none">
        Waiting
      </span>
    );
  }

  if (group.autoMatch.matched) {
    return (
      <span className="inline-flex items-center border border-ink-black bg-[#173b29] px-2 py-0.5 font-pixel text-[9px] font-bold text-brand-green leading-none">
        {group.autoMatch.exact ? 'Auto ✓' : 'Auto ~fuzzy'}
        {canOverride ? '' : ' (live)'}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center border border-ink-black bg-[#3c1121] px-2 py-0.5 font-pixel text-[9px] font-bold text-[#ff8aa0] leading-none">
      Auto ✗
    </span>
  );
}

export function ClassicHost({
  question,
  teams,
  answers,
  markings,
  phase,
  onOverride,
}: HostFormatProps<'classic'>) {
  const groups = useMemo(
    () => groupClassicSubmissions(teams, answers, markings, question),
    [teams, answers, markings, question],
  );

  const canOverride = phase === 'question_locked' || phase === 'question_revealed';
  const lockedCount = teams.filter((t) => Boolean(answers[t.id]?.locked)).length;
  const correctCount = teams.filter(
    (t) => markings[t.id] !== undefined && markings[t.id].points >= question.points && question.points > 0,
  ).length;
  const nonEmptyGroupCount = groups.filter((g) => !g.isEmpty).length;

  const extraAccepted = useMemo(() => {
    const canonicalNorm = normalizeAnswer(question.answer);
    const seen = new Set<string>([canonicalNorm]);
    const extras: string[] = [];
    for (const acc of question.accepted) {
      const n = normalizeAnswer(acc);
      if (n && !seen.has(n)) {
        seen.add(n);
        extras.push(acc);
      } else if (acc.trim().toLowerCase() !== question.answer.trim().toLowerCase() && !extras.includes(acc)) {
        extras.push(acc);
      }
    }
    return extras;
  }, [question.answer, question.accepted]);

  const applyGroupOverride = (group: ClassicSubmissionGroup, points: number) => {
    for (const teamId of group.teamIds) {
      onOverride(teamId, points);
    }
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      {/* Header & question details */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-pixel text-[10px] uppercase tracking-wider">
        <span className="font-bold text-brand-gold">
          Quick Squiz{question.category ? ` · ${question.category}` : ''}
        </span>
        <span className="text-brand-teal tabular-nums">
          {question.points} pts · {question.timeSeconds}s
        </span>
      </div>

      <p className="text-pub-ink font-bold text-base leading-snug">{question.prompt}</p>

      {/* Authoritative answer & host notes */}
      <div className="pixel-well border-l-[4px] border-l-brand-gold p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-pixel text-[9px] font-bold uppercase tracking-wider text-brand-gold">
            Canonical answer
          </span>
          {extraAccepted.length > 0 && (
            <span className="text-[11px] text-pub-muted">
              Also accepts: {extraAccepted.join(', ')}
            </span>
          )}
        </div>
        <div className="mt-1 font-display text-2xl text-brand-gold-bright pixel-shadow">
          {question.answer}
        </div>
        {question.hostNote && (
          <p className="mt-1.5 text-xs text-pub-ink/90">
            <span className="font-bold text-brand-teal">Host note: </span>
            {question.hostNote}
          </p>
        )}
        {question.explanation && (
          <p className="mt-1 text-xs text-pub-muted">{question.explanation}</p>
        )}
      </div>

      {/* Grouped submissions review header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink-black pt-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-ink">
            Grouped submissions
          </span>
          <span className="text-pub-muted tabular-nums font-semibold">
            {nonEmptyGroupCount} {nonEmptyGroupCount === 1 ? 'group' : 'groups'}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs text-pub-muted tabular-nums font-semibold">
          <span>
            Locked {lockedCount}/{teams.length}
          </span>
          {canOverride && (
            <span className="text-brand-green font-bold">
              Correct {correctCount}/{teams.length}
            </span>
          )}
        </div>
      </div>

      {phase === 'question_locked' && (
        <div className="pixel-tag bg-brand-gold text-ink-black px-3 py-1.5 text-xs font-bold">
          Marking review — one tap accepts or rejects an entire group before reveal.
        </div>
      )}

      {/* Group list */}
      {teams.length === 0 ? (
        <p className="pixel-well px-3 py-4 text-center text-xs text-pub-muted">
          No teams in the room yet.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {groups.map((group) => {
            const isAccepted = group.status === 'accepted';
            const isRejected = group.status === 'rejected';
            const teamLabel = group.teamIds.length === 1 ? '1 team' : `${group.teamIds.length} teams`;

            return (
              <div
                key={group.key}
                className={[
                  'pixel-frame-sm p-3 transition-colors',
                  isAccepted
                    ? 'bg-[#173b29] border-l-[5px] border-l-brand-green'
                    : isRejected && !group.isEmpty
                      ? 'bg-[#361529] border-l-[5px] border-l-brand-red'
                      : 'bg-pub-elevated',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={[
                          'font-bold text-base break-words',
                          group.isEmpty ? 'italic text-pub-muted' : 'text-pub-ink',
                        ].join(' ')}
                      >
                        {group.isEmpty ? 'No answer' : `"${group.displayText}"`}
                      </span>
                      <span className="border border-ink-black bg-ink-black px-2 py-0.5 font-pixel text-[9px] text-pub-muted tabular-nums leading-none">
                        {teamLabel}
                      </span>
                      {renderGroupBadge(group, question.points, canOverride)}
                    </div>

                    {!group.isEmpty && group.normalized && (
                      <div className="mt-0.5 text-[11px] font-mono text-pub-muted">
                        normalised: {group.normalized}
                        {group.rawVariants.length > 1 && (
                          <span className="font-sans">
                            {' '}
                            · spellings: {group.rawVariants.map((v) => `"${v}"`).join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* One-tap accept / reject for the whole group */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant={isAccepted ? 'success' : 'secondary'}
                      disabled={!canOverride}
                      title={
                        canOverride
                          ? `Accept for all ${teamLabel} (+${question.points})`
                          : 'Lock the question to review markings'
                      }
                      onClick={() => applyGroupOverride(group, question.points)}
                    >
                      Accept +{question.points}
                    </Button>
                    <Button
                      size="sm"
                      variant={isRejected && canOverride ? 'danger' : 'ghost'}
                      disabled={!canOverride}
                      title={
                        canOverride
                          ? `Reject for all ${teamLabel} (0 pts)`
                          : 'Lock the question to review markings'
                      }
                      onClick={() => applyGroupOverride(group, 0)}
                    >
                      Reject 0
                    </Button>
                  </div>
                </div>

                {/* Teams in this group */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {group.entries.map(({ team, answer, marking }) => {
                    const rawTrimmed = answer?.text.trim() ?? '';
                    const differs = !group.isEmpty && rawTrimmed !== group.displayText;
                    return (
                      <span
                        key={team.id}
                        className="inline-flex items-center gap-1.5 border border-ink-black bg-[#120d2d] px-2 py-0.5 text-xs font-medium text-pub-ink"
                      >
                        <span
                          className={[
                            'h-2 w-2 border border-ink-black',
                            answer?.locked
                              ? 'bg-brand-green'
                              : rawTrimmed
                                ? 'bg-brand-gold'
                                : 'bg-pub-muted/60',
                          ].join(' ')}
                          title={
                            answer?.locked
                              ? 'Locked in'
                              : rawTrimmed
                                ? 'Live draft'
                                : 'No answer'
                          }
                        />
                        <span className="truncate max-w-[10rem]">{team.name}</span>
                        {differs && (
                          <span className="text-[10px] text-pub-muted">
                            (&ldquo;{rawTrimmed}&rdquo;)
                          </span>
                        )}
                        {group.status === 'mixed' && marking && (
                          <span className="text-[10px] font-mono text-brand-gold">
                            {marking.points}pt
                          </span>
                        )}
                        {team.awayCount > 0 && (
                          <span
                            className="bg-brand-amber px-1 text-[10px] font-bold text-ink-black"
                            title="Team left the app during an open question"
                          >
                            left ×{team.awayCount}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
