/**
 * Classic ("Quick Squiz") format rules and host submission grouping.
 * Pure, deterministic module — no I/O, no timers, no unseeded randomness.
 */

import type { HostTeamInfo } from '../../types';
import {
  type AnswerMatchResult,
  matchAnswerDetail,
  normalizeAnswer,
} from '../../util/answer-match';
import type { FormatModule, Marking } from '../contract';
import type {
  ClassicAnswer,
  ClassicPayload,
  ClassicPublic,
  ClassicQuestion,
  ClassicReveal,
} from './types';

/** Maximum character length accepted for a short-answer submission. */
export const MAX_CLASSIC_ANSWER_LENGTH = 200;

function parseClassicPayload(payload: unknown): { ok: true; value: ClassicPayload } | { ok: false; error: string } {
  if (typeof payload !== 'object' || payload === null || !('text' in payload)) {
    return { ok: false, error: 'Invalid answer payload: expected { text: string }' };
  }
  const raw = (payload as { text: unknown }).text;
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid answer payload: text must be a string' };
  }
  if (raw.length > MAX_CLASSIC_ANSWER_LENGTH) {
    return {
      ok: false,
      error: `Answer is too long (maximum ${MAX_CLASSIC_ANSWER_LENGTH} characters)`,
    };
  }
  return { ok: true, value: { text: raw } };
}

/** Collect all candidate answers for a Classic question (canonical + accepted alternates). */
export function getClassicCandidates(q: ClassicQuestion): string[] {
  return [q.answer, ...q.accepted];
}

export const classicModule: FormatModule<
  ClassicQuestion,
  ClassicAnswer,
  ClassicPublic,
  ClassicReveal
> = {
  kind: 'classic',

  stages(q) {
    return [q.timeSeconds];
  },

  maxPoints(q) {
    return q.points;
  },

  toPublic(q) {
    return {
      id: q.id,
      kind: 'classic',
      prompt: q.prompt,
      points: q.points,
      ...(q.category !== undefined ? { category: q.category } : {}),
    };
  },

  submit(_q, prev, payload, ctx) {
    if (prev?.locked) {
      return { error: 'Answer is already locked' };
    }
    const parsed = parseClassicPayload(payload);
    if (!parsed.ok) {
      return { error: parsed.error };
    }
    return {
      answer: {
        text: parsed.value.text,
        locked: ctx.final,
      },
    };
  },

  finalise(_q, prev) {
    if (!prev) return undefined;
    return {
      text: prev.text,
      locked: true,
    };
  },

  mark(q, answer): Marking {
    if (!answer || answer.text.trim() === '') {
      return {
        points: 0,
        max: q.points,
        verdict: 'none',
        detail: 'No answer',
      };
    }

    const result = matchAnswerDetail(answer.text, getClassicCandidates(q));
    if (result.matched) {
      const detail = result.exact
        ? 'Exact match'
        : `Fuzzy match (distance ${result.distance ?? 1})`;
      return {
        points: q.points,
        max: q.points,
        verdict: 'correct',
        detail,
      };
    }

    return {
      points: 0,
      max: q.points,
      verdict: 'wrong',
      detail: 'No match',
    };
  },

  isLocked(answer) {
    return Boolean(answer?.locked);
  },

  toReveal(q) {
    return {
      answer: q.answer,
      accepted: [...q.accepted],
      ...(q.explanation !== undefined ? { explanation: q.explanation } : {}),
    };
  },
};

// ---------------------------------------------------------------------------
// Host marking review grouping helper (pure, shared between logic tests & Host UI)
// ---------------------------------------------------------------------------

export interface ClassicGroupEntry {
  team: HostTeamInfo;
  answer: ClassicAnswer | undefined;
  marking: Marking | undefined;
}

export type ClassicGroupStatus = 'accepted' | 'rejected' | 'mixed' | 'pending';

export interface ClassicSubmissionGroup {
  /** Stable key for React lists (normalized text, raw fallback, or '__empty__'). */
  key: string;
  /** Normalized answer string used to group submissions ('' for blank or punctuation-only). */
  normalized: string;
  /** Representative raw text shown as the group heading. */
  displayText: string;
  /** Distinct raw trimmed spellings present in this group. */
  rawVariants: string[];
  /** True for the "No answer" bucket. */
  isEmpty: boolean;
  /** All team IDs in this group (in room team order). */
  teamIds: string[];
  /** Per-team detail rows in this group. */
  entries: ClassicGroupEntry[];
  /** Automatic match evaluation against the question's accepted answers. */
  autoMatch: AnswerMatchResult;
  /** Aggregate marking status across teams in this group. */
  status: ClassicGroupStatus;
  /** True if any team in this group has a host-overridden marking. */
  anyOverridden: boolean;
}

const EMPTY_GROUP_KEY = '__empty__';

/**
 * Group all teams' Classic submissions by normalized answer text for host marking review.
 * Non-empty groups are ordered by team count descending, then normalized text ascending;
 * the "No answer" bucket (if any) always appears last.
 */
export function groupClassicSubmissions(
  teams: readonly HostTeamInfo[],
  answers: Readonly<Record<string, ClassicAnswer | undefined>>,
  markings: Readonly<Record<string, Marking | undefined>>,
  question: ClassicQuestion,
): ClassicSubmissionGroup[] {
  const candidates = getClassicCandidates(question);
  const buckets = new Map<
    string,
    {
      key: string;
      normalized: string;
      isEmpty: boolean;
      entries: ClassicGroupEntry[];
      rawCounts: Map<string, number>;
    }
  >();

  for (const team of teams) {
    const answer = answers[team.id];
    const marking = markings[team.id];
    const trimmed = answer?.text.trim() ?? '';
    const isEmpty = trimmed === '';
    const normalized = isEmpty ? '' : normalizeAnswer(trimmed);
    const key = isEmpty
      ? EMPTY_GROUP_KEY
      : normalized !== ''
        ? `norm:${normalized}`
        : `raw:${trimmed}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        normalized,
        isEmpty,
        entries: [],
        rawCounts: new Map(),
      };
      buckets.set(key, bucket);
    }

    bucket.entries.push({ team, answer, marking });
    if (!isEmpty) {
      bucket.rawCounts.set(trimmed, (bucket.rawCounts.get(trimmed) ?? 0) + 1);
    }
  }

  const groups: ClassicSubmissionGroup[] = [];
  for (const bucket of buckets.values()) {
    // Pick the most frequent raw spelling as the representative display text.
    let displayText = 'No answer';
    const rawVariants: string[] = [];
    if (!bucket.isEmpty) {
      const sortedVariants = Array.from(bucket.rawCounts.entries()).sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0].localeCompare(b[0]);
      });
      displayText = sortedVariants[0]?.[0] ?? '';
      for (const [variant] of sortedVariants) {
        rawVariants.push(variant);
      }
    }

    const autoMatch: AnswerMatchResult = bucket.isEmpty
      ? { matched: false, exact: false, normalized: '' }
      : matchAnswerDetail(displayText, candidates);

    const markedEntries = bucket.entries.filter(
      (e): e is ClassicGroupEntry & { marking: Marking } => e.marking !== undefined,
    );

    let status: ClassicGroupStatus = 'pending';
    if (markedEntries.length > 0) {
      const allAccepted =
        markedEntries.length === bucket.entries.length &&
        markedEntries.every((e) => e.marking.points >= question.points && question.points > 0);
      const allRejected =
        markedEntries.length === bucket.entries.length &&
        markedEntries.every((e) => e.marking.points === 0);
      if (allAccepted) {
        status = 'accepted';
      } else if (allRejected) {
        status = 'rejected';
      } else {
        status = 'mixed';
      }
    }

    const anyOverridden = bucket.entries.some((e) => Boolean(e.marking?.overridden));

    groups.push({
      key: bucket.key,
      normalized: bucket.normalized,
      displayText,
      rawVariants,
      isEmpty: bucket.isEmpty,
      teamIds: bucket.entries.map((e) => e.team.id),
      entries: bucket.entries,
      autoMatch,
      status,
      anyOverridden,
    });
  }

  groups.sort((a, b) => {
    if (a.isEmpty !== b.isEmpty) return a.isEmpty ? 1 : -1;
    if (b.teamIds.length !== a.teamIds.length) return b.teamIds.length - a.teamIds.length;
    return a.normalized.localeCompare(b.normalized) || a.displayText.localeCompare(b.displayText);
  });

  return groups;
}
