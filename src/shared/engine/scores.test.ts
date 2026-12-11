import { describe, expect, it } from 'vitest';
import type { Night, RoomState } from '../types';
import { createRoom, reduce, scoresOf } from './index';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

const SCORE_NIGHT: Night = {
  id: 'score-test-night',
  title: 'Score Test Night',
  venue: 'The Squiz Arms',
  showPromptOnPhones: false,
  rounds: [
    {
      id: 'r1',
      name: 'Quick Squiz',
      rule: '2 pts each',
      questions: [
        {
          id: 'q1',
          kind: 'classic',
          prompt: '18 + 7?',
          answer: '25',
          accepted: ['25'],
          points: 2,
          timeSeconds: 30,
        },
      ],
    },
  ],
};

describe('Engine scoresOf — derived totals and shared competition ranks', () => {
  it('computes standard competition ranks (1, 1, 3, 4) without mutating RoomState', () => {
    let state: RoomState = createRoom({ code: 'SQUIZ', night: SCORE_NIGHT });
    const join = (teamId: string, name: string) => {
      state = reduce(
        deepFreeze(state),
        { type: 'TEAM_JOIN', teamId, name, secret: `sec-${teamId}` },
        { now: 1000, night: SCORE_NIGHT },
      ).state;
    };

    join('t1', 'Quizzy Rascals');
    join('t2', 'Les Quizerables');
    join('t3', 'Agatha Quiztie');
    join('t4', 'The Squizzards');

    for (let i = 0; i < 3; i++) {
      state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: 2000, night: SCORE_NIGHT }).state;
    }

    // t1 and t2 get q1 right (2 pts), t3 and t4 wrong (0 pts)
    for (const id of ['t1', 't2']) {
      state = reduce(
        deepFreeze(state),
        { type: 'TEAM_ANSWER', teamId: id, questionId: 'q1', payload: { text: '25' }, final: true },
        { now: 3000, night: SCORE_NIGHT },
      ).state;
    }

    // Lock q1: still unrevealed so scores are 0 and all tied at rank 1
    state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: 4000, night: SCORE_NIGHT }).state;
    expect(state.phase).toBe('question_locked');
    expect(scoresOf(deepFreeze(state), SCORE_NIGHT).map((r) => ({ id: r.teamId, rank: r.rank, total: r.total }))).toEqual([
      { id: 't1', rank: 1, total: 0 },
      { id: 't2', rank: 1, total: 0 },
      { id: 't3', rank: 1, total: 0 },
      { id: 't4', rank: 1, total: 0 },
    ]);

    // Reveal q1: t1 & t2 tied at 2 (rank 1), t3 & t4 tied at 0 (rank 3)
    state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: 5000, night: SCORE_NIGHT }).state;
    expect(state.phase).toBe('question_revealed');

    state = reduce(
      deepFreeze(state),
      { type: 'ADJUST_SCORE', teamId: 't1', delta: 2 },
      { now: 5100, night: SCORE_NIGHT },
    ).state;
    state = reduce(
      deepFreeze(state),
      { type: 'ADJUST_SCORE', teamId: 't2', delta: 2 },
      { now: 5200, night: SCORE_NIGHT },
    ).state;
    state = reduce(
      deepFreeze(state),
      { type: 'ADJUST_SCORE', teamId: 't3', delta: 1 },
      { now: 5300, night: SCORE_NIGHT },
    ).state;

    const scores = scoresOf(deepFreeze(state), SCORE_NIGHT);
    expect(scores).toEqual([
      {
        teamId: 't1',
        teamName: 'Quizzy Rascals',
        rank: 1,
        total: 4,
        roundTotal: 2,
        adjustmentsTotal: 2,
        lastQuestionPoints: 2,
      },
      {
        teamId: 't2',
        teamName: 'Les Quizerables',
        rank: 1,
        total: 4,
        roundTotal: 2,
        adjustmentsTotal: 2,
        lastQuestionPoints: 2,
      },
      {
        teamId: 't3',
        teamName: 'Agatha Quiztie',
        rank: 3,
        total: 1,
        roundTotal: 0,
        adjustmentsTotal: 1,
        lastQuestionPoints: 0,
      },
      {
        teamId: 't4',
        teamName: 'The Squizzards',
        rank: 4,
        total: 0,
        roundTotal: 0,
        adjustmentsTotal: 0,
        lastQuestionPoints: 0,
      },
    ]);
  });
});
