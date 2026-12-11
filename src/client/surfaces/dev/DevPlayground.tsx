/**
 * Offline format playground (`/dev`) owned by T01.
 *
 * Lists all five formats and renders each format's `Team`, `Display`, and `Host`
 * components side by side against an unrelated practice question, driven
 * directly by the real `FORMAT_MODULES` rules module in local memory with
 * working stage and phase steppers.
 */

import { useMemo, useState } from 'react';
import { PRACTICE_QUESTIONS } from './practice-questions';
import {
  FORMAT_KINDS,
  type Answer,
  type FormatKind,
  type Marking,
  type Question,
} from '../../../shared/formats/contract';
import { FORMAT_META, getAnyFormatModule } from '../../../shared/formats/index';
import type { TeamAnswerAck } from '../../../shared/protocol';
import type {
  ClockState,
  HostTeamInfo,
  Phase,
  TeamQuestionStatus,
  TeamRevealResult,
} from '../../../shared/types';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { Logo } from '../../components/Logo';
import { Panel } from '../../components/Panel';
import { getAnyFormatUI } from '../../formats/registry';

const DEV_PHASES = [
  'question_ready',
  'question_open',
  'question_locked',
  'question_revealed',
] as const satisfies readonly Phase[];

type DevPhase = (typeof DEV_PHASES)[number];

const MOCK_TEAMS: readonly HostTeamInfo[] = [
  { id: 'team-1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 'team-2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
  { id: 'team-3', name: 'Agatha Quiztie', connected: true, awayCount: 0, isAway: false },
  { id: 'team-4', name: 'The Squizzards', connected: true, awayCount: 2, isAway: true },
];

function questionsForKind(kind: FormatKind): Question[] {
  return PRACTICE_QUESTIONS.filter((question) => question.kind === kind);
}

function makeClock(stageIndex: number, stageCount: number, durationSec: number, running: boolean): ClockState {
  const durationMs = Math.max(1000, Math.round(durationSec * 1000));
  return running
    ? { stageIndex, stageCount, endsAt: Date.now() + durationMs, durationMs }
    : { stageIndex, stageCount, endsAt: Date.now() + durationMs, durationMs, pausedRemainingMs: durationMs };
}

export function DevPlayground() {
  const [selectedKind, setSelectedKind] = useState<FormatKind>('classic');
  const [questionIdx, setQuestionIdx] = useState<number>(0);
  const [phase, setPhase] = useState<DevPhase>('question_open');
  const [stageIndex, setStageIndex] = useState<number>(0);
  const [activeTeamId, setActiveTeamId] = useState<string>(MOCK_TEAMS[0].id);
  const [showPromptOnPhones, setShowPromptOnPhones] = useState<boolean>(false);
  const [phoneWidth360, setPhoneWidth360] = useState<boolean>(true);
  const [clockRunning, setClockRunning] = useState<boolean>(false);
  const [clockSeed, setClockSeed] = useState<number>(0);

  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [markings, setMarkings] = useState<Record<string, Marking>>({});
  const [feedbackByTeam, setFeedbackByTeam] = useState<Record<string, unknown>>({});
  const [lastError, setLastError] = useState<string | null>(null);

  const kindQuestions = useMemo(() => questionsForKind(selectedKind), [selectedKind]);
  const question = kindQuestions[questionIdx] ?? kindQuestions[0];

  const mod = useMemo(() => getAnyFormatModule(selectedKind), [selectedKind]);
  const ui = useMemo(() => getAnyFormatUI(selectedKind), [selectedKind]);

  const stages = useMemo(() => (question ? mod.stages(question) : [30]), [mod, question]);
  const safeStageIndex = Math.max(0, Math.min(stageIndex, stages.length - 1));

  const clock = useMemo<ClockState | null>(() => {
    void clockSeed;
    if (phase !== 'question_open') return null;
    const sec = stages[safeStageIndex] ?? 30;
    return makeClock(safeStageIndex, stages.length, sec, clockRunning);
  }, [phase, stages, safeStageIndex, clockRunning, clockSeed]);

  const resetPlaygroundState = () => {
    setPhase('question_open');
    setStageIndex(0);
    setAnswers({});
    setMarkings({});
    setFeedbackByTeam({});
    setLastError(null);
    setClockRunning(false);
    setClockSeed((n) => n + 1);
  };

  const selectFormat = (kind: FormatKind) => {
    setSelectedKind(kind);
    setQuestionIdx(0);
    setPhase('question_open');
    setStageIndex(0);
    setAnswers({});
    setMarkings({});
    setFeedbackByTeam({});
    setLastError(null);
    setClockRunning(false);
    setClockSeed((n) => n + 1);
  };

  const computeLockedState = (
    currentAnswers: Record<string, Answer>,
    currentMarkings: Record<string, Marking>,
  ) => {
    if (!question) return { nextAnswers: currentAnswers, nextMarkings: currentMarkings };
    const nextAnswers: Record<string, Answer> = { ...currentAnswers };
    const nextMarkings: Record<string, Marking> = { ...currentMarkings };

    for (const team of MOCK_TEAMS) {
      const finalised = mod.finalise(question, nextAnswers[team.id], {
        stageIndex: safeStageIndex,
      });
      if (finalised !== undefined) {
        nextAnswers[team.id] = finalised;
      }
      if (!nextMarkings[team.id]?.overridden) {
        nextMarkings[team.id] = mod.mark(question, finalised);
      }
    }
    return { nextAnswers, nextMarkings };
  };

  const goToPhase = (target: DevPhase) => {
    setLastError(null);
    if (target === 'question_locked' || target === 'question_revealed') {
      const { nextAnswers, nextMarkings } = computeLockedState(answers, markings);
      setAnswers(nextAnswers);
      setMarkings(nextMarkings);
    }
    setPhase(target);
    if (target === 'question_open') {
      setClockSeed((n) => n + 1);
    }
  };

  const phaseIdx = DEV_PHASES.indexOf(phase);
  const stepPhase = (delta: -1 | 1) => {
    const next = DEV_PHASES[phaseIdx + delta];
    if (next) goToPhase(next);
  };

  const stepStage = (delta: -1 | 1) => {
    const next = Math.max(0, Math.min(stages.length - 1, safeStageIndex + delta));
    setStageIndex(next);
    setClockSeed((n) => n + 1);
  };

  const handleTeamSubmit = async (payload: unknown, final: boolean): Promise<TeamAnswerAck> => {
    if (!question) return { ok: false, error: 'No sample question loaded' };
    if (phase !== 'question_open') {
      const err = `Cannot submit during ${phase}`;
      setLastError(err);
      return { ok: false, error: err };
    }
    const result = mod.submit(question, answers[activeTeamId], payload, {
      stageIndex: safeStageIndex,
      final,
    });
    if ('error' in result) {
      setLastError(result.error);
      return { ok: false, error: result.error };
    }
    setLastError(null);
    setAnswers((prev) => ({ ...prev, [activeTeamId]: result.answer }));
    if (result.feedback !== undefined) {
      setFeedbackByTeam((prev) => ({ ...prev, [activeTeamId]: result.feedback }));
    }
    return { ok: true, ...(result.feedback !== undefined ? { feedback: result.feedback } : {}) };
  };

  const handleOverride = (teamId: string, points: number) => {
    if (!question) return;
    const max = mod.maxPoints(question);
    const verdict =
      points >= max && max > 0 ? 'correct' : points > 0 ? 'partial' : 'wrong';
    setMarkings((prev) => ({
      ...prev,
      [teamId]: {
        points,
        max,
        verdict,
        detail: 'Host override',
        overridden: true,
      },
    }));
  };

  if (!question) {
    return (
      <main className="min-h-screen bg-pub-bg text-pub-ink p-6">
        <p>No sample question found for format &ldquo;{selectedKind}&rdquo;.</p>
      </main>
    );
  }

  const publicQuestion = mod.toPublic(question, safeStageIndex);
  const reveal = phase === 'question_revealed' ? mod.toReveal(question) : null;

  const teamStatuses: TeamQuestionStatus[] = MOCK_TEAMS.map((t) => {
    const ans = answers[t.id];
    const progress = mod.publicProgress ? mod.publicProgress(question, ans) : undefined;
    return {
      teamId: t.id,
      teamName: t.name,
      connected: t.connected,
      locked: mod.isLocked(ans),
      ...(progress !== undefined ? { progress } : {}),
    };
  });

  const teamResults: TeamRevealResult[] | null =
    phase === 'question_revealed'
      ? MOCK_TEAMS.map((t) => ({
          teamId: t.id,
          teamName: t.name,
          ...(answers[t.id] !== undefined ? { answer: answers[t.id] } : {}),
          marking: markings[t.id] ?? mod.mark(question, answers[t.id]),
        }))
      : null;

  const activeTeam = MOCK_TEAMS.find((t) => t.id === activeTeamId) ?? MOCK_TEAMS[0];
  const activeTeamAnswer = answers[activeTeamId] ?? null;
  const activeTeamLocked = phase !== 'question_open' || mod.isLocked(activeTeamAnswer ?? undefined);
  const activeTeamMarking =
    phase === 'question_revealed' ? (markings[activeTeamId] ?? null) : null;

  const TeamViewComponent = ui.Team;
  const DisplayViewComponent = ui.Display;
  const HostViewComponent = ui.Host;

  return (
    <main className="min-h-screen stage-grid-bg text-pub-ink">
      <div aria-hidden="true" className="pixel-checker-party !h-[6px] w-full" />
      <div className="max-w-[1600px] mx-auto p-4 lg:p-6 flex flex-col gap-4">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 pixel-frame-sm bg-[#1b1245] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Logo size="sm" />
            <span className="pixel-tag bg-brand-pink px-2.5 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-ink -rotate-1">
              /dev Format Playground
            </span>
            <span className="hidden sm:inline text-xs font-semibold text-pub-muted">
              Local rules engine · No server required
            </span>
          </div>
          <a
            href="/"
            className="pixel-btn-sm bg-pub-elevated px-3 py-1.5 font-pixel text-[10px] font-bold uppercase text-brand-gold"
          >
            ← Back to home
          </a>
        </header>

        {/* Format cartridge picker */}
        <nav aria-label="Trivia formats" className="flex flex-wrap gap-2.5">
          {FORMAT_KINDS.map((kind) => {
            const meta = FORMAT_META[kind];
            const active = kind === selectedKind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => selectFormat(kind)}
                className={[
                  'px-4 py-2 text-left cursor-pointer',
                  active
                    ? 'pixel-btn-sm bg-brand-gold text-ink-black [--btn-hi:#fff3a6] [--btn-lo:#d97f00]'
                    : 'pixel-btn-sm bg-pub-surface text-pub-muted hover:text-pub-ink hover:bg-pub-elevated',
                ].join(' ')}
              >
                <div className="font-display text-base leading-tight">{meta.defaultRoundName}</div>
                <div className="font-pixel text-[9px] uppercase opacity-80">{kind}</div>
              </button>
            );
          })}
        </nav>

        {/* Phase, stage, team, and option controls */}
        <Panel padding="sm" tone="elevated">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
            {/* Phase stepper */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-pixel text-[10px] uppercase tracking-wider text-pub-muted mr-1">
                Phase:
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={phaseIdx <= 0}
                onClick={() => stepPhase(-1)}
              >
                Prev
              </Button>
              {DEV_PHASES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => goToPhase(p)}
                  className={[
                    'px-2.5 py-1.5 font-pixel text-[10px] uppercase cursor-pointer border-2 border-ink-black leading-none',
                    p === phase
                      ? 'bg-brand-gold text-ink-black font-bold shadow-[2px_2px_0_0_#090617]'
                      : 'bg-[#120d2d] text-pub-muted hover:text-pub-ink',
                  ].join(' ')}
                >
                  {p.replace('question_', '')}
                </button>
              ))}
              <Button
                size="sm"
                variant="secondary"
                disabled={phaseIdx >= DEV_PHASES.length - 1}
                onClick={() => stepPhase(1)}
              >
                Next
              </Button>
            </div>

            {/* Stage stepper */}
            <div className="flex items-center gap-1.5">
              <span className="font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
                Stage:
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={safeStageIndex <= 0}
                onClick={() => stepStage(-1)}
              >
                −
              </Button>
              <span className="pixel-well px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-brand-teal">
                {safeStageIndex + 1} / {stages.length} ({stages[safeStageIndex]}s)
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={safeStageIndex >= stages.length - 1}
                onClick={() => stepStage(1)}
              >
                +
              </Button>
            </div>

            {/* Question selector if multiple sample questions exist for this format */}
            {kindQuestions.length > 1 && (
              <label className="flex items-center gap-1.5 text-xs">
                <span className="font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
                  Sample:
                </span>
                <select
                  value={questionIdx}
                  onChange={(e) => {
                    setQuestionIdx(Number(e.target.value));
                    resetPlaygroundState();
                  }}
                  className="pixel-well px-2 py-1 text-xs font-semibold text-pub-ink"
                >
                  {kindQuestions.map((q, idx) => (
                    <option key={q.id} value={idx}>
                      #{idx + 1} ({q.id})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Active team selector */}
            <label className="flex items-center gap-1.5 text-xs">
              <span className="font-pixel text-[10px] uppercase tracking-wider text-pub-muted">
                Active team:
              </span>
              <select
                value={activeTeamId}
                onChange={(e) => setActiveTeamId(e.target.value)}
                className="pixel-well px-2 py-1 text-xs font-semibold text-pub-ink"
              >
                {MOCK_TEAMS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            {/* Toggles */}
            <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showPromptOnPhones}
                onChange={(e) => setShowPromptOnPhones(e.target.checked)}
                className="accent-brand-gold"
              />
              <span>showPromptOnPhones</span>
            </label>

            <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={phoneWidth360}
                onChange={(e) => setPhoneWidth360(e.target.checked)}
                className="accent-brand-gold"
              />
              <span>360px phone frame</span>
            </label>

            <div className="flex items-center gap-2 ml-auto">
              <Countdown clock={clock} size="sm" />
              <Button
                size="sm"
                variant="secondary"
                disabled={phase !== 'question_open'}
                onClick={() => {
                  setClockRunning((r) => !r);
                  setClockSeed((n) => n + 1);
                }}
              >
                {clockRunning ? 'Pause clock' : 'Run clock'}
              </Button>
              <Button size="sm" variant="ghost" onClick={resetPlaygroundState}>
                Reset
              </Button>
            </div>
          </div>
        </Panel>

        {/* Three side-by-side panes: Team | Display | Host */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          {/* Team Pane */}
          <Panel
            title="Team Controller"
            subtitle={`Playing as ${activeTeam.name} · /play`}
            headerRight={
              <span className="pixel-tag bg-ink-black px-2 py-0.5 font-pixel text-[9px] text-brand-teal">
                {phoneWidth360 ? '360px' : 'fluid'}
              </span>
            }
          >
            {lastError && (
              <div className="mb-3 pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3 py-2 text-xs font-semibold text-[#ff9bb0]">
                {lastError}
              </div>
            )}
            <div
              className={
                phoneWidth360
                  ? 'mx-auto w-full max-w-[360px] border-[3px] border-ink-black stage-grid-bg p-3.5 shadow-[inset_3px_3px_0_0_#090617]'
                  : 'w-full border-[3px] border-ink-black stage-grid-bg p-3.5 shadow-[inset_3px_3px_0_0_#090617]'
              }
            >
              {phase === 'question_ready' ? (
                <div className="py-10 text-center text-sm text-pub-muted">
                  Eyes on the big screen — waiting for the host to start the clock.
                </div>
              ) : (
                <TeamViewComponent
                  question={publicQuestion}
                  answer={activeTeamAnswer}
                  clock={clock}
                  serverOffsetMs={0}
                  phase={phase}
                  reveal={reveal}
                  marking={activeTeamMarking}
                  showPromptOnPhones={showPromptOnPhones}
                  locked={activeTeamLocked}
                  lastFeedback={feedbackByTeam[activeTeamId]}
                  onDraft={(payload) => handleTeamSubmit(payload, false)}
                  onLock={(payload) => handleTeamSubmit(payload, true)}
                />
              )}
            </div>
          </Panel>

          {/* Display Pane */}
          <Panel
            title="Venue Display"
            subtitle={`Pub TV view · /display · phase: ${phase}`}
            headerRight={<Countdown clock={clock} size="sm" />}
          >
            <div className="border-[3px] border-ink-black stage-sunburst p-4 min-h-[280px] shadow-[inset_3px_3px_0_0_#090617]">
              {phase === 'question_ready' ? (
                <div className="py-12 text-center">
                  <div className="inline-block pixel-tag bg-brand-teal text-ink-black px-3 py-1 font-pixel text-[10px] font-bold uppercase tracking-widest -rotate-1">
                    {FORMAT_META[selectedKind].defaultRoundName}
                  </div>
                  <div className="mt-3 font-display text-3xl text-pub-ink pixel-shadow-md">
                    Question Ready
                  </div>
                  <p className="mt-2 text-xs font-medium text-pub-muted">
                    No question text is shown until the clock starts.
                  </p>
                </div>
              ) : (
                <DisplayViewComponent
                  question={publicQuestion}
                  clock={clock}
                  serverOffsetMs={0}
                  phase={phase}
                  reveal={reveal}
                  teamStatuses={teamStatuses}
                  teamResults={teamResults}
                />
              )}
            </div>
          </Panel>

          {/* Host Pane */}
          <Panel
            title="Host Console"
            subtitle={`Authoritative view · /host · max ${mod.maxPoints(question)} pts`}
          >
            <HostViewComponent
              question={question}
              publicQuestion={publicQuestion}
              teams={[...MOCK_TEAMS]}
              answers={answers}
              markings={markings}
              phase={phase}
              stageIndex={safeStageIndex}
              onOverride={handleOverride}
            />
          </Panel>
        </div>
      </div>
    </main>
  );
}
