import { z } from 'zod';
import { getAnyFormatModule } from '../shared/formats';
import { wallModule } from '../shared/formats/wall/logic';
import type { Night, RoomState } from '../shared/types';
import { seededShuffle } from '../shared/util/sequence';

const index = z.int().nonnegative();
const team = z.object({
  id: z.string().min(1), name: z.string(), secret: z.string().min(1), joinedAt: z.number(),
  connected: z.boolean(), awayCount: index, isAway: z.boolean(),
});
const marking = z.object({
  points: z.number(), max: z.number(), verdict: z.enum(['none', 'wrong', 'partial', 'correct']),
  detail: z.string().optional(), overridden: z.boolean().optional(),
});
const clock = z.object({
  stageIndex: index, stageCount: z.int().positive(), endsAt: z.number(), durationMs: z.number().nonnegative(),
  pausedRemainingMs: z.number().nonnegative().optional(),
});
const text = z.object({ text: z.string(), locked: z.boolean() });
const ids = z.array(z.string());
const answerFormats = {
  classic: text, clues: text.extend({ lockedStage: index.optional() }),
  chrono: z.object({ order: ids, locked: z.boolean() }),
  map: z.object({ pin: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(), locked: z.boolean() }),
  wall: z.object({ foundGroups: z.array(z.object({ groupIndex: index, tileIds: ids, autoCompleted: z.boolean().optional() })),
    livesLeft: index, wrongGuesses: z.array(ids), locked: z.boolean() }),
};
const snapshot = z.object({
  version: z.union([z.literal(1), z.literal(2)]), code: z.string(), nightId: z.string(),
  phase: z.enum(['lobby', 'round_intro', 'question_ready', 'question_open', 'question_locked', 'question_revealed', 'round_scores', 'final']),
  roundIndex: index, questionIndex: index, clock: clock.nullable(), clockScale: z.number().positive(),
  teams: z.record(z.string(), team), teamOrder: ids, revision: index,
  questions: z.record(z.string(), z.object({
    answers: z.record(z.string(), z.unknown()), markings: z.record(z.string(), marking), revealed: z.boolean(),
  })),
  adjustments: z.array(z.object({ id: z.string(), teamId: z.string(), delta: z.number(), note: z.string().optional(), createdAt: z.number() })),
});

export function restoreSnapshot(value: unknown, night: Night, code: string, scale?: number): RoomState | null {
  const parsed = snapshot.safeParse(value);
  if (!parsed.success) return null;
  const room = parsed.data;
  if (room.nightId !== night.id || room.code !== code) return null;
  const round = night.rounds[room.roundIndex];
  const current = round?.questions[room.questionIndex];
  if (room.phase !== 'lobby' && !round) return null;
  if (room.phase.startsWith('question_') && !current) return null;
  if ((room.phase === 'question_open') !== (room.clock !== null)) return null;
  if (room.clock && (!current || room.clock.stageCount !== getAnyFormatModule(current.kind).stages(current).length ||
      room.clock.stageIndex >= room.clock.stageCount)) return null;
  if (room.teamOrder.length !== Object.keys(room.teams).length || new Set(room.teamOrder).size !== room.teamOrder.length) return null;
  for (const id of room.teamOrder) {
    if (!Object.hasOwn(room.teams, id) || room.teams[id].id !== id) return null;
    room.teams[id].connected = false;
    room.teams[id].isAway = false;
  }
  const questions: RoomState['questions'] = {};
  const byId = new Map(night.rounds.flatMap(r => r.questions).map(q => [q.id, q]));
  for (const [id, record] of Object.entries(room.questions)) {
    const q = byId.get(id);
    if (!q) return null;
    const answers: RoomState['questions'][string]['answers'] = {};
    for (const [teamId, raw] of Object.entries(record.answers)) {
      if (!Object.hasOwn(room.teams, teamId)) return null;
      const result = answerFormats[q.kind].safeParse(raw);
      if (!result.success) return null;
      const answer = result.data;
      // v1 numbered wall tiles after shuffling the grouped source instead of neutral labels.
      if (q.kind === 'wall' && room.version === 1 && 'foundGroups' in answer) {
        const old = seededShuffle(q.groups.flatMap(g => g.tiles), q.id);
        const tiles = wallModule.toPublic(q, 0).tiles;
        const byOldId = new Map(old.map((label, i) => [`t${i}`, tiles.find(t => t.text === label)!.id]));
        for (const guess of [...answer.foundGroups.map(g => g.tileIds), ...answer.wrongGuesses]) {
          for (let i = 0; i < guess.length; i++) {
            const mapped = byOldId.get(guess[i]);
            if (!mapped) return null;
            guess[i] = mapped;
          }
        }
      }
      answers[teamId] = answer;
    }
    questions[id] = { ...record, answers };
  }
  return { ...room, version: 2, questions, clockScale: scale && Number.isFinite(scale) && scale > 0 ? scale : room.clockScale };
}
