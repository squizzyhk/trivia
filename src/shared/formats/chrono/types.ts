/**
 * Chronology ("Timeline") format types — order items earliest to latest.
 * Initial contract created by T01; logic and tests owned by T10.
 */

export interface ChronoItem {
  /** Stable opaque id for the item (e.g. "federation", not a numeric rank). */
  id: string;
  /** Label shown during play without dates. */
  label: string;
  /** Strictly unique numeric sort value (e.g. year). Never sent before reveal. */
  sortValue: number;
  /** Human-readable date/year shown at reveal (e.g. "1901"). Never sent before reveal. */
  displayDate: string;
}

export interface ChronoScoring {
  /** Points when all items are in correct order (demo default: 5). */
  exact: number;
  /** Points when 1 item is out of place by longest increasing subsequence (demo default: 3). */
  oneOut: number;
  /** Points when 2 items are out of place (demo default: 1). */
  twoOut: number;
}

export interface ChronoQuestion {
  id: string;
  kind: 'chrono';
  /** Instruction prompt (e.g. "Order these Australian moments, earliest first"). */
  prompt: string;
  /** Items to order (at least 4; demo default: 5; strictly unique sortValues). */
  items: ChronoItem[];
  /** Clock length in seconds (demo default: 60). */
  timeSeconds: number;
  /** Points awarded by items out of place (demo default: { exact: 5, oneOut: 3, twoOut: 1 }). */
  scoring: ChronoScoring;
  /** Optional host note. */
  hostNote?: string;
}

/** Public item visible during play — label only, no sortValue or displayDate. */
export interface ChronoPublicItem {
  id: string;
  label: string;
}

export interface ChronoAnswer {
  /** Item ids in the team's chosen order, earliest first. */
  order: string[];
  /** True once locked in by the team or finalised on clock expiry. */
  locked: boolean;
}

export interface ChronoPayload {
  order: string[];
}

/** Public view during play. Items are in a seeded starting shuffle that is never the solution. */
export interface ChronoPublic {
  id: string;
  kind: 'chrono';
  prompt: string;
  items: ChronoPublicItem[];
  maxPoints: number;
}

export interface ChronoRevealItem {
  id: string;
  label: string;
  sortValue: number;
  displayDate: string;
}

/** Reveal data shown at `question_revealed`. */
export interface ChronoReveal {
  /** Items sorted ascending by `sortValue`, earliest first. */
  correctOrder: ChronoRevealItem[];
}
