/**
 * Structural validator for trivia night content.
 *
 * Enforces ID uniqueness, positive clocks/scores, and every format-specific
 * structural invariant (Wall 4×4 unique tiles, Timeline >= 4 items with unique
 * sortValues, Slow Reveal clue/value parity, Pin Drop valid coordinates and
 * strictly monotonic distance/point bands).
 *
 * Note: Wall partition uniqueness (that only one valid 4×4 grouping exists)
 * is a semantic property that cannot be proven structurally; authors must
 * document a uniqueness argument alongside the content (see docs/content-guide.md).
 */

import type { ChronoQuestion } from '../formats/chrono/types';
import type { ClassicQuestion } from '../formats/classic/types';
import type { CluesQuestion } from '../formats/clues/types';
import type { MapQuestion } from '../formats/map/types';
import type { WallQuestion } from '../formats/wall/types';
import type { Night, Question } from '../types';
import { isValidLatLng } from '../util/geo';

export interface ValidationIssue {
  /** Dot/bracket path pointing to the offending field (e.g. "rounds[2].questions[0].groups"). */
  path: string;
  /** Human-readable explanation of the structural failure. */
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function normalizeTileKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function validateClassic(q: ClassicQuestion, base: string, issues: ValidationIssue[]): void {
  if (!isNonEmptyString(q.prompt)) {
    issues.push({ path: `${base}.prompt`, message: 'Classic prompt must be non-empty' });
  }
  if (!isNonEmptyString(q.answer)) {
    issues.push({ path: `${base}.answer`, message: 'Classic answer must be non-empty' });
  }
  if (!Array.isArray(q.accepted) || q.accepted.length === 0) {
    issues.push({
      path: `${base}.accepted`,
      message: 'Classic question must include at least one accepted answer',
    });
  } else {
    q.accepted.forEach((ans, idx) => {
      if (!isNonEmptyString(ans)) {
        issues.push({
          path: `${base}.accepted[${idx}]`,
          message: 'Accepted answer must be a non-empty string',
        });
      }
    });
  }
  if (!isPositiveFinite(q.points)) {
    issues.push({ path: `${base}.points`, message: 'Classic points must be a positive number' });
  }
  if (!isPositiveFinite(q.timeSeconds)) {
    issues.push({
      path: `${base}.timeSeconds`,
      message: 'Classic timeSeconds must be a positive number',
    });
  }
}

function validateClues(q: CluesQuestion, base: string, issues: ValidationIssue[]): void {
  if (!isNonEmptyString(q.category)) {
    issues.push({ path: `${base}.category`, message: 'Clues category must be non-empty' });
  }
  if (!Array.isArray(q.clues) || q.clues.length === 0) {
    issues.push({ path: `${base}.clues`, message: 'Clues question must have at least one clue' });
  } else {
    q.clues.forEach((clue, idx) => {
      if (!isNonEmptyString(clue)) {
        issues.push({
          path: `${base}.clues[${idx}]`,
          message: 'Clue text must be a non-empty string',
        });
      }
    });
  }

  if (!Array.isArray(q.values) || q.values.length === 0) {
    issues.push({
      path: `${base}.values`,
      message: 'Clues question must define point values for each clue',
    });
  } else {
    if (Array.isArray(q.clues) && q.clues.length !== q.values.length) {
      issues.push({
        path: `${base}.values`,
        message: `Clues count (${q.clues.length}) must equal values count (${q.values.length})`,
      });
    }
    q.values.forEach((val, idx) => {
      if (!isPositiveFinite(val)) {
        issues.push({
          path: `${base}.values[${idx}]`,
          message: 'Clue point value must be a positive number',
        });
      } else if (idx > 0 && isPositiveFinite(q.values[idx - 1]) && val >= q.values[idx - 1]) {
        issues.push({
          path: `${base}.values[${idx}]`,
          message: `Clue values must be strictly descending (${val} is not less than ${q.values[idx - 1]})`,
        });
      }
    });
  }

  if (!isPositiveFinite(q.stageSeconds)) {
    issues.push({
      path: `${base}.stageSeconds`,
      message: 'Clues stageSeconds must be a positive number',
    });
  }
  if (!isNonEmptyString(q.answer)) {
    issues.push({ path: `${base}.answer`, message: 'Clues answer must be non-empty' });
  }
  if (!Array.isArray(q.accepted) || q.accepted.length === 0) {
    issues.push({
      path: `${base}.accepted`,
      message: 'Clues question must include at least one accepted answer',
    });
  } else {
    q.accepted.forEach((ans, idx) => {
      if (!isNonEmptyString(ans)) {
        issues.push({
          path: `${base}.accepted[${idx}]`,
          message: 'Accepted answer must be a non-empty string',
        });
      }
    });
  }
}

function validateWall(q: WallQuestion, base: string, issues: ValidationIssue[]): void {
  if (!Array.isArray(q.groups) || q.groups.length !== 4) {
    issues.push({
      path: `${base}.groups`,
      message: `Wall must have exactly 4 groups (found ${Array.isArray(q.groups) ? q.groups.length : 0})`,
    });
  }

  const seenTiles = new Map<string, string>();
  let totalValidTiles = 0;

  if (Array.isArray(q.groups)) {
    q.groups.forEach((group, gIdx) => {
      const gPath = `${base}.groups[${gIdx}]`;
      if (!isNonEmptyString(group.connection)) {
        issues.push({
          path: `${gPath}.connection`,
          message: 'Wall group connection must be non-empty',
        });
      }
      if (!Array.isArray(group.tiles) || group.tiles.length !== 4) {
        issues.push({
          path: `${gPath}.tiles`,
          message: `Wall group must contain exactly 4 tiles (found ${Array.isArray(group.tiles) ? group.tiles.length : 0})`,
        });
      }
      if (Array.isArray(group.tiles)) {
        group.tiles.forEach((tile, tIdx) => {
          const tPath = `${gPath}.tiles[${tIdx}]`;
          if (!isNonEmptyString(tile)) {
            issues.push({
              path: tPath,
              message: 'Wall tile text must be a non-empty string',
            });
            return;
          }
          totalValidTiles += 1;
          const key = normalizeTileKey(tile);
          const firstAt = seenTiles.get(key);
          if (firstAt !== undefined) {
            issues.push({
              path: tPath,
              message: `Duplicate wall tile "${tile.trim()}" (already used at ${firstAt})`,
            });
          } else {
            seenTiles.set(key, tPath);
          }
        });
      }
    });
  }

  if (Array.isArray(q.groups) && q.groups.length === 4 && seenTiles.size !== 16 && totalValidTiles === 16) {
    issues.push({
      path: `${base}.groups`,
      message: `Wall must contain 16 unique tiles (found ${seenTiles.size})`,
    });
  }

  if (!isPositiveFinite(q.timeSeconds)) {
    issues.push({ path: `${base}.timeSeconds`, message: 'Wall timeSeconds must be positive' });
  }
  if (!Number.isInteger(q.lives) || q.lives <= 0) {
    issues.push({ path: `${base}.lives`, message: 'Wall lives must be a positive integer' });
  }
  if (!isPositiveFinite(q.pointsPerGroup)) {
    issues.push({
      path: `${base}.pointsPerGroup`,
      message: 'Wall pointsPerGroup must be positive',
    });
  }
  if (!isNonNegativeFinite(q.clearBonus)) {
    issues.push({
      path: `${base}.clearBonus`,
      message: 'Wall clearBonus must be a non-negative number',
    });
  }
}

function validateChrono(q: ChronoQuestion, base: string, issues: ValidationIssue[]): void {
  if (!isNonEmptyString(q.prompt)) {
    issues.push({ path: `${base}.prompt`, message: 'Chronology prompt must be non-empty' });
  }
  if (!Array.isArray(q.items) || q.items.length < 4) {
    issues.push({
      path: `${base}.items`,
      message: `Chronology must contain at least 4 items (found ${Array.isArray(q.items) ? q.items.length : 0})`,
    });
  }

  const seenItemIds = new Map<string, string>();
  const seenSortValues = new Map<number, string>();

  if (Array.isArray(q.items)) {
    q.items.forEach((item, idx) => {
      const iPath = `${base}.items[${idx}]`;
      if (!isNonEmptyString(item.id)) {
        issues.push({ path: `${iPath}.id`, message: 'Chronology item id must be non-empty' });
      } else {
        const firstIdPath = seenItemIds.get(item.id);
        if (firstIdPath !== undefined) {
          issues.push({
            path: `${iPath}.id`,
            message: `Duplicate chronology item id "${item.id}" (already used at ${firstIdPath})`,
          });
        } else {
          seenItemIds.set(item.id, `${iPath}.id`);
        }
      }

      if (!isNonEmptyString(item.label)) {
        issues.push({ path: `${iPath}.label`, message: 'Chronology item label must be non-empty' });
      }
      if (!isNonEmptyString(item.displayDate)) {
        issues.push({
          path: `${iPath}.displayDate`,
          message: 'Chronology item displayDate must be non-empty',
        });
      }

      if (typeof item.sortValue !== 'number' || !Number.isFinite(item.sortValue)) {
        issues.push({
          path: `${iPath}.sortValue`,
          message: 'Chronology item sortValue must be a finite number',
        });
      } else {
        const firstSortPath = seenSortValues.get(item.sortValue);
        if (firstSortPath !== undefined) {
          issues.push({
            path: `${iPath}.sortValue`,
            message: `Tied chronology sortValue ${item.sortValue} (already used at ${firstSortPath})`,
          });
        } else {
          seenSortValues.set(item.sortValue, `${iPath}.sortValue`);
        }
      }
    });
  }

  if (!isPositiveFinite(q.timeSeconds)) {
    issues.push({
      path: `${base}.timeSeconds`,
      message: 'Chronology timeSeconds must be positive',
    });
  }

  if (!q.scoring || typeof q.scoring !== 'object') {
    issues.push({ path: `${base}.scoring`, message: 'Chronology scoring must be defined' });
  } else {
    const { exact, oneOut, twoOut } = q.scoring;
    if (!isPositiveFinite(exact)) {
      issues.push({
        path: `${base}.scoring.exact`,
        message: 'Chronology exact score must be positive',
      });
    }
    if (!isNonNegativeFinite(oneOut)) {
      issues.push({
        path: `${base}.scoring.oneOut`,
        message: 'Chronology oneOut score must be non-negative',
      });
    }
    if (!isNonNegativeFinite(twoOut)) {
      issues.push({
        path: `${base}.scoring.twoOut`,
        message: 'Chronology twoOut score must be non-negative',
      });
    }
    if (
      isPositiveFinite(exact) &&
      isNonNegativeFinite(oneOut) &&
      isNonNegativeFinite(twoOut) &&
      !(exact >= oneOut && oneOut >= twoOut)
    ) {
      issues.push({
        path: `${base}.scoring`,
        message: `Chronology scoring must be non-increasing (exact=${exact}, oneOut=${oneOut}, twoOut=${twoOut})`,
      });
    }
  }
}

function validateMap(q: MapQuestion, base: string, issues: ValidationIssue[]): void {
  if (!isNonEmptyString(q.prompt)) {
    issues.push({ path: `${base}.prompt`, message: 'Map prompt must be non-empty' });
  }
  if (!isNonEmptyString(q.targetLabel)) {
    issues.push({ path: `${base}.targetLabel`, message: 'Map targetLabel must be non-empty' });
  }
  if (!q.target || typeof q.target !== 'object' || !isValidLatLng(q.target)) {
    issues.push({
      path: `${base}.target`,
      message: 'Map target must have finite lat in [-90, 90] and lng in [-180, 180]',
    });
  }

  if (q.view !== 'australia' && q.view !== 'world') {
    if (!q.view || typeof q.view !== 'object' || !('bounds' in q.view) || !q.view.bounds) {
      issues.push({
        path: `${base}.view`,
        message: 'Map view must be "australia", "world", or a valid { bounds } object',
      });
    } else {
      const { minLat, maxLat, minLng, maxLng } = q.view.bounds;
      const validCorners =
        isValidLatLng({ lat: minLat, lng: minLng }) && isValidLatLng({ lat: maxLat, lng: maxLng });
      if (!validCorners || minLat >= maxLat || minLng >= maxLng) {
        issues.push({
          path: `${base}.view.bounds`,
          message: 'Map bounds must have valid coordinates with minLat < maxLat and minLng < maxLng',
        });
      }
    }
  }

  if (!Array.isArray(q.bands) || q.bands.length === 0) {
    issues.push({
      path: `${base}.bands`,
      message: 'Map question must define at least one distance band',
    });
  } else {
    q.bands.forEach((band, idx) => {
      const bPath = `${base}.bands[${idx}]`;
      if (!isPositiveFinite(band.maxKm)) {
        issues.push({ path: `${bPath}.maxKm`, message: 'Band maxKm must be a positive number' });
      }
      if (!isPositiveFinite(band.points)) {
        issues.push({ path: `${bPath}.points`, message: 'Band points must be a positive number' });
      }
      if (idx > 0) {
        const prev = q.bands[idx - 1];
        if (isPositiveFinite(prev.maxKm) && isPositiveFinite(band.maxKm) && band.maxKm <= prev.maxKm) {
          issues.push({
            path: `${bPath}.maxKm`,
            message: `Band distances must be strictly ascending (${band.maxKm} <= ${prev.maxKm})`,
          });
        }
        if (isPositiveFinite(prev.points) && isPositiveFinite(band.points) && band.points >= prev.points) {
          issues.push({
            path: `${bPath}.points`,
            message: `Band points must be strictly descending (${band.points} >= ${prev.points})`,
          });
        }
      }
    });
  }

  if (!isPositiveFinite(q.timeSeconds)) {
    issues.push({ path: `${base}.timeSeconds`, message: 'Map timeSeconds must be positive' });
  }
}

function validateQuestion(question: Question, base: string, issues: ValidationIssue[]): void {
  switch (question.kind) {
    case 'classic':
      validateClassic(question, base, issues);
      return;
    case 'clues':
      validateClues(question, base, issues);
      return;
    case 'wall':
      validateWall(question, base, issues);
      return;
    case 'chrono':
      validateChrono(question, base, issues);
      return;
    case 'map':
      validateMap(question, base, issues);
      return;
    default: {
      const unknownKind = (question as { kind?: unknown }).kind;
      issues.push({
        path: `${base}.kind`,
        message: `Unknown question kind "${String(unknownKind)}"`,
      });
    }
  }
}

/**
 * Validate structural integrity of a Night definition:
 * unique round/question IDs, format invariants, valid coordinates, and monotonic bands.
 */
export function validateNight(night: Night): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!isNonEmptyString(night.id)) {
    issues.push({ path: 'id', message: 'Night id must be non-empty' });
  }
  if (!isNonEmptyString(night.title)) {
    issues.push({ path: 'title', message: 'Night title must be non-empty' });
  }
  if (!isNonEmptyString(night.venue)) {
    issues.push({ path: 'venue', message: 'Night venue must be non-empty' });
  }
  if (!Array.isArray(night.rounds) || night.rounds.length === 0) {
    issues.push({ path: 'rounds', message: 'Night must contain at least one round' });
    return { ok: false, issues };
  }

  const seenRoundIds = new Map<string, string>();
  const seenQuestionIds = new Map<string, string>();

  night.rounds.forEach((round, rIdx) => {
    const rPath = `rounds[${rIdx}]`;
    if (!isNonEmptyString(round.id)) {
      issues.push({ path: `${rPath}.id`, message: 'Round id must be non-empty' });
    } else {
      const firstRoundPath = seenRoundIds.get(round.id);
      if (firstRoundPath !== undefined) {
        issues.push({
          path: `${rPath}.id`,
          message: `Duplicate round id "${round.id}" (already used at ${firstRoundPath})`,
        });
      } else {
        seenRoundIds.set(round.id, `${rPath}.id`);
      }
    }

    if (!isNonEmptyString(round.name)) {
      issues.push({ path: `${rPath}.name`, message: 'Round name must be non-empty' });
    }
    if (!isNonEmptyString(round.rule)) {
      issues.push({ path: `${rPath}.rule`, message: 'Round rule must be non-empty' });
    }

    if (!Array.isArray(round.questions) || round.questions.length === 0) {
      issues.push({
        path: `${rPath}.questions`,
        message: 'Round must contain at least one question',
      });
      return;
    }

    round.questions.forEach((question, qIdx) => {
      const qPath = `${rPath}.questions[${qIdx}]`;
      if (!isNonEmptyString(question.id)) {
        issues.push({ path: `${qPath}.id`, message: 'Question id must be non-empty' });
      } else {
        const firstQuestionPath = seenQuestionIds.get(question.id);
        if (firstQuestionPath !== undefined) {
          issues.push({
            path: `${qPath}.id`,
            message: `Duplicate question id "${question.id}" (already used at ${firstQuestionPath})`,
          });
        } else {
          seenQuestionIds.set(question.id, `${qPath}.id`);
        }
      }

      validateQuestion(question, qPath, issues);
    });
  });

  return { ok: issues.length === 0, issues };
}
