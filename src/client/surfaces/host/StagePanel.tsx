/**
 * Center stage panel for the Host Console, adapting to every phase of the night
 * and delegating active question rendering to the format's registered Host component.
 */

import { BRAND } from '../../../shared/brand';
import { FORMAT_META } from '../../../shared/formats/index';
import type { ServerInfo } from '../../../shared/protocol';
import type { HostView } from '../../../shared/types';
import { Button } from '../../components/Button';
import { JoinQR } from '../../components/JoinQR';
import { Leaderboard } from '../../components/Leaderboard';
import { Panel } from '../../components/Panel';
import { getAnyFormatUI } from '../../formats/registry';

export interface StagePanelProps {
  view: HostView;
  serverInfo: ServerInfo | null;
  onOverride: (teamId: string, points: number) => void;
  onRequestReset: () => void;
}

function phaseBadgeForQuestion(phase: HostView['phase']): {
  label: string;
  className: string;
} {
  switch (phase) {
    case 'question_ready':
      return {
        label: 'Preview only · hidden from TV & phones',
        className: 'bg-brand-amber text-ink-black',
      };
    case 'question_open':
      return {
        label: 'Live on TV & phones',
        className: 'bg-brand-green text-ink-black',
      };
    case 'question_locked':
      return {
        label: 'Locked · review markings before reveal',
        className: 'bg-brand-gold text-ink-black',
      };
    case 'question_revealed':
      return {
        label: 'Revealed · marks added to totals',
        className: 'bg-brand-teal text-ink-black',
      };
    default:
      return {
        label: phase,
        className: 'bg-pub-elevated text-pub-muted',
      };
  }
}

export function StagePanel({
  view,
  serverInfo,
  onOverride,
  onRequestReset,
}: StagePanelProps) {
  // 1. LOBBY
  if (view.phase === 'lobby') {
    const fallbackOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost:5173';
    const primaryUrl =
      serverInfo?.joinUrls[0] ??
      `${fallbackOrigin}/play?room=${encodeURIComponent(view.roomCode)}`;
    const totalQuestions = view.runSheet.reduce((sum, r) => sum + r.questions.length, 0);

    return (
      <Panel
        title="Lobby — Waiting for Teams"
        subtitle={`${view.nightTitle} · ${view.venue}`}
        tone="elevated"
      >
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-center">
          <div className="flex justify-center">
            <JoinQR url={primaryUrl} roomCode={view.roomCode} size={172} showUrl={false} />
          </div>

          <div className="flex flex-col gap-3 text-sm">
            <div className="pixel-well p-3.5 border-l-[4px] border-l-brand-gold">
              <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
                Night lineup
              </div>
              <div className="mt-1 font-display text-xl text-pub-ink pixel-shadow">
                {view.roundCount} rounds · {totalQuestions} questions
              </div>
              <p className="mt-1 text-xs leading-relaxed text-pub-muted">
                Open{' '}
                <a
                  href="/display"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-brand-teal underline decoration-2 underline-offset-2"
                >
                  /display
                </a>{' '}
                on the venue TV so tables can scan the QR code and join room{' '}
                <strong className="font-pixel text-brand-gold">{view.roomCode}</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="pixel-tag bg-pub-surface px-2.5 py-1 font-pixel text-[10px] uppercase text-pub-ink tabular-nums">
                {view.teams.length} {view.teams.length === 1 ? 'team' : 'teams'} joined
              </span>
              <span className="pixel-tag bg-pub-surface px-2.5 py-1 font-pixel text-[10px] uppercase text-pub-muted">
                Prompts on phones: {view.showPromptOnPhones ? 'On' : 'Off (Eyes up)'}
              </span>
            </div>

            {view.teams.length === 0 && (
              <p className="text-xs font-semibold text-brand-gold-bright">
                No teams have joined yet — you can still start the night whenever you&apos;re ready.
              </p>
            )}
          </div>
        </div>
      </Panel>
    );
  }

  // 2. ROUND INTRO
  if (view.phase === 'round_intro' && view.currentRound) {
    return (
      <Panel
        title={`Round ${view.currentRound.index + 1} of ${view.roundCount}`}
        subtitle="Read the round rule aloud while it is shown on the venue TV"
        tone="accent"
      >
        <div className="flex flex-col gap-4 py-2">
          <div className="font-display text-4xl sm:text-5xl text-brand-gold pixel-shadow-md leading-tight">
            {view.currentRound.name}
          </div>
          <div className="pixel-frame-cream px-4 py-3">
            <p className="text-base sm:text-lg font-bold text-ink-black leading-snug">
              {view.currentRound.rule}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="pixel-tag bg-brand-teal text-ink-black px-2.5 py-1 font-pixel text-[10px] font-bold uppercase tabular-nums">
              {view.currentRound.questionCount}{' '}
              {view.currentRound.questionCount === 1 ? 'question' : 'questions'} in this round
            </span>
            <span className="pixel-tag bg-pub-bg px-2.5 py-1 text-xs font-medium text-pub-muted">
              Next step shows Question 1 title card without revealing the question
            </span>
          </div>
        </div>
      </Panel>
    );
  }

  // 3. QUESTION PHASES (question_ready | question_open | question_locked | question_revealed)
  if (view.question && view.publicQuestion && view.questionMeta) {
    const FormatHost = getAnyFormatUI(view.question.kind).Host;
    const formatMeta = FORMAT_META[view.question.kind];
    const badge = phaseBadgeForQuestion(view.phase);
    const stageIndex =
      view.clock?.stageIndex ??
      (view.publicQuestion.kind === 'clues' ? view.publicQuestion.stageIndex : 0);

    const hostPromptBanner =
      view.question.kind === 'map'
        ? view.question.prompt
        : view.question.kind === 'wall' && view.question.prompt
          ? view.question.prompt
          : null;

    return (
      <Panel
        title={`${view.questionMeta.roundName} — Question ${view.questionMeta.indexInRound + 1} of ${view.questionMeta.totalInRound}`}
        subtitle={`${formatMeta.name} (${formatMeta.defaultRoundName})`}
        tone={view.phase === 'question_locked' ? 'accent' : 'default'}
        headerRight={
          <span
            className={[
              'inline-flex items-center pixel-tag px-2.5 py-1 font-pixel text-[9px] font-bold uppercase tracking-wide',
              badge.className,
            ].join(' ')}
          >
            {badge.label}
          </span>
        }
      >
        <div className="flex flex-col gap-3">
          {view.phase === 'question_ready' && (
            <div className="pixel-frame-sm bg-[#352208] px-3.5 py-2.5 text-xs font-semibold text-brand-gold-bright">
              The TV currently shows only the title card (&ldquo;Question{' '}
              {view.questionMeta.indexInRound + 1} of {view.questionMeta.totalInRound}&rdquo;).
              Preview the question and notes below, then click <strong>Start clock</strong> when
              ready.
            </div>
          )}

          {hostPromptBanner && (
            <div className="pixel-well border-l-[4px] border-l-brand-teal px-3.5 py-2.5">
              <div className="font-pixel text-[9px] font-bold uppercase tracking-wider text-brand-teal">
                Prompt
              </div>
              <p className="mt-1 text-base font-bold text-pub-ink leading-snug">
                {hostPromptBanner}
              </p>
            </div>
          )}

          <FormatHost
            question={view.question}
            publicQuestion={view.publicQuestion}
            teams={view.teams}
            answers={view.answers}
            markings={view.markings}
            phase={view.phase}
            stageIndex={stageIndex}
            onOverride={onOverride}
          />
        </div>
      </Panel>
    );
  }

  // 4. ROUND SCORES
  if (view.phase === 'round_scores') {
    const roundName = view.currentRound
      ? `Round ${view.currentRound.index + 1}: ${view.currentRound.name}`
      : `Round ${view.roundIndex + 1}`;

    return (
      <Panel
        title="Round Scores"
        subtitle={`${roundName} complete — live leaderboard is visible on the venue TV`}
        tone="accent"
      >
        <Leaderboard scores={view.leaderboard} showRoundPoints variant="compact" />
      </Panel>
    );
  }

  // 5. FINAL PODIUM
  return (
    <Panel
      title="Final Standings"
      subtitle={`${view.nightTitle} complete · Thanks for playing ${BRAND.name}`}
      tone="accent"
      headerRight={
        <Button size="sm" variant="danger" onClick={onRequestReset}>
          Reset night
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Leaderboard scores={view.leaderboard} podium showRoundPoints variant="compact" />
        <p className="text-xs font-medium text-pub-muted">
          The final podium and full table are live on the venue TV. Use{' '}
          <strong className="text-pub-ink">Reset night</strong> when you are ready to run again.
        </p>
      </div>
    </Panel>
  );
}
