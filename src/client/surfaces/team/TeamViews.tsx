/**
 * Phase-specific views for the team controller (`/play`).
 * Covers all eight phases of the trivia night phase machine with
 * phone-first 360x640 arcade handheld ergonomics.
 */

import type React from 'react';
import { useState } from 'react';
import { BRAND } from '../../../shared/brand';
import type { Answer, PublicQuestion } from '../../../shared/formats/contract';
import { FORMAT_META, getAnyFormatModule } from '../../../shared/formats/index';
import {
  TEAM_NAME_MAX,
  TEAM_NAME_MIN,
  type TeamAnswerAck,
} from '../../../shared/protocol';
import type { Phase, TeamView } from '../../../shared/types';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { calloutLabel } from '../../components/KnowledgeCallouts';
import { Leaderboard } from '../../components/Leaderboard';
import { Logo } from '../../components/Logo';
import { Panel } from '../../components/Panel';
import { PixelAvatar, PixelBolt, PixelCrown, PixelMascot } from '../../components/PixelArt';
import { getAnyFormatUI } from '../../formats/registry';

/**
 * Determine whether the team's inputs should be disabled for the current question.
 * Returns true outside `question_open` or once the format module marks the answer locked.
 */
export function isTeamAnswerLocked(
  question: PublicQuestion | null,
  answer: Answer | null,
  phase: Phase,
): boolean {
  if (phase !== 'question_open') return true;
  if (!question) return true;
  return getAnyFormatModule(question.kind).isLocked(answer ?? undefined);
}

function formatOrdinal(rank: number): string {
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

export interface LobbyViewProps {
  view: TeamView;
  onRename: (nextName: string) => Promise<{ ok: boolean; error?: string }>;
  onLeave: () => void;
}

export function LobbyView({ view, onRename, onLeave }: LobbyViewProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(view.team.name);
  const [saving, setSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (trimmed.length < TEAM_NAME_MIN) {
      setRenameError(`Team name must be at least ${TEAM_NAME_MIN} characters.`);
      return;
    }
    if (trimmed.length > TEAM_NAME_MAX) {
      setRenameError(`Team name must be at most ${TEAM_NAME_MAX} characters.`);
      return;
    }
    if (trimmed === view.team.name) {
      setEditing(false);
      setRenameError(null);
      return;
    }

    setSaving(true);
    setRenameError(null);
    try {
      const res = await onRename(trimmed);
      if (res.ok) {
        setEditing(false);
      } else {
        setRenameError(res.error ?? 'Could not rename team.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <Logo size="sm" />
        <span className="pixel-tag bg-ink-black px-2.5 py-1 font-pixel text-[10px] uppercase text-pub-muted">
          Room <strong className="tracking-wider text-brand-gold">{view.roomCode}</strong>
        </span>
      </div>

      <Panel tone="accent" padding="md">
        <div className="flex flex-col gap-3.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex items-center gap-3">
              <PixelAvatar seed={view.team.name} className="w-12 h-12 shadow-[3px_3px_0_0_#090617]" />
              <div className="min-w-0">
                <div className="font-pixel text-[9px] font-bold uppercase tracking-wider text-brand-green">
                  Table ready · {view.venue}
                </div>
                <h1 className="mt-1 font-display text-2xl leading-tight text-pub-ink pixel-shadow break-words">
                  {view.team.name}
                </h1>
              </div>
            </div>
            {!editing && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDraftName(view.team.name);
                  setRenameError(null);
                  setEditing(true);
                }}
              >
                Rename
              </Button>
            )}
          </div>

          {editing && (
            <form onSubmit={(e) => void handleRenameSubmit(e)} className="flex flex-col gap-2.5 pt-1">
              <label className="flex flex-col gap-1">
                <span className="font-pixel text-[10px] uppercase tracking-wider text-brand-teal">
                  New team name
                </span>
                <input
                  type="text"
                  value={draftName}
                  disabled={saving}
                  autoComplete="off"
                  autoCorrect="off"
                  minLength={TEAM_NAME_MIN}
                  maxLength={TEAM_NAME_MAX}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    setRenameError(null);
                  }}
                  className="w-full min-h-11 pixel-well px-3.5 py-2.5 text-base font-semibold text-pub-ink focus:outline-none disabled:opacity-60"
                />
              </label>
              {renameError && (
                <p
                  role="alert"
                  className="pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3 py-1.5 text-xs font-semibold text-[#ff9bb0]"
                >
                  {renameError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" variant="primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save name'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setRenameError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          <div className="pixel-well px-3.5 py-3 border-l-[4px] border-l-brand-teal">
            <p className="font-display text-base text-brand-teal">Eyes on the big screen</p>
            <p className="mt-0.5 text-xs leading-relaxed text-pub-muted">
              Waiting for the host to start {view.nightTitle}. If this phone sleeps or reloads, you
              rejoin as this team with your answers.
            </p>
          </div>

          <div className="flex items-center justify-between text-xs font-semibold text-pub-muted">
            <span className="font-pixel text-[10px] uppercase tabular-nums text-pub-ink">
              {view.teamCount} {view.teamCount === 1 ? 'table' : 'tables'} in the lobby
            </span>
            <span className="text-[11px]">{BRAND.tagline}</span>
          </div>
        </div>
      </Panel>

      <div className="text-center">
        <button
          type="button"
          onClick={onLeave}
          className="font-pixel text-[10px] uppercase tracking-wider text-pub-muted underline decoration-2 underline-offset-4 hover:text-brand-pink cursor-pointer"
        >
          Leave table
        </button>
      </div>
    </div>
  );
}

export function RoundIntroView({ view }: { view: TeamView }) {
  const round = view.currentRound;
  return (
    <Panel tone="accent" padding="md" className="text-center">
      <div className="flex flex-col items-center gap-3 py-3">
        <PixelMascot mood="hyped" className="w-14 h-14 pixel-bob" />

        <span className="pixel-tag bg-brand-pink px-3 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-ink pixel-shadow -rotate-1 tabular-nums">
          Round {view.roundIndex + 1} of {view.roundCount}
        </span>

        <h1 className="font-display text-3xl leading-tight text-brand-gold pixel-shadow-md">
          {round?.name ?? 'Next Round'}
        </h1>

        {round?.rule && (
          <div className="pixel-frame-cream px-3.5 py-2.5 max-w-xs w-full">
            <p className="text-sm font-bold leading-snug text-ink-black">{round.rule}</p>
          </div>
        )}

        {round && (
          <p className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal tabular-nums">
            {round.questionCount} {round.questionCount === 1 ? 'question' : 'questions'}
          </p>
        )}

        <div className="mt-1 w-full pixel-well px-3.5 py-2.5">
          <p className="font-display text-sm text-pub-ink">Eyes on the big screen</p>
          <p className="mt-0.5 text-xs text-pub-muted">
            The host will start the first question shortly.
          </p>
        </div>
      </div>
    </Panel>
  );
}

export function QuestionReadyView({ view }: { view: TeamView }) {
  const meta = view.questionMeta;
  const formatLabel = meta ? FORMAT_META[meta.kind].defaultRoundName : null;

  return (
    <Panel tone="default" padding="md" className="text-center">
      <div className="flex flex-col items-center gap-3 py-3">
        <PixelMascot mood="think" className="w-14 h-14 pixel-bob" />

        <div className="flex flex-wrap items-center justify-center gap-2">
          {meta && (
            <span className="pixel-tag bg-brand-teal text-ink-black px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1">
              {meta.roundName}
            </span>
          )}
          {formatLabel && formatLabel !== meta?.roundName && (
            <span className="pixel-tag bg-brand-gold text-ink-black px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase rotate-1">
              {formatLabel}
            </span>
          )}
        </div>

        <h1 className="font-display text-3xl leading-tight text-pub-ink pixel-shadow-md tabular-nums">
          {meta ? `Question ${meta.indexInRound + 1} of ${meta.totalInRound}` : 'Next Question'}
        </h1>

        <div className="mt-1 w-full pixel-well border-l-[4px] border-l-brand-gold px-3.5 py-3">
          <p className="font-display text-base text-brand-gold-bright">Eyes on the big screen</p>
          <p className="mt-0.5 text-xs text-pub-muted">
            The question is read from the TV, not from this phone. Controls unlock when the clock starts.
          </p>
        </div>
      </div>
    </Panel>
  );
}

export interface QuestionStageViewProps {
  view: TeamView;
  serverOffsetMs: number;
  lastFeedback: unknown;
  onDraft: (questionId: string, payload: unknown) => Promise<TeamAnswerAck>;
  onLock: (questionId: string, payload: unknown) => Promise<TeamAnswerAck>;
}

export function QuestionStageView({
  view,
  serverOffsetMs,
  lastFeedback,
  onDraft,
  onLock,
}: QuestionStageViewProps) {
  const meta = view.questionMeta;
  const question = view.question;
  const locked = isTeamAnswerLocked(question, view.myAnswer, view.phase);

  const FormatTeamComponent = question ? getAnyFormatUI(question.kind).Team : null;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact single-row question HUD (keeps Lock in reachable at 360x640 with keyboard) */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 text-xs">
          {meta && (
            <>
              <span className="shrink-0 pixel-tag bg-brand-gold text-ink-black px-2 py-0.5 font-pixel text-[10px] font-bold tabular-nums">
                Q{meta.indexInRound + 1}/{meta.totalInRound}
              </span>
              <span className="truncate font-bold uppercase tracking-wide text-pub-muted">
                {meta.roundName}
              </span>
            </>
          )}
        </div>

        <div className="shrink-0">
          {view.phase === 'question_open' && (
            <Countdown clock={view.clock} serverOffsetMs={serverOffsetMs} size="sm" />
          )}
          {view.phase === 'question_locked' && (
            <span className="inline-flex items-center pixel-tag bg-brand-amber text-ink-black px-2.5 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1">
              Locked
            </span>
          )}
          {view.phase === 'question_revealed' && view.myMarking && (
            <span
              className={[
                'inline-flex items-center pixel-tag px-2.5 py-1 font-pixel text-[10px] font-bold tabular-nums',
                view.myMarking.points > 0
                  ? 'bg-brand-green text-ink-black'
                  : 'bg-pub-elevated text-pub-muted',
              ].join(' ')}
            >
              {view.myMarking.points > 0 ? `+${view.myMarking.points}` : '0'} pts
            </span>
          )}
        </div>
      </div>

      {/* Format Team controller */}
      <section className="pixel-frame bg-pub-surface p-3">
        {question && FormatTeamComponent ? (
          <FormatTeamComponent
            question={question}
            answer={view.myAnswer}
            clock={view.clock}
            serverOffsetMs={serverOffsetMs}
            phase={view.phase}
            reveal={view.reveal}
            marking={view.myMarking}
            showPromptOnPhones={view.showPromptOnPhones}
            locked={locked}
            lastFeedback={lastFeedback}
            onDraft={(payload) => onDraft(question.id, payload)}
            onLock={(payload) => onLock(question.id, payload)}
          />
        ) : (
          <div className="py-6 text-center">
            <p className="font-display text-base text-pub-ink">Eyes on the big screen</p>
            <p className="mt-1 text-xs text-pub-muted">Waiting for the next stage…</p>
          </div>
        )}
      </section>

      {view.phase === 'question_revealed' && (
        <div className="flex flex-col gap-2">
          <OwnCallouts view={view} />
          <div className="flex items-center justify-between gap-2 pixel-frame-sm bg-[#1b1245] px-3 py-2 text-xs text-pub-muted">
            <span className="font-medium">Eyes on the big screen for what&apos;s next.</span>
            <span className="shrink-0 font-pixel text-[11px] font-bold text-brand-gold tabular-nums">
              Total: {view.myScore.total}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function OwnCallouts({ view }: { view: TeamView }) {
  const mine = view.callouts.filter((callout) => callout.teamId === view.team.id);
  if (mine.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" data-testid="team-callouts">
      {mine.map((callout) => (
        <li
          key={`${callout.type}:${callout.teamId}`}
          className="inline-flex items-center gap-1.5 pixel-tag bg-brand-gold text-ink-black px-2.5 py-1 text-xs font-bold uppercase -rotate-1"
        >
          <PixelBolt color="#ff3b9a" className="w-3 h-3.5 shrink-0" />
          <span>{calloutLabel(callout, false)}</span>
        </li>
      ))}
    </ul>
  );
}

export function RoundScoresView({ view }: { view: TeamView }) {
  const { myScore, currentRound, teamCount, leaderboard } = view;
  return (
    <div className="flex flex-col gap-3.5">
      <Panel tone="accent" padding="md">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-pink">
              {currentRound ? `After ${currentRound.name}` : 'Round Scores'}
            </div>
            <div className="mt-1 font-display text-4xl text-pub-ink pixel-shadow tabular-nums leading-none">
              {formatOrdinal(myScore.rank)}
              <span className="ml-1.5 font-sans text-sm font-bold text-pub-muted [text-shadow:none]">
                of {teamCount}
              </span>
            </div>
          </div>

          <div className="text-right tabular-nums pixel-well px-3 py-2">
            <div className="font-display text-3xl text-brand-gold-bright leading-none pixel-shadow">
              {myScore.total}
              <span className="ml-1 font-pixel text-[9px] text-pub-muted [text-shadow:none]">pts</span>
            </div>
            <div className="mt-1 font-pixel text-[10px] text-brand-green">
              {myScore.roundTotal >= 0 ? `+${myScore.roundTotal}` : myScore.roundTotal} this round
            </div>
          </div>
        </div>
      </Panel>

      <OwnCallouts view={view} />

      <Panel title="Leaderboard" padding="sm">
        <Leaderboard
          scores={leaderboard ?? []}
          highlightTeamId={view.team.id}
          showRoundPoints
          variant="compact"
        />
      </Panel>

      <p className="text-center font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
        Eyes on the big screen — next round coming up.
      </p>
    </div>
  );
}

export function FinalView({ view, onLeave }: { view: TeamView; onLeave: () => void }) {
  const { myScore, teamCount, leaderboard } = view;
  const isWinner = myScore.rank === 1;

  return (
    <div className="flex flex-col gap-3.5">
      <Panel tone="accent" padding="md" className="text-center">
        <div className="flex flex-col items-center gap-2 py-2">
          {isWinner && <PixelCrown className="w-12 h-8 pixel-bob" />}

          <span
            className={[
              'pixel-tag px-3.5 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1',
              isWinner ? 'bg-brand-gold text-ink-black' : 'bg-brand-pink text-pub-ink',
            ].join(' ')}
          >
            {isWinner ? 'Champions!' : 'Final Standing'}
          </span>

          <h1 className="font-display text-4xl text-pub-ink pixel-shadow-md tabular-nums mt-1 leading-none">
            {formatOrdinal(myScore.rank)}
            <span className="ml-1.5 font-sans text-sm font-bold text-pub-muted [text-shadow:none]">
              of {teamCount}
            </span>
          </h1>

          <div className="font-display text-2xl text-brand-gold pixel-shadow tabular-nums">
            {myScore.total} {myScore.total === 1 ? 'point' : 'points'}
          </div>

          <p className="mt-1 text-sm font-medium text-pub-muted">
            Thanks for playing {BRAND.name} at {view.venue}!
          </p>
        </div>
      </Panel>

      <OwnCallouts view={view} />

      <Panel title="Final Podium & Table" padding="sm">
        <Leaderboard
          scores={leaderboard ?? []}
          highlightTeamId={view.team.id}
          podium
          variant="compact"
        />
      </Panel>

      <div className="flex items-center justify-center gap-5 pb-2 font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
        <button
          type="button"
          onClick={onLeave}
          className="underline decoration-2 underline-offset-4 hover:text-brand-pink cursor-pointer"
        >
          Leave table
        </button>
        <a href="/" className="underline decoration-2 underline-offset-4 hover:text-brand-gold">
          Home
        </a>
      </div>
    </div>
  );
}
