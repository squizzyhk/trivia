/**
 * Frozen client UI plug-in contract for trivia formats.
 * Each format implements `Team`, `Display`, and `Host` components in
 * `src/client/formats/<kind>/` and is wired into `src/client/formats/registry.tsx`.
 */

import type React from 'react';
import type {
  AnswerByKind,
  FormatKind,
  Marking,
  PublicQuestionByKind,
  QuestionByKind,
  RevealByKind,
} from '../../shared/formats/contract';
import type { TeamAnswerAck } from '../../shared/protocol';
import type {
  ClockState,
  HostTeamInfo,
  Phase,
  TeamQuestionStatus,
  TeamRevealResult,
} from '../../shared/types';

/** Props passed to a format's phone controller component (`/play` and `/dev`). */
export interface TeamFormatProps<K extends FormatKind = FormatKind> {
  /** Leak-free public view of the current question for the active stage. */
  question: PublicQuestionByKind[K];
  /** This team's current answer state, or null before any interaction. */
  answer: AnswerByKind[K] | null;
  /** Active stage clock during `question_open`, or null outside open play. */
  clock: ClockState | null;
  /** Measured clock offset (`serverNow - clientNow`) in ms. */
  serverOffsetMs: number;
  /** Current question phase (`question_open`, `question_locked`, `question_revealed`). */
  phase: Phase;
  /** Reveal payload; non-null ONLY during `question_revealed`. */
  reveal: RevealByKind[K] | null;
  /** This team's marking; non-null ONLY during `question_revealed`. */
  marking: Marking | null;
  /** Whether prompts/clues may be rendered on team phones (default false for Classic / Slow Reveal). */
  showPromptOnPhones: boolean;
  /** True when the team is locked in or the question is no longer open for input. */
  locked: boolean;
  /** Latest format-specific feedback from the server ack (e.g. Wall guess outcome). */
  lastFeedback?: unknown;
  /** Sync an intermediate draft (`final: false`). */
  onDraft: (payload: unknown) => Promise<TeamAnswerAck>;
  /** Lock in a final answer or submit a discrete guess (`final: true`). */
  onLock: (payload: unknown) => Promise<TeamAnswerAck>;
}

/** Props passed to a format's pub TV display component (`/display` and `/dev`). */
export interface DisplayFormatProps<K extends FormatKind = FormatKind> {
  /** Leak-free public view of the current question for the active stage. */
  question: PublicQuestionByKind[K];
  /** Active stage clock during `question_open`, or null outside open play. */
  clock: ClockState | null;
  /** Measured clock offset (`serverNow - clientNow`) in ms. */
  serverOffsetMs: number;
  /** Current question phase (`question_open`, `question_locked`, `question_revealed`). */
  phase: Phase;
  /** Reveal payload; non-null ONLY during `question_revealed`. */
  reveal: RevealByKind[K] | null;
  /** Per-team locked-in status and safe progress summary (e.g. Wall groups count). */
  teamStatuses: TeamQuestionStatus[];
  /** Per-team answers and markings; non-null ONLY during `question_revealed`. */
  teamResults: TeamRevealResult<AnswerByKind[K]>[] | null;
}

/** Props passed to a format's host console component (`/host` and `/dev`). */
export interface HostFormatProps<K extends FormatKind = FormatKind> {
  /** Full authoritative question including answers, hostNote, groups, sort values, or target. */
  question: QuestionByKind[K];
  /** Public question view for the active stage. */
  publicQuestion: PublicQuestionByKind[K];
  /** All teams in the room with connection and away-signal state. */
  teams: HostTeamInfo[];
  /** All team answers keyed by teamId. */
  answers: Record<string, AnswerByKind[K]>;
  /** All team markings keyed by teamId. */
  markings: Record<string, Marking>;
  /** Current phase of the night. */
  phase: Phase;
  /** 0-based active stage index. */
  stageIndex: number;
  /** Override a single team's awarded points for this question. */
  onOverride: (teamId: string, points: number) => void;
}

/** Complete three-surface UI plug-in for a trivia format. */
export interface FormatUI<K extends FormatKind = FormatKind> {
  Team: React.FC<TeamFormatProps<K>>;
  Display: React.FC<DisplayFormatProps<K>>;
  Host: React.FC<HostFormatProps<K>>;
}
