import { describe, expect, it } from 'vitest';
import { BRAND } from '../brand';
import { DEMO_NIGHT } from '../content/demo-night';
import { FORMAT_MODULES, getAnyFormatModule, type FormatRegistry } from '../formats/index';
import type { EngineAction, Night, Phase, RoomState } from '../types';
import { createRoom, LATE_GRACE_MS, nextActionLabel, reduce, scoresOf } from './index';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

const TEST_NIGHT: Night = {
  id: 'engine-test-night-v1',
  title: `${BRAND.name} Engine Test Night`,
  venue: BRAND.defaultVenue,
  showPromptOnPhones: false,
  rounds: [
    {
      id: 'r1-classic',
      name: 'Quick Squiz',
      rule: 'Timed short answer',
      questions: [
        {
          id: 'q1-classic',
          kind: 'classic',
          prompt: '18 + 7?',
          answer: '25',
          accepted: ['25', 'twenty five', 'twenty-five'],
          points: 2,
          timeSeconds: 30,
        },
      ],
    },
    {
      id: 'r2-clues',
      name: 'Slow Reveal',
      rule: 'Four clues hardest-first',
      questions: [
        {
          id: 'q2-clues',
          kind: 'clues',
          category: 'Who am I?',
          clues: ['Clue 1', 'Clue 2', 'Clue 3', 'Clue 4'],
          values: [5, 3, 2, 1],
          stageSeconds: 20,
          answer: 'Phar Lap',
          accepted: ['Phar Lap'],
        },
      ],
    },
    {
      id: 'r3-wall',
      name: 'The Wall',
      rule: 'Four groups of four',
      questions: [
        {
          id: 'q3-wall',
          kind: 'wall',
          prompt: 'Find the four groups.',
          groups: [
            { connection: 'G0', tiles: ['A1', 'A2', 'A3', 'A4'] },
            { connection: 'G1', tiles: ['B1', 'B2', 'B3', 'B4'] },
            { connection: 'G2', tiles: ['C1', 'C2', 'C3', 'C4'] },
            { connection: 'G3', tiles: ['D1', 'D2', 'D3', 'D4'] },
          ],
          timeSeconds: 180,
          lives: 4,
          pointsPerGroup: 1,
          clearBonus: 2,
        },
      ],
    },
    {
      id: 'r4-chrono',
      name: 'Timeline',
      rule: 'Earliest first',
      questions: [
        {
          id: 'q4-chrono',
          kind: 'chrono',
          prompt: 'Order earliest first.',
          items: [
            { id: 'i1', label: 'First', sortValue: 1901, displayDate: '1901' },
            { id: 'i2', label: 'Second', sortValue: 1932, displayDate: '1932' },
            { id: 'i3', label: 'Third', sortValue: 1956, displayDate: '1956' },
            { id: 'i4', label: 'Fourth', sortValue: 1966, displayDate: '1966' },
            { id: 'i5', label: 'Fifth', sortValue: 1973, displayDate: '1973' },
          ],
          timeSeconds: 60,
          scoring: { exact: 5, oneOut: 3, twoOut: 1 },
        },
      ],
    },
    {
      id: 'r5-map',
      name: 'Pin Drop',
      rule: 'Drop a pin',
      questions: [
        {
          id: 'q5-map',
          kind: 'map',
          prompt: 'Drop your pin on Uluru.',
          target: { lat: -25.3444, lng: 131.0369 },
          targetLabel: 'Uluru',
          view: 'australia',
          bands: [
            { maxKm: 150, points: 5 },
            { maxKm: 400, points: 3 },
            { maxKm: 800, points: 2 },
            { maxKm: 1500, points: 1 },
          ],
          timeSeconds: 45,
        },
      ],
    },
  ],
};

/** Deterministic format modules so engine tests are isolated from format implementation details. */
function makeTestFormats(): FormatRegistry {
  return {
    classic: {
      kind: 'classic',
      stages: (q) => [q.timeSeconds],
      maxPoints: (q) => q.points,
      toPublic: (q) => ({ id: q.id, kind: 'classic', prompt: q.prompt, points: q.points }),
      submit(_q, prev, payload, ctx) {
        if (prev?.locked) return { error: 'Answer is already locked' };
        const text =
          typeof payload === 'object' && payload !== null && 'text' in payload && typeof (payload as { text: unknown }).text === 'string'
            ? (payload as { text: string }).text
            : '';
        return { answer: { text, locked: ctx.final } };
      },
      finalise: (_q, prev) => (prev ? { ...prev, locked: true } : undefined),
      mark(q, answer) {
        if (!answer || answer.text.trim() === '') return { points: 0, max: q.points, verdict: 'none' };
        const ok = q.accepted.some((a) => a.toLowerCase() === answer.text.trim().toLowerCase());
        return { points: ok ? q.points : 0, max: q.points, verdict: ok ? 'correct' : 'wrong' };
      },
      isLocked: (a) => Boolean(a?.locked),
      toReveal: (q) => ({ answer: q.answer, accepted: q.accepted }),
    },
    clues: {
      kind: 'clues',
      stages: (q) => q.clues.map(() => q.stageSeconds),
      maxPoints: (q) => Math.max(...q.values),
      toPublic: (q, stageIndex) => ({
        id: q.id,
        kind: 'clues',
        category: q.category,
        clues: q.clues.slice(0, stageIndex + 1),
        values: [...q.values],
        stageIndex,
        currentValue: q.values[stageIndex] ?? 0,
        totalClues: q.clues.length,
      }),
      submit(_q, prev, payload, ctx) {
        if (prev?.locked) return { error: 'Already locked' };
        const text =
          typeof payload === 'object' && payload !== null && 'text' in payload && typeof (payload as { text: unknown }).text === 'string'
            ? (payload as { text: string }).text
            : '';
        return {
          answer: { text, locked: ctx.final, ...(ctx.final ? { lockedStage: ctx.stageIndex } : {}) },
        };
      },
      finalise(q, prev, ctx) {
        if (!prev) return undefined;
        if (prev.locked) return prev;
        if (prev.text.trim() === '') return undefined;
        return { text: prev.text, locked: true, lockedStage: Math.min(ctx.stageIndex, q.clues.length - 1) };
      },
      mark(q, answer) {
        const max = Math.max(...q.values);
        if (!answer || answer.text.trim() === '') return { points: 0, max, verdict: 'none' };
        const ok = q.accepted.some((a) => a.toLowerCase() === answer.text.trim().toLowerCase());
        const stage = answer.lockedStage ?? q.clues.length - 1;
        const pts = ok ? (q.values[stage] ?? 0) : 0;
        return { points: pts, max, verdict: ok ? (pts >= max ? 'correct' : 'partial') : 'wrong' };
      },
      isLocked: (a) => Boolean(a?.locked),
      toReveal: (q) => ({ answer: q.answer, accepted: q.accepted, clues: [...q.clues], values: [...q.values] }),
    },
    wall: {
      ...FORMAT_MODULES.wall,
      submit(q, prev, payload) {
        const current = prev ?? {
          foundGroups: [],
          livesLeft: q.lives,
          wrongGuesses: [],
          locked: false,
        };
        if (current.locked) return { error: 'Wall already finished' };
        const groupIdx =
          typeof payload === 'object' && payload !== null && 'solveGroup' in payload
            ? (payload as { solveGroup: number }).solveGroup
            : -1;
        if (groupIdx < 0 || groupIdx >= q.groups.length) {
          const livesLeft = current.livesLeft - 1;
          return {
            answer: {
              ...current,
              livesLeft,
              wrongGuesses: [...current.wrongGuesses, ['t0', 't1', 't2', 't3']],
              locked: livesLeft <= 0,
            },
            feedback: { outcome: 'wrong', tileIds: ['t0', 't1', 't2', 't3'], livesLeft, frozen: livesLeft <= 0 },
          };
        }
        const nextFound = [
          ...current.foundGroups,
          { groupIndex: groupIdx, tileIds: [`g${groupIdx}-0`, `g${groupIdx}-1`, `g${groupIdx}-2`, `g${groupIdx}-3`] },
        ];
        const solved = nextFound.length === q.groups.length;
        return {
          answer: { ...current, foundGroups: nextFound, locked: solved },
          feedback: { outcome: 'found', tileIds: [], groupIndex: groupIdx, livesLeft: current.livesLeft, solved },
        };
      },
    },
    chrono: {
      ...FORMAT_MODULES.chrono,
      mark(q, answer) {
        const max = q.scoring.exact;
        if (!answer || answer.order.length === 0) return { points: 0, max, verdict: 'none' };
        const expected = [...q.items].sort((a, b) => a.sortValue - b.sortValue).map((i) => i.id);
        const exact = answer.order.length === expected.length && answer.order.every((id, idx) => id === expected[idx]);
        return { points: exact ? max : 0, max, verdict: exact ? 'correct' : 'wrong' };
      },
    },
    map: {
      ...FORMAT_MODULES.map,
      mark(q, answer) {
        const max = Math.max(...q.bands.map((b) => b.points));
        if (!answer?.pin) return { points: 0, max, verdict: 'none' };
        const close =
          Math.abs(answer.pin.lat - q.target.lat) < 1 &&
          Math.abs(answer.pin.lng - q.target.lng) < 1;
        return {
          points: close ? max : 1,
          max,
          verdict: close ? 'correct' : 'partial',
          detail: close ? 'Spot on' : 'Nearby',
        };
      },
    },
  };
}

function applyOk(
  state: RoomState,
  action: EngineAction,
  now: number,
  night: Night = TEST_NIGHT,
  formats: FormatRegistry = makeTestFormats(),
): RoomState {
  const frozen = deepFreeze(state);
  const res = reduce(frozen, action, { now, night, formats });
  expect(res.error).toBeUndefined();
  return res.state;
}

describe('Engine reducer — whole-night flow (lobby -> final)', () => {
  it('drives a full night across all 5 formats from lobby to final and verifies phase order and final totals', () => {
    const formats = makeTestFormats();
    let now = 1_000_000;
    let state = createRoom({ code: '  squiz ', night: TEST_NIGHT, clockScale: 1 });
    expect(state.code).toBe(BRAND.defaultRoomCode);
    expect(state.phase).toBe('lobby');
    expect(nextActionLabel(state, TEST_NIGHT)).toBe('Start the night');

    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 'sec-1' }, now, TEST_NIGHT, formats);
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't2', name: 'Les Quizerables', secret: 'sec-2' }, now, TEST_NIGHT, formats);

    const phases: Phase[] = [state.phase];
    const recordPhase = () => {
      if (phases[phases.length - 1] !== state.phase) {
        phases.push(state.phase);
      }
    };

    // --- Round 1: Classic (q1-classic, 2 pts) ---
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // lobby -> round_intro
    recordPhase();
    expect(state.phase).toBe('round_intro');
    expect(state.roundIndex).toBe(0);

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // round_intro -> question_ready
    recordPhase();
    expect(state.phase).toBe('question_ready');

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // question_ready -> question_open
    recordPhase();
    expect(state.phase).toBe('question_open');
    expect(state.clock).toEqual({
      stageIndex: 0,
      stageCount: 1,
      endsAt: now + 30_000,
      durationMs: 30_000,
    });

    // t1 locks correct answer (2 pts), t2 leaves a wrong draft finalised at lock (0 pts)
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      now + 5_000,
      TEST_NIGHT,
      formats,
    );
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q1-classic', payload: { text: '99' }, final: false },
      now + 6_000,
      TEST_NIGHT,
      formats,
    );

    now += 30_000;
    state = applyOk(state, { type: 'STAGE_EXPIRED', questionId: 'q1-classic', stageIndex: 0 }, now, TEST_NIGHT, formats);
    recordPhase();
    expect(state.phase).toBe('question_locked');
    expect(state.clock).toBeNull();
    expect(state.questions['q1-classic'].answers['t2']).toEqual({ text: '99', locked: true });
    // Points are NOT awarded until question_revealed
    expect(scoresOf(state, TEST_NIGHT).map((s) => s.total)).toEqual([0, 0]);

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // question_locked -> question_revealed
    recordPhase();
    expect(state.phase).toBe('question_revealed');
    expect(scoresOf(state, TEST_NIGHT).map((s) => [s.teamId, s.total])).toEqual([
      ['t1', 2],
      ['t2', 0],
    ]);

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // question_revealed -> round_scores
    recordPhase();
    expect(state.phase).toBe('round_scores');

    // --- Round 2: Clues (q2-clues, 4 stages: 5, 3, 2, 1) ---
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // round_scores -> round_intro
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_ready
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_open stage 0
    recordPhase();
    expect(state.clock?.stageIndex).toBe(0);
    expect(state.clock?.stageCount).toBe(4);
    expect(nextActionLabel(state, TEST_NIGHT)).toBe('Next clue');

    // t1 locks on clue 0 (worth 5)
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q2-clues', payload: { text: 'Phar Lap' }, final: true },
      now + 2_000,
      TEST_NIGHT,
      formats,
    );

    now += 20_000;
    state = applyOk(state, { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 0 }, now, TEST_NIGHT, formats);
    expect(state.phase).toBe('question_open');
    expect(state.clock?.stageIndex).toBe(1);

    // t2 drafts at stage 1, then locks at stage 2 (worth 2)
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q2-clues', payload: { text: 'Phar Lap' }, final: false },
      now + 3_000,
      TEST_NIGHT,
      formats,
    );
    now += 20_000;
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // stage 1 -> 2
    expect(state.clock?.stageIndex).toBe(2);

    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q2-clues', payload: { text: 'Phar Lap' }, final: true },
      now + 1_000,
      TEST_NIGHT,
      formats,
    );
    now += 20_000;
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // stage 2 -> 3
    expect(state.clock?.stageIndex).toBe(3);
    expect(nextActionLabel(state, TEST_NIGHT)).toBe('Lock answers');

    now += 20_000;
    state = applyOk(state, { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 3 }, now, TEST_NIGHT, formats); // -> question_locked
    recordPhase();
    expect(state.phase).toBe('question_locked');

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_revealed
    recordPhase();
    expect(scoresOf(state, TEST_NIGHT).map((s) => [s.teamId, s.total])).toEqual([
      ['t1', 7],
      ['t2', 2],
    ]);

    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> round_scores
    recordPhase();

    // --- Round 3: Wall (q3-wall, max 6) ---
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> round_intro
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_ready
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_open
    recordPhase();

    const wrongRes = reduce(
      deepFreeze(state),
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q3-wall', payload: { solveGroup: -1 }, final: true },
      { now: now + 1_000, night: TEST_NIGHT, formats },
    );
    expect(wrongRes.error).toBeUndefined();
    expect(wrongRes.feedback).toMatchObject({ outcome: 'wrong', livesLeft: 3 });
    state = wrongRes.state;

    for (let g = 0; g < 4; g++) {
      state = applyOk(
        state,
        { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q3-wall', payload: { solveGroup: g }, final: true },
        now + 2_000 + g * 1_000,
        TEST_NIGHT,
        formats,
      );
    }

    state = applyOk(state, { type: 'ADVANCE' }, now + 10_000, TEST_NIGHT, formats); // -> question_locked
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now + 11_000, TEST_NIGHT, formats); // -> question_revealed
    recordPhase();
    expect(scoresOf(state, TEST_NIGHT).map((s) => [s.teamId, s.total])).toEqual([
      ['t2', 8],
      ['t1', 7],
    ]);

    state = applyOk(state, { type: 'ADVANCE' }, now + 12_000, TEST_NIGHT, formats); // -> round_scores
    recordPhase();

    // --- Round 4: Chrono (q4-chrono, max 5) ---
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> round_intro
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_ready
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_open
    recordPhase();

    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q4-chrono', payload: { order: ['i1', 'i2', 'i3', 'i4', 'i5'] }, final: true },
      now + 5_000,
      TEST_NIGHT,
      formats,
    );
    state = applyOk(state, { type: 'ADVANCE' }, now + 10_000, TEST_NIGHT, formats); // -> question_locked
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now + 11_000, TEST_NIGHT, formats); // -> question_revealed
    recordPhase();
    expect(scoresOf(state, TEST_NIGHT).map((s) => [s.teamId, s.total])).toEqual([
      ['t1', 12],
      ['t2', 8],
    ]);

    state = applyOk(state, { type: 'ADVANCE' }, now + 12_000, TEST_NIGHT, formats); // -> round_scores
    recordPhase();

    // --- Round 5: Map (q5-map, max 5) ---
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> round_intro
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_ready
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now, TEST_NIGHT, formats); // -> question_open
    recordPhase();

    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q5-map', payload: { lat: -33.86, lng: 151.2 }, final: true },
      now + 5_000,
      TEST_NIGHT,
      formats,
    );
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q5-map', payload: { lat: -25.3444, lng: 131.0369 }, final: true },
      now + 6_000,
      TEST_NIGHT,
      formats,
    );

    state = applyOk(state, { type: 'ADVANCE' }, now + 10_000, TEST_NIGHT, formats); // -> question_locked
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now + 11_000, TEST_NIGHT, formats); // -> question_revealed
    recordPhase();
    state = applyOk(state, { type: 'ADVANCE' }, now + 12_000, TEST_NIGHT, formats); // -> round_scores
    recordPhase();
    expect(nextActionLabel(state, TEST_NIGHT)).toBe('Finish night');

    state = applyOk(state, { type: 'ADVANCE' }, now + 13_000, TEST_NIGHT, formats); // -> final
    recordPhase();
    expect(state.phase).toBe('final');
    expect(nextActionLabel(state, TEST_NIGHT)).toBe('Reset night');

    const oneRound: Phase[] = [
      'round_intro',
      'question_ready',
      'question_open',
      'question_locked',
      'question_revealed',
      'round_scores',
    ];
    expect(phases).toEqual([
      'lobby',
      ...oneRound,
      ...oneRound,
      ...oneRound,
      ...oneRound,
      ...oneRound,
      'final',
    ]);

    expect(scoresOf(state, TEST_NIGHT)).toEqual([
      {
        teamId: 't1',
        teamName: 'Quizzy Rascals',
        rank: 1,
        total: 13,
        roundTotal: 1,
        adjustmentsTotal: 0,
        lastQuestionPoints: 1,
      },
      {
        teamId: 't2',
        teamName: 'Les Quizerables',
        rank: 1,
        total: 13,
        roundTotal: 5,
        adjustmentsTotal: 0,
        lastQuestionPoints: 5,
      },
    ]);

    const afterFinal = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: now + 14_000, night: TEST_NIGHT, formats });
    expect(afterFinal.error).toBeDefined();
    expect(afterFinal.state).toBe(state);
  });

  it('drives the real DEMO_NIGHT and production FORMAT_MODULES cleanly from lobby to final', () => {
    let now = 10_000;
    let state = createRoom({ code: BRAND.defaultRoomCode, night: DEMO_NIGHT });
    state = reduce(
      deepFreeze(state),
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' },
      { now, night: DEMO_NIGHT },
    ).state;

    for (let rIdx = 0; rIdx < DEMO_NIGHT.rounds.length; rIdx++) {
      const round = DEMO_NIGHT.rounds[rIdx];
      state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
      expect(state.phase).toBe('round_intro');
      expect(state.roundIndex).toBe(rIdx);

      for (let qIdx = 0; qIdx < round.questions.length; qIdx++) {
        const q = round.questions[qIdx];
        const stageCount = getAnyFormatModule(q.kind).stages(q).length;

        state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
        expect(state.phase).toBe('question_ready');
        expect(state.questionIndex).toBe(qIdx);

        state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
        expect(state.phase).toBe('question_open');

        for (let s = 0; s < stageCount; s++) {
          expect(state.clock?.stageIndex).toBe(s);
          state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
        }
        expect(state.phase).toBe('question_locked');

        state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
        expect(state.phase).toBe('question_revealed');
      }

      state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
      expect(state.phase).toBe('round_scores');
    }

    state = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now: (now += 1000), night: DEMO_NIGHT }).state;
    expect(state.phase).toBe('final');
  });

  it('steps through multi-question rounds from question_revealed to next question_ready before round_scores', () => {
    const baseClassic = TEST_NIGHT.rounds[0].questions[0];
    const multiQNight: Night = {
      ...TEST_NIGHT,
      id: 'multi-q-test',
      rounds: [
        {
          id: 'r1',
          name: 'Quick Squiz',
          rule: 'Two questions',
          questions: [
            { ...baseClassic, id: 'q1' },
            { ...baseClassic, id: 'q2' },
          ],
        },
      ],
    };

    let state = createRoom({ code: 'SQUIZ', night: multiQNight });
    state = applyOk(state, { type: 'ADVANCE' }, 1000, multiQNight); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, multiQNight); // question_ready q1
    expect(state.questionIndex).toBe(0);
    state = applyOk(state, { type: 'ADVANCE' }, 1000, multiQNight); // question_open q1
    state = applyOk(state, { type: 'ADVANCE' }, 2000, multiQNight); // question_locked q1
    state = applyOk(state, { type: 'ADVANCE' }, 3000, multiQNight); // question_revealed q1
    expect(nextActionLabel(state, multiQNight)).toBe('Next question');

    state = applyOk(state, { type: 'ADVANCE' }, 4000, multiQNight); // question_ready q2
    expect(state.phase).toBe('question_ready');
    expect(state.questionIndex).toBe(1);

    state = applyOk(state, { type: 'ADVANCE' }, 5000, multiQNight); // question_open q2
    state = applyOk(state, { type: 'ADVANCE' }, 6000, multiQNight); // question_locked q2
    state = applyOk(state, { type: 'ADVANCE' }, 7000, multiQNight); // question_revealed q2
    expect(nextActionLabel(state, multiQNight)).toBe('Show scores');

    state = applyOk(state, { type: 'ADVANCE' }, 8000, multiQNight); // round_scores
    expect(state.phase).toBe('round_scores');
    state = applyOk(state, { type: 'ADVANCE' }, 9000, multiQNight); // final
    expect(state.phase).toBe('final');
  });
});

describe('Engine reducer — answer validation and rejection', () => {
  const formats = makeTestFormats();

  function openFirstQuestion(clockScale = 1) {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT, clockScale });
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' }, 1000, TEST_NIGHT, formats);
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_ready
    state = applyOk(state, { type: 'ADVANCE' }, 10_000, TEST_NIGHT, formats); // question_open
    return state;
  }

  it('does not reveal when a host lock click arrives just after expiry', () => {
    const open = openFirstQuestion();
    const locked = applyOk(open, { type: 'ADVANCE', expectedStep: 'question_open:0:0:0' }, 12_000, TEST_NIGHT, formats);
    expect(locked.phase).toBe('question_locked');
    expect(reduce(locked, { type: 'ADVANCE', expectedStep: 'question_open:0:0:0' },
      { now: 12_001, night: TEST_NIGHT, formats }).state).toBe(locked);
    expect(reduce(locked, { type: 'OVERRIDE_MARKING', teamId: 't1', questionId: 'q1-classic', points: 99 },
      { now: 12_001, night: TEST_NIGHT, formats }).state).toBe(locked);
  });

  it('rejects answers arriving after endsAt + LATE_GRACE_MS (500ms) while accepting at exact boundary', () => {
    const open = deepFreeze(openFirstQuestion());
    const endsAt = open.clock!.endsAt;
    expect(LATE_GRACE_MS).toBe(500);
    expect(endsAt).toBe(40_000);

    const late = reduce(
      open,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      { now: endsAt + LATE_GRACE_MS + 1, night: TEST_NIGHT, formats },
    );
    expect(late.error).toBeDefined();
    expect(late.state).toBe(open);

    const onBoundary = reduce(
      open,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      { now: endsAt + LATE_GRACE_MS, night: TEST_NIGHT, formats },
    );
    expect(onBoundary.error).toBeUndefined();
    expect(onBoundary.state.questions['q1-classic'].answers['t1']).toEqual({ text: '25', locked: true });
  });

  it('rejects answers for the wrong question with no state change', () => {
    const open = deepFreeze(openFirstQuestion());
    const res = reduce(
      open,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q2-clues', payload: { text: '25' }, final: true },
      { now: 15_000, night: TEST_NIGHT, formats },
    );
    expect(res.error).toBeDefined();
    expect(res.state).toBe(open);
  });

  it('rejects answers from unknown teams with no state change', () => {
    const open = deepFreeze(openFirstQuestion());
    const res = reduce(
      open,
      { type: 'TEAM_ANSWER', teamId: 'ghost', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      { now: 15_000, night: TEST_NIGHT, formats },
    );
    expect(res.error).toBeDefined();
    expect(res.state).toBe(open);
  });

  it('rejects answers when question is not open (lobby, question_ready, question_locked)', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT });
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' }, 1000, TEST_NIGHT, formats);
    const inLobby = deepFreeze(state);
    expect(
      reduce(
        inLobby,
        { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
        { now: 1000, night: TEST_NIGHT, formats },
      ).state,
    ).toBe(inLobby);

    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_ready
    const ready = deepFreeze(state);
    const resReady = reduce(
      ready,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      { now: 1000, night: TEST_NIGHT, formats },
    );
    expect(resReady.error).toBeDefined();
    expect(resReady.state).toBe(ready);

    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_open
    state = applyOk(state, { type: 'ADVANCE' }, 2000, TEST_NIGHT, formats); // question_locked
    const locked = deepFreeze(state);
    const resLocked = reduce(
      locked,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      { now: 2500, night: TEST_NIGHT, formats },
    );
    expect(resLocked.error).toBeDefined();
    expect(resLocked.state).toBe(locked);
  });

  it('propagates format-level rejections (e.g. editing a locked answer) without changing state', () => {
    let state = openFirstQuestion();
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '25' }, final: true },
      15_000,
      TEST_NIGHT,
      formats,
    );
    const frozen = deepFreeze(state);
    const second = reduce(
      frozen,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: '26' }, final: true },
      { now: 16_000, night: TEST_NIGHT, formats },
    );
    expect(second.error).toBeDefined();
    expect(second.state).toBe(frozen);
  });
});

describe('Engine reducer — clocks, STAGE_EXPIRED, pause/resume, ADD_TIME', () => {
  const formats = makeTestFormats();

  it('treats stale STAGE_EXPIRED (wrong stage, wrong question, wrong phase, duplicate, paused) as a pure no-op', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT, clockScale: 0.5 });
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // r1 intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // q1 ready
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // q1 open
    state = applyOk(state, { type: 'ADVANCE' }, 2000, TEST_NIGHT, formats); // q1 locked
    state = applyOk(state, { type: 'ADVANCE' }, 3000, TEST_NIGHT, formats); // q1 revealed
    state = applyOk(state, { type: 'ADVANCE' }, 4000, TEST_NIGHT, formats); // r1 scores
    state = applyOk(state, { type: 'ADVANCE' }, 5000, TEST_NIGHT, formats); // r2 intro
    state = applyOk(state, { type: 'ADVANCE' }, 6000, TEST_NIGHT, formats); // q2 ready

    // Wrong phase -> no-op
    const readyFrozen = deepFreeze(state);
    const expiredInReady = reduce(
      readyFrozen,
      { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 0 },
      { now: 6500, night: TEST_NIGHT, formats },
    );
    expect(expiredInReady.error).toBeUndefined();
    expect(expiredInReady.state).toBe(readyFrozen);

    // Open q2 stage 0 (20s * 0.5 = 10_000 ms)
    state = applyOk(state, { type: 'ADVANCE' }, 10_000, TEST_NIGHT, formats);
    expect(state.clock).toEqual({
      stageIndex: 0,
      stageCount: 4,
      endsAt: 20_000,
      durationMs: 10_000,
    });

    // Wrong questionId -> no-op
    const open0 = deepFreeze(state);
    expect(
      reduce(open0, { type: 'STAGE_EXPIRED', questionId: 'q1-classic', stageIndex: 0 }, { now: 20_000, night: TEST_NIGHT, formats }),
    ).toEqual({ state: open0 });

    // Wrong stageIndex -> no-op
    expect(
      reduce(open0, { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 1 }, { now: 20_000, night: TEST_NIGHT, formats }),
    ).toEqual({ state: open0 });

    // Valid stage 0 expiry advances to stage 1
    state = applyOk(state, { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 0 }, 20_000, TEST_NIGHT, formats);
    expect(state.clock?.stageIndex).toBe(1);
    expect(state.clock?.endsAt).toBe(30_000);

    // Duplicate/stale stage 0 expiry -> pure no-op
    const open1 = deepFreeze(state);
    const dup = reduce(
      open1,
      { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 0 },
      { now: 20_001, night: TEST_NIGHT, formats },
    );
    expect(dup.error).toBeUndefined();
    expect(dup.state).toBe(open1);

    // Paused clock ignores STAGE_EXPIRED
    state = applyOk(state, { type: 'PAUSE_CLOCK' }, 24_000, TEST_NIGHT, formats);
    const paused = deepFreeze(state);
    const expiredWhilePaused = reduce(
      paused,
      { type: 'STAGE_EXPIRED', questionId: 'q2-clues', stageIndex: 1 },
      { now: 99_000, night: TEST_NIGHT, formats },
    );
    expect(expiredWhilePaused.error).toBeUndefined();
    expect(expiredWhilePaused.state).toBe(paused);
  });

  it('pauses, resumes with preserved remaining time, and extends endsAt via ADD_TIME', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT });
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_ready
    state = applyOk(state, { type: 'ADVANCE' }, 10_000, TEST_NIGHT, formats); // question_open: endsAt = 40_000

    // Pause after 12s -> 18s remaining
    state = applyOk(state, { type: 'PAUSE_CLOCK' }, 22_000, TEST_NIGHT, formats);
    expect(state.clock?.pausedRemainingMs).toBe(18_000);

    const paused = deepFreeze(state);
    const doublePause = reduce(paused, { type: 'PAUSE_CLOCK' }, { now: 23_000, night: TEST_NIGHT, formats });
    expect(doublePause.error).toBeDefined();
    expect(doublePause.state).toBe(paused);

    // ADD_TIME while paused adds to pausedRemainingMs and durationMs
    state = applyOk(state, { type: 'ADD_TIME', seconds: 5 }, 25_000, TEST_NIGHT, formats);
    expect(state.clock?.pausedRemainingMs).toBe(23_000);
    expect(state.clock?.durationMs).toBe(35_000);

    // Resume 60s later -> endsAt = 85_000 + 23_000 = 108_000
    state = applyOk(state, { type: 'RESUME_CLOCK' }, 85_000, TEST_NIGHT, formats);
    expect(state.clock?.pausedRemainingMs).toBeUndefined();
    expect(state.clock?.endsAt).toBe(108_000);

    const running = deepFreeze(state);
    const doubleResume = reduce(running, { type: 'RESUME_CLOCK' }, { now: 86_000, night: TEST_NIGHT, formats });
    expect(doubleResume.error).toBeDefined();
    expect(doubleResume.state).toBe(running);

    // ADD_TIME while running extends endsAt by 10_000 ms
    state = applyOk(state, { type: 'ADD_TIME', seconds: 10 }, 90_000, TEST_NIGHT, formats);
    expect(state.clock?.endsAt).toBe(118_000);
    expect(state.clock?.durationMs).toBe(45_000);

    const beforeBadAdd = deepFreeze(state);
    const badAdd = reduce(beforeBadAdd, { type: 'ADD_TIME', seconds: 0 }, { now: 91_000, night: TEST_NIGHT, formats });
    expect(badAdd.error).toBeDefined();
    expect(badAdd.state).toBe(beforeBadAdd);
  });
});

describe('Engine reducer — teams, overrides, adjustments, away counts, and reset', () => {
  const formats = makeTestFormats();

  it('enforces team name length, case-insensitive uniqueness, rename rules, reconnect, and removal', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT });
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: '  Quizzy Rascals  ', secret: 'sec1' }, 1000, TEST_NIGHT, formats);
    expect(state.teams['t1'].name).toBe('Quizzy Rascals');

    const dup = reduce(
      deepFreeze(state),
      { type: 'TEAM_JOIN', teamId: 't2', name: 'quizzy rascals', secret: 'sec2' },
      { now: 1001, night: TEST_NIGHT, formats },
    );
    expect(dup.error).toBeDefined();
    expect(dup.state).toBe(state);

    expect(
      reduce(deepFreeze(state), { type: 'TEAM_JOIN', teamId: 't2', name: 'A', secret: 'sec2' }, { now: 1002, night: TEST_NIGHT, formats }).error,
    ).toBeDefined();
    expect(
      reduce(
        deepFreeze(state),
        { type: 'TEAM_JOIN', teamId: 't2', name: 'X'.repeat(25), secret: 'sec2' },
        { now: 1002, night: TEST_NIGHT, formats },
      ).error,
    ).toBeDefined();

    state = applyOk(state, { type: 'TEAM_RENAME', teamId: 't1', name: 'QUIZZY RASCALS' }, 1003, TEST_NIGHT, formats);
    expect(state.teams['t1'].name).toBe('QUIZZY RASCALS');

    state = applyOk(state, { type: 'TEAM_CONNECTION', teamId: 't1', connected: false }, 1004, TEST_NIGHT, formats);
    expect(state.teams['t1'].connected).toBe(false);
    expect(
      reduce(
        deepFreeze(state),
        { type: 'TEAM_JOIN', teamId: 't1', name: 'QUIZZY RASCALS', secret: 'wrong' },
        { now: 1005, night: TEST_NIGHT, formats },
      ).error,
    ).toBeDefined();
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'QUIZZY RASCALS', secret: 'sec1' }, 1006, TEST_NIGHT, formats);
    expect(state.teams['t1'].connected).toBe(true);

    state = applyOk(state, { type: 'ADVANCE' }, 2000, TEST_NIGHT, formats); // round_intro
    expect(
      reduce(deepFreeze(state), { type: 'TEAM_RENAME', teamId: 't1', name: 'New Name' }, { now: 2001, night: TEST_NIGHT, formats }).error,
    ).toBeDefined();
    state = applyOk(state, { type: 'RENAME_TEAM', teamId: 't1', name: 'The Squizzards' }, 2002, TEST_NIGHT, formats);
    expect(state.teams['t1'].name).toBe('The Squizzards');

    state = applyOk(state, { type: 'ADJUST_SCORE', teamId: 't1', delta: 3, note: 'Bonus' }, 2003, TEST_NIGHT, formats);
    expect(state.adjustments).toHaveLength(1);
    state = applyOk(state, { type: 'REMOVE_TEAM', teamId: 't1' }, 2004, TEST_NIGHT, formats);
    expect(state.teams['t1']).toBeUndefined();
    expect(state.teamOrder).toEqual([]);
    expect(state.adjustments).toEqual([]);
  });

  it('tracks away counts only during matching open questions and clears isAway on lock', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT });
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' }, 1000, TEST_NIGHT, formats);

    const lobby = deepFreeze(state);
    expect(
      reduce(lobby, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false }, { now: 1001, night: TEST_NIGHT, formats }),
    ).toEqual({ state: lobby });

    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_ready
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_open

    state = applyOk(state, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false }, 2000, TEST_NIGHT, formats);
    expect(state.teams['t1'].awayCount).toBe(1);
    expect(state.teams['t1'].isAway).toBe(true);

    const away = deepFreeze(state);
    expect(
      reduce(away, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false }, { now: 2100, night: TEST_NIGHT, formats }),
    ).toEqual({ state: away });

    state = applyOk(state, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: true }, 2200, TEST_NIGHT, formats);
    expect(state.teams['t1'].isAway).toBe(false);
    state = applyOk(state, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false }, 2300, TEST_NIGHT, formats);
    expect(state.teams['t1'].awayCount).toBe(2);
    expect(state.teams['t1'].isAway).toBe(true);

    state = applyOk(state, { type: 'ADVANCE' }, 3000, TEST_NIGHT, formats);
    expect(state.phase).toBe('question_locked');
    expect(state.teams['t1'].isAway).toBe(false);
    expect(state.teams['t1'].awayCount).toBe(2);
  });

  it('supports OVERRIDE_MARKING, ADJUST_SCORE, and RESET_NIGHT (keepTeams true & false)', () => {
    let state = createRoom({ code: 'SQUIZ', night: TEST_NIGHT });
    state = applyOk(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' }, 1000, TEST_NIGHT, formats);
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // round_intro
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_ready
    state = applyOk(state, { type: 'ADVANCE' }, 1000, TEST_NIGHT, formats); // question_open
    state = applyOk(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: 'wrong answer' }, final: true },
      2000,
      TEST_NIGHT,
      formats,
    );
    state = applyOk(state, { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false }, 2100, TEST_NIGHT, formats);

    expect(
      reduce(
        deepFreeze(state),
        { type: 'OVERRIDE_MARKING', questionId: 'q1-classic', teamId: 't1', points: 2 },
        { now: 2200, night: TEST_NIGHT, formats },
      ).error,
    ).toBeDefined();

    state = applyOk(state, { type: 'ADVANCE' }, 3000, TEST_NIGHT, formats); // question_locked
    expect(state.questions['q1-classic'].markings['t1'].points).toBe(0);

    state = applyOk(state, { type: 'OVERRIDE_MARKING', questionId: 'q1-classic', teamId: 't1', points: 2 }, 3100, TEST_NIGHT, formats);
    expect(state.questions['q1-classic'].markings['t1']).toMatchObject({
      points: 2,
      max: 2,
      verdict: 'correct',
      overridden: true,
    });
    expect(scoresOf(state, TEST_NIGHT)[0].total).toBe(0);

    state = applyOk(state, { type: 'ADVANCE' }, 3200, TEST_NIGHT, formats); // question_revealed
    expect(scoresOf(state, TEST_NIGHT)[0].total).toBe(2);

    // Override back to 0 after reveal immediately updates derived score
    state = applyOk(state, { type: 'OVERRIDE_MARKING', questionId: 'q1-classic', teamId: 't1', points: 0 }, 3250, TEST_NIGHT, formats);
    expect(scoresOf(state, TEST_NIGHT)[0].total).toBe(0);
    state = applyOk(state, { type: 'OVERRIDE_MARKING', questionId: 'q1-classic', teamId: 't1', points: 2 }, 3260, TEST_NIGHT, formats);
    expect(scoresOf(state, TEST_NIGHT)[0].total).toBe(2);

    state = applyOk(state, { type: 'ADJUST_SCORE', teamId: 't1', delta: -1, note: 'Late banter' }, 3300, TEST_NIGHT, formats);
    expect(scoresOf(state, TEST_NIGHT)[0]).toMatchObject({
      total: 1,
      roundTotal: 2,
      adjustmentsTotal: -1,
    });

    const kept = applyOk(state, { type: 'RESET_NIGHT', keepTeams: true }, 4000, TEST_NIGHT, formats);
    expect(kept.phase).toBe('lobby');
    expect(kept.roundIndex).toBe(0);
    expect(kept.questionIndex).toBe(0);
    expect(kept.clock).toBeNull();
    expect(kept.questions).toEqual({});
    expect(kept.adjustments).toEqual([]);
    expect(kept.teamOrder).toEqual(['t1']);
    expect(kept.teams['t1']).toMatchObject({
      id: 't1',
      name: 'Quizzy Rascals',
      awayCount: 0,
      isAway: false,
    });

    const wiped = applyOk(state, { type: 'RESET_NIGHT', keepTeams: false }, 4001, TEST_NIGHT, formats);
    expect(wiped.phase).toBe('lobby');
    expect(wiped.teams).toEqual({});
    expect(wiped.teamOrder).toEqual([]);
  });
});
