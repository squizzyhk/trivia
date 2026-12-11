/**
 * Connecting Wall ("The Wall") format rules module.
 *
 * Pure, deterministic rules for 16 tiles sorted into 4 hidden groups of 4:
 * - Deterministic shuffle seeded by `question.id` via `seededShuffle`; opaque ids (`t0`..`t15`)
 *   are assigned post-shuffle so neither order nor ids leak group membership.
 * - Valid guess = 4 distinct unfound tiles. Correct group locks; finding the 3rd group
 *   auto-completes the 4th and clears the wall.
 * - Wrong guess (including repeated identical wrong guesses) costs 1 life; at 0 lives the wall
 *   freezes and refuses further guesses.
 * - Scoring: `foundGroups * pointsPerGroup + (cleared ? clearBonus : 0)`.
 */

import { seededShuffle } from '../../util/sequence';
import type { FormatModule } from '../contract';
import type {
  WallAnswer,
  WallFeedback,
  WallPublic,
  WallPublicTile,
  WallQuestion,
  WallReveal,
  WallSolvedGroup,
} from './types';

interface InternalWallTile {
  id: string;
  text: string;
  groupIndex: number;
  tileIndexInGroup: number;
}

function buildShuffledWall(q: WallQuestion): InternalWallTile[] {
  const flat: Array<{ text: string; groupIndex: number; tileIndexInGroup: number }> = [];
  for (let groupIndex = 0; groupIndex < q.groups.length; groupIndex++) {
    const group = q.groups[groupIndex];
    for (let tileIndexInGroup = 0; tileIndexInGroup < group.tiles.length; tileIndexInGroup++) {
      flat.push({
        text: group.tiles[tileIndexInGroup],
        groupIndex,
        tileIndexInGroup,
      });
    }
  }

  // Shuffle public labels, never a sequence already partitioned by the solution.
  flat.sort((a, b) => a.text < b.text ? -1 : a.text > b.text ? 1 : 0);
  const shuffled = seededShuffle(flat, q.id);
  return shuffled.map((entry, idx) => ({
    id: `t${idx}`,
    text: entry.text,
    groupIndex: entry.groupIndex,
    tileIndexInGroup: entry.tileIndexInGroup,
  }));
}

function getGroupSize(q: WallQuestion): number {
  return q.groups[0]?.tiles.length ?? 4;
}

function extractTileIds(payload: unknown): { tileIds: string[] } | { error: string } {
  if (typeof payload !== 'object' || payload === null || !('tileIds' in payload)) {
    return { error: 'Invalid guess payload: expected { tileIds: string[] }' };
  }
  const raw = (payload as { tileIds: unknown }).tileIds;
  if (!Array.isArray(raw)) {
    return { error: 'Invalid guess payload: tileIds must be an array' };
  }
  const tileIds: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      return { error: 'Invalid guess payload: every tile id must be a string' };
    }
    tileIds.push(item);
  }
  return { tileIds };
}

function cloneFoundGroups(groups: readonly WallSolvedGroup[]): WallSolvedGroup[] {
  return groups.map((g) => ({
    groupIndex: g.groupIndex,
    tileIds: g.tileIds.slice(),
    ...(g.autoCompleted !== undefined ? { autoCompleted: g.autoCompleted } : {}),
  }));
}

function cloneWrongGuesses(guesses: readonly (readonly string[])[]): string[][] {
  return guesses.map((g) => g.slice());
}

export const wallModule: FormatModule<
  WallQuestion,
  WallAnswer,
  WallPublic,
  WallReveal
> = {
  kind: 'wall',

  stages(q) {
    return [q.timeSeconds];
  },

  maxPoints(q) {
    return q.groups.length * q.pointsPerGroup + q.clearBonus;
  },

  toPublic(q) {
    const wall = buildShuffledWall(q);
    return {
      id: q.id,
      kind: 'wall',
      ...(q.prompt !== undefined ? { prompt: q.prompt } : {}),
      tiles: wall.map(({ id, text }): WallPublicTile => ({ id, text })),
      maxLives: q.lives,
      groupCount: q.groups.length,
      groupSize: getGroupSize(q),
      pointsPerGroup: q.pointsPerGroup,
      clearBonus: q.clearBonus,
    };
  },

  submit(q, prev, payload) {
    const groupCount = q.groups.length;
    const groupSize = getGroupSize(q);

    const current: WallAnswer = prev ?? {
      foundGroups: [],
      livesLeft: q.lives,
      wrongGuesses: [],
      locked: false,
    };

    if (current.livesLeft <= 0) {
      return { error: 'No lives remaining — the wall is frozen' };
    }
    if (current.foundGroups.length >= groupCount) {
      return { error: 'Wall is already cleared' };
    }
    if (current.locked) {
      return { error: 'Wall is already locked' };
    }

    const parsed = extractTileIds(payload);
    if ('error' in parsed) {
      return parsed;
    }

    const { tileIds } = parsed;
    if (tileIds.length !== groupSize) {
      return { error: `Select exactly ${groupSize} tiles to submit a group` };
    }
    if (new Set(tileIds).size !== groupSize) {
      return { error: `Guess must contain ${groupSize} distinct tiles` };
    }

    const wall = buildShuffledWall(q);
    const tileById = new Map(wall.map((t) => [t.id, t]));
    const foundTileIds = new Set<string>();
    const foundGroupIndices = new Set<number>();

    for (const fg of current.foundGroups) {
      foundGroupIndices.add(fg.groupIndex);
      for (const id of fg.tileIds) {
        foundTileIds.add(id);
      }
    }

    const matchedTiles: InternalWallTile[] = [];
    for (const id of tileIds) {
      const tile = tileById.get(id);
      if (!tile) {
        return { error: `Unknown tile id: ${id}` };
      }
      if (foundTileIds.has(id) || foundGroupIndices.has(tile.groupIndex)) {
        return { error: 'Guess includes a tile from an already-found group' };
      }
      matchedTiles.push(tile);
    }

    const targetGroupIndex = matchedTiles[0].groupIndex;
    const isGroupMatch = matchedTiles.every((t) => t.groupIndex === targetGroupIndex);

    if (isGroupMatch) {
      const solvedGroup: WallSolvedGroup = {
        groupIndex: targetGroupIndex,
        tileIds: tileIds.slice(),
      };
      const nextFoundGroups = [...cloneFoundGroups(current.foundGroups), solvedGroup];

      let autoCompleted: WallSolvedGroup | undefined;
      if (nextFoundGroups.length === groupCount - 1) {
        const solvedIndices = new Set(nextFoundGroups.map((g) => g.groupIndex));
        for (let idx = 0; idx < groupCount; idx++) {
          if (!solvedIndices.has(idx)) {
            const remainingTileIds = wall
              .filter((t) => t.groupIndex === idx)
              .map((t) => t.id);
            autoCompleted = {
              groupIndex: idx,
              tileIds: remainingTileIds,
              autoCompleted: true,
            };
            nextFoundGroups.push(autoCompleted);
            break;
          }
        }
      }

      const solved = nextFoundGroups.length === groupCount;
      const feedback: WallFeedback = {
        outcome: 'found',
        tileIds: tileIds.slice(),
        groupIndex: targetGroupIndex,
        ...(autoCompleted ? { autoCompleted } : {}),
        livesLeft: current.livesLeft,
        solved,
      };

      return {
        answer: {
          foundGroups: nextFoundGroups,
          livesLeft: current.livesLeft,
          wrongGuesses: cloneWrongGuesses(current.wrongGuesses),
          locked: solved,
        },
        feedback,
      };
    }

    const nextLives = Math.max(0, current.livesLeft - 1);
    const frozen = nextLives <= 0;
    const guessCopy = tileIds.slice();
    const feedback: WallFeedback = {
      outcome: 'wrong',
      tileIds: guessCopy.slice(),
      livesLeft: nextLives,
      frozen,
    };

    return {
      answer: {
        foundGroups: cloneFoundGroups(current.foundGroups),
        livesLeft: nextLives,
        wrongGuesses: [...cloneWrongGuesses(current.wrongGuesses), guessCopy],
        locked: frozen,
      },
      feedback,
    };
  },

  finalise(_q, prev) {
    if (!prev) return undefined;
    return {
      foundGroups: cloneFoundGroups(prev.foundGroups),
      livesLeft: prev.livesLeft,
      wrongGuesses: cloneWrongGuesses(prev.wrongGuesses),
      locked: true,
    };
  },

  mark(q, answer) {
    const groupCount = q.groups.length;
    const max = this.maxPoints(q);

    if (
      !answer ||
      (answer.foundGroups.length === 0 && answer.wrongGuesses.length === 0)
    ) {
      return {
        points: 0,
        max,
        verdict: 'none',
        detail: `0/${groupCount} groups`,
      };
    }

    const count = answer.foundGroups.length;
    const cleared = count === groupCount && groupCount > 0;
    const points = count * q.pointsPerGroup + (cleared ? q.clearBonus : 0);
    const detail =
      cleared && q.clearBonus > 0
        ? `${count}/${groupCount} groups (+${q.clearBonus} clear bonus)`
        : `${count}/${groupCount} groups`;

    return {
      points,
      max,
      verdict: cleared ? 'correct' : count > 0 ? 'partial' : 'wrong',
      detail,
    };
  },

  isLocked(answer) {
    return Boolean(answer?.locked);
  },

  publicProgress(q, answer) {
    const count = answer?.foundGroups.length ?? 0;
    const max = q.groups.length;
    return {
      count,
      max,
      label: `${count}/${max} groups`,
    };
  },

  toReveal(q) {
    const wall = buildShuffledWall(q);
    return {
      groups: q.groups.map((g, groupIndex) => {
        const tiles = wall
          .filter((t) => t.groupIndex === groupIndex)
          .sort((a, b) => a.tileIndexInGroup - b.tileIndexInGroup)
          .map(({ id, text }): WallPublicTile => ({ id, text }));
        return {
          groupIndex,
          connection: g.connection,
          tiles,
        };
      }),
    };
  },
};
