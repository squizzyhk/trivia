/**
 * Chronology ("Timeline") format rules module.
 *
 * - Starting order is a deterministic seeded shuffle guaranteed never to match
 *   the chronological solution.
 * - Submissions must be an exact permutation of the question's item ids.
 * - Scoring uses `itemsOutOfPlace` (length minus longest increasing subsequence):
 *   0 out -> exact (5), 1 out -> oneOut (3), 2 out -> twoOut (1), 3+ out -> 0.
 */

import {
  itemsOutOfPlace,
  longestIncreasingSubsequence,
  seededShuffle,
} from '../../util/sequence';
import type { FormatModule } from '../contract';
import type {
  ChronoAnswer,
  ChronoItem,
  ChronoPublic,
  ChronoQuestion,
  ChronoReveal,
} from './types';

/** Return a sorted copy of the question's items, earliest first. */
export function getCorrectOrder(q: ChronoQuestion): ChronoItem[] {
  return [...q.items].sort((a, b) => a.sortValue - b.sortValue);
}

/** Check whether `order` is an exact permutation of every item id in `q.items`. */
export function isValidOrderPermutation(
  q: ChronoQuestion,
  order: readonly unknown[],
): order is string[] {
  if (order.length !== q.items.length) return false;
  const validIds = new Set(q.items.map((item) => item.id));
  const seen = new Set<string>();
  for (const id of order) {
    if (typeof id !== 'string') return false;
    if (!validIds.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === q.items.length;
}

/**
 * Return the set of item ids in `order` belonging to one longest strictly
 * increasing chronological subsequence, for reveal & host UI feedback.
 */
export function getInSequenceIds(
  order: readonly string[],
  sortById: ReadonlyMap<string, number>,
): Set<string> {
  const values: number[] = [];
  for (const id of order) {
    const val = sortById.get(id);
    if (val === undefined) return new Set();
    values.push(val);
  }
  const lisValues = longestIncreasingSubsequence(values);
  const inSeq = new Set<string>();
  let k = 0;
  for (let i = 0; i < order.length && k < lisValues.length; i++) {
    if (values[i] === lisValues[k]) {
      inSeq.add(order[i]);
      k++;
    }
  }
  return inSeq;
}

export const chronoModule: FormatModule<
  ChronoQuestion,
  ChronoAnswer,
  ChronoPublic,
  ChronoReveal
> = {
  kind: 'chrono',

  stages(q) {
    return [q.timeSeconds];
  },

  maxPoints(q) {
    return q.scoring.exact;
  },

  toPublic(q) {
    // A public seed applied to the answer order makes the solution recoverable.
    // Use a neutral input and private dates; only reject a solved initial board.
    const neutral = [...q.items].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const seed = JSON.stringify([q.id, neutral.map(item => item.sortValue)]);
    const shuffled = seededShuffle(neutral, seed);
    if (shuffled.length > 1 && shuffled.every((item, i) => i === 0 || item.sortValue > shuffled[i - 1].sortValue)) {
      [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    }
    return {
      id: q.id,
      kind: 'chrono',
      prompt: q.prompt,
      items: shuffled.map((item) => ({ id: item.id, label: item.label })),
      maxPoints: q.scoring.exact,
    };
  },

  submit(q, prev, payload, ctx) {
    if (prev?.locked) {
      return { error: 'Order is already locked' };
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('order' in payload) ||
      !Array.isArray((payload as { order: unknown }).order)
    ) {
      return { error: 'Invalid order payload' };
    }

    const rawOrder = (payload as { order: unknown[] }).order;
    if (!isValidOrderPermutation(q, rawOrder)) {
      return { error: 'Order must contain each item exactly once' };
    }

    return {
      answer: {
        order: [...rawOrder],
        locked: ctx.final,
      },
    };
  },

  finalise(q, prev) {
    if (!prev) return undefined;
    if (!isValidOrderPermutation(q, prev.order)) return undefined;
    return {
      order: [...prev.order],
      locked: true,
    };
  },

  mark(q, answer) {
    const max = q.scoring.exact;
    if (!answer || answer.order.length === 0) {
      return { points: 0, max, verdict: 'none', detail: 'No order submitted' };
    }
    if (!isValidOrderPermutation(q, answer.order)) {
      return { points: 0, max, verdict: 'wrong', detail: 'Invalid order' };
    }

    const sortById = new Map(q.items.map((item) => [item.id, item.sortValue]));
    const sortValues = answer.order.map((id) => sortById.get(id)!);
    const out = itemsOutOfPlace(sortValues);

    if (out === 0) {
      return {
        points: q.scoring.exact,
        max,
        verdict: 'correct',
        detail: 'All in order',
      };
    }
    if (out === 1) {
      const points = q.scoring.oneOut;
      return {
        points,
        max,
        verdict: points > 0 ? 'partial' : 'wrong',
        detail: '1 item out of place',
      };
    }
    if (out === 2) {
      const points = q.scoring.twoOut;
      return {
        points,
        max,
        verdict: points > 0 ? 'partial' : 'wrong',
        detail: '2 items out of place',
      };
    }
    return {
      points: 0,
      max,
      verdict: 'wrong',
      detail: `${out} items out of place`,
    };
  },

  isLocked(answer) {
    return Boolean(answer?.locked);
  },

  toReveal(q) {
    const sorted = getCorrectOrder(q);
    return {
      correctOrder: sorted.map((item) => ({
        id: item.id,
        label: item.label,
        sortValue: item.sortValue,
        displayDate: item.displayDate,
      })),
    };
  },
};
