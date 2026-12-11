/**
 * Frozen plug-in contract for trivia formats.
 * Every format vertical slice implements `FormatModule` in
 * `src/shared/formats/<kind>/logic.ts` and is registered in `src/shared/formats/index.ts`.
 */

import type {
  ChronoAnswer,
  ChronoPublic,
  ChronoQuestion,
  ChronoReveal,
} from './chrono/types';
import type {
  ClassicAnswer,
  ClassicPublic,
  ClassicQuestion,
  ClassicReveal,
} from './classic/types';
import type {
  CluesAnswer,
  CluesPublic,
  CluesQuestion,
  CluesReveal,
} from './clues/types';
import type {
  MapAnswer,
  MapPublic,
  MapQuestion,
  MapReveal,
} from './map/types';
import type {
  WallAnswer,
  WallPublic,
  WallQuestion,
  WallReveal,
} from './wall/types';

/** Discriminator union for the five built-in trivia formats. */
export type FormatKind = 'classic' | 'clues' | 'wall' | 'chrono' | 'map';

/** Ordered list of all registered format kinds. */
export const FORMAT_KINDS = ['classic', 'clues', 'wall', 'chrono', 'map'] as const satisfies readonly FormatKind[];

/** High-level marking outcome used for badges, colours, and summaries. */
export type Verdict = 'correct' | 'partial' | 'wrong' | 'none';

/** Auto-computed or host-overridden marking for one team on one question. */
export interface Marking {
  /** Points awarded to the team. */
  points: number;
  /** Maximum points possible for this question. */
  max: number;
  /** Categorised outcome for UI styling. */
  verdict: Verdict;
  /** Optional short human-readable detail (e.g. "240 km away", "Clue 2", "3/4 groups"). */
  detail?: string;
  /** True when the host manually overrode the automatic marking. */
  overridden?: boolean;
}

/**
 * Safe, non-leaking progress summary shown on the venue display during play
 * (e.g. number of Wall groups solved without revealing which groups or tiles).
 */
export interface PublicProgress {
  count: number;
  max: number;
  label?: string;
}

/** Context passed to `FormatModule.submit`. */
export interface SubmitContext {
  /** 0-based active stage index within the question. */
  stageIndex: number;
  /** True when the team explicitly locked in / submitted a guess; false for live draft sync. */
  final: boolean;
}

/** Context passed to `FormatModule.finalise` when a question's final stage ends. */
export interface FinaliseContext {
  /** 0-based index of the final stage that just expired or was ended by the host. */
  stageIndex: number;
}

/** Outcome returned by `FormatModule.submit`. */
export type SubmitResult<A, F = unknown> =
  | { answer: A; feedback?: F }
  | { error: string };

/**
 * Pure, deterministic rules module for a single trivia format.
 * Must perform no I/O, no timers, and no unseeded randomness.
 */
export interface FormatModule<
  Q extends { kind: FormatKind },
  A,
  Pub,
  Rev,
> {
  /** Format kind discriminator matching `Q['kind']`. */
  readonly kind: Q['kind'];

  /**
   * Stage lengths in seconds; one entry per stage.
   * Progressive clues return one entry per clue; all other formats return a single-element array.
   */
  stages(q: Q): number[];

  /**
   * Maximum achievable points for this question (used by host marking overrides and UI).
   */
  maxPoints(q: Q): number;

  /**
   * Build the public representation visible to displays and teams during `stageIndex`.
   * HARD RULE: Must never contain answers, group memberships, chronology sort values, or map targets.
   */
  toPublic(q: Q, stageIndex: number): Pub;

  /**
   * Apply a draft (`final: false`) or final submission / guess (`final: true`).
   * May be called repeatedly during a question (e.g. draft typing or individual Wall guesses).
   * Must not mutate `prev`.
   */
  submit(
    q: Q,
    prev: A | undefined,
    payload: unknown,
    ctx: SubmitContext,
  ): SubmitResult<A>;

  /**
   * Treat the team's latest draft as final when the question clock expires or the host locks.
   * Must not mutate `prev`.
   */
  finalise(
    q: Q,
    prev: A | undefined,
    ctx: FinaliseContext,
  ): A | undefined;

  /**
   * Compute automatic marking when the question locks.
   */
  mark(q: Q, answer: A | undefined): Marking;

  /**
   * Whether this team is finished answering (drives the "locked in" indicator strip).
   */
  isLocked(answer: A | undefined): boolean;

  /**
   * Optional safe aggregate progress shown on the venue display during play
   * (e.g. Wall groups-found count without leaking which groups).
   */
  publicProgress?(q: Q, answer: A | undefined): PublicProgress | undefined;

  /**
   * Everything revealed once the phase reaches `question_revealed`.
   */
  toReveal(q: Q): Rev;
}

/** Mapped lookup of authoritative Question types by format kind. */
export interface QuestionByKind {
  classic: ClassicQuestion;
  clues: CluesQuestion;
  wall: WallQuestion;
  chrono: ChronoQuestion;
  map: MapQuestion;
}

/** Mapped lookup of stored Answer types by format kind. */
export interface AnswerByKind {
  classic: ClassicAnswer;
  clues: CluesAnswer;
  wall: WallAnswer;
  chrono: ChronoAnswer;
  map: MapAnswer;
}

/** Mapped lookup of leak-free Public question views by format kind. */
export interface PublicQuestionByKind {
  classic: ClassicPublic;
  clues: CluesPublic;
  wall: WallPublic;
  chrono: ChronoPublic;
  map: MapPublic;
}

/** Mapped lookup of Reveal payloads by format kind. */
export interface RevealByKind {
  classic: ClassicReveal;
  clues: CluesReveal;
  wall: WallReveal;
  chrono: ChronoReveal;
  map: MapReveal;
}

/** Union of all question types. */
export type Question = QuestionByKind[FormatKind];
/** Union of all answer types. */
export type Answer = AnswerByKind[FormatKind];
/** Union of all public question types. */
export type PublicQuestion = PublicQuestionByKind[FormatKind];
/** Union of all reveal payload types. */
export type RevealData = RevealByKind[FormatKind];
