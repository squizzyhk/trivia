/**
 * Connecting Wall ("The Wall") format types — 16 tiles into 4 connected groups.
 * Initial contract created by T01; logic and tests owned by T09.
 */

export interface WallGroup {
  /** The hidden connection linking the four tiles. */
  connection: string;
  /** Exactly 4 unique tile labels belonging to this group. */
  tiles: string[];
}

export interface WallQuestion {
  id: string;
  kind: 'wall';
  /** Optional short instruction shown above the wall. */
  prompt?: string;
  /** Exactly 4 groups of 4 unique tiles (16 tiles total) with one unique valid partition. */
  groups: WallGroup[];
  /** Clock length in seconds (demo default: 180). */
  timeSeconds: number;
  /** Wrong-guess lives before the wall freezes (demo default: 4). */
  lives: number;
  /** Points per group found (demo default: 1). */
  pointsPerGroup: number;
  /** Bonus points awarded when all 4 groups are cleared (demo default: 2; max 6). */
  clearBonus: number;
  /** Optional host note. */
  hostNote?: string;
}

/** Opaque shuffled tile visible during play (`id` is assigned post-shuffle, e.g. "t0".."t15"). */
export interface WallPublicTile {
  id: string;
  text: string;
}

/** A group that a team has already solved (never exposes connection text before reveal). */
export interface WallSolvedGroup {
  /** Index into `question.groups` (0..3). */
  groupIndex: number;
  /** The four public tile ids forming this solved group. */
  tileIds: string[];
  /** True when auto-completed after solving the third group. */
  autoCompleted?: boolean;
}

export interface WallAnswer {
  /** Groups solved by this team, in the order they were found. */
  foundGroups: WallSolvedGroup[];
  /** Remaining wrong-guess lives. At 0, further guesses are refused. */
  livesLeft: number;
  /** History of rejected 4-tile guesses (public tile id arrays). */
  wrongGuesses: string[][];
  /** True when the wall is cleared, out of lives, or finalised at clock expiry. */
  locked: boolean;
}

export interface WallPayload {
  /** Four distinct unfound public tile ids guessed as a group. */
  tileIds: string[];
}

/** Immediate feedback returned in the `team:answer` ack after a wall guess. */
export type WallFeedback =
  | {
      outcome: 'found';
      tileIds: string[];
      groupIndex: number;
      autoCompleted?: WallSolvedGroup;
      livesLeft: number;
      solved: boolean;
    }
  | {
      outcome: 'wrong';
      tileIds: string[];
      livesLeft: number;
      frozen: boolean;
    };

/** Public view during play. Contains 16 shuffled tiles with opaque ids and no group membership. */
export interface WallPublic {
  id: string;
  kind: 'wall';
  prompt?: string;
  tiles: WallPublicTile[];
  maxLives: number;
  groupCount: number;
  groupSize: number;
  pointsPerGroup: number;
  clearBonus: number;
}

export interface WallRevealGroup {
  groupIndex: number;
  connection: string;
  tiles: WallPublicTile[];
}

/** Reveal data shown at `question_revealed`. */
export interface WallReveal {
  groups: WallRevealGroup[];
}
