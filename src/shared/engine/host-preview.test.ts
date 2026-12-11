import { describe, expect, it } from 'vitest';
import type { EngineAction, Night, RoomState } from '../types';
import { createRoom, reduce, viewFor } from './index';
import { hostSafeQuestionCue } from './host-preview';

const NIGHT: Night = {
  id: 'qol-preview-night',
  title: 'Preview Night',
  venue: 'The Squiz Arms',
  showPromptOnPhones: false,
  rounds: [
    {
      id: 'r1',
      name: 'Quick Squiz',
      rule: 'Short answers',
      questions: [
        {
          id: 'q-a',
          kind: 'classic',
          prompt: 'PROMPT_A_ONLY',
          answer: 'ANSWER_A_SECRET',
          accepted: ['ANSWER_A_SECRET'],
          points: 2,
          timeSeconds: 30,
          hostNote: 'SECRET_HOST_NOTE_A',
          explanation: 'SECRET_EXPLANATION_A',
        },
        {
          id: 'q-b',
          kind: 'classic',
          prompt: 'PROMPT_B_ONLY',
          answer: 'ANSWER_B_SECRET',
          accepted: ['ANSWER_B_SECRET'],
          points: 2,
          timeSeconds: 30,
        },
      ],
    },
    {
      id: 'r2',
      name: 'Slow Reveal',
      rule: 'Clues get easier',
      questions: [
        {
          id: 'q-c',
          kind: 'clues',
          category: 'Category Only',
          clues: ['CLUE_SECRET_0', 'CLUE_SECRET_1'],
          values: [5, 1],
          stageSeconds: 20,
          answer: 'CLUE_ANSWER_SECRET',
          accepted: ['CLUE_ANSWER_SECRET'],
          hostNote: 'SECRET_HOST_NOTE_C',
        },
      ],
    },
  ],
};

function apply(state: RoomState, action: EngineAction, now: number): RoomState {
  const res = reduce(state, action, { now, night: NIGHT });
  if (res.error) throw new Error(`${action.type}: ${res.error}`);
  return res.state;
}

describe('host upcoming cues and knowledge callouts', () => {
  it('keeps answer-bearing fields out of host-safe cues', () => {
    const classic = NIGHT.rounds[0].questions[0];
    const clue = NIGHT.rounds[1].questions[0];
    expect(hostSafeQuestionCue(classic).cue).toBe('PROMPT_A_ONLY');
    expect(hostSafeQuestionCue(clue).cue).toBe('Category Only · 2 clues, one lock');

    const wallCue = hostSafeQuestionCue({
      id: 'w',
      kind: 'wall',
      prompt: 'Group the tiles.',
      groups: [
        { connection: 'SECRET_WALL_CONN', tiles: ['SECRET_TILE'] },
        { connection: 'c2', tiles: ['t2a', 't2b', 't2c', 't2d'] },
        { connection: 'c3', tiles: ['t3a', 't3b', 't3c', 't3d'] },
        { connection: 'c4', tiles: ['t4a', 't4b', 't4c', 't4d'] },
      ],
      timeSeconds: 60,
      lives: 4,
      pointsPerGroup: 1,
      clearBonus: 2,
      hostNote: 'SECRET_HOST_NOTE_W',
    });
    expect(wallCue.cue).toBe('Group the tiles.');
    expect(wallCue.cue).not.toContain('SECRET_WALL_CONN');
    expect(wallCue.cue).not.toContain('SECRET_TILE');

    const chronoCue = hostSafeQuestionCue({
      id: 'c',
      kind: 'chrono',
      prompt: 'Order these.',
      items: [
        { id: 'i', label: 'Event', sortValue: 1711, displayDate: 'DATE_TOKEN_1711' },
        { id: 'j', label: 'Later', sortValue: 1712, displayDate: '1712' },
        { id: 'k', label: 'Later still', sortValue: 1713, displayDate: '1713' },
        { id: 'l', label: 'Latest', sortValue: 1714, displayDate: '1714' },
      ],
      timeSeconds: 60,
      scoring: { exact: 5, oneOut: 3, twoOut: 1 },
    });
    expect(chronoCue.cue).toBe('Order these.');
    expect(chronoCue.cue).not.toContain('1711');
    expect(chronoCue.cue).not.toContain('DATE_TOKEN_1711');

    const mapCue = hostSafeQuestionCue({
      id: 'm',
      kind: 'map',
      prompt: 'Drop a pin.',
      target: { lat: -27.4698, lng: 153.0251 },
      targetLabel: 'SECRET_MAP_TARGET',
      view: 'australia',
      bands: [{ maxKm: 50, points: 5 }],
      timeSeconds: 45,
    });
    expect(mapCue.cue).toBe('Drop a pin.');
    expect(mapCue.cue).not.toContain('SECRET_MAP_TARGET');
    expect(mapCue.cue).not.toContain('-27.4698');
  });

  it('previews the next beat on the host only, then publishes streaks and first-clue locks without answers', () => {
    let now = 5_000;
    let state = createRoom({ code: 'SQUIZ', night: NIGHT });
    state = apply(
      state,
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 'SUPER_SECRET_TOKEN' },
      now,
    );

    const lobby = viewFor(state, NIGHT, { role: 'host' }, now);
    expect(lobby.upcoming.cue).toBe('Short answers');
    expect(lobby.upcoming.cue).not.toContain('PROMPT_A_ONLY');
    expect(lobby.callouts).toEqual([]);
    expect(lobby.scorecard).toEqual([]);

    now += 1000;
    state = apply(state, { type: 'ADVANCE' }, now);
    expect(state.phase).toBe('round_intro');
    const introHost = viewFor(state, NIGHT, { role: 'host' }, now);
    const introDisplay = viewFor(state, NIGHT, { role: 'display' }, now);
    const introTeam = viewFor(state, NIGHT, { role: 'team', teamId: 't1' }, now);
    expect(introHost.upcoming).toMatchObject({
      timing: 'next_press',
      beat: 'question',
      cue: 'PROMPT_A_ONLY',
    });
    expect(JSON.stringify(introHost)).not.toContain('ANSWER_A_SECRET');
    expect(JSON.stringify(introHost)).not.toContain('SECRET_HOST_NOTE_A');
    expect(JSON.stringify(introHost)).not.toContain('SUPER_SECRET_TOKEN');
    expect(JSON.stringify(introDisplay)).not.toContain('PROMPT_A_ONLY');
    expect(JSON.stringify(introDisplay)).not.toContain('ANSWER_A_SECRET');
    expect(introDisplay).not.toHaveProperty('upcoming');
    expect(introDisplay).not.toHaveProperty('scorecard');
    expect(introTeam).not.toHaveProperty('upcoming');
    expect(introDisplay.callouts).toEqual([]);

    const answer = (questionId: string, text: string) => {
      now += 1000;
      state = apply(
        state,
        { type: 'TEAM_ANSWER', teamId: 't1', questionId, payload: { text }, final: true },
        now,
      );
    };
    const advance = (times = 1) => {
      for (let i = 0; i < times; i += 1) {
        now += 1000;
        state = apply(state, { type: 'ADVANCE' }, now);
      }
    };

    advance(2); // question_ready, question_open
    expect(state.phase).toBe('question_open');
    answer('q-a', 'ANSWER_A_SECRET');
    advance(2); // locked, revealed
    expect(state.phase).toBe('question_revealed');
    const afterFirst = viewFor(state, NIGHT, { role: 'host' }, now);
    expect(afterFirst.upcoming.cue).toBe('PROMPT_B_ONLY');
    expect(JSON.stringify(afterFirst.upcoming)).not.toContain('ANSWER_B_SECRET');
    expect(afterFirst.callouts).toEqual([]);
    expect(afterFirst.scorecard).toHaveLength(1);
    expect(afterFirst.scorecard[0]).toMatchObject({ label: 'R1 Q1', max: 2 });
    expect(afterFirst.scorecard[0].lines[0]).toMatchObject({ points: 2, verdict: 'correct' });
    expect(JSON.stringify(afterFirst.scorecard)).not.toContain('ANSWER_A_SECRET');

    advance(2);
    expect(state.phase).toBe('question_open');
    answer('q-b', 'ANSWER_B_SECRET');
    advance(2);
    expect(state.phase).toBe('question_revealed');
    const streakHost = viewFor(state, NIGHT, { role: 'host' }, now);
    const streakDisplay = viewFor(state, NIGHT, { role: 'display' }, now);
    expect(streakHost.callouts).toEqual([
      { type: 'perfect_streak', teamId: 't1', teamName: 'Quizzy Rascals', count: 2 },
    ]);
    expect(streakDisplay.callouts).toEqual(streakHost.callouts);
    expect(JSON.stringify(streakDisplay.callouts)).not.toContain('ANSWER_B_SECRET');
    expect(streakDisplay).not.toHaveProperty('upcoming');
    expect(streakDisplay).not.toHaveProperty('scorecard');

    advance(2); // round_scores, round_intro for clues
    expect(state.phase).toBe('round_intro');
    const clueIntro = viewFor(state, NIGHT, { role: 'host' }, now);
    const clueIntroDisplay = viewFor(state, NIGHT, { role: 'display' }, now);
    expect(clueIntro.upcoming.cue).toBe('Category Only · 2 clues, one lock');
    expect(JSON.stringify(clueIntro)).not.toContain('CLUE_SECRET_0');
    expect(JSON.stringify(clueIntro)).not.toContain('CLUE_ANSWER_SECRET');
    expect(JSON.stringify(clueIntroDisplay)).not.toContain('CLUE_SECRET_0');
    expect(JSON.stringify(clueIntroDisplay)).not.toContain('Category Only');

    advance(2);
    expect(state.phase).toBe('question_open');
    answer('q-c', 'CLUE_ANSWER_SECRET');
    advance(1);
    expect(state.phase).toBe('question_open');
    advance(1);
    expect(state.phase).toBe('question_locked');
    const lockedHost = viewFor(state, NIGHT, { role: 'host' }, now);
    const lockedDisplay = viewFor(state, NIGHT, { role: 'display' }, now);
    expect(lockedHost.callouts).toEqual([
      { type: 'first_clue_lock', teamId: 't1', teamName: 'Quizzy Rascals' },
    ]);
    expect(lockedDisplay.callouts).toEqual([]);
    expect(JSON.stringify(lockedHost.callouts)).not.toContain('CLUE_ANSWER_SECRET');
    expect(JSON.stringify(lockedDisplay)).not.toContain('CLUE_ANSWER_SECRET');

    advance(1);
    expect(state.phase).toBe('question_revealed');
    const revealedDisplay = viewFor(state, NIGHT, { role: 'display' }, now);
    expect(revealedDisplay.callouts).toEqual([
      { type: 'first_clue_lock', teamId: 't1', teamName: 'Quizzy Rascals' },
      { type: 'perfect_streak', teamId: 't1', teamName: 'Quizzy Rascals', count: 3 },
    ]);
    expect(JSON.stringify(revealedDisplay.callouts)).not.toContain('CLUE_ANSWER_SECRET');
    expect(JSON.stringify(revealedDisplay.callouts)).not.toContain('CLUE_SECRET_1');
    const card = viewFor(state, NIGHT, { role: 'host' }, now).scorecard;
    expect(card.map((row) => row.label)).toEqual(['R1 Q1', 'R1 Q2', 'R2 Q1']);
    expect(card[2].lines[0]).toMatchObject({ points: 5, verdict: 'correct' });
    expect(JSON.stringify(card)).not.toContain('CLUE_ANSWER_SECRET');
  });
});
