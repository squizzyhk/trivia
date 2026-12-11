import { describe, expect, it } from 'vitest';
import { BRAND } from '../../shared/brand';
import type { EngineAction, Night, RoomState } from '../../shared/types';
import { createRoom, reduce, viewFor } from '../../shared/engine';
import { buildNightExport } from './night-export';

const NIGHT: Night = {
  id: 'export-night',
  title: 'Export Night',
  venue: BRAND.defaultVenue,
  showPromptOnPhones: false,
  rounds: [
    {
      id: 'r1',
      name: 'Quick Squiz',
      rule: 'Short answers',
      questions: [
        {
          id: 'q1',
          kind: 'classic',
          prompt: 'Prompt only',
          answer: 'EXPORT_ANSWER_SECRET',
          accepted: ['EXPORT_ANSWER_SECRET'],
          points: 2,
          timeSeconds: 30,
        },
      ],
    },
  ],
};

function apply(state: RoomState, action: EngineAction, now: number): RoomState {
  const res = reduce(state, action, { now, night: NIGHT });
  if (res.error) throw new Error(res.error);
  return res.state;
}

describe('night results export', () => {
  it('writes standings and points without the answer, secrets, or away counts', () => {
    let now = 1_000;
    let state = createRoom({ code: 'SQUIZ', night: NIGHT });
    state = apply(
      state,
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 'SUPER_SECRET_TOKEN' },
      now,
    );
    for (let i = 0; i < 3; i += 1) {
      now += 1000;
      state = apply(state, { type: 'ADVANCE' }, now);
    }
    now += 1000;
    state = apply(
      state,
      {
        type: 'TEAM_ANSWER',
        teamId: 't1',
        questionId: 'q1',
        payload: { text: 'EXPORT_ANSWER_SECRET' },
        final: true,
      },
      now,
    );
    now += 1000;
    state = apply(state, { type: 'ADVANCE' }, now);
    now += 1000;
    state = apply(state, { type: 'ADVANCE' }, now);
    expect(state.phase).toBe('question_revealed');

    const view = viewFor(state, NIGHT, { role: 'host' }, now);
    const exported = buildNightExport(view, '2026-12-10T00:00:00.000Z');
    const json = JSON.stringify(exported);

    expect(exported.product).toBe(BRAND.name);
    expect(exported.teams).toEqual([{ id: 't1', name: 'Quizzy Rascals', connected: true }]);
    expect(exported.scorecard[0].lines[0]).toMatchObject({ points: 2, verdict: 'correct' });
    expect(exported.leaderboard[0].total).toBe(2);
    expect(json).not.toContain('EXPORT_ANSWER_SECRET');
    expect(json).not.toContain('SUPER_SECRET_TOKEN');
    expect(json).not.toContain('awayCount');
    expect(json).not.toContain('Prompt only');
  });
});
