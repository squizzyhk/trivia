/**
 * Progressive Clues ("Slow Reveal") Host console UI (T08).
 *
 * Shows all four clues with live stage status, the authoritative answer & host note,
 * when each team locked in, grouped normalized answer review, and one-tap overrides.
 */

import { normalizeAnswer } from '../../../shared/util/answer-match';
import { Button } from '../../components/Button';
import type { HostFormatProps } from '../contract';

function formatPts(n: number): string {
  return `${n} ${n === 1 ? 'pt' : 'pts'}`;
}

interface AnswerGroup {
  normalized: string;
  sampleText: string;
  teamIds: string[];
  teamNames: string[];
}

export function CluesHost({
  question,
  teams,
  answers,
  markings,
  phase,
  stageIndex,
  onOverride,
}: HostFormatProps<'clues'>) {
  const lockedCount = teams.filter((t) => answers[t.id]?.locked).length;
  const lastStage = Math.max(0, question.clues.length - 1);

  const stageValueForTeam = (teamId: string): number => {
    const ans = answers[teamId];
    const stage = ans?.lockedStage ?? lastStage;
    return question.values[stage] ?? 0;
  };

  // Group submitted answers by normalized text for fast host marking review.
  const showGroupedReview = phase === 'question_locked' || phase === 'question_revealed';
  const groups: AnswerGroup[] = [];
  if (showGroupedReview) {
    const byNorm = new Map<string, AnswerGroup>();
    for (const team of teams) {
      const text = answers[team.id]?.text?.trim() ?? '';
      if (!text) continue;
      const norm = normalizeAnswer(text) || text.toLowerCase();
      const existing = byNorm.get(norm);
      if (existing) {
        existing.teamIds.push(team.id);
        existing.teamNames.push(team.name);
      } else {
        const group: AnswerGroup = {
          normalized: norm,
          sampleText: text,
          teamIds: [team.id],
          teamNames: [team.name],
        };
        byNorm.set(norm, group);
        groups.push(group);
      }
    }
  }

  const acceptGroup = (group: AnswerGroup) => {
    for (const teamId of group.teamIds) {
      onOverride(teamId, stageValueForTeam(teamId));
    }
  };

  const rejectGroup = (group: AnswerGroup) => {
    for (const teamId of group.teamIds) {
      onOverride(teamId, 0);
    }
  };

  const extraAccepted = question.accepted.filter(
    (a) => normalizeAnswer(a) !== normalizeAnswer(question.answer),
  );

  return (
    <div className="flex flex-col gap-3.5 text-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 font-pixel text-[10px] uppercase">
        <span className="font-bold text-brand-teal">
          Slow Reveal · {question.category}
        </span>
        <span className="text-pub-muted tabular-nums">
          Clue {Math.min(stageIndex + 1, question.clues.length)}/{question.clues.length} ·{' '}
          {lockedCount}/{teams.length} locked
        </span>
      </div>

      {/* Authoritative answer card */}
      <div className="pixel-well border-l-[4px] border-l-brand-gold p-3 flex flex-col gap-1">
        <div className="font-pixel text-[9px] uppercase tracking-wider text-brand-gold">Answer</div>
        <div className="font-display text-2xl text-brand-gold-bright pixel-shadow leading-tight">
          {question.answer}
        </div>
        {extraAccepted.length > 0 && (
          <div className="text-xs text-pub-muted">
            Also accept:{' '}
            <span className="font-semibold text-pub-ink">{extraAccepted.join(', ')}</span>
          </div>
        )}
        {question.hostNote && (
          <p className="mt-0.5 text-xs text-pub-muted leading-snug">
            <span className="font-bold text-brand-teal">Host note:</span> {question.hostNote}
          </p>
        )}
        {question.explanation && (
          <p className="text-xs text-pub-muted leading-snug">
            <span className="font-bold text-pub-ink/90">Reveal note:</span>{' '}
            {question.explanation}
          </p>
        )}
      </div>

      {/* All four clues with stage status */}
      <div className="flex flex-col gap-1.5">
        <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
          All Clues
        </div>
        <ol className="flex flex-col gap-1.5">
          {question.clues.map((clue, idx) => {
            const val = question.values[idx] ?? 0;
            const isLive = phase === 'question_open' && idx === stageIndex;
            const isShown =
              phase === 'question_locked' ||
              phase === 'question_revealed' ||
              (phase === 'question_open' && idx < stageIndex);

            return (
              <li
                key={idx}
                className={[
                  'border-2 border-ink-black px-3 py-2 text-xs leading-snug flex items-start gap-2',
                  isLive
                    ? 'bg-[#352680] text-pub-ink shadow-[inset_3px_0_0_0_#ffd426,2px_2px_0_0_#090617]'
                    : isShown
                      ? 'bg-pub-elevated text-pub-ink/90'
                      : 'bg-[#161036] text-pub-muted',
                ].join(' ')}
              >
                <span className="shrink-0 font-pixel text-[10px] font-bold text-brand-gold tabular-nums">
                  C{idx + 1} ({val}pt)
                </span>
                <span className="flex-1">{clue}</span>
                <span
                  className={[
                    'shrink-0 border border-ink-black px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none',
                    isLive
                      ? 'bg-brand-gold text-ink-black'
                      : isShown
                        ? 'bg-pub-surface text-pub-muted'
                        : 'bg-ink-black text-pub-muted/70',
                  ].join(' ')}
                >
                  {isLive ? 'Live' : isShown ? 'Shown' : 'Next'}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Grouped answer review (at question_locked / question_revealed) */}
      {showGroupedReview && groups.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
            Grouped Answers ({groups.length})
          </div>
          <div className="flex flex-col gap-1.5">
            {groups.map((group) => {
              const allScored = group.teamIds.every((id) => (markings[id]?.points ?? 0) > 0);
              return (
                <div
                  key={group.normalized}
                  className="flex items-center justify-between gap-2 pixel-well px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-pub-ink truncate">
                        &ldquo;{group.sampleText}&rdquo;
                      </span>
                      <span className="shrink-0 border border-ink-black bg-pub-elevated px-1.5 py-0.5 font-pixel text-[9px] text-brand-gold tabular-nums leading-none">
                        ×{group.teamIds.length}
                      </span>
                    </div>
                    <div className="text-[11px] text-pub-muted truncate">
                      {group.teamNames.join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant={allScored ? 'secondary' : 'success'}
                      onClick={() => acceptGroup(group)}
                    >
                      Accept
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => rejectGroup(group)}>
                      0
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Per-team status, lock timing, and individual overrides */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
          <span>Teams &amp; Lock Timing</span>
          <span className="tabular-nums">
            {lockedCount}/{teams.length} locked
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {teams.map((team) => {
            const ans = answers[team.id];
            const mark = markings[team.id];
            const lockedStage = ans?.lockedStage;
            const teamStagePts = stageValueForTeam(team.id);
            const isScored = mark !== undefined && mark.points > 0;

            return (
              <div
                key={team.id}
                className="flex items-center justify-between gap-2 pixel-frame-sm bg-pub-elevated px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={[
                        'inline-block h-2.5 w-2.5 border border-ink-black shrink-0',
                        team.connected ? 'bg-brand-green' : 'bg-brand-red',
                      ].join(' ')}
                      title={team.connected ? 'Connected' : 'Disconnected'}
                    />
                    <span className="font-bold text-pub-ink truncate">{team.name}</span>

                    {/* Lock timing stamp */}
                    {ans?.locked && lockedStage !== undefined ? (
                      <span className="border border-ink-black bg-brand-gold text-ink-black px-1.5 py-0.5 font-pixel text-[9px] font-bold tabular-nums leading-none">
                        Clue {lockedStage + 1} · {formatPts(question.values[lockedStage] ?? 0)}
                      </span>
                    ) : ans?.text?.trim() ? (
                      <span className="border border-ink-black bg-ink-black px-1.5 py-0.5 font-pixel text-[9px] text-pub-muted leading-none">
                        Drafting
                      </span>
                    ) : (
                      <span className="text-[11px] text-pub-muted/75">Waiting</span>
                    )}

                    {/* Away signal (banter info only) */}
                    {(team.isAway || team.awayCount > 0) && (
                      <span className="border border-ink-black bg-brand-amber px-1.5 py-0.5 text-[10px] font-bold text-ink-black tabular-nums leading-none">
                        {team.isAway ? 'Away' : `left ×${team.awayCount}`}
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 text-xs text-pub-muted truncate">
                    {ans?.text ? `"${ans.text}"` : 'No answer'}
                    {mark?.overridden ? ' · Overridden' : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={[
                      'min-w-[44px] text-right font-mono text-xs font-semibold tabular-nums',
                      mark
                        ? isScored
                          ? 'text-brand-green'
                          : mark.verdict === 'wrong'
                            ? 'text-brand-red'
                            : 'text-pub-muted'
                        : 'text-pub-muted',
                    ].join(' ')}
                  >
                    {mark ? `${mark.points}/${mark.max}` : '—'}
                  </span>
                  <Button
                    size="sm"
                    variant="success"
                    disabled={!showGroupedReview}
                    onClick={() => onOverride(team.id, teamStagePts)}
                    title={
                      showGroupedReview
                        ? `Award ${formatPts(teamStagePts)} (Clue ${(lockedStage ?? lastStage) + 1})`
                        : 'Lock answers before overriding markings'
                    }
                  >
                    +{teamStagePts}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!showGroupedReview}
                    onClick={() => onOverride(team.id, 0)}
                    title={
                      showGroupedReview
                        ? 'Award 0 points'
                        : 'Lock answers before overriding markings'
                    }
                  >
                    0
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
