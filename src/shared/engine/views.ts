/**
 * Per-audience snapshot builder enforcing the strict no-leak rule.
 */

import { FORMAT_MODULES, getAnyFormatModule, type FormatRegistry } from '../formats/index';
import type {
  Audience,
  BaseView,
  DisplayView,
  HostTeamInfo,
  HostView,
  Night,
  PublicTeam,
  RoomState,
  RoomView,
  RunSheetRound,
  TeamQuestionStatus,
  TeamRevealResult,
  TeamScore,
  TeamView,
} from '../types';
import { hostScorecard, hostUpcoming, knowledgeCallouts } from './host-preview';
import { getCurrentQuestion, getCurrentRound, nextActionLabel } from './phases';
import { scoresOf } from './scores';

function buildBaseView(state: RoomState, night: Night, now: number): BaseView {
  const round = getCurrentRound(state, night);
  const question = getCurrentQuestion(state, night);
  const inQuestionPhase =
    state.phase === 'question_ready' ||
    state.phase === 'question_open' ||
    state.phase === 'question_locked' ||
    state.phase === 'question_revealed';

  return {
    roomCode: state.code,
    nightId: night.id,
    nightTitle: night.title,
    venue: night.venue,
    phase: state.phase,
    roundIndex: state.roundIndex,
    roundCount: night.rounds.length,
    questionIndex: state.questionIndex,
    currentRound:
      state.phase === 'lobby' || state.phase === 'final' || !round
        ? null
        : {
            id: round.id,
            index: state.roundIndex,
            name: round.name,
            rule: round.rule,
            questionCount: round.questions.length,
          },
    questionMeta:
      inQuestionPhase && round && question
        ? {
            id: question.id,
            kind: question.kind,
            indexInRound: state.questionIndex,
            totalInRound: round.questions.length,
            roundIndex: state.roundIndex,
            roundName: round.name,
          }
        : null,
    clock: state.phase === 'question_open' && state.clock ? { ...state.clock } : null,
    serverNow: now,
    revision: state.revision,
  };
}

function buildRunSheet(state: RoomState, night: Night): RunSheetRound[] {
  return night.rounds.map((round, rIdx) => {
    const rStatus =
      state.phase === 'lobby'
        ? 'upcoming'
        : state.phase === 'final' || rIdx < state.roundIndex
          ? 'done'
          : rIdx === state.roundIndex
            ? 'current'
            : 'upcoming';

    return {
      id: round.id,
      index: rIdx,
      name: round.name,
      rule: round.rule,
      status: rStatus,
      questions: round.questions.map((q, qIdx) => {
        const qStatus =
          rStatus === 'done'
            ? 'done'
            : rStatus === 'upcoming'
              ? 'upcoming'
              : state.phase === 'round_scores' || qIdx < state.questionIndex
                ? 'done'
                : qIdx === state.questionIndex && state.phase !== 'round_intro'
                  ? 'current'
                  : 'upcoming';
        return {
          id: q.id,
          kind: q.kind,
          indexInRound: qIdx,
          status: qStatus,
          label: `Q${qIdx + 1}`,
        };
      }),
    };
  });
}

function toPublicTeams(state: RoomState): PublicTeam[] {
  return state.teamOrder
    .map((id) => state.teams[id])
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .map((t) => ({ id: t.id, name: t.name, connected: t.connected }));
}

function toHostTeams(state: RoomState): HostTeamInfo[] {
  return state.teamOrder
    .map((id) => state.teams[id])
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .map((t) => ({
      id: t.id,
      name: t.name,
      connected: t.connected,
      awayCount: t.awayCount,
      isAway: t.isAway,
    }));
}

/**
 * Build a full, audience-specific view snapshot from `RoomState`.
 *
 * Hard no-leak guarantees:
 * - DisplayView and TeamView never receive question content before `question_open`.
 * - DisplayView and TeamView never receive reveal data, markings, or answers before `question_revealed`.
 * - DisplayView and TeamView never receive the leaderboard outside `round_scores` / `final`.
 * - Team secrets are never included in any view; away counts are host-only.
 * - When `night.showPromptOnPhones` is false, TeamView omits prompt/clue text for classic/clues.
 * - `upcoming` and `scorecard` exist only on HostView. Their cue and line fields omit answers.
 * - `callouts` on DisplayView and TeamView are empty before `question_revealed`, and never carry answer text.
 */
export function viewFor(
  state: RoomState,
  night: Night,
  audience: { role: 'host' },
  now: number,
  formats?: FormatRegistry,
): HostView;
export function viewFor(
  state: RoomState,
  night: Night,
  audience: { role: 'display' },
  now: number,
  formats?: FormatRegistry,
): DisplayView;
export function viewFor(
  state: RoomState,
  night: Night,
  audience: { role: 'team'; teamId: string },
  now: number,
  formats?: FormatRegistry,
): TeamView;
export function viewFor(
  state: RoomState,
  night: Night,
  audience: Audience,
  now: number,
  formats?: FormatRegistry,
): RoomView;
export function viewFor(
  state: RoomState,
  night: Night,
  audience: Audience,
  now: number,
  formats: FormatRegistry = FORMAT_MODULES,
): RoomView {
  const base = buildBaseView(state, night, now);
  const question = getCurrentQuestion(state, night);
  const leaderboard = scoresOf(state, night);

  const inQuestionPhase =
    state.phase === 'question_ready' ||
    state.phase === 'question_open' ||
    state.phase === 'question_locked' ||
    state.phase === 'question_revealed';
  const isQuestionVisible =
    state.phase === 'question_open' ||
    state.phase === 'question_locked' ||
    state.phase === 'question_revealed';
  const isRevealed = state.phase === 'question_revealed';
  const isLeaderboardPhase = state.phase === 'round_scores' || state.phase === 'final';

  const mod = question ? getAnyFormatModule(question.kind, formats) : null;
  const qRecord = question ? state.questions[question.id] : undefined;

  const stageIndex = (() => {
    if (!question || !mod) return 0;
    if (state.phase === 'question_open') {
      return state.clock?.stageIndex ?? 0;
    }
    if (state.phase === 'question_locked' || state.phase === 'question_revealed') {
      return Math.max(0, mod.stages(question).length - 1);
    }
    return 0;
  })();

  const teamStatuses: TeamQuestionStatus[] = state.teamOrder
    .map((id) => state.teams[id])
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .map((t) => {
      if (!isQuestionVisible || !question || !mod) {
        return {
          teamId: t.id,
          teamName: t.name,
          connected: t.connected,
          locked: false,
        };
      }
      const ans = qRecord?.answers[t.id];
      const progress = mod.publicProgress ? mod.publicProgress(question, ans) : undefined;
      return {
        teamId: t.id,
        teamName: t.name,
        connected: t.connected,
        locked: mod.isLocked(ans),
        ...(progress !== undefined ? { progress: { ...progress } } : {}),
      };
    });

  if (audience.role === 'host') {
    const hasCurrentQuestion = inQuestionPhase && question !== null && mod !== null;
    return {
      ...base,
      role: 'host',
      showPromptOnPhones: night.showPromptOnPhones,
      runSheet: buildRunSheet(state, night),
      question: hasCurrentQuestion ? question : null,
      publicQuestion: hasCurrentQuestion ? mod.toPublic(question, stageIndex) : null,
      reveal: hasCurrentQuestion ? mod.toReveal(question) : null,
      teams: toHostTeams(state),
      teamStatuses,
      answers: hasCurrentQuestion && qRecord ? { ...qRecord.answers } : {},
      markings: hasCurrentQuestion && qRecord ? { ...qRecord.markings } : {},
      leaderboard,
      adjustments: state.adjustments.map((adj) => ({ ...adj })),
      upcoming: hostUpcoming(state, night),
      callouts: knowledgeCallouts(state, night, 'host'),
      scorecard: hostScorecard(state, night),
      nextActionLabel: nextActionLabel(state, night),
    };
  }

  if (audience.role === 'display') {
    const publicQuestion =
      isQuestionVisible && question && mod ? mod.toPublic(question, stageIndex) : null;
    const reveal = isRevealed && question && mod ? mod.toReveal(question) : null;
    const teamResults: TeamRevealResult[] | null =
      isRevealed && question && mod
        ? state.teamOrder
            .map((id) => state.teams[id])
            .filter((t): t is NonNullable<typeof t> => t !== undefined)
            .map((t) => ({
              teamId: t.id,
              teamName: t.name,
              ...(qRecord?.answers[t.id] !== undefined ? { answer: qRecord.answers[t.id] } : {}),
              marking: qRecord?.markings[t.id] ?? mod.mark(question, qRecord?.answers[t.id]),
            }))
        : null;

    return {
      ...base,
      role: 'display',
      teams: toPublicTeams(state),
      question: publicQuestion,
      reveal,
      teamStatuses,
      teamResults,
      leaderboard: isLeaderboardPhase ? leaderboard : null,
      callouts: knowledgeCallouts(state, night, 'public'),
    };
  }

  const teamRecord = state.teams[audience.teamId];
  const teamInfo: PublicTeam = teamRecord
    ? { id: teamRecord.id, name: teamRecord.name, connected: teamRecord.connected }
    : { id: audience.teamId, name: 'Unknown Team', connected: false };
  const myScore: TeamScore = leaderboard.find((s) => s.teamId === audience.teamId) ?? {
    teamId: teamInfo.id,
    teamName: teamInfo.name,
    rank: leaderboard.length + 1,
    total: 0,
    roundTotal: 0,
    adjustmentsTotal: 0,
  };

  let teamPublicQuestion =
    isQuestionVisible && question && mod ? mod.toPublic(question, stageIndex) : null;
  if (teamPublicQuestion && !night.showPromptOnPhones) {
    if (teamPublicQuestion.kind === 'classic') {
      teamPublicQuestion = { ...teamPublicQuestion, prompt: '' };
    } else if (teamPublicQuestion.kind === 'clues') {
      teamPublicQuestion = { ...teamPublicQuestion, clues: [] };
    }
  }

  const myAnswer = isQuestionVisible ? (qRecord?.answers[audience.teamId] ?? null) : null;
  const myMarking =
    isRevealed && question && mod
      ? (qRecord?.markings[audience.teamId] ?? mod.mark(question, qRecord?.answers[audience.teamId]))
      : null;

  return {
    ...base,
    role: 'team',
    showPromptOnPhones: night.showPromptOnPhones,
    team: teamInfo,
    myScore,
    question: teamPublicQuestion,
    reveal: isRevealed && question && mod ? mod.toReveal(question) : null,
    myAnswer,
    myMarking,
    teamCount: state.teamOrder.length,
    leaderboard: isLeaderboardPhase ? leaderboard : null,
    callouts: knowledgeCallouts(state, night, 'public'),
  };
}
