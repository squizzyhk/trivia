export interface AnswerMatchResult {
  /** Whether the submitted answer matched any accepted answer. */
  readonly matched: boolean;
  /** Whether the match was exact after normalization (edit distance 0). */
  readonly exact: boolean;
  /** The accepted answer string that matched, if any. */
  readonly matchedAccepted?: string;
  /** Edit distance to the matched accepted answer (0 for exact). */
  readonly distance?: number;
  /** Normalized form of the submitted answer (also useful for host grouping). */
  readonly normalized: string;
}

/**
 * Normalize a free-text answer for comparison and host marking review:
 * - strip accents (Unicode NFD + remove combining marks)
 * - lowercase
 * - treat hyphens, dashes, and slashes as word separators
 * - strip remaining punctuation
 * - collapse whitespace and trim
 * - drop a leading English article ("the", "a", "an") when followed by more text
 */
export function normalizeAnswer(input: string): string {
  const raw = input.trim().replace(/^(?:the|an?)\s+/i, '').replace(/^["'“‘(]+|["'”’)!?]+$/g, '').trim().replace(/\u2212/g, '-');
  if (/^[+\-.\d][\d\p{P}\p{S}\s]*$/u.test(raw) && /\d/.test(raw)) {
    // Signs, decimal points and fractions are meaningful, not spelling punctuation.
    return /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)
      ? raw.replaceAll(',', '') : raw;
  }
  return input
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[-–—/]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an)\s+/, '');
}

/**
 * Compute Levenshtein edit distance between two strings (insertions,
 * deletions, and substitutions each cost 1).
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const s = Array.from(a);
  const t = Array.from(b);
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  // Keep the inner row sized to the shorter string for O(min(m, n)) memory.
  const short = m <= n ? s : t;
  const long = m <= n ? t : s;
  const cols = short.length;

  let prev = new Array<number>(cols + 1);
  let curr = new Array<number>(cols + 1);
  for (let j = 0; j <= cols; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= long.length; i++) {
    curr[0] = i;
    const longCh = long[i - 1];
    for (let j = 1; j <= cols; j++) {
      const cost = longCh === short[j - 1] ? 0 : 1;
      const deletion = prev[j] + 1;
      const insertion = curr[j - 1] + 1;
      const substitution = prev[j - 1] + cost;
      curr[j] = Math.min(deletion, insertion, substitution);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[cols];
}

/** Whether a normalized string consists solely of ASCII digits. */
export function isPurelyNumeric(normalized: string): boolean {
  return /^\d+$/.test(normalized);
}

/**
 * Maximum allowed Levenshtein edit distance for a normalized accepted answer:
 * - numeric answers: 0 (exact match required)
 * - length <= 4: 0
 * - length 5..9: 1
 * - length >= 10: 2
 */
export function maxEditDistance(normalizedAccepted: string): number {
  if (isPurelyNumeric(normalizedAccepted)) return 0;
  const len = Array.from(normalizedAccepted).length;
  if (len < 5) return 0;
  if (len <= 9) return 1;
  return 2;
}

function digitGroupsEqual(a: string, b: string): boolean {
  const aDigits = a.match(/\d+/g);
  const bDigits = b.match(/\d+/g);
  if (!aDigits && !bDigits) return true;
  if (!aDigits || !bDigits || aDigits.length !== bDigits.length) return false;
  for (let i = 0; i < aDigits.length; i++) {
    if (aDigits[i] !== bDigits[i]) return false;
  }
  return true;
}

const NUMBER_WORDS = /^(?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|and|minus|point)(?: |$))+$/;

/**
 * Match a submitted answer against one or more accepted answers, returning
 * detailed match metadata (exact vs fuzzy, matched candidate, edit distance).
 */
export function matchAnswerDetail(
  submitted: string,
  accepted: readonly string[],
): AnswerMatchResult {
  const normalized = normalizeAnswer(submitted);
  if (!normalized) {
    return { matched: false, exact: false, normalized };
  }

  const submittedNumeric = isPurelyNumeric(normalized);
  let bestFuzzy: AnswerMatchResult | undefined;

  for (const candidate of accepted) {
    const normAccepted = normalizeAnswer(candidate);
    if (!normAccepted) continue;

    if (normalized === normAccepted) {
      return {
        matched: true,
        exact: true,
        matchedAccepted: candidate,
        distance: 0,
        normalized,
      };
    }

    // Numeric answers must match exactly; embedded numbers must also match.
    if (submittedNumeric || isPurelyNumeric(normAccepted) ||
        (/^[^a-z]*\d[^a-z]*$/i.test(normAccepted) && /\d/.test(normalized)) ||
        (NUMBER_WORDS.test(normalized) && NUMBER_WORDS.test(normAccepted))) {
      continue;
    }
    if (!digitGroupsEqual(normalized, normAccepted)) {
      continue;
    }

    const threshold = maxEditDistance(normAccepted);
    if (threshold === 0) continue;

    const lenDiff = Math.abs(
      Array.from(normalized).length - Array.from(normAccepted).length,
    );
    if (lenDiff > threshold) continue;

    const distance = editDistance(normalized, normAccepted);
    if (distance <= threshold) {
      if (bestFuzzy === undefined || distance < (bestFuzzy.distance ?? Infinity)) {
        bestFuzzy = {
          matched: true,
          exact: false,
          matchedAccepted: candidate,
          distance,
          normalized,
        };
      }
    }
  }

  return bestFuzzy ?? { matched: false, exact: false, normalized };
}

/**
 * Return true if the submitted answer matches any accepted answer according to
 * the configured normalization, edit-distance threshold, and numeric exactness rules.
 */
export function matchAnswer(
  submitted: string,
  accepted: readonly string[],
): boolean {
  return matchAnswerDetail(submitted, accepted).matched;
}
