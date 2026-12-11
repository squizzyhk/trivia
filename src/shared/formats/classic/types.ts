/**
 * Classic ("Quick Squiz") format types — timed short-answer trivia.
 * Initial contract created by T01; logic and tests owned by T07.
 */

export interface ClassicQuestion {
  id: string;
  kind: 'classic';
  /** Question text shown on the venue display (and phones only if showPromptOnPhones is true). */
  prompt: string;
  /** Canonical display answer shown at reveal and in the host console. */
  answer: string;
  /** All accepted answer strings (matched using normalised / fuzzy rules; numeric answers exact). */
  accepted: string[];
  /** Points awarded for a correct answer (demo default: 2). */
  points: number;
  /** Clock length in seconds (demo default: 30). */
  timeSeconds: number;
  /** Optional category tag. */
  category?: string;
  /** Optional extra note for the host to read out or use during marking review. */
  hostNote?: string;
  /** Optional explanation shown on the venue display at reveal. */
  explanation?: string;
}

export interface ClassicAnswer {
  /** Raw text typed by the team. */
  text: string;
  /** True once locked in by the team or finalised on clock expiry. */
  locked: boolean;
}

export interface ClassicPayload {
  text: string;
}

/** Public view of a Classic question during play. Contains no answer data. */
export interface ClassicPublic {
  id: string;
  kind: 'classic';
  prompt: string;
  points: number;
  category?: string;
}

/** Reveal data shown once the question reaches `question_revealed`. */
export interface ClassicReveal {
  answer: string;
  accepted: string[];
  explanation?: string;
}
