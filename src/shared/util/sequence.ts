/**
 * Hash a string or number seed into an unsigned 32-bit integer using FNV-1a
 * followed by a Murmur3 fmix32 avalanche finalizer.
 */
export function hashSeed(seed: string | number): number {
  const str = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Murmur3 fmix32 avalanche so adjacent seeds diverge cleanly.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Create a deterministic pseudo-random number generator (Mulberry32) yielding
 * floats in [0, 1).
 */
export function createRng(seed: string | number): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

/**
 * Deterministically shuffle a copy of `items` using Fisher-Yates driven by
 * `seed`. Never mutates the input array.
 */
export function seededShuffle<T>(
  items: readonly T[],
  seed: string | number,
): T[] {
  const result = items.slice();
  if (result.length <= 1) return result;

  const rng = createRng(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

function sameSequence<T>(
  a: readonly T[],
  b: readonly T[],
  equals: (x: T, y: T) => boolean,
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!equals(a[i], b[i])) return false;
  }
  return true;
}

/**
 * Deterministic shuffle guaranteed not to equal the input order whenever
 * `items` contains at least two distinct elements (used by Timeline so the
 * initial order is never already the answer).
 */
export function seededShuffleNotInOrder<T>(
  items: readonly T[],
  seed: string | number,
  equals: (a: T, b: T) => boolean = Object.is,
): T[] {
  if (items.length <= 1) return items.slice();

  // Check if all elements are identical (impossible to produce a different order).
  let hasDistinct = false;
  for (let i = 1; i < items.length; i++) {
    if (!equals(items[0], items[i])) {
      hasDistinct = true;
      break;
    }
  }
  if (!hasDistinct) return items.slice();

  const maxAttempts = 16;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptSeed = attempt === 0 ? seed : `${String(seed)}:${attempt}`;
    const candidate = seededShuffle(items, attemptSeed);
    if (!sameSequence(candidate, items, equals)) {
      return candidate;
    }
  }

  // Deterministic fallback: swap the first pair of distinct elements.
  const fallback = items.slice();
  for (let i = 1; i < fallback.length; i++) {
    if (!equals(fallback[0], fallback[i])) {
      const tmp = fallback[0];
      fallback[0] = fallback[i];
      fallback[i] = tmp;
      break;
    }
  }
  return fallback;
}

/**
 * Return the length of the longest strictly increasing subsequence of `values`
 * in O(n log n) time.
 */
export function longestIncreasingSubsequenceLength(
  values: readonly number[],
): number {
  const tails: number[] = [];
  for (const x of values) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tails[mid] < x) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    tails[lo] = x;
  }
  return tails.length;
}

/**
 * Return one longest strictly increasing subsequence of `values` in O(n log n)
 * time.
 */
export function longestIncreasingSubsequence(
  values: readonly number[],
): number[] {
  const n = values.length;
  if (n === 0) return [];

  const tailIndices: number[] = [];
  const prevIndices = new Array<number>(n).fill(-1);

  for (let i = 0; i < n; i++) {
    const x = values[i];
    let lo = 0;
    let hi = tailIndices.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (values[tailIndices[mid]] < x) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (lo > 0) {
      prevIndices[i] = tailIndices[lo - 1];
    }
    tailIndices[lo] = i;
  }

  const lis: number[] = new Array<number>(tailIndices.length);
  let idx = tailIndices[tailIndices.length - 1];
  for (let k = tailIndices.length - 1; k >= 0; k--) {
    lis[k] = values[idx];
    idx = prevIndices[idx];
  }
  return lis;
}

/**
 * Count how many items are out of place relative to a strictly increasing
 * order: `values.length - LIS(values)`. Used for Timeline scoring.
 */
export function itemsOutOfPlace(values: readonly number[]): number {
  return values.length - longestIncreasingSubsequenceLength(values);
}
