/**
 * Progressive Clues ("Slow Reveal") format rules module (T08).
 *
 * Four staggered clues are revealed hardest-first (default 5-3-2-1 points).
 * Each team gets a single lock-in shot; locking earlier pays more, wrong is 0,
 * and an unlocked draft still on screen at final expiry counts as stage 4 (last stage).
 */

import { matchAnswerDetail } from '../../util/answer-match';
import type { FormatModule } from '../contract';
import type {
  CluesAnswer,
  CluesPublic,
  CluesQuestion,
  CluesReveal,
} from './types';

const MAX_ANSWER_LENGTH = 200;

function clampStage(stageIndex: number, clueCount: number): number {
  if (clueCount <= 0) return 0;
  const normalized = Number.isFinite(stageIndex) ? Math.floor(stageIndex) : 0;
  return Math.max(0, Math.min(normalized, clueCount - 1));
}

function parseTextPayload(payload: unknown): { text: string } | { error: string } {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { error: 'Invalid answer payload' };
  }
  if (!('text' in payload) || typeof (payload as { text: unknown }).text !== 'string') {
    return { error: 'Answer text must be a string' };
  }
  const text = (payload as { text: string }).text;
  if (text.length > MAX_ANSWER_LENGTH) {
    return { error: `Answer must be ${MAX_ANSWER_LENGTH} characters or fewer` };
  }
  return { text };
}

export const cluesModule: FormatModule<
  CluesQuestion,
  CluesAnswer,
  CluesPublic,
  CluesReveal
> = {
  kind: 'clues',

  stages(q) {
    return q.clues.map(() => q.stageSeconds);
  },

  maxPoints(q) {
    return q.values.length > 0 ? Math.max(...q.values) : 0;
  },

  toPublic(q, stageIndex) {
    if (q.clues.length === 0) {
      return {
        id: q.id,
        kind: 'clues',
        category: q.category,
        clues: [],
        values: [...q.values],
        stageIndex: 0,
        currentValue: 0,
        totalClues: 0,
      };
    }

    const clamped = clampStage(stageIndex, q.clues.length);
    return {
      id: q.id,
      kind: 'clues',
      category: q.category,
      clues: q.clues.slice(0, clamped + 1),
      values: [...q.values],
      stageIndex: clamped,
      currentValue: q.values[clamped] ?? 0,
      totalClues: q.clues.length,
    };
  },

  submit(q, prev, payload, ctx) {
    if (prev?.locked) {
      return { error: 'Answer already locked (one attempt only)' };
    }

    const parsed = parseTextPayload(payload);
    if ('error' in parsed) {
      return parsed;
    }

    if (ctx.final) {
      const trimmed = parsed.text.trim();
      if (trimmed === '') {
        return { error: 'Enter an answer before locking in' };
      }
      const lockedStage = clampStage(ctx.stageIndex, q.clues.length);
      return {
        answer: {
          text: trimmed,
          locked: true,
          lockedStage,
        },
      };
    }

    return {
      answer: {
        text: parsed.text,
        locked: false,
      },
    };
  },

  finalise(q, prev, _ctx) {
    if (!prev) return undefined;
    if (prev.locked) {
      return { ...prev };
    }
    const trimmed = prev.text.trim();
    if (trimmed === '') return undefined;

    const finalStage = Math.max(0, q.clues.length - 1);
    return {
      text: trimmed,
      locked: true,
      lockedStage: finalStage,
    };
  },

  mark(q, answer) {
    const max = this.maxPoints(q);
    if (!answer || answer.text.trim() === '') {
      return { points: 0, max, verdict: 'none', detail: 'No answer' };
    }

    const lastStage = Math.max(0, q.clues.length - 1);
    const stage = clampStage(answer.lockedStage ?? lastStage, q.clues.length);
    const stageValue = q.values[stage] ?? 0;
    const clueLabel = `Clue ${stage + 1}`;

    const candidates = [q.answer, ...q.accepted];
    const match = matchAnswerDetail(answer.text, candidates);

    if (match.matched) {
      return {
        points: stageValue,
        max,
        verdict: 'correct',
        detail: match.exact ? clueLabel : `${clueLabel} (close match)`,
      };
    }

    return {
      points: 0,
      max,
      verdict: 'wrong',
      detail: `${clueLabel} — wrong`,
    };
  },

  isLocked(answer) {
    return Boolean(answer?.locked);
  },

  toReveal(q) {
    return {
      answer: q.answer,
      accepted: [...q.accepted],
      clues: [...q.clues],
      values: [...q.values],
      ...(q.explanation !== undefined ? { explanation: q.explanation } : {}),
    };
  },
};
