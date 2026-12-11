/**
 * Frozen registry wiring all five format rules modules by `FormatKind`.
 * Format workers (T07-T11) replace their individual `logic.ts` files without editing this registry.
 */

import { chronoModule } from './chrono/logic';
import { classicModule } from './classic/logic';
import { cluesModule } from './clues/logic';
import type {
  Answer,
  AnswerByKind,
  FormatKind,
  FormatModule,
  PublicQuestion,
  PublicQuestionByKind,
  Question,
  QuestionByKind,
  RevealByKind,
  RevealData,
} from './contract';
import { mapModule } from './map/logic';
import { wallModule } from './wall/logic';

/** Strongly-typed map from each FormatKind to its FormatModule. */
export type FormatRegistry = {
  [K in FormatKind]: FormatModule<
    QuestionByKind[K],
    AnswerByKind[K],
    PublicQuestionByKind[K],
    RevealByKind[K]
  >;
};

/** Authoritative registry of all five trivia format modules. */
export const FORMAT_MODULES: FormatRegistry = {
  classic: classicModule,
  clues: cluesModule,
  wall: wallModule,
  chrono: chronoModule,
  map: mapModule,
};

/** Human-readable format metadata for UI headers, run sheets, and `/dev`. */
export const FORMAT_META: Record<
  FormatKind,
  { name: string; defaultRoundName: string; summary: string }
> = {
  classic: {
    name: 'Classic',
    defaultRoundName: 'Quick Squiz',
    summary: 'Timed short answer with fuzzy matching and host marking review.',
  },
  clues: {
    name: 'Progressive Clues',
    defaultRoundName: 'Slow Reveal',
    summary: 'Four clues hardest-first; lock in once early for 5, 3, 2, or 1 point.',
  },
  wall: {
    name: 'Connecting Wall',
    defaultRoundName: 'The Wall',
    summary: 'Sort 16 tiles into 4 hidden groups of 4 with 4 lives.',
  },
  chrono: {
    name: 'Chronology',
    defaultRoundName: 'Timeline',
    summary: 'Put 5 items in chronological order, earliest first.',
  },
  map: {
    name: 'Map Pinpoint',
    defaultRoundName: 'Pin Drop',
    summary: 'Drop a pin on an unlabelled map; scored by distance bands.',
  },
};

/** Look up a strongly-typed format module for a known literal FormatKind. */
export function getFormatModule<K extends FormatKind>(kind: K): FormatRegistry[K] {
  return FORMAT_MODULES[kind];
}

/**
 * Look up a format module erased to the base union types for dynamic dispatch
 * (e.g. inside the engine reducer when dispatching on `question.kind`).
 * Callers must pass arguments whose runtime shape matches `kind`.
 */
export function getAnyFormatModule(
  kind: FormatKind,
  registry: FormatRegistry = FORMAT_MODULES,
): FormatModule<Question, Answer, PublicQuestion, RevealData> {
  return registry[kind] as unknown as FormatModule<
    Question,
    Answer,
    PublicQuestion,
    RevealData
  >;
}
