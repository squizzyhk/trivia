import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_NIGHT } from '../shared/content/demo-night';
import { createRoom } from '../shared/engine/index';
import { seededShuffle } from '../shared/util/sequence';
import { wallModule } from '../shared/formats/wall/logic';
import { restoreSnapshot } from './snapshot-schema';
import type { RoomState } from '../shared/types';
import { loadRoomSnapshot, SnapshotStore, snapshotFilePath } from './persistence';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squiz-persist-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('server/persistence', () => {
  it('saves debounced snapshots and restores matching nightId with teams marked disconnected', async () => {
    const dataDir = makeTempDir();
    const store = new SnapshotStore({ dataDir, code: 'SQUIZ', debounceMs: 30 });

    const base = createRoom({ code: 'SQUIZ', night: DEMO_NIGHT, clockScale: 1 });
    const state1: RoomState = {
      ...base,
      phase: 'round_intro',
      revision: 1,
    };
    const state2: RoomState = {
      ...base,
      phase: 'question_ready',
      revision: 2,
      teams: {
        t1: {
          id: 't1',
          name: 'Quizzy Rascals',
          secret: 'sec-abc',
          connected: true,
          joinedAt: 1000,
          awayCount: 2,
          isAway: true,
        },
      },
      teamOrder: ['t1'],
    };

    store.schedule(state1);
    store.schedule(state2);

    // Wait for debounce to fire.
    await new Promise((r) => setTimeout(r, 80));

    expect(fs.existsSync(snapshotFilePath(dataDir, 'SQUIZ'))).toBe(true);

    const restored = loadRoomSnapshot({
      dataDir,
      code: 'SQUIZ',
      night: DEMO_NIGHT,
      clockScale: 0.5,
    });
    expect(restored).not.toBeNull();
    expect(restored?.phase).toBe('question_ready');
    expect(restored?.revision).toBe(2);
    expect(restored?.clockScale).toBe(0.5);
    expect(restored?.teams.t1.name).toBe('Quizzy Rascals');
    expect(restored?.teams.t1.secret).toBe('sec-abc');
    expect(restored?.teams.t1.awayCount).toBe(2);
    expect(restored?.teams.t1.connected).toBe(false);
    expect(restored?.teams.t1.isAway).toBe(false);
  });

  it('ignores snapshots with mismatched nightId or corrupted JSON', () => {
    const dataDir = makeTempDir();
    const store = new SnapshotStore({ dataDir, code: 'SQUIZ', debounceMs: 500 });
    const state = createRoom({ code: 'SQUIZ', night: DEMO_NIGHT });
    store.schedule(state);
    store.flush();

    expect(
      loadRoomSnapshot({ dataDir, code: 'SQUIZ', night: { ...DEMO_NIGHT, id: 'different-night-id' } }),
    ).toBeNull();

    fs.writeFileSync(snapshotFilePath(dataDir, 'SQUIZ'), '{ not valid json', 'utf8');
    expect(loadRoomSnapshot({ dataDir, code: 'SQUIZ', night: DEMO_NIGHT })).toBeNull();
  });

  it('rejects unusable clock state and migrates a v1 wall without losing progress', () => {
    const base = createRoom({ code: 'SQUIZ', night: DEMO_NIGHT });
    expect(restoreSnapshot({ ...base, phase: 'question_open' }, DEMO_NIGHT, 'SQUIZ')).toBeNull();
    const wall = DEMO_NIGHT.rounds.flatMap(r => r.questions).find(q => q.kind === 'wall')!;
    const old = seededShuffle(wall.groups.flatMap(g => g.tiles), wall.id);
    const oldIds = wall.groups[0].tiles.map(label => `t${old.indexOf(label)}`);
    const restored = restoreSnapshot({ ...base, version: 1,
      teams: { t1: { id: 't1', name: 'Table', secret: 'private', connected: true, isAway: false, awayCount: 0, joinedAt: 1 } },
      teamOrder: ['t1'], questions: { [wall.id]: { revealed: false, markings: {}, answers: { t1: {
        foundGroups: [{ groupIndex: 0, tileIds: oldIds }], livesLeft: 3, locked: false, wrongGuesses: [[oldIds[0]]],
      } } } },
    }, DEMO_NIGHT, 'SQUIZ');
    const answer = restored?.questions[wall.id].answers.t1;
    expect(answer && 'foundGroups' in answer && answer.foundGroups[0].tileIds)
      .toEqual(wallModule.toReveal(wall).groups[0].tiles.map(t => t.id));
    expect(restoreSnapshot(restored, DEMO_NIGHT, 'SQUIZ')).toEqual(restored);
  });
});
