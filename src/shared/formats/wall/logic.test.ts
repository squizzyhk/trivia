import { describe, expect, it } from 'vitest';
import { wallModule } from './logic';
import type { WallAnswer, WallFeedback, WallQuestion } from './types';

const SAMPLE_WALL: WallQuestion = {
  id: 'q3-wall',
  kind: 'wall',
  prompt: 'Find the four hidden groups of four tiles.',
  groups: [
    {
      connection: 'Australian Prime Ministers',
      tiles: ['HOLT', 'FISHER', 'HUGHES', 'BARTON'],
    },
    {
      connection: 'Australian universities',
      tiles: ['DEAKIN', 'CURTIN', 'MONASH', 'BOND'],
    },
    {
      connection: 'Explorers who charted Australia',
      tiles: ['COOK', 'FLINDERS', 'STURT', 'BASS'],
    },
    {
      connection: 'Parts of a book',
      tiles: ['PAGE', 'SPINE', 'JACKET', 'INDEX'],
    },
  ],
  timeSeconds: 180,
  lives: 4,
  pointsPerGroup: 1,
  clearBonus: 2,
  hostNote: 'Red herrings include Deakin, Curtin, Cook, Page.',
};

const SUBMIT_CTX = { stageIndex: 0, final: true };

function groupTileIds(q: WallQuestion): string[][] {
  const reveal = wallModule.toReveal(q);
  return reveal.groups.map((g) => g.tiles.map((t) => t.id));
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

describe('wallModule', () => {
  it('returns stages and maxPoints from question fields', () => {
    expect(wallModule.kind).toBe('wall');
    expect(wallModule.stages(SAMPLE_WALL)).toEqual([180]);
    expect(wallModule.maxPoints(SAMPLE_WALL)).toBe(6);

    const custom: WallQuestion = {
      ...SAMPLE_WALL,
      timeSeconds: 120,
      pointsPerGroup: 2,
      clearBonus: 3,
    };
    expect(wallModule.stages(custom)).toEqual([120]);
    expect(wallModule.maxPoints(custom)).toBe(11);
  });

  describe('toPublic and toReveal (shuffle, opaque ids, no-leak)', () => {
    it('does not change the public layout when private memberships change', () => {
      const groups = SAMPLE_WALL.groups.map((g, i) => ({ ...g, tiles: SAMPLE_WALL.groups.map(other => other.tiles[i]) }));
      expect(wallModule.toPublic({ ...SAMPLE_WALL, groups }, 0)).toEqual(wallModule.toPublic(SAMPLE_WALL, 0));
    });
    it('returns 16 shuffled tiles with opaque ids t0..t15 and zero group data', () => {
      const pub = wallModule.toPublic(SAMPLE_WALL, 0);
      expect(pub.id).toBe(SAMPLE_WALL.id);
      expect(pub.kind).toBe('wall');
      expect(pub.tiles).toHaveLength(16);
      expect(pub.maxLives).toBe(4);
      expect(pub.groupCount).toBe(4);
      expect(pub.groupSize).toBe(4);
      expect(pub.pointsPerGroup).toBe(1);
      expect(pub.clearBonus).toBe(2);

      // Opaque ids assigned post-shuffle as t0..t15
      expect(pub.tiles.map((t) => t.id)).toEqual(
        Array.from({ length: 16 }, (_, i) => `t${i}`),
      );

      // Each tile object contains only id and text (no groupIndex or connection)
      for (const tile of pub.tiles) {
        expect(Object.keys(tile).sort()).toEqual(['id', 'text']);
      }

      // Permutation of all 16 original tile texts, and not in original grouped order
      const originalFlat = SAMPLE_WALL.groups.flatMap((g) => g.tiles);
      const publicTexts = pub.tiles.map((t) => t.text);
      expect(publicTexts).not.toEqual(originalFlat);
      expect([...publicTexts].sort()).toEqual([...originalFlat].sort());

      // Serialized public payload contains no connections, no hostNote, no group membership
      const serialized = JSON.stringify(pub);
      for (const g of SAMPLE_WALL.groups) {
        expect(serialized).not.toContain(g.connection);
      }
      expect(serialized).not.toContain('groupIndex');
      expect(serialized).not.toContain('Red herrings');
    });

    it('is deterministic for the same question id and varies across different ids', () => {
      const first = wallModule.toPublic(SAMPLE_WALL, 0);
      const second = wallModule.toPublic(SAMPLE_WALL, 0);
      expect(first).toEqual(second);

      const other = wallModule.toPublic({ ...SAMPLE_WALL, id: 'q3-wall-alt' }, 0);
      expect(other.tiles.map((t) => t.text)).not.toEqual(first.tiles.map((t) => t.text));
      // Still opaque ids t0..t15
      expect(other.tiles.map((t) => t.id)).toEqual(first.tiles.map((t) => t.id));
    });

    it('toReveal maps every group tile to the exact opaque public tile id', () => {
      const pub = wallModule.toPublic(SAMPLE_WALL, 0);
      const pubById = new Map(pub.tiles.map((t) => [t.id, t.text]));
      const reveal = wallModule.toReveal(SAMPLE_WALL);

      expect(reveal.groups).toHaveLength(4);
      const seenIds = new Set<string>();

      reveal.groups.forEach((rg, idx) => {
        expect(rg.groupIndex).toBe(idx);
        expect(rg.connection).toBe(SAMPLE_WALL.groups[idx].connection);
        expect(rg.tiles.map((t) => t.text)).toEqual(SAMPLE_WALL.groups[idx].tiles);
        for (const tile of rg.tiles) {
          expect(pubById.get(tile.id)).toBe(tile.text);
          seenIds.add(tile.id);
        }
      });

      expect(seenIds.size).toBe(16);
    });
  });

  describe('submit — guessing, lives, auto-complete, and validation', () => {
    it('accepts a correct group without costing a life', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const guess = [groups[2][3], groups[2][1], groups[2][0], groups[2][2]];
      const res = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: guess }, SUBMIT_CTX);

      expect('error' in res).toBe(false);
      if ('error' in res) return;

      expect(res.answer.livesLeft).toBe(4);
      expect(res.answer.locked).toBe(false);
      expect(res.answer.wrongGuesses).toEqual([]);
      expect(res.answer.foundGroups).toHaveLength(1);
      expect(res.answer.foundGroups[0]).toEqual({
        groupIndex: 2,
        tileIds: guess,
      });

      const fb = res.feedback as WallFeedback;
      expect(fb).toEqual({
        outcome: 'found',
        tileIds: guess,
        groupIndex: 2,
        livesLeft: 4,
        solved: false,
      });
      expect(wallModule.isLocked(res.answer)).toBe(false);
      expect(wallModule.publicProgress?.(SAMPLE_WALL, res.answer)).toEqual({
        count: 1,
        max: 4,
        label: '1/4 groups',
      });
    });

    it('deducts a life on a wrong group and still deducts a life on a repeated identical wrong guess', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const wrongGuess = [groups[0][0], groups[0][1], groups[1][0], groups[2][0]];

      // 1st wrong guess
      const res1 = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: wrongGuess }, SUBMIT_CTX);
      expect('error' in res1).toBe(false);
      if ('error' in res1) return;
      expect(res1.answer.livesLeft).toBe(3);
      expect(res1.answer.locked).toBe(false);
      expect(res1.answer.wrongGuesses).toEqual([wrongGuess]);
      expect(res1.feedback).toEqual({
        outcome: 'wrong',
        tileIds: wrongGuess,
        livesLeft: 3,
        frozen: false,
      });

      // 2nd identical wrong guess (exact same ids and order) -> still costs a life
      const res2 = wallModule.submit(
        SAMPLE_WALL,
        res1.answer,
        { tileIds: wrongGuess },
        SUBMIT_CTX,
      );
      expect('error' in res2).toBe(false);
      if ('error' in res2) return;
      expect(res2.answer.livesLeft).toBe(2);
      expect(res2.answer.locked).toBe(false);
      expect(res2.answer.wrongGuesses).toHaveLength(2);

      // 3rd repeated wrong guess (same 4 tiles in reversed order) -> still costs a life
      const reversedWrong = [...wrongGuess].reverse();
      const res3 = wallModule.submit(
        SAMPLE_WALL,
        res2.answer,
        { tileIds: reversedWrong },
        SUBMIT_CTX,
      );
      expect('error' in res3).toBe(false);
      if ('error' in res3) return;
      expect(res3.answer.livesLeft).toBe(1);
      expect(res3.answer.locked).toBe(false);
      expect(res3.answer.wrongGuesses).toHaveLength(3);
    });

    it('freezes the wall at 0 lives and refuses all further guesses', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const wrongGuess = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];

      let ans: WallAnswer | undefined;
      for (let i = 0; i < 4; i++) {
        const res = wallModule.submit(SAMPLE_WALL, ans, { tileIds: wrongGuess }, SUBMIT_CTX);
        expect('error' in res).toBe(false);
        if ('error' in res) return;
        ans = res.answer;
        expect(ans.livesLeft).toBe(3 - i);
        expect(ans.locked).toBe(i === 3);
        expect((res.feedback as WallFeedback).outcome).toBe('wrong');
        if (res.feedback && (res.feedback as WallFeedback).outcome === 'wrong') {
          expect((res.feedback as Extract<WallFeedback, { outcome: 'wrong' }>).frozen).toBe(
            i === 3,
          );
        }
      }

      expect(ans?.livesLeft).toBe(0);
      expect(wallModule.isLocked(ans)).toBe(true);

      // Further guess — even a valid correct group — is refused
      const refusedCorrect = wallModule.submit(
        SAMPLE_WALL,
        ans,
        { tileIds: groups[0] },
        SUBMIT_CTX,
      );
      expect('error' in refusedCorrect).toBe(true);

      const refusedWrong = wallModule.submit(
        SAMPLE_WALL,
        ans,
        { tileIds: wrongGuess },
        SUBMIT_CTX,
      );
      expect('error' in refusedWrong).toBe(true);
    });

    it('auto-completes the 4th group when the 3rd group is found, locks the wall, and refuses further guesses', () => {
      const groups = groupTileIds(SAMPLE_WALL);

      // Find group 3, then group 0, then group 2 -> group 1 must auto-complete
      const r1 = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: groups[3] }, SUBMIT_CTX);
      expect('error' in r1).toBe(false);
      if ('error' in r1) return;
      expect(r1.answer.foundGroups).toHaveLength(1);
      expect(r1.answer.locked).toBe(false);

      const r2 = wallModule.submit(SAMPLE_WALL, r1.answer, { tileIds: groups[0] }, SUBMIT_CTX);
      expect('error' in r2).toBe(false);
      if ('error' in r2) return;
      expect(r2.answer.foundGroups).toHaveLength(2);
      expect(r2.answer.locked).toBe(false);

      const r3 = wallModule.submit(SAMPLE_WALL, r2.answer, { tileIds: groups[2] }, SUBMIT_CTX);
      expect('error' in r3).toBe(false);
      if ('error' in r3) return;

      expect(r3.answer.foundGroups).toHaveLength(4);
      expect(r3.answer.locked).toBe(true);
      expect(r3.answer.livesLeft).toBe(4);
      expect(wallModule.isLocked(r3.answer)).toBe(true);

      const thirdFound = r3.answer.foundGroups[2];
      expect(thirdFound.groupIndex).toBe(2);
      expect(thirdFound.autoCompleted).toBeUndefined();

      const fourthAuto = r3.answer.foundGroups[3];
      expect(fourthAuto.groupIndex).toBe(1);
      expect(fourthAuto.autoCompleted).toBe(true);
      expect([...fourthAuto.tileIds].sort()).toEqual([...groups[1]].sort());

      const fb = r3.feedback as Extract<WallFeedback, { outcome: 'found' }>;
      expect(fb.outcome).toBe('found');
      expect(fb.groupIndex).toBe(2);
      expect(fb.solved).toBe(true);
      expect(fb.autoCompleted).toEqual(fourthAuto);

      // Any further guess is refused once cleared
      const afterClear = wallModule.submit(
        SAMPLE_WALL,
        r3.answer,
        { tileIds: groups[1] },
        SUBMIT_CTX,
      );
      expect('error' in afterClear).toBe(true);
    });

    it('refuses invalid guesses (wrong count, duplicates, unknown ids, already-found tiles, bad payload)', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const foundFirst = wallModule.submit(
        SAMPLE_WALL,
        undefined,
        { tileIds: groups[0] },
        SUBMIT_CTX,
      );
      expect('error' in foundFirst).toBe(false);
      if ('error' in foundFirst) return;
      const afterOne = foundFirst.answer;

      const invalidPayloads: unknown[] = [
        null,
        undefined,
        't0',
        {},
        { tileIds: 't0,t1,t2,t3' },
        { tileIds: [1, 2, 3, 4] },
        { tileIds: [] },
        { tileIds: [groups[1][0], groups[1][1], groups[1][2]] }, // 3 tiles
        { tileIds: [groups[1][0], groups[1][1], groups[1][2], groups[1][3], groups[2][0]] }, // 5 tiles
        { tileIds: [groups[1][0], groups[1][0], groups[1][1], groups[1][2]] }, // duplicate
        { tileIds: [groups[1][0], groups[1][1], groups[1][2], 't99'] }, // unknown id
        { tileIds: ['DEAKIN', 'CURTIN', 'MONASH', 'BOND'] }, // raw text instead of tile id
        { tileIds: [groups[0][0], groups[1][0], groups[1][1], groups[1][2]] }, // includes found tile
        { tileIds: groups[0] }, // entire already-found group
      ];

      for (const bad of invalidPayloads) {
        const res = wallModule.submit(SAMPLE_WALL, afterOne, bad, SUBMIT_CTX);
        expect('error' in res).toBe(true);
      }

      // Previous answer is untouched
      expect(afterOne.livesLeft).toBe(4);
      expect(afterOne.foundGroups).toHaveLength(1);
    });

    it('refuses guesses once finalised/locked even with lives remaining', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const r1 = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: groups[0] }, SUBMIT_CTX);
      expect('error' in r1).toBe(false);
      if ('error' in r1) return;

      const finalised = wallModule.finalise(SAMPLE_WALL, r1.answer, { stageIndex: 0 });
      expect(finalised?.locked).toBe(true);
      expect(wallModule.isLocked(finalised)).toBe(true);

      const refused = wallModule.submit(SAMPLE_WALL, finalised, { tileIds: groups[1] }, SUBMIT_CTX);
      expect('error' in refused).toBe(true);
    });

    it('never mutates prev answer on submit or finalise', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const r1 = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: groups[0] }, SUBMIT_CTX);
      expect('error' in r1).toBe(false);
      if ('error' in r1) return;

      const frozen = deepFreeze(r1.answer);
      const wrongGuess = [groups[1][0], groups[1][1], groups[2][0], groups[3][0]];
      const r2 = wallModule.submit(SAMPLE_WALL, frozen, { tileIds: wrongGuess }, SUBMIT_CTX);
      expect('error' in r2).toBe(false);

      const fin = wallModule.finalise(SAMPLE_WALL, frozen, { stageIndex: 0 });
      expect(fin?.locked).toBe(true);
      expect(frozen.locked).toBe(false);
      expect(frozen.livesLeft).toBe(4);
      expect(frozen.wrongGuesses).toEqual([]);
    });
  });

  describe('finalise and mark (groups + clear bonus)', () => {
    it('finalise returns undefined when team never interacted', () => {
      expect(wallModule.finalise(SAMPLE_WALL, undefined, { stageIndex: 0 })).toBeUndefined();
    });

    it('scores 0 (none), 0 (wrong), 1, 2, and 6 (4 groups + 2 clear bonus)', () => {
      const groups = groupTileIds(SAMPLE_WALL);
      const wrongGuess = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];

      // No submission at all -> 0, none
      expect(wallModule.mark(SAMPLE_WALL, undefined)).toEqual({
        points: 0,
        max: 6,
        verdict: 'none',
        detail: '0/4 groups',
      });

      // Only wrong guesses -> 0, wrong
      const rWrong = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: wrongGuess }, SUBMIT_CTX);
      if ('error' in rWrong) throw new Error(rWrong.error);
      expect(wallModule.mark(SAMPLE_WALL, rWrong.answer)).toEqual({
        points: 0,
        max: 6,
        verdict: 'wrong',
        detail: '0/4 groups',
      });

      // 1 group found -> 1, partial
      const r1 = wallModule.submit(SAMPLE_WALL, undefined, { tileIds: groups[0] }, SUBMIT_CTX);
      if ('error' in r1) throw new Error(r1.error);
      expect(wallModule.mark(SAMPLE_WALL, r1.answer)).toEqual({
        points: 1,
        max: 6,
        verdict: 'partial',
        detail: '1/4 groups',
      });

      // 2 groups found (even if team then loses all lives) -> 2, partial
      const r2 = wallModule.submit(SAMPLE_WALL, r1.answer, { tileIds: groups[1] }, SUBMIT_CTX);
      if ('error' in r2) throw new Error(r2.error);
      expect(wallModule.mark(SAMPLE_WALL, r2.answer)).toEqual({
        points: 2,
        max: 6,
        verdict: 'partial',
        detail: '2/4 groups',
      });

      // 3rd group found -> auto-completes 4th -> 4 + 2 bonus = 6, correct
      const r3 = wallModule.submit(SAMPLE_WALL, r2.answer, { tileIds: groups[2] }, SUBMIT_CTX);
      if ('error' in r3) throw new Error(r3.error);
      expect(wallModule.mark(SAMPLE_WALL, r3.answer)).toEqual({
        points: 6,
        max: 6,
        verdict: 'correct',
        detail: '4/4 groups (+2 clear bonus)',
      });
    });

    it('respects custom pointsPerGroup and clearBonus', () => {
      const custom: WallQuestion = {
        ...SAMPLE_WALL,
        pointsPerGroup: 2,
        clearBonus: 3,
      };
      const groups = groupTileIds(custom);
      const r1 = wallModule.submit(custom, undefined, { tileIds: groups[0] }, SUBMIT_CTX);
      if ('error' in r1) throw new Error(r1.error);
      const r2 = wallModule.submit(custom, r1.answer, { tileIds: groups[1] }, SUBMIT_CTX);
      if ('error' in r2) throw new Error(r2.error);
      expect(wallModule.mark(custom, r2.answer)).toMatchObject({
        points: 4,
        max: 11,
        verdict: 'partial',
      });

      const r3 = wallModule.submit(custom, r2.answer, { tileIds: groups[2] }, SUBMIT_CTX);
      if ('error' in r3) throw new Error(r3.error);
      expect(wallModule.mark(custom, r3.answer)).toMatchObject({
        points: 11,
        max: 11,
        verdict: 'correct',
      });
    });
  });
});
