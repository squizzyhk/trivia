import { describe, expect, it } from 'vitest';
import { cluesModule } from './logic';
import type { CluesAnswer, CluesQuestion } from './types';

const PHAR_LAP: CluesQuestion = {
  id: 'q-clues-phar-lap',
  kind: 'clues',
  category: 'Who am I?',
  clues: [
    'My name comes from a word for "lightning" in the Zhuang and Thai languages.',
    'I was born near Timaru, New Zealand, in 1926 and sold for just 160 guineas.',
    'My heart is in Canberra, my hide is in Melbourne and my skeleton is in Wellington.',
    'I am the chestnut racehorse who won the 1930 Melbourne Cup and died in California in 1932.',
  ],
  values: [5, 3, 2, 1],
  stageSeconds: 20,
  answer: 'Phar Lap',
  accepted: ['Phar Lap', 'Pharlap'],
  hostNote: 'Secret host note — must never leak.',
  explanation: 'Phar Lap won 37 of 51 races before his sudden death in 1932.',
};

const PLATYPUS: CluesQuestion = {
  id: 'q-clues-platypus',
  kind: 'clues',
  category: 'What am I?',
  clues: [
    'When a specimen of me first reached Britain in 1799, naturalist George Shaw suspected a hoax.',
    'I hunt with my eyes, ears and nostrils shut, finding prey by sensing electric fields.',
    'Males of my kind carry a venomous spur on each hind leg.',
    'I am the egg-laying, duck-billed mammal on Australia’s 20-cent coin.',
  ],
  values: [5, 3, 2, 1],
  stageSeconds: 20,
  answer: 'Platypus',
  accepted: ['platypus', 'duck-billed platypus'],
};

describe('cluesModule (Progressive Clues / Slow Reveal)', () => {
  describe('stages and maxPoints', () => {
    it('returns one stage duration per clue', () => {
      expect(cluesModule.stages(PHAR_LAP)).toEqual([20, 20, 20, 20]);
    });

    it('returns the highest clue value as maxPoints', () => {
      expect(cluesModule.maxPoints(PHAR_LAP)).toBe(5);
      expect(cluesModule.maxPoints({ ...PHAR_LAP, values: [10, 6, 4, 2] })).toBe(10);
      expect(cluesModule.maxPoints({ ...PHAR_LAP, values: [] })).toBe(0);
    });
  });

  describe('toPublic (no-leak and progressive reveal)', () => {
    it.each([
      { stage: 0, count: 1, value: 5 },
      { stage: 1, count: 2, value: 3 },
      { stage: 2, count: 3, value: 2 },
      { stage: 3, count: 4, value: 1 },
    ])('exposes clues 1..$count only at stage $stage (worth $value)', ({ stage, count, value }) => {
      const pub = cluesModule.toPublic(PHAR_LAP, stage);
      expect(pub.id).toBe(PHAR_LAP.id);
      expect(pub.kind).toBe('clues');
      expect(pub.category).toBe(PHAR_LAP.category);
      expect(pub.stageIndex).toBe(stage);
      expect(pub.currentValue).toBe(value);
      expect(pub.totalClues).toBe(4);
      expect(pub.clues).toEqual(PHAR_LAP.clues.slice(0, count));
      expect(pub.values).toEqual([5, 3, 2, 1]);

      const serialized = JSON.stringify(pub);
      // Must not leak later clues.
      for (let i = count; i < PHAR_LAP.clues.length; i++) {
        expect(serialized).not.toContain(PHAR_LAP.clues[i]);
      }
      // Must not leak answers, hostNote, or explanation.
      expect(serialized).not.toContain(PHAR_LAP.answer);
      for (const acc of PHAR_LAP.accepted) {
        expect(serialized).not.toContain(acc);
      }
      expect(serialized).not.toContain('Secret host note');
      expect(serialized).not.toContain('37 of 51');
    });

    it('clamps out-of-range stage indices safely', () => {
      const low = cluesModule.toPublic(PHAR_LAP, -3);
      expect(low.stageIndex).toBe(0);
      expect(low.clues).toHaveLength(1);
      expect(low.currentValue).toBe(5);

      const high = cluesModule.toPublic(PHAR_LAP, 99);
      expect(high.stageIndex).toBe(3);
      expect(high.clues).toHaveLength(4);
      expect(high.currentValue).toBe(1);
    });

    it('does not expose mutable references to question arrays', () => {
      const pub = cluesModule.toPublic(PHAR_LAP, 1);
      pub.clues.push('tampered');
      pub.values[0] = 999;
      expect(PHAR_LAP.clues).toHaveLength(4);
      expect(PHAR_LAP.values[0]).toBe(5);
    });
  });

  describe('submit (drafts, lock-in, one attempt only)', () => {
    it('stores drafts without locking and allows updating or clearing them', () => {
      const first = cluesModule.submit(PHAR_LAP, undefined, { text: 'Phar ' }, { stageIndex: 0, final: false });
      expect('answer' in first).toBe(true);
      if (!('answer' in first)) return;
      expect(first.answer).toEqual({ text: 'Phar ', locked: false });
      expect(cluesModule.isLocked(first.answer)).toBe(false);

      const frozenPrev = Object.freeze({ ...first.answer });
      const cleared = cluesModule.submit(PHAR_LAP, frozenPrev, { text: '' }, { stageIndex: 1, final: false });
      expect('answer' in cleared).toBe(true);
      if (!('answer' in cleared)) return;
      expect(cleared.answer).toEqual({ text: '', locked: false });
    });

    it.each([0, 1, 2, 3])('locks in cleanly at stage %i without leaking correctness', (stage) => {
      const res = cluesModule.submit(
        PHAR_LAP,
        undefined,
        { text: '  Phar Lap  ' },
        { stageIndex: stage, final: true },
      );
      expect('answer' in res).toBe(true);
      if (!('answer' in res)) return;
      expect(res.answer).toEqual({
        text: 'Phar Lap',
        locked: true,
        lockedStage: stage,
      });
      expect(res.feedback).toBeUndefined();
      expect(cluesModule.isLocked(res.answer)).toBe(true);
    });

    it('refuses a second lock attempt on the same or later stage', () => {
      const lockedRes = cluesModule.submit(
        PHAR_LAP,
        undefined,
        { text: 'Secretariat' },
        { stageIndex: 0, final: true },
      );
      expect('answer' in lockedRes).toBe(true);
      if (!('answer' in lockedRes)) return;

      const frozenLocked = Object.freeze({ ...lockedRes.answer });

      const retrySameStage = cluesModule.submit(
        PHAR_LAP,
        frozenLocked,
        { text: 'Phar Lap' },
        { stageIndex: 0, final: true },
      );
      expect('error' in retrySameStage).toBe(true);

      const retryLaterStage = cluesModule.submit(
        PHAR_LAP,
        frozenLocked,
        { text: 'Phar Lap' },
        { stageIndex: 3, final: true },
      );
      expect('error' in retryLaterStage).toBe(true);

      const draftAfterLock = cluesModule.submit(
        PHAR_LAP,
        frozenLocked,
        { text: 'Phar Lap' },
        { stageIndex: 2, final: false },
      );
      expect('error' in draftAfterLock).toBe(true);
    });

    it('refuses locking an empty or whitespace-only answer', () => {
      const resEmpty = cluesModule.submit(PHAR_LAP, undefined, { text: '' }, { stageIndex: 0, final: true });
      expect('error' in resEmpty).toBe(true);

      const resSpaces = cluesModule.submit(PHAR_LAP, undefined, { text: '   ' }, { stageIndex: 1, final: true });
      expect('error' in resSpaces).toBe(true);
    });

    it('refuses malformed or oversized payloads', () => {
      expect('error' in cluesModule.submit(PHAR_LAP, undefined, null, { stageIndex: 0, final: false })).toBe(true);
      expect('error' in cluesModule.submit(PHAR_LAP, undefined, 'Phar Lap', { stageIndex: 0, final: true })).toBe(true);
      expect('error' in cluesModule.submit(PHAR_LAP, undefined, [], { stageIndex: 0, final: true })).toBe(true);
      expect('error' in cluesModule.submit(PHAR_LAP, undefined, { text: 123 }, { stageIndex: 0, final: true })).toBe(true);
      expect(
        'error' in
          cluesModule.submit(PHAR_LAP, undefined, { text: 'a'.repeat(201) }, { stageIndex: 0, final: false }),
      ).toBe(true);
    });
  });

  describe('mark (5-3-2-1 scoring and answer matching)', () => {
    it.each([
      { stage: 0, expectedPoints: 5 },
      { stage: 1, expectedPoints: 3 },
      { stage: 2, expectedPoints: 2 },
      { stage: 3, expectedPoints: 1 },
    ])('scores $expectedPoints for a correct lock at stage $stage', ({ stage, expectedPoints }) => {
      const locked = cluesModule.submit(
        PHAR_LAP,
        undefined,
        { text: 'Phar Lap' },
        { stageIndex: stage, final: true },
      );
      expect('answer' in locked).toBe(true);
      if (!('answer' in locked)) return;

      const marking = cluesModule.mark(PHAR_LAP, locked.answer);
      expect(marking.points).toBe(expectedPoints);
      expect(marking.max).toBe(5);
      expect(marking.verdict).toBe('correct');
      expect(marking.detail).toContain(`Clue ${stage + 1}`);
    });

    it.each([0, 1, 2, 3])('scores 0 for a wrong lock at stage %i', (stage) => {
      const locked = cluesModule.submit(
        PHAR_LAP,
        undefined,
        { text: 'Makybe Diva' },
        { stageIndex: stage, final: true },
      );
      expect('answer' in locked).toBe(true);
      if (!('answer' in locked)) return;

      const marking = cluesModule.mark(PHAR_LAP, locked.answer);
      expect(marking.points).toBe(0);
      expect(marking.max).toBe(5);
      expect(marking.verdict).toBe('wrong');
      expect(marking.detail).toContain(`Clue ${stage + 1}`);
    });

    it('scores 0 with verdict none when no answer or empty answer', () => {
      expect(cluesModule.mark(PHAR_LAP, undefined)).toEqual({
        points: 0,
        max: 5,
        verdict: 'none',
        detail: 'No answer',
      });
      expect(cluesModule.mark(PHAR_LAP, { text: '   ', locked: false })).toEqual({
        points: 0,
        max: 5,
        verdict: 'none',
        detail: 'No answer',
      });
    });

    it('uses shared normalization and fuzzy answer matching', () => {
      // Leading article + punctuation + case
      const articleAns: CluesAnswer = { text: 'The Platypus!', locked: true, lockedStage: 0 };
      expect(cluesModule.mark(PLATYPUS, articleAns)).toMatchObject({
        points: 5,
        max: 5,
        verdict: 'correct',
      });

      // Alternate accepted answer with hyphen / spacing difference
      const altAns: CluesAnswer = { text: 'duck billed platypus', locked: true, lockedStage: 1 };
      expect(cluesModule.mark(PLATYPUS, altAns)).toMatchObject({
        points: 3,
        max: 5,
        verdict: 'correct',
      });

      // Fuzzy match (edit distance 1 on 8-char "platypus")
      const typoAns: CluesAnswer = { text: 'platipus', locked: true, lockedStage: 2 };
      const fuzzyMark = cluesModule.mark(PLATYPUS, typoAns);
      expect(fuzzyMark).toMatchObject({
        points: 2,
        max: 5,
        verdict: 'correct',
      });
      expect(fuzzyMark.detail).toContain('close match');

      // Too far away (edit distance > 1 on 8-char word)
      const farAns: CluesAnswer = { text: 'platoons', locked: true, lockedStage: 0 };
      expect(cluesModule.mark(PLATYPUS, farAns)).toMatchObject({
        points: 0,
        max: 5,
        verdict: 'wrong',
      });
    });

    it('enforces exact matching for numeric answers', () => {
      const numericQ: CluesQuestion = {
        ...PHAR_LAP,
        id: 'q-clues-year',
        answer: '1930',
        accepted: ['1930'],
      };
      expect(cluesModule.mark(numericQ, { text: '1930', locked: true, lockedStage: 0 }).points).toBe(5);
      expect(cluesModule.mark(numericQ, { text: '1931', locked: true, lockedStage: 0 }).points).toBe(0);
    });
  });

  describe('finalise (draft at final expiry = stage 4)', () => {
    it('finalises an unlocked draft at final expiry as stage 4 (1 point if correct)', () => {
      const draftRes = cluesModule.submit(
        PHAR_LAP,
        undefined,
        { text: '  Phar Lap ' },
        { stageIndex: 1, final: false },
      );
      expect('answer' in draftRes).toBe(true);
      if (!('answer' in draftRes)) return;

      const frozenDraft = Object.freeze({ ...draftRes.answer });
      const finalised = cluesModule.finalise(PHAR_LAP, frozenDraft, { stageIndex: 3 });

      expect(finalised).toEqual({
        text: 'Phar Lap',
        locked: true,
        lockedStage: 3,
      });
      expect(cluesModule.isLocked(finalised)).toBe(true);

      const marking = cluesModule.mark(PHAR_LAP, finalised);
      expect(marking.points).toBe(1);
      expect(marking.max).toBe(5);
      expect(marking.verdict).toBe('correct');
      expect(marking.detail).toContain('Clue 4');
    });

    it('finalises an unlocked wrong draft at stage 4 with 0 points', () => {
      const draft: CluesAnswer = { text: 'Black Caviar', locked: false };
      const finalised = cluesModule.finalise(PHAR_LAP, draft, { stageIndex: 3 });
      expect(finalised).toEqual({
        text: 'Black Caviar',
        locked: true,
        lockedStage: 3,
      });
      expect(cluesModule.mark(PHAR_LAP, finalised)).toMatchObject({
        points: 0,
        verdict: 'wrong',
      });
    });

    it('does not grant early-stage bonus points to an unlocked draft even if finalised early', () => {
      const draft: CluesAnswer = { text: 'Phar Lap', locked: false };
      const finalised = cluesModule.finalise(PHAR_LAP, draft, { stageIndex: 0 });
      expect(finalised?.lockedStage).toBe(3);
      expect(cluesModule.mark(PHAR_LAP, finalised).points).toBe(1);
    });

    it('preserves earlier lockedStage for teams that already locked in', () => {
      const lockedEarly: CluesAnswer = Object.freeze({
        text: 'Phar Lap',
        locked: true,
        lockedStage: 0,
      });
      const finalised = cluesModule.finalise(PHAR_LAP, lockedEarly, { stageIndex: 3 });
      expect(finalised).toEqual({
        text: 'Phar Lap',
        locked: true,
        lockedStage: 0,
      });
      expect(cluesModule.mark(PHAR_LAP, finalised).points).toBe(5);
    });

    it('returns undefined for missing or blank drafts', () => {
      expect(cluesModule.finalise(PHAR_LAP, undefined, { stageIndex: 3 })).toBeUndefined();
      expect(
        cluesModule.finalise(PHAR_LAP, { text: '   ', locked: false }, { stageIndex: 3 }),
      ).toBeUndefined();
    });
  });

  describe('toReveal', () => {
    it('returns full answer, accepted list, clues, values, and optional explanation', () => {
      const rev = cluesModule.toReveal(PHAR_LAP);
      expect(rev).toEqual({
        answer: 'Phar Lap',
        accepted: ['Phar Lap', 'Pharlap'],
        clues: PHAR_LAP.clues,
        values: [5, 3, 2, 1],
        explanation: PHAR_LAP.explanation,
      });

      const revNoExp = cluesModule.toReveal(PLATYPUS);
      expect('explanation' in revNoExp).toBe(false);
    });
  });
});
