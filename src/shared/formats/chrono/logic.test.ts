import { describe, expect, it } from 'vitest';
import {
  chronoModule,
  getCorrectOrder,
  getInSequenceIds,
  isValidOrderPermutation,
} from './logic';
import type { ChronoAnswer, ChronoQuestion } from './types';

const SAMPLE_QUESTION: ChronoQuestion = {
  id: 'q-chrono-aus-moments',
  kind: 'chrono',
  prompt: 'Order these Australian moments, earliest first.',
  items: [
    { id: 'federation', label: 'Federation of Australia', sortValue: 1901, displayDate: '1901' },
    { id: 'harbour-bridge', label: 'Sydney Harbour Bridge opens', sortValue: 1932, displayDate: '1932' },
    { id: 'melb-olympics', label: 'Melbourne hosts the Olympics', sortValue: 1956, displayDate: '1956' },
    { id: 'decimal-currency', label: 'Decimal currency arrives', sortValue: 1966, displayDate: '1966' },
    { id: 'opera-house', label: 'Sydney Opera House opens', sortValue: 1973, displayDate: '1973' },
  ],
  timeSeconds: 60,
  scoring: { exact: 5, oneOut: 3, twoOut: 1 },
  hostNote: '1901 -> 1932 -> 1956 -> 1966 -> 1973.',
};

const CORRECT_IDS = [
  'federation',
  'harbour-bridge',
  'melb-olympics',
  'decimal-currency',
  'opera-house',
];

describe('chronoModule basics', () => {
  it('exposes single stage duration and maxPoints from question config', () => {
    expect(chronoModule.kind).toBe('chrono');
    expect(chronoModule.stages(SAMPLE_QUESTION)).toEqual([60]);
    expect(chronoModule.maxPoints(SAMPLE_QUESTION)).toBe(5);
  });

  it('tracks locked status accurately', () => {
    expect(chronoModule.isLocked(undefined)).toBe(false);
    expect(chronoModule.isLocked({ order: CORRECT_IDS, locked: false })).toBe(false);
    expect(chronoModule.isLocked({ order: CORRECT_IDS, locked: true })).toBe(true);
  });
});

describe('chronoModule.toPublic (no-leak and starting shuffle)', () => {
  it('returns labels and ids only with no sortValue or displayDate', () => {
    const pub = chronoModule.toPublic(SAMPLE_QUESTION, 0);
    expect(pub.id).toBe(SAMPLE_QUESTION.id);
    expect(pub.kind).toBe('chrono');
    expect(pub.prompt).toBe(SAMPLE_QUESTION.prompt);
    expect(pub.maxPoints).toBe(5);
    expect(pub.items).toHaveLength(5);

    for (const item of pub.items) {
      expect(Object.keys(item).sort()).toEqual(['id', 'label']);
      expect('sortValue' in item).toBe(false);
      expect('displayDate' in item).toBe(false);
    }

    const serialised = JSON.stringify(pub);
    for (const item of SAMPLE_QUESTION.items) {
      expect(serialised).not.toContain(String(item.sortValue));
      expect(serialised).not.toContain(item.displayDate);
    }
  });

  it('is deterministic and never returns the correct chronological order across many seeds', () => {
    const first = chronoModule.toPublic(SAMPLE_QUESTION, 0);
    const second = chronoModule.toPublic(SAMPLE_QUESTION, 0);
    expect(first).toEqual(second);

    for (let i = 0; i < 100; i++) {
      // Shuffle the source items arbitrarily as well to ensure authoring order does not matter
      const unsortedItems = [...SAMPLE_QUESTION.items].reverse();
      const q: ChronoQuestion = {
        ...SAMPLE_QUESTION,
        id: `chrono-seed-test-${i}`,
        items: unsortedItems,
      };
      const pub = chronoModule.toPublic(q, 0);
      const ids = pub.items.map((item) => item.id);
      expect(ids).not.toEqual(CORRECT_IDS);
      expect(isValidOrderPermutation(q, ids)).toBe(true);
    }
  });
});

describe('chronoModule.submit and finalise', () => {
  it('accepts valid permutation drafts and final locks without mutating prev', () => {
    const draftOrder = [
      'harbour-bridge',
      'federation',
      'melb-olympics',
      'decimal-currency',
      'opera-house',
    ];
    const draftRes = chronoModule.submit(
      SAMPLE_QUESTION,
      undefined,
      { order: draftOrder },
      { stageIndex: 0, final: false },
    );
    expect('answer' in draftRes).toBe(true);
    if (!('answer' in draftRes)) return;
    expect(draftRes.answer).toEqual({ order: draftOrder, locked: false });

    const frozenPrev = Object.freeze({
      order: Object.freeze([...draftOrder]) as unknown as string[],
      locked: false,
    }) as ChronoAnswer;

    const lockRes = chronoModule.submit(
      SAMPLE_QUESTION,
      frozenPrev,
      { order: CORRECT_IDS },
      { stageIndex: 0, final: true },
    );
    expect('answer' in lockRes).toBe(true);
    if (!('answer' in lockRes)) return;
    expect(lockRes.answer).toEqual({ order: CORRECT_IDS, locked: true });
    expect(frozenPrev.locked).toBe(false);
  });

  it('refuses edits once locked', () => {
    const locked: ChronoAnswer = { order: CORRECT_IDS, locked: true };
    const res = chronoModule.submit(
      SAMPLE_QUESTION,
      locked,
      { order: [...CORRECT_IDS].reverse() },
      { stageIndex: 0, final: false },
    );
    expect('error' in res).toBe(true);
  });

  it('refuses non-permutation orders and malformed payloads', () => {
    const invalidPayloads: unknown[] = [
      null,
      undefined,
      'federation',
      {},
      { order: 'not-an-array' },
      { order: [] },
      // Missing one item
      { order: CORRECT_IDS.slice(0, 4) },
      // Extra item
      { order: [...CORRECT_IDS, 'federation'] },
      // Duplicate item replacing another
      {
        order: [
          'federation',
          'federation',
          'melb-olympics',
          'decimal-currency',
          'opera-house',
        ],
      },
      // Unknown item id
      {
        order: [
          'federation',
          'harbour-bridge',
          'melb-olympics',
          'decimal-currency',
          'unknown-id',
        ],
      },
      // Non-string element
      {
        order: ['federation', 'harbour-bridge', 'melb-olympics', 'decimal-currency', 1973],
      },
    ];

    for (const payload of invalidPayloads) {
      const draftRes = chronoModule.submit(
        SAMPLE_QUESTION,
        undefined,
        payload,
        { stageIndex: 0, final: false },
      );
      expect('error' in draftRes).toBe(true);

      const lockRes = chronoModule.submit(
        SAMPLE_QUESTION,
        undefined,
        payload,
        { stageIndex: 0, final: true },
      );
      expect('error' in lockRes).toBe(true);
    }
  });

  it('finalises an existing draft into a locked answer without mutating prev', () => {
    expect(chronoModule.finalise(SAMPLE_QUESTION, undefined, { stageIndex: 0 })).toBeUndefined();

    const draft: ChronoAnswer = { order: [...CORRECT_IDS], locked: false };
    const finalised = chronoModule.finalise(SAMPLE_QUESTION, draft, { stageIndex: 0 });
    expect(finalised).toEqual({ order: CORRECT_IDS, locked: true });
    expect(draft.locked).toBe(false);
  });
});

describe('chronoModule.mark (LIS 5/3/1/0 scoring)', () => {
  it('awards 5 points (correct) for perfect chronological order', () => {
    const marking = chronoModule.mark(SAMPLE_QUESTION, {
      order: CORRECT_IDS,
      locked: true,
    });
    expect(marking).toMatchObject({
      points: 5,
      max: 5,
      verdict: 'correct',
    });
  });

  it('awards 3 points (partial) when 1 item is out of place (shifted or swapped)', () => {
    // Earliest item moved to the end (LIS = 4, 1 out of place)
    const shifted = chronoModule.mark(SAMPLE_QUESTION, {
      order: [
        'harbour-bridge',
        'melb-olympics',
        'decimal-currency',
        'opera-house',
        'federation',
      ],
      locked: true,
    });
    expect(shifted).toMatchObject({
      points: 3,
      max: 5,
      verdict: 'partial',
    });

    // Single adjacent swap (LIS = 4, 1 out of place)
    const swapped = chronoModule.mark(SAMPLE_QUESTION, {
      order: [
        'federation',
        'melb-olympics',
        'harbour-bridge',
        'decimal-currency',
        'opera-house',
      ],
      locked: true,
    });
    expect(swapped).toMatchObject({
      points: 3,
      max: 5,
      verdict: 'partial',
    });
  });

  it('awards 1 point (partial) when 2 items are out of place', () => {
    // [1956, 1901, 1932, 1973, 1966] -> LIS = 3 (1901, 1932, 1966 or 1973) -> 2 out
    const twoOut = chronoModule.mark(SAMPLE_QUESTION, {
      order: [
        'melb-olympics',
        'federation',
        'harbour-bridge',
        'opera-house',
        'decimal-currency',
      ],
      locked: true,
    });
    expect(twoOut).toMatchObject({
      points: 1,
      max: 5,
      verdict: 'partial',
    });

    // [1956, 1966, 1973, 1901, 1932] -> LIS = 3 -> 2 out
    const blockShifted = chronoModule.mark(SAMPLE_QUESTION, {
      order: [
        'melb-olympics',
        'decimal-currency',
        'opera-house',
        'federation',
        'harbour-bridge',
      ],
      locked: true,
    });
    expect(blockShifted).toMatchObject({
      points: 1,
      max: 5,
      verdict: 'partial',
    });
  });

  it('awards 0 points (wrong) when reversed or 3+ items are out of place', () => {
    const reversed = chronoModule.mark(SAMPLE_QUESTION, {
      order: [...CORRECT_IDS].reverse(),
      locked: true,
    });
    expect(reversed).toMatchObject({
      points: 0,
      max: 5,
      verdict: 'wrong',
    });

    // [1973, 1966, 1956, 1901, 1932] -> LIS = 2 (1901, 1932) -> 3 out -> 0 pts
    const threeOut = chronoModule.mark(SAMPLE_QUESTION, {
      order: [
        'opera-house',
        'decimal-currency',
        'melb-olympics',
        'federation',
        'harbour-bridge',
      ],
      locked: true,
    });
    expect(threeOut).toMatchObject({
      points: 0,
      max: 5,
      verdict: 'wrong',
    });
  });

  it('scores missing answer as 0 with verdict none', () => {
    expect(chronoModule.mark(SAMPLE_QUESTION, undefined)).toMatchObject({
      points: 0,
      max: 5,
      verdict: 'none',
    });
    expect(
      chronoModule.mark(SAMPLE_QUESTION, { order: [], locked: true }),
    ).toMatchObject({
      points: 0,
      max: 5,
      verdict: 'none',
    });
  });

  it('respects custom scoring config and handles unsorted question items', () => {
    const customQ: ChronoQuestion = {
      ...SAMPLE_QUESTION,
      items: [...SAMPLE_QUESTION.items].reverse(),
      scoring: { exact: 10, oneOut: 6, twoOut: 2 },
    };
    expect(getCorrectOrder(customQ).map((i) => i.id)).toEqual(CORRECT_IDS);
    expect(chronoModule.mark(customQ, { order: CORRECT_IDS, locked: true }).points).toBe(10);
    expect(
      chronoModule.mark(customQ, {
        order: [
          'harbour-bridge',
          'melb-olympics',
          'decimal-currency',
          'opera-house',
          'federation',
        ],
        locked: true,
      }).points,
    ).toBe(6);
  });
});

describe('chronoModule.toReveal', () => {
  it('returns items sorted earliest first with dates and sortValues without mutating input', () => {
    const unsorted: ChronoQuestion = {
      ...SAMPLE_QUESTION,
      items: [
        SAMPLE_QUESTION.items[3],
        SAMPLE_QUESTION.items[0],
        SAMPLE_QUESTION.items[4],
        SAMPLE_QUESTION.items[2],
        SAMPLE_QUESTION.items[1],
      ],
    };
    const originalIds = unsorted.items.map((i) => i.id);
    const reveal = chronoModule.toReveal(unsorted);

    expect(unsorted.items.map((i) => i.id)).toEqual(originalIds);
    expect(reveal.correctOrder.map((i) => i.id)).toEqual(CORRECT_IDS);
    expect(reveal.correctOrder.map((i) => i.displayDate)).toEqual([
      '1901',
      '1932',
      '1956',
      '1966',
      '1973',
    ]);
  });
});

describe('getInSequenceIds', () => {
  it('identifies the longest increasing chronological subsequence item ids', () => {
    const sortById = new Map(SAMPLE_QUESTION.items.map((i) => [i.id, i.sortValue]));
    // 1901 moved to the end -> LIS is [1932, 1956, 1966, 1973]
    const shifted = [
      'harbour-bridge',
      'melb-olympics',
      'decimal-currency',
      'opera-house',
      'federation',
    ];
    const inSeq = getInSequenceIds(shifted, sortById);
    expect(inSeq.size).toBe(4);
    expect(inSeq.has('federation')).toBe(false);
    expect(inSeq.has('harbour-bridge')).toBe(true);
    expect(inSeq.has('opera-house')).toBe(true);

    // Unknown id returns empty set
    expect(getInSequenceIds(['nope'], sortById).size).toBe(0);
  });
});
