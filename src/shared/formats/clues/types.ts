/**
 * Progressive Clues ("Slow Reveal") format types — 5-3-2-1 staggered clues.
 * Initial contract created by T01; logic and tests owned by T08.
 */

export interface CluesQuestion {
  id: string;
  kind: 'clues';
  /** Category header shown from the start (e.g. "Who am I?", "What am I?"). */
  category: string;
  /** Ordered clues from hardest to easiest (demo default: 4 clues). */
  clues: string[];
  /** Point value for locking on each clue index (demo default: [5, 3, 2, 1]). */
  values: number[];
  /** Length of each clue stage in seconds (demo default: 20). */
  stageSeconds: number;
  /** Canonical display answer shown at reveal and to the host. */
  answer: string;
  /** All accepted answer strings. */
  accepted: string[];
  /** Optional host note. */
  hostNote?: string;
  /** Optional reveal explanation. */
  explanation?: string;
}

export interface CluesAnswer {
  /** Team's current draft or locked answer text. */
  text: string;
  /** True once the team has used their single lock-in shot (or finalised at expiry). */
  locked: boolean;
  /** 0-based stage index at which the team locked in (drives the 5-3-2-1 payout). */
  lockedStage?: number;
}

export interface CluesPayload {
  text: string;
}

/** Public view during stage `stageIndex`. Contains clues `0..stageIndex` only. */
export interface CluesPublic {
  id: string;
  kind: 'clues';
  category: string;
  /** Visible clues up to and including the current stage. */
  clues: string[];
  /** Full value ladder (e.g. [5, 3, 2, 1]). */
  values: number[];
  /** 0-based index of the current clue stage. */
  stageIndex: number;
  /** Point value available if a team locks in during the current stage. */
  currentValue: number;
  /** Total number of clues in this question. */
  totalClues: number;
}

/** Reveal data shown at `question_revealed`. */
export interface CluesReveal {
  answer: string;
  accepted: string[];
  clues: string[];
  values: number[];
  explanation?: string;
}
