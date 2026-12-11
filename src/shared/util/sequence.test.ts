import { describe, expect, it } from 'vitest';
import {
  createRng,
  hashSeed,
  itemsOutOfPlace,
  longestIncreasingSubsequence,
  longestIncreasingSubsequenceLength,
  seededShuffle,
  seededShuffleNotInOrder,
} from './sequence';

describe('hashSeed and createRng', () => {
  it('is deterministic and produces values in [0, 1)', () => {
    expect(hashSeed('wall-1')).toBe(hashSeed('wall-1'));
    expect(hashSeed('wall-1')).not.toBe(hashSeed('wall-2'));

    const rngA = createRng('q-1');
    const rngB = createRng('q-1');
    for (let i = 0; i < 20; i++) {
      const a = rngA();
      const b = rngB();
      expect(a).toBe(b);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });
});

describe('seededShuffle', () => {
  const tiles = Array.from({ length: 16 }, (_, i) => `tile-${i}`);

  it('returns the exact same order for the same seed', () => {
    const first = seededShuffle(tiles, 'q-wall-1');
    const second = seededShuffle(tiles, 'q-wall-1');
    expect(first).toEqual(second);
  });

  it('returns a permutation of the input without mutating it', () => {
    const original = tiles.slice();
    const shuffled = seededShuffle(tiles, 'q-wall-1');

    expect(tiles).toEqual(original);
    expect(shuffled).toHaveLength(tiles.length);
    expect([...shuffled].sort()).toEqual([...tiles].sort());
  });

  it('produces different orders for different seeds', () => {
    const a = seededShuffle(tiles, 'q-wall-1');
    const b = seededShuffle(tiles, 'q-wall-2');
    expect(a).not.toEqual(b);
  });

  it('supports numeric seeds and handles small arrays', () => {
    expect(seededShuffle([], 'seed')).toEqual([]);
    expect(seededShuffle(['only'], 'seed')).toEqual(['only']);
    expect(seededShuffle([1, 2, 3, 4, 5], 42)).toEqual(
      seededShuffle([1, 2, 3, 4, 5], 42),
    );
  });
});

describe('seededShuffleNotInOrder', () => {
  it('never returns the original order for arrays with distinct items', () => {
    const items = [1901, 1932, 1956, 1966, 1973];
    for (let i = 0; i < 100; i++) {
      const shuffled = seededShuffleNotInOrder(items, `chrono-${i}`);
      expect(shuffled).not.toEqual(items);
      expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
    }
  });

  it('always swaps a 2-element distinct array', () => {
    for (let i = 0; i < 25; i++) {
      expect(seededShuffleNotInOrder(['a', 'b'], `pair-${i}`)).toEqual(['b', 'a']);
    }
  });

  it('is deterministic for the same seed and handles trivial arrays', () => {
    const items = [1, 2, 3, 4, 5];
    expect(seededShuffleNotInOrder(items, 'q-chrono-1')).toEqual(
      seededShuffleNotInOrder(items, 'q-chrono-1'),
    );
    expect(seededShuffleNotInOrder([], 's')).toEqual([]);
    expect(seededShuffleNotInOrder([1], 's')).toEqual([1]);
    expect(seededShuffleNotInOrder([7, 7, 7], 's')).toEqual([7, 7, 7]);
  });
});

describe('longestIncreasingSubsequence and itemsOutOfPlace', () => {
  it('scores Timeline scenarios (0, 1, 2, 3, 4 out of place)', () => {
    // Perfect order -> LIS 5, 0 out of place
    expect(longestIncreasingSubsequenceLength([1901, 1932, 1956, 1966, 1973])).toBe(5);
    expect(itemsOutOfPlace([1901, 1932, 1956, 1966, 1973])).toBe(0);

    // One early slip shifting everything -> LIS 4, 1 out of place
    expect(longestIncreasingSubsequenceLength([1932, 1956, 1966, 1973, 1901])).toBe(4);
    expect(itemsOutOfPlace([1932, 1956, 1966, 1973, 1901])).toBe(1);

    // Single adjacent swap -> LIS 4, 1 out of place
    expect(itemsOutOfPlace([1901, 1956, 1932, 1966, 1973])).toBe(1);

    // Two items out of place -> LIS 3, 2 out of place
    expect(itemsOutOfPlace([1956, 1901, 1932, 1973, 1966])).toBe(2);

    // Completely reversed -> LIS 1, 4 out of place
    expect(longestIncreasingSubsequenceLength([1973, 1966, 1956, 1932, 1901])).toBe(1);
    expect(itemsOutOfPlace([1973, 1966, 1956, 1932, 1901])).toBe(4);
  });

  it('requires strictly increasing values and handles edge cases', () => {
    expect(longestIncreasingSubsequenceLength([])).toBe(0);
    expect(itemsOutOfPlace([])).toBe(0);
    expect(longestIncreasingSubsequenceLength([42])).toBe(1);
    expect(itemsOutOfPlace([42])).toBe(0);
    expect(longestIncreasingSubsequenceLength([1, 2, 2, 3])).toBe(3);
  });

  it('reconstructs a valid strictly increasing subsequence of optimal length', () => {
    const seq = [1956, 1901, 1932, 1973, 1966];
    const lis = longestIncreasingSubsequence(seq);
    expect(lis).toHaveLength(3);
    for (let i = 1; i < lis.length; i++) {
      expect(lis[i]).toBeGreaterThan(lis[i - 1]);
    }
    // Verify subsequence order against input
    let pos = -1;
    for (const value of lis) {
      const nextPos = seq.indexOf(value, pos + 1);
      expect(nextPos).toBeGreaterThan(pos);
      pos = nextPos;
    }
    expect(longestIncreasingSubsequence([])).toEqual([]);
  });
});
