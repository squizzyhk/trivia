import { describe, expect, it } from 'vitest';
import type { Night, RoomState } from '../types';
import { createRoom, reduce, viewFor } from './index';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

/**
 * Sentinel night with globally unique secret tokens in every answer, clue,
 * wall connection, chronology sortValue/date, map target, and host note.
 */
const SENTINEL_NIGHT: Night = {
  id: 'sentinel-night-v1',
  title: 'Sentinel Night',
  venue: 'The Squiz Arms',
  showPromptOnPhones: false,
  rounds: [
    {
      id: 'r-classic',
      name: 'Quick Squiz',
      rule: 'Classic rule',
      questions: [
        {
          id: 'q-classic',
          kind: 'classic',
          prompt: 'CLASSIC_PROMPT_TEXT_ALPHA',
          answer: 'SECRET_CLASSIC_ANSWER_991',
          accepted: ['SECRET_CLASSIC_ANSWER_991', 'SECRET_CLASSIC_ALT_992'],
          points: 2,
          timeSeconds: 30,
          hostNote: 'SECRET_HOST_NOTE_CLASSIC',
          explanation: 'SECRET_EXPLANATION_CLASSIC',
        },
      ],
    },
    {
      id: 'r-clues',
      name: 'Slow Reveal',
      rule: 'Clues rule',
      questions: [
        {
          id: 'q-clues',
          kind: 'clues',
          category: 'Who am I?',
          clues: [
            'CLUE_STAGE_0_TEXT',
            'CLUE_STAGE_1_TEXT',
            'CLUE_STAGE_2_TEXT',
            'CLUE_STAGE_3_TEXT',
          ],
          values: [5, 3, 2, 1],
          stageSeconds: 20,
          answer: 'SECRET_CLUES_ANSWER_881',
          accepted: ['SECRET_CLUES_ANSWER_881', 'SECRET_CLUES_ALT_882'],
          hostNote: 'SECRET_HOST_NOTE_CLUES',
          explanation: 'SECRET_EXPLANATION_CLUES',
        },
      ],
    },
    {
      id: 'r-wall',
      name: 'The Wall',
      rule: 'Wall rule',
      questions: [
        {
          id: 'q-wall',
          kind: 'wall',
          prompt: 'Find the four groups.',
          groups: [
            { connection: 'SECRET_WALL_CONN_A', tiles: ['A1', 'A2', 'A3', 'A4'] },
            { connection: 'SECRET_WALL_CONN_B', tiles: ['B1', 'B2', 'B3', 'B4'] },
            { connection: 'SECRET_WALL_CONN_C', tiles: ['C1', 'C2', 'C3', 'C4'] },
            { connection: 'SECRET_WALL_CONN_D', tiles: ['D1', 'D2', 'D3', 'D4'] },
          ],
          timeSeconds: 180,
          lives: 4,
          pointsPerGroup: 1,
          clearBonus: 2,
          hostNote: 'SECRET_HOST_NOTE_WALL',
        },
      ],
    },
    {
      id: 'r-chrono',
      name: 'Timeline',
      rule: 'Chrono rule',
      questions: [
        {
          id: 'q-chrono',
          kind: 'chrono',
          prompt: 'Order earliest first.',
          items: [
            { id: 'c1', label: 'Event One', sortValue: 1711, displayDate: 'DATE_TOKEN_1711' },
            { id: 'c2', label: 'Event Two', sortValue: 1822, displayDate: 'DATE_TOKEN_1822' },
            { id: 'c3', label: 'Event Three', sortValue: 1933, displayDate: 'DATE_TOKEN_1933' },
            { id: 'c4', label: 'Event Four', sortValue: 1974, displayDate: 'DATE_TOKEN_1974' },
            { id: 'c5', label: 'Event Five', sortValue: 2015, displayDate: 'DATE_TOKEN_2015' },
          ],
          timeSeconds: 60,
          scoring: { exact: 5, oneOut: 3, twoOut: 1 },
          hostNote: 'SECRET_HOST_NOTE_CHRONO',
        },
      ],
    },
    {
      id: 'r-map',
      name: 'Pin Drop',
      rule: 'Map rule',
      questions: [
        {
          id: 'q-map',
          kind: 'map',
          prompt: 'Drop your pin on the mystery landmark.',
          target: { lat: -27.4698, lng: 153.0251 },
          targetLabel: 'SECRET_MAP_TARGET_BRISBANE',
          view: 'australia',
          bands: [
            { maxKm: 150, points: 5 },
            { maxKm: 400, points: 3 },
            { maxKm: 800, points: 2 },
            { maxKm: 1500, points: 1 },
          ],
          timeSeconds: 45,
          hostNote: 'SECRET_HOST_NOTE_MAP',
        },
      ],
    },
  ],
};

function step(state: RoomState, now: number, night: Night = SENTINEL_NIGHT): RoomState {
  const res = reduce(deepFreeze(state), { type: 'ADVANCE' }, { now, night });
  expect(res.error).toBeUndefined();
  return res.state;
}

describe('Engine viewFor — strict no-leak enforcement across all 5 formats', () => {
  it('never leaks answers, group connections, chronology dates, map targets, secrets, or away counts before reveal', () => {
    let now = 10_000;
    let state = createRoom({ code: 'SQUIZ', night: SENTINEL_NIGHT });
    state = reduce(
      deepFreeze(state),
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 'SUPER_SECRET_TOKEN_T1' },
      { now, night: SENTINEL_NIGHT },
    ).state;

    const assertNoGlobalSecrets = (serialized: string) => {
      expect(serialized).not.toContain('SUPER_SECRET_TOKEN_T1');
      expect(serialized).not.toContain('awayCount');
      expect(serialized).not.toContain('isAway');
      expect(serialized).not.toContain('SECRET_HOST_NOTE_');
    };

    const assertNoPreRevealLeak = (s: RoomState, forbiddenTokens: string[]) => {
      const displayView = viewFor(deepFreeze(s), SENTINEL_NIGHT, { role: 'display' }, now);
      const teamView = viewFor(deepFreeze(s), SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now);
      const hostView = viewFor(deepFreeze(s), SENTINEL_NIGHT, { role: 'host' }, now);

      const displayJson = JSON.stringify(displayView);
      const teamJson = JSON.stringify(teamView);
      const hostJson = JSON.stringify(hostView);

      assertNoGlobalSecrets(displayJson);
      assertNoGlobalSecrets(teamJson);
      expect(hostJson).not.toContain('SUPER_SECRET_TOKEN_T1');

      expect(displayView.reveal).toBeNull();
      expect(displayView.teamResults).toBeNull();
      expect(displayView.leaderboard).toBeNull();
      expect(teamView.reveal).toBeNull();
      expect(teamView.myMarking).toBeNull();
      expect(teamView.leaderboard).toBeNull();

      for (const token of forbiddenTokens) {
        expect(displayJson).not.toContain(token);
        expect(teamJson).not.toContain(token);
      }
    };

    // Lobby: nothing about any question
    assertNoPreRevealLeak(state, [
      'CLASSIC_PROMPT_TEXT_ALPHA',
      'SECRET_CLASSIC_ANSWER_991',
      'CLUE_STAGE_0_TEXT',
      'SECRET_WALL_CONN_A',
      '1711',
      '-27.4698',
    ]);

    // --- Round 1: Classic ---
    const classicSecrets = [
      'SECRET_CLASSIC_ANSWER_991',
      'SECRET_CLASSIC_ALT_992',
      'SECRET_EXPLANATION_CLASSIC',
    ];
    state = step(state, now); // round_intro
    assertNoPreRevealLeak(state, ['CLASSIC_PROMPT_TEXT_ALPHA', ...classicSecrets]);

    state = step(state, now); // question_ready (nothing early!)
    assertNoPreRevealLeak(state, ['CLASSIC_PROMPT_TEXT_ALPHA', ...classicSecrets]);
    expect(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now).question).toBeNull();
    expect(viewFor(state, SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now).question).toBeNull();

    state = step(state, now); // question_open
    assertNoPreRevealLeak(state, classicSecrets);
    // Display gets prompt; Team does NOT get prompt because showPromptOnPhones is false
    const classicDisplayOpen = viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now);
    const classicTeamOpen = viewFor(state, SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now);
    expect(JSON.stringify(classicDisplayOpen)).toContain('CLASSIC_PROMPT_TEXT_ALPHA');
    expect(JSON.stringify(classicTeamOpen)).not.toContain('CLASSIC_PROMPT_TEXT_ALPHA');

    // Trigger away signal while open -> visible to host, never to display or team
    state = reduce(
      deepFreeze(state),
      { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q-classic', visible: false },
      { now: now + 500, night: SENTINEL_NIGHT },
    ).state;
    expect(viewFor(state, SENTINEL_NIGHT, { role: 'host' }, now + 500).teams[0]).toMatchObject({
      awayCount: 1,
      isAway: true,
    });
    assertNoPreRevealLeak(state, classicSecrets);

    state = step(state, now + 1000); // question_locked
    assertNoPreRevealLeak(state, classicSecrets);

    state = step(state, now + 2000); // question_revealed
    const classicDisplayRev = viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 2000);
    const classicTeamRev = viewFor(state, SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now + 2000);
    expect(classicDisplayRev.reveal).not.toBeNull();
    expect(classicDisplayRev.teamResults).toHaveLength(1);
    expect(classicDisplayRev.leaderboard).toBeNull();
    expect(classicTeamRev.reveal).not.toBeNull();
    expect(classicTeamRev.myMarking).not.toBeNull();

    state = step(state, now + 3000); // round_scores
    expect(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 3000).leaderboard).toHaveLength(1);
    expect(viewFor(state, SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now + 3000).leaderboard).toHaveLength(1);

    // --- Round 2: Clues (staggered 4 stages) ---
    const cluesSecrets = [
      'SECRET_CLUES_ANSWER_881',
      'SECRET_CLUES_ALT_882',
      'SECRET_EXPLANATION_CLUES',
    ];
    state = step(state, now); // round_intro
    state = step(state, now); // question_ready
    assertNoPreRevealLeak(state, ['CLUE_STAGE_0_TEXT', 'CLUE_STAGE_1_TEXT', ...cluesSecrets]);

    // Stage 0: only CLUE_STAGE_0_TEXT on display; NO clues on phone (showPromptOnPhones=false)
    state = step(state, now); // question_open stage 0
    assertNoPreRevealLeak(state, ['CLUE_STAGE_1_TEXT', 'CLUE_STAGE_2_TEXT', 'CLUE_STAGE_3_TEXT', ...cluesSecrets]);
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now))).toContain('CLUE_STAGE_0_TEXT');
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'team', teamId: 't1' }, now))).not.toContain('CLUE_STAGE_0_TEXT');

    // Stage 1: clues 0..1 on display, NOT 2..3
    state = step(state, now + 1000);
    assertNoPreRevealLeak(state, ['CLUE_STAGE_2_TEXT', 'CLUE_STAGE_3_TEXT', ...cluesSecrets]);
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 1000))).toContain('CLUE_STAGE_1_TEXT');

    // Stage 2 -> Stage 3 -> Locked: all 4 clues remain visible on display at question_locked
    state = step(state, now + 2000); // stage 2
    state = step(state, now + 3000); // stage 3
    state = step(state, now + 4000); // question_locked
    assertNoPreRevealLeak(state, cluesSecrets);
    const lockedCluesDisplay = viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 4000);
    expect(lockedCluesDisplay.question?.kind).toBe('clues');
    if (lockedCluesDisplay.question?.kind === 'clues') {
      expect(lockedCluesDisplay.question.clues).toHaveLength(4);
      expect(lockedCluesDisplay.question.stageIndex).toBe(3);
    }

    state = step(state, now + 5000); // question_revealed
    state = step(state, now + 6000); // round_scores

    // --- Round 3: Wall ---
    const wallSecrets = [
      'SECRET_WALL_CONN_A',
      'SECRET_WALL_CONN_B',
      'SECRET_WALL_CONN_C',
      'SECRET_WALL_CONN_D',
    ];
    state = step(state, now); // round_intro
    state = step(state, now); // question_ready
    assertNoPreRevealLeak(state, wallSecrets);
    state = step(state, now); // question_open
    assertNoPreRevealLeak(state, wallSecrets);
    state = step(state, now + 1000); // question_locked
    assertNoPreRevealLeak(state, wallSecrets);
    state = step(state, now + 2000); // question_revealed
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 2000))).toContain('SECRET_WALL_CONN_A');
    state = step(state, now + 3000); // round_scores

    // --- Round 4: Chronology ---
    const chronoSecrets = [
      '1711',
      '1822',
      '1933',
      '1974',
      '2015',
      'DATE_TOKEN_1711',
      'DATE_TOKEN_1822',
      'DATE_TOKEN_1933',
      'DATE_TOKEN_1974',
      'DATE_TOKEN_2015',
    ];
    state = step(state, now); // round_intro
    state = step(state, now); // question_ready
    assertNoPreRevealLeak(state, chronoSecrets);
    state = step(state, now); // question_open
    assertNoPreRevealLeak(state, chronoSecrets);
    state = step(state, now + 1000); // question_locked
    assertNoPreRevealLeak(state, chronoSecrets);
    state = step(state, now + 2000); // question_revealed
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 2000))).toContain('DATE_TOKEN_1711');
    state = step(state, now + 3000); // round_scores

    // --- Round 5: Map ---
    const mapSecrets = ['-27.4698', '153.0251', 'SECRET_MAP_TARGET_BRISBANE'];
    state = step(state, now); // round_intro
    state = step(state, now); // question_ready
    assertNoPreRevealLeak(state, mapSecrets);
    state = step(state, now); // question_open
    assertNoPreRevealLeak(state, mapSecrets);
    state = step(state, now + 1000); // question_locked
    assertNoPreRevealLeak(state, mapSecrets);
    state = step(state, now + 2000); // question_revealed
    expect(JSON.stringify(viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 2000))).toContain('SECRET_MAP_TARGET_BRISBANE');

    // Final phase: leaderboard shown, question/reveal cleared
    state = step(state, now + 3000); // round_scores
    state = step(state, now + 4000); // final
    const finalDisplay = viewFor(state, SENTINEL_NIGHT, { role: 'display' }, now + 4000);
    expect(finalDisplay.phase).toBe('final');
    expect(finalDisplay.question).toBeNull();
    expect(finalDisplay.reveal).toBeNull();
    expect(finalDisplay.leaderboard).toHaveLength(1);
    const finalHost = viewFor(state, SENTINEL_NIGHT, { role: 'host' }, now + 4000);
    expect(finalHost.runSheet.every((r) => r.status === 'done')).toBe(true);
  });

  it('includes prompt and clues on TeamView when night.showPromptOnPhones is true', () => {
    const showNight: Night = { ...SENTINEL_NIGHT, showPromptOnPhones: true };
    let state = createRoom({ code: 'SQUIZ', night: showNight });
    state = reduce(
      deepFreeze(state),
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' },
      { now: 1000, night: showNight },
    ).state;
    state = step(state, 1000, showNight); // round_intro
    state = step(state, 1000, showNight); // question_ready
    state = step(state, 1000, showNight); // question_open classic

    const teamView = viewFor(deepFreeze(state), showNight, { role: 'team', teamId: 't1' }, 1000);
    expect(teamView.question?.kind).toBe('classic');
    if (teamView.question?.kind === 'classic') {
      expect(teamView.question.prompt).toBe('CLASSIC_PROMPT_TEXT_ALPHA');
    }
  });
});
