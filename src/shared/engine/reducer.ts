/**
 * Pure room state constructor and game engine reducer.
 * Implements phase transitions, multi-stage clocks, team lifecycle, answer intake
 * through the format registry, marking at lock, host overrides, manual adjustments,
 * away counts, and night reset without mutating input state.
 */

import { FORMAT_MODULES, getAnyFormatModule, type FormatRegistry } from '../formats/index';
import { stepKey, TEAM_NAME_MAX, TEAM_NAME_MIN } from '../protocol';
import type {
  Answer,
  ClockState,
  EngineAction,
  Marking,
  Night,
  Question,
  QuestionRecord,
  RoomState,
  ScoreAdjustment,
  Team,
  Verdict,
} from '../types';
import {
  isExpired,
  LATE_GRACE_MS as UTIL_LATE_GRACE_MS,
  remainingMs,
  scaleDurationMs,
} from '../util/clock';
import { findQuestionById, getCurrentQuestion, getCurrentRound } from './phases';

/** Server-enforced network grace window (ms) after `clock.endsAt` before rejecting late answers. */
export const LATE_GRACE_MS = UTIL_LATE_GRACE_MS;

export interface CreateRoomOptions {
  /** Room join code shown on the venue display (e.g. "SQUIZ"). */
  code: string;
  /** Loaded trivia night content definition. */
  night: Night;
  /** Multiplier applied to every stage clock length (`SQUIZ_CLOCK_SCALE`, defaults to 1). */
  clockScale?: number;
}

export interface ReduceContext {
  /** Authoritative server timestamp in epoch milliseconds. */
  now: number;
  /** Loaded trivia night content definition. */
  night: Night;
  /**
   * Optional format module registry override for isolated engine tests.
   * Defaults to the production `FORMAT_MODULES` registry.
   */
  formats?: FormatRegistry;
}

export interface ReduceResult {
  /** Resulting room state (identical reference to input `state` when rejected with an error). */
  state: RoomState;
  /** Human-readable rejection reason if the action could not be applied. */
  error?: string;
  /** Optional format-specific feedback returned by `TEAM_ANSWER` (e.g. Wall guess outcome). */
  feedback?: unknown;
}

/**
 * Construct a clean initial `RoomState` in the `lobby` phase for the given night.
 */
export function createRoom(options: CreateRoomOptions): RoomState {
  const scale =
    options.clockScale !== undefined && Number.isFinite(options.clockScale) && options.clockScale > 0
      ? options.clockScale
      : 1;
  return {
    version: 2,
    code: options.code.trim().toUpperCase(),
    nightId: options.night.id,
    phase: 'lobby',
    roundIndex: 0,
    questionIndex: 0,
    clock: null,
    clockScale: scale,
    teams: {},
    teamOrder: [],
    questions: {},
    adjustments: [],
    revision: 0,
  };
}

function validateTeamName(
  state: RoomState,
  rawName: string,
  excludeTeamId?: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const name = rawName.trim();
  if (name.length < TEAM_NAME_MIN) {
    return { ok: false, error: `Team name must be at least ${TEAM_NAME_MIN} characters` };
  }
  if (name.length > TEAM_NAME_MAX) {
    return { ok: false, error: `Team name must be at most ${TEAM_NAME_MAX} characters` };
  }
  const needle = name.toLowerCase();
  for (const id of state.teamOrder) {
    if (id === excludeTeamId) continue;
    const team = state.teams[id];
    if (team && team.name.toLowerCase() === needle) {
      return { ok: false, error: 'That team name is already taken' };
    }
  }
  return { ok: true, name };
}

function clearAwayFlags(teams: Record<string, Team>): Record<string, Team> {
  let changed = false;
  const next: Record<string, Team> = {};
  for (const [id, team] of Object.entries(teams)) {
    if (team.isAway) {
      changed = true;
      next[id] = { ...team, isAway: false };
    } else {
      next[id] = team;
    }
  }
  return changed ? next : teams;
}

function buildStageClock(
  stageLengths: number[],
  stageIndex: number,
  clockScale: number,
  now: number,
): ClockState {
  const durationMs = scaleDurationMs(stageLengths[stageIndex] ?? 0, clockScale);
  return {
    stageIndex,
    stageCount: stageLengths.length,
    endsAt: now + durationMs,
    durationMs,
  };
}

function lockOpenQuestion(
  state: RoomState,
  question: Question,
  finalStageIndex: number,
  formats: FormatRegistry,
): RoomState {
  const mod = getAnyFormatModule(question.kind, formats);
  const existingRecord = state.questions[question.id];
  const existingAnswers = existingRecord?.answers ?? {};
  const existingMarkings = existingRecord?.markings ?? {};

  const finalAnswers: Record<string, Answer> = {};
  const markings: Record<string, Marking> = {};

  for (const teamId of state.teamOrder) {
    if (!state.teams[teamId]) continue;
    const prevAnswer = existingAnswers[teamId];
    const finalised = mod.finalise(question, prevAnswer, { stageIndex: finalStageIndex });
    if (finalised !== undefined) {
      finalAnswers[teamId] = finalised;
    }
    const existingMark = existingMarkings[teamId];
    markings[teamId] = existingMark?.overridden ? existingMark : mod.mark(question, finalised);
  }

  const nextRecord: QuestionRecord = {
    answers: finalAnswers,
    markings,
    revealed: existingRecord?.revealed ?? false,
  };

  return {
    ...state,
    phase: 'question_locked',
    clock: null,
    teams: clearAwayFlags(state.teams),
    questions: {
      ...state.questions,
      [question.id]: nextRecord,
    },
    revision: state.revision + 1,
  };
}

function advanceOpenStageOrLock(
  state: RoomState,
  question: Question,
  ctx: ReduceContext,
  formats: FormatRegistry,
): ReduceResult {
  if (!state.clock) {
    return { state, error: 'No active clock for open question' };
  }
  const mod = getAnyFormatModule(question.kind, formats);
  const stageLengths = mod.stages(question);
  const nextStageIndex = state.clock.stageIndex + 1;

  if (nextStageIndex < state.clock.stageCount && nextStageIndex < stageLengths.length) {
    return {
      state: {
        ...state,
        clock: buildStageClock(stageLengths, nextStageIndex, state.clockScale, ctx.now),
        revision: state.revision + 1,
      },
    };
  }

  return {
    state: lockOpenQuestion(state, question, state.clock.stageIndex, formats),
  };
}

function handleAdvance(
  state: RoomState,
  ctx: ReduceContext,
  formats: FormatRegistry,
): ReduceResult {
  const { night } = ctx;

  switch (state.phase) {
    case 'lobby': {
      if (night.rounds.length === 0) {
        return { state, error: 'Night has no rounds' };
      }
      return {
        state: {
          ...state,
          phase: 'round_intro',
          roundIndex: 0,
          questionIndex: 0,
          clock: null,
          revision: state.revision + 1,
        },
      };
    }

    case 'round_intro': {
      const round = getCurrentRound(state, night);
      if (!round) {
        return { state, error: 'No current round' };
      }
      if (round.questions.length === 0) {
        return {
          state: {
            ...state,
            phase: 'round_scores',
            questionIndex: 0,
            clock: null,
            revision: state.revision + 1,
          },
        };
      }
      return {
        state: {
          ...state,
          phase: 'question_ready',
          questionIndex: 0,
          clock: null,
          revision: state.revision + 1,
        },
      };
    }

    case 'question_ready': {
      const question = getCurrentQuestion(state, night);
      if (!question) {
        return { state, error: 'No current question' };
      }
      const mod = getAnyFormatModule(question.kind, formats);
      const stageLengths = mod.stages(question);
      if (stageLengths.length === 0) {
        return { state, error: 'Question has no stages' };
      }
      const existingRecord = state.questions[question.id];
      const nextQuestions = existingRecord
        ? state.questions
        : {
            ...state.questions,
            [question.id]: {
              answers: {},
              markings: {},
              revealed: false,
            },
          };

      return {
        state: {
          ...state,
          phase: 'question_open',
          clock: buildStageClock(stageLengths, 0, state.clockScale, ctx.now),
          teams: clearAwayFlags(state.teams),
          questions: nextQuestions,
          revision: state.revision + 1,
        },
      };
    }

    case 'question_open': {
      const question = getCurrentQuestion(state, night);
      if (!question) {
        return { state, error: 'No current question' };
      }
      return advanceOpenStageOrLock(state, question, ctx, formats);
    }

    case 'question_locked': {
      const question = getCurrentQuestion(state, night);
      if (!question) {
        return { state, error: 'No current question' };
      }
      const mod = getAnyFormatModule(question.kind, formats);
      const existingRecord = state.questions[question.id] ?? {
        answers: {},
        markings: {},
        revealed: false,
      };
      const nextMarkings: Record<string, Marking> = { ...existingRecord.markings };
      for (const teamId of state.teamOrder) {
        if (!state.teams[teamId]) continue;
        if (!nextMarkings[teamId]) {
          nextMarkings[teamId] = mod.mark(question, existingRecord.answers[teamId]);
        }
      }

      return {
        state: {
          ...state,
          phase: 'question_revealed',
          clock: null,
          questions: {
            ...state.questions,
            [question.id]: {
              answers: { ...existingRecord.answers },
              markings: nextMarkings,
              revealed: true,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'question_revealed': {
      const round = getCurrentRound(state, night);
      if (!round) {
        return { state, error: 'No current round' };
      }
      if (state.questionIndex + 1 < round.questions.length) {
        return {
          state: {
            ...state,
            phase: 'question_ready',
            questionIndex: state.questionIndex + 1,
            clock: null,
            revision: state.revision + 1,
          },
        };
      }
      return {
        state: {
          ...state,
          phase: 'round_scores',
          clock: null,
          revision: state.revision + 1,
        },
      };
    }

    case 'round_scores': {
      if (state.roundIndex + 1 < night.rounds.length) {
        return {
          state: {
            ...state,
            phase: 'round_intro',
            roundIndex: state.roundIndex + 1,
            questionIndex: 0,
            clock: null,
            revision: state.revision + 1,
          },
        };
      }
      return {
        state: {
          ...state,
          phase: 'final',
          clock: null,
          revision: state.revision + 1,
        },
      };
    }

    case 'final': {
      return { state, error: 'Night has already finished; use RESET_NIGHT to restart' };
    }
  }
}

function handleTeamAnswer(
  state: RoomState,
  action: Extract<EngineAction, { type: 'TEAM_ANSWER' }>,
  ctx: ReduceContext,
  formats: FormatRegistry,
): ReduceResult {
  if (!state.teams[action.teamId]) {
    return { state, error: 'Unknown team' };
  }
  if (state.phase !== 'question_open' || !state.clock) {
    return { state, error: 'Question is not open for answers' };
  }
  const question = getCurrentQuestion(state, ctx.night);
  if (!question || question.id !== action.questionId) {
    return { state, error: 'Answer is for the wrong question' };
  }

  if (state.clock.pausedRemainingMs === undefined) {
    if (isExpired(state.clock.endsAt, ctx.now, LATE_GRACE_MS)) {
      return { state, error: 'Answer arrived too late' };
    }
  } else if (state.clock.pausedRemainingMs <= 0) {
    return { state, error: 'Answer arrived too late' };
  }

  const mod = getAnyFormatModule(question.kind, formats);
  const existingRecord = state.questions[question.id] ?? {
    answers: {},
    markings: {},
    revealed: false,
  };
  const prevAnswer = existingRecord.answers[action.teamId];
  const submitted = mod.submit(question, prevAnswer, action.payload, {
    stageIndex: state.clock.stageIndex,
    final: action.final,
  });

  if ('error' in submitted) {
    return { state, error: submitted.error };
  }

  const nextState: RoomState = {
    ...state,
    questions: {
      ...state.questions,
      [question.id]: {
        answers: {
          ...existingRecord.answers,
          [action.teamId]: submitted.answer,
        },
        markings: existingRecord.markings,
        revealed: existingRecord.revealed,
      },
    },
    revision: state.revision + 1,
  };

  return {
    state: nextState,
    ...(submitted.feedback !== undefined ? { feedback: submitted.feedback } : {}),
  };
}

/**
 * Pure engine state transition function.
 * Performs no I/O, no timers, no randomness, and NEVER mutates `state`.
 */
export function reduce(
  state: RoomState,
  action: EngineAction,
  ctx: ReduceContext,
): ReduceResult {
  const formats = ctx.formats ?? FORMAT_MODULES;
  if ('teamId' in action && action.type !== 'TEAM_JOIN' && !Object.hasOwn(state.teams, action.teamId)) {
    return { state, error: 'Unknown team' };
  }

  switch (action.type) {
    case 'ADVANCE':
      if (action.expectedStep !== undefined && action.expectedStep !== stepKey(state)) return { state };
      return handleAdvance(state, ctx, formats);

    case 'STAGE_EXPIRED': {
      // Stale expiries (wrong phase, paused, wrong question, or wrong stage) are safe no-ops.
      if (state.phase !== 'question_open' || !state.clock) {
        return { state };
      }
      if (state.clock.pausedRemainingMs !== undefined) {
        return { state };
      }
      const question = getCurrentQuestion(state, ctx.night);
      if (!question || question.id !== action.questionId) {
        return { state };
      }
      if (state.clock.stageIndex !== action.stageIndex) {
        return { state };
      }
      return advanceOpenStageOrLock(state, question, ctx, formats);
    }

    case 'PAUSE_CLOCK': {
      if (state.phase !== 'question_open' || !state.clock) {
        return { state, error: 'No active clock to pause' };
      }
      if (state.clock.pausedRemainingMs !== undefined) {
        return { state, error: 'Clock is already paused' };
      }
      const pausedRemainingMs = remainingMs(state.clock.endsAt, ctx.now);
      return {
        state: {
          ...state,
          clock: {
            ...state.clock,
            pausedRemainingMs,
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'RESUME_CLOCK': {
      if (state.phase !== 'question_open' || !state.clock) {
        return { state, error: 'No active clock to resume' };
      }
      if (state.clock.pausedRemainingMs === undefined) {
        return { state, error: 'Clock is not paused' };
      }
      const { pausedRemainingMs, ...running } = state.clock;
      const nextClock: ClockState = {
        ...running,
        endsAt: ctx.now + pausedRemainingMs,
      };
      return {
        state: {
          ...state,
          clock: nextClock,
          revision: state.revision + 1,
        },
      };
    }

    case 'ADD_TIME': {
      if (state.phase !== 'question_open' || !state.clock) {
        return { state, error: 'No active clock to extend' };
      }
      if (!Number.isFinite(action.seconds) || action.seconds <= 0) {
        return { state, error: 'Seconds to add must be a positive number' };
      }
      const deltaMs = Math.round(action.seconds * 1000);
      const nextClock: ClockState =
        state.clock.pausedRemainingMs !== undefined
          ? {
              ...state.clock,
              endsAt: state.clock.endsAt + deltaMs,
              durationMs: state.clock.durationMs + deltaMs,
              pausedRemainingMs: state.clock.pausedRemainingMs + deltaMs,
            }
          : {
              ...state.clock,
              endsAt: Math.max(state.clock.endsAt, ctx.now) + deltaMs,
              durationMs: state.clock.durationMs + deltaMs,
            };
      return {
        state: {
          ...state,
          clock: nextClock,
          revision: state.revision + 1,
        },
      };
    }

    case 'TEAM_JOIN': {
      const teamId = action.teamId.trim();
      const secret = action.secret.trim();
      if (!teamId || !secret) {
        return { state, error: 'Team ID and secret are required' };
      }

      const existing = state.teams[teamId];
      if (existing) {
        if (existing.secret !== secret) {
          return { state, error: 'Team ID already exists' };
        }
        const trimmedName = action.name.trim();
        let nextName = existing.name;
        if (trimmedName.length > 0 && trimmedName !== existing.name) {
          if (state.phase !== 'lobby') {
            return { state, error: 'Teams can only rename in the lobby' };
          }
          const checked = validateTeamName(state, trimmedName, teamId);
          if (!checked.ok) {
            return { state, error: checked.error };
          }
          nextName = checked.name;
        }
        if (existing.connected && nextName === existing.name) {
          return { state };
        }
        return {
          state: {
            ...state,
            teams: {
              ...state.teams,
              [teamId]: {
                ...existing,
                name: nextName,
                connected: true,
              },
            },
            revision: state.revision + 1,
          },
        };
      }

      if (state.phase === 'final') {
        return { state, error: 'Cannot join after the night has finished' };
      }
      const checked = validateTeamName(state, action.name);
      if (!checked.ok) {
        return { state, error: checked.error };
      }

      const newTeam: Team = {
        id: teamId,
        name: checked.name,
        secret,
        connected: true,
        joinedAt: ctx.now,
        awayCount: 0,
        isAway: false,
      };
      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [teamId]: newTeam,
          },
          teamOrder: [...state.teamOrder, teamId],
          revision: state.revision + 1,
        },
      };
    }

    case 'TEAM_RENAME': {
      if (state.phase !== 'lobby') {
        return { state, error: 'Teams can only rename in the lobby' };
      }
      const existing = state.teams[action.teamId];
      if (!existing) {
        return { state, error: 'Unknown team' };
      }
      const checked = validateTeamName(state, action.name, action.teamId);
      if (!checked.ok) {
        return { state, error: checked.error };
      }
      if (checked.name === existing.name) {
        return { state };
      }
      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [action.teamId]: {
              ...existing,
              name: checked.name,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'RENAME_TEAM': {
      const existing = state.teams[action.teamId];
      if (!existing) {
        return { state, error: 'Unknown team' };
      }
      const checked = validateTeamName(state, action.name, action.teamId);
      if (!checked.ok) {
        return { state, error: checked.error };
      }
      if (checked.name === existing.name) {
        return { state };
      }
      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [action.teamId]: {
              ...existing,
              name: checked.name,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'TEAM_CONNECTION': {
      const existing = state.teams[action.teamId];
      if (!existing) {
        return { state, error: 'Unknown team' };
      }
      if (existing.connected === action.connected) {
        return { state };
      }
      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [action.teamId]: {
              ...existing,
              connected: action.connected,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'REMOVE_TEAM': {
      if (!state.teams[action.teamId]) {
        return { state, error: 'Unknown team' };
      }
      const nextTeams: Record<string, Team> = {};
      for (const [id, team] of Object.entries(state.teams)) {
        if (id !== action.teamId) {
          nextTeams[id] = team;
        }
      }
      const nextTeamOrder = state.teamOrder.filter((id) => id !== action.teamId);
      const nextAdjustments = state.adjustments.filter((adj) => adj.teamId !== action.teamId);

      let questionsChanged = false;
      const nextQuestions: Record<string, QuestionRecord> = {};
      for (const [qId, rec] of Object.entries(state.questions)) {
        const hasAns = action.teamId in rec.answers;
        const hasMark = action.teamId in rec.markings;
        if (!hasAns && !hasMark) {
          nextQuestions[qId] = rec;
          continue;
        }
        questionsChanged = true;
        const nextAnswers: Record<string, Answer> = {};
        for (const [tId, ans] of Object.entries(rec.answers)) {
          if (tId !== action.teamId) nextAnswers[tId] = ans;
        }
        const nextMarkings: Record<string, Marking> = {};
        for (const [tId, mark] of Object.entries(rec.markings)) {
          if (tId !== action.teamId) nextMarkings[tId] = mark;
        }
        nextQuestions[qId] = {
          answers: nextAnswers,
          markings: nextMarkings,
          revealed: rec.revealed,
        };
      }

      return {
        state: {
          ...state,
          teams: nextTeams,
          teamOrder: nextTeamOrder,
          questions: questionsChanged ? nextQuestions : state.questions,
          adjustments: nextAdjustments,
          revision: state.revision + 1,
        },
      };
    }

    case 'TEAM_ANSWER':
      return handleTeamAnswer(state, action, ctx, formats);

    case 'TEAM_FOCUS': {
      const existing = state.teams[action.teamId];
      if (!existing) {
        return { state, error: 'Unknown team' };
      }
      const currentQ = getCurrentQuestion(state, ctx.night);
      const isMatchingOpenQuestion =
        state.phase === 'question_open' && currentQ !== null && currentQ.id === action.questionId;

      if (!isMatchingOpenQuestion) {
        if (action.visible && existing.isAway) {
          return {
            state: {
              ...state,
              teams: {
                ...state.teams,
                [action.teamId]: { ...existing, isAway: false },
              },
              revision: state.revision + 1,
            },
          };
        }
        return { state };
      }

      if (!action.visible) {
        if (existing.isAway) {
          return { state };
        }
        return {
          state: {
            ...state,
            teams: {
              ...state.teams,
              [action.teamId]: {
                ...existing,
                isAway: true,
                awayCount: existing.awayCount + 1,
              },
            },
            revision: state.revision + 1,
          },
        };
      }

      if (!existing.isAway) {
        return { state };
      }
      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [action.teamId]: {
              ...existing,
              isAway: false,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'OVERRIDE_MARKING': {
      const question = findQuestionById(ctx.night, action.questionId);
      if (!question) {
        return { state, error: 'Unknown question' };
      }
      if (!state.teams[action.teamId]) {
        return { state, error: 'Unknown team' };
      }
      if (!Number.isFinite(action.points) || action.points < 0) {
        return { state, error: 'Override points must be a non-negative finite number' };
      }
      const existingRecord = state.questions[action.questionId];
      if (!existingRecord) {
        return { state, error: 'Question has not been locked yet' };
      }
      const currentQ = getCurrentQuestion(state, ctx.night);
      if (state.phase === 'question_open' && currentQ?.id === action.questionId) {
        return { state, error: 'Cannot override marking while question is still open' };
      }

      const mod = getAnyFormatModule(question.kind, formats);
      const max = mod.maxPoints(question);
      if (action.points > max) return { state, error: `Override exceeds the ${max}-point question maximum` };
      const prevMarking = existingRecord.markings[action.teamId];
      const answer = existingRecord.answers[action.teamId];
      const fullCredit = question.kind === 'clues' && answer && 'lockedStage' in answer
        ? question.values[answer.lockedStage ?? question.values.length - 1] ?? max
        : max;
      const verdict: Verdict =
        action.points <= 0 ? 'wrong' : action.points >= fullCredit ? 'correct' : 'partial';

      const nextMarking: Marking = {
        points: action.points,
        max,
        verdict,
        detail: prevMarking?.points === action.points ? prevMarking.detail : 'Host override',
        overridden: true,
      };

      return {
        state: {
          ...state,
          questions: {
            ...state.questions,
            [action.questionId]: {
              answers: existingRecord.answers,
              markings: {
                ...existingRecord.markings,
                [action.teamId]: nextMarking,
              },
              revealed: existingRecord.revealed,
            },
          },
          revision: state.revision + 1,
        },
      };
    }

    case 'ADJUST_SCORE': {
      if (!state.teams[action.teamId]) {
        return { state, error: 'Unknown team' };
      }
      if (!Number.isFinite(action.delta)) {
        return { state, error: 'Score adjustment delta must be a finite number' };
      }
      const trimmedNote = action.note?.trim();
      const adjustment: ScoreAdjustment = {
        id: `adj-${state.revision + 1}-${state.adjustments.length + 1}`,
        teamId: action.teamId,
        delta: action.delta,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        createdAt: ctx.now,
      };
      return {
        state: {
          ...state,
          adjustments: [...state.adjustments, adjustment],
          revision: state.revision + 1,
        },
      };
    }

    case 'RESET_NIGHT': {
      let nextTeams: Record<string, Team> = {};
      let nextTeamOrder: string[] = [];
      if (action.keepTeams) {
        nextTeamOrder = [...state.teamOrder];
        for (const [id, team] of Object.entries(state.teams)) {
          nextTeams[id] = {
            ...team,
            awayCount: 0,
            isAway: false,
          };
        }
      }
      return {
        state: {
          ...state,
          phase: 'lobby',
          roundIndex: 0,
          questionIndex: 0,
          clock: null,
          teams: nextTeams,
          teamOrder: nextTeamOrder,
          questions: {},
          adjustments: [],
          revision: state.revision + 1,
        },
      };
    }
  }
}
