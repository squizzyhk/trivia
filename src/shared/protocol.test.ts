import { describe, expect, it } from 'vitest';
import { BRAND } from './brand';
import { DEMO_NIGHT } from './content/demo-night';
import { validateNight } from './content/validate';
import { createRoom, reduce, scoresOf, viewFor } from './engine/index';
import { FORMAT_KINDS } from './formats/contract';
import { FORMAT_MODULES, getAnyFormatModule } from './formats/index';
import {
  helloPayloadSchema,
  hostActionSchema,
  teamAnswerPayloadSchema,
  teamFocusPayloadSchema,
  timeSyncPayloadSchema,
} from './protocol';

describe('T01 shared contracts and protocol schemas', () => {
  it('defines brand defaults', () => {
    expect(BRAND.name.length).toBeGreaterThan(0);
    expect(BRAND.tagline).toBe('No Googling. Just knowing.');
    expect(BRAND.defaultRoomCode).toBe('SQUIZ');
    expect(BRAND).not.toHaveProperty('defaultHostPin');
    expect(BRAND.colors.wall).toHaveLength(4);
  });

  it('wires all five formats in FORMAT_MODULES and placeholder DEMO_NIGHT', () => {
    expect(Object.keys(FORMAT_MODULES).sort()).toEqual([...FORMAT_KINDS].sort());
    expect(validateNight(DEMO_NIGHT).ok).toBe(true);

    const kindsInNight = new Set(
      DEMO_NIGHT.rounds.flatMap((r) => r.questions.map((q) => q.kind)),
    );
    for (const kind of FORMAT_KINDS) {
      expect(kindsInNight.has(kind)).toBe(true);
      const q = DEMO_NIGHT.rounds.flatMap((r) => r.questions).find((x) => x.kind === kind)!;
      const mod = getAnyFormatModule(kind);
      expect(mod.kind).toBe(kind);
      expect(mod.stages(q).length).toBeGreaterThan(0);
      expect(mod.maxPoints(q)).toBeGreaterThan(0);
      expect(mod.toPublic(q, 0).kind).toBe(kind);
      expect(mod.toReveal(q)).toBeDefined();
    }
  });

  it('validates hello payloads with Zod 4', () => {
    expect(
      helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'host', pin: '2468' }).success,
    ).toBe(true);
    expect(
      helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'display' }).success,
    ).toBe(true);
    expect(
      helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'team', name: 'Quizzy Rascals' }).success,
    ).toBe(true);
    expect(
      helloPayloadSchema.safeParse({
        code: 'SQUIZ',
        role: 'team',
        teamId: 't1',
        secret: 'sec-123',
      }).success,
    ).toBe(true);

    // Rejects team hello missing both name and resume credentials
    expect(helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'team' }).success).toBe(false);
    // Rejects team name too short
    expect(
      helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'team', name: 'A' }).success,
    ).toBe(false);
    // Rejects host without PIN
    expect(helloPayloadSchema.safeParse({ code: 'SQUIZ', role: 'host' }).success).toBe(false);
  });

  it('validates all host:action, team:answer, team:focus, and time:sync payloads', () => {
    const validActions = [
      { type: 'ADVANCE' },
      { type: 'PAUSE_CLOCK' },
      { type: 'RESUME_CLOCK' },
      { type: 'ADD_TIME', seconds: 10 },
      { type: 'OVERRIDE_MARKING', questionId: 'q1', teamId: 't1', points: 2 },
      { type: 'ADJUST_SCORE', teamId: 't1', delta: -1, note: 'Banter' },
      { type: 'RENAME_TEAM', teamId: 't1', name: 'The Squizzards' },
      { type: 'REMOVE_TEAM', teamId: 't1' },
      { type: 'RESET_NIGHT', keepTeams: true },
    ];
    for (const action of validActions) {
      expect(hostActionSchema.safeParse(action).success).toBe(true);
    }

    expect(hostActionSchema.safeParse({ type: 'ADD_TIME', seconds: -5 }).success).toBe(false);
    expect(
      teamAnswerPayloadSchema.safeParse({ questionId: 'q1', payload: { text: '25' }, final: true })
        .success,
    ).toBe(true);
    expect(
      teamFocusPayloadSchema.safeParse({ questionId: 'q1', visible: false }).success,
    ).toBe(true);
    expect(timeSyncPayloadSchema.safeParse({ t0: 1700000000000 }).success).toBe(true);
  });

  it('exposes working engine stub signatures without leaking before open/reveal', () => {
    const room = createRoom({ code: BRAND.defaultRoomCode, night: DEMO_NIGHT });
    expect(room.phase).toBe('lobby');
    expect(scoresOf(room, DEMO_NIGHT)).toEqual([]);

    const reduced = reduce(room, { type: 'ADVANCE' }, { now: 1000, night: DEMO_NIGHT });
    expect(reduced.error).toBeUndefined();
    expect(reduced.state.phase).toBe('round_intro');
    expect(reduced.state).not.toBe(room);

    const hostView = viewFor(room, DEMO_NIGHT, { role: 'host' }, 1000);
    const displayView = viewFor(room, DEMO_NIGHT, { role: 'display' }, 1000);
    const teamView = viewFor(room, DEMO_NIGHT, { role: 'team', teamId: 't1' }, 1000);

    expect(hostView.role).toBe('host');
    expect(displayView.question).toBeNull();
    expect(displayView.reveal).toBeNull();
    expect(displayView.leaderboard).toBeNull();
    expect(teamView.question).toBeNull();
    expect(teamView.reveal).toBeNull();
    expect(teamView.myMarking).toBeNull();
  });
});
