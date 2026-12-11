/**
 * Frozen core domain types shared by server, engine, content, and client.
 * Covers night content, phase machine, clocks, room state, actions, and audience views.
 */

import type {
  Answer,
  FormatKind,
  Marking,
  PublicProgress,
  PublicQuestion,
  Question,
  RevealData,
  Verdict,
} from './formats/contract';

export type {
  Answer,
  FormatKind,
  Marking,
  PublicProgress,
  PublicQuestion,
  Question,
  RevealData,
  Verdict,
};

// ---------------------------------------------------------------------------
// Content model (Night & Round)
// ---------------------------------------------------------------------------

export interface Round {
  /** Stable unique round identifier within the night. */
  id: string;
  /** Round display title (e.g. "Quick Squiz", "Slow Reveal"). */
  name: string;
  /** One-line rule shown on the venue display during `round_intro`. */
  rule: string;
  /** Ordered list of questions in this round. */
  questions: Question[];
}

export interface Night {
  /** Stable night identifier (checked when restoring `.data/room-<CODE>.json` snapshots). */
  id: string;
  /** Title of the trivia night (built from BRAND.name). */
  title: string;
  /** Fictional or real pub venue name. */
  venue: string;
  /**
   * When false (default), Quick Squiz and Slow Reveal prompts stay off team phones
   * so players keep eyes on the venue display and cannot copy-paste into search engines.
   */
  showPromptOnPhones: boolean;
  /** Ordered sequence of rounds comprising the night. */
  rounds: Round[];
}

// ---------------------------------------------------------------------------
// Phase machine & Clock
// ---------------------------------------------------------------------------

/**
 * Authoritative night phase machine:
 * lobby -> round_intro -> question_ready -> question_open -> question_locked
 *       -> question_revealed -> (next question_ready | round_scores)
 * round_scores -> (next round_intro | final)
 */
export type Phase =
  | 'lobby'
  | 'round_intro'
  | 'question_ready'
  | 'question_open'
  | 'question_locked'
  | 'question_revealed'
  | 'round_scores'
  | 'final';

/** Server-owned countdown state active during `question_open`. */
export interface ClockState {
  /** 0-based index of the current stage within the question. */
  stageIndex: number;
  /** Total number of stages in the current question. */
  stageCount: number;
  /** Server epoch timestamp (ms) when the current stage ends (valid when running). */
  endsAt: number;
  /** Scaled duration of the current stage in milliseconds. */
  durationMs: number;
  /** Frozen remaining milliseconds while paused; undefined while ticking. */
  pausedRemainingMs?: number;
}

// ---------------------------------------------------------------------------
// Teams, Scoring & RoomState
// ---------------------------------------------------------------------------

/** Server-side team record stored inside `RoomState`. */
export interface Team {
  id: string;
  name: string;
  /** Random token returned to the team on join for seamless reconnection. Never sent to other clients. */
  secret: string;
  connected: boolean;
  /** Server epoch ms when the team first joined. */
  joinedAt: number;
  /** Number of times this team hid/left the app while a question was open (host banter signal only). */
  awayCount: number;
  /** True while the team's browser tab is currently hidden during an open question. */
  isAway: boolean;
}

/** Public team info safe for display and team views (excludes `secret` and away counts). */
export interface PublicTeam {
  id: string;
  name: string;
  connected: boolean;
}

/** Host-visible team metadata (includes away counts, still excludes `secret`). */
export interface HostTeamInfo extends PublicTeam {
  awayCount: number;
  isAway: boolean;
}

/** Manual score adjustment entered by the host. */
export interface ScoreAdjustment {
  id: string;
  teamId: string;
  delta: number;
  note?: string;
  createdAt: number;
}

/** Derived score row for one team (scores are always recomputed, never stored). */
export interface TeamScore {
  teamId: string;
  teamName: string;
  /** 1-based rank using standard competition ranking (ties share rank: 1, 1, 3). */
  rank: number;
  /** Sum of revealed question markings plus manual adjustments. */
  total: number;
  /** Points earned within the current round (from revealed questions in this round). */
  roundTotal: number;
  /** Sum of manual adjustments for this team. */
  adjustmentsTotal: number;
  /** Points earned on the currently/most recently revealed question, if applicable. */
  lastQuestionPoints?: number;
}

/** Per-question stored submissions and markings inside `RoomState`. */
export interface QuestionRecord {
  /** Team answers keyed by teamId. */
  answers: Record<string, Answer>;
  /** Auto-computed or host-overridden markings keyed by teamId. */
  markings: Record<string, Marking>;
  /** True once this question has reached `question_revealed` (controls score inclusion). */
  revealed: boolean;
}

/** Authoritative in-memory and snapshot-persisted room state. */
export interface RoomState {
  /** Snapshot format version. */
  version: 2;
  /** Room code shown on the venue display (e.g. "SQUIZ"). */
  code: string;
  /** Loaded night id (verified when restoring from disk). */
  nightId: string;
  /** Current phase of the night. */
  phase: Phase;
  /** 0-based index of the current round. */
  roundIndex: number;
  /** 0-based index of the current question within the current round. */
  questionIndex: number;
  /** Active stage clock during `question_open`; null in all other phases. */
  clock: ClockState | null;
  /** Stage duration multiplier (`SQUIZ_CLOCK_SCALE`, default 1). */
  clockScale: number;
  /** Teams keyed by teamId. */
  teams: Record<string, Team>;
  /** Join-ordered list of active teamIds. */
  teamOrder: string[];
  /** Stored answers and markings keyed by questionId. */
  questions: Record<string, QuestionRecord>;
  /** Manual host score adjustments. */
  adjustments: ScoreAdjustment[];
  /** Monotonically increasing revision incremented on every accepted state transition. */
  revision: number;
}

// ---------------------------------------------------------------------------
// Actions (Host & System)
// ---------------------------------------------------------------------------

/** Actions sent by the authenticated host console over `host:action`. */
export type HostAction =
  | { type: 'ADVANCE'; expectedStep?: string }
  | { type: 'PAUSE_CLOCK' }
  | { type: 'RESUME_CLOCK' }
  | { type: 'ADD_TIME'; seconds: number }
  | { type: 'OVERRIDE_MARKING'; questionId: string; teamId: string; points: number }
  | { type: 'ADJUST_SCORE'; teamId: string; delta: number; note?: string }
  | { type: 'RENAME_TEAM'; teamId: string; name: string }
  | { type: 'REMOVE_TEAM'; teamId: string }
  | { type: 'RESET_NIGHT'; keepTeams: boolean };

/** Actions raised internally by the server (never accepted raw from client `host:action`). */
export type SystemAction =
  | { type: 'TEAM_JOIN'; teamId: string; name: string; secret: string }
  | { type: 'TEAM_RENAME'; teamId: string; name: string }
  | { type: 'TEAM_CONNECTION'; teamId: string; connected: boolean }
  | { type: 'TEAM_ANSWER'; teamId: string; questionId: string; payload: unknown; final: boolean }
  | { type: 'TEAM_FOCUS'; teamId: string; questionId: string; visible: boolean }
  | { type: 'STAGE_EXPIRED'; questionId: string; stageIndex: number };

/** Full union of actions processed by the pure engine reducer. */
export type EngineAction = HostAction | SystemAction;

// ---------------------------------------------------------------------------
// Audiences & Views (full-snapshot sync with no-leak separation)
// ---------------------------------------------------------------------------

export type Role = 'host' | 'display' | 'team';

export type Audience =
  | { role: 'host' }
  | { role: 'display' }
  | { role: 'team'; teamId: string };

/** Per-team lock-in and safe progress indicator shown during open/locked phases. */
export interface TeamQuestionStatus {
  teamId: string;
  teamName: string;
  connected: boolean;
  locked: boolean;
  /** Safe aggregate progress (e.g. Wall groups found count, never tile/group details). */
  progress?: PublicProgress;
}

/** Per-team reveal summary included on DisplayView ONLY at `question_revealed`. */
export interface TeamRevealResult<A = Answer> {
  teamId: string;
  teamName: string;
  answer?: A;
  marking: Marking;
}

export interface RoundSummary {
  id: string;
  index: number;
  name: string;
  rule: string;
  questionCount: number;
}

export interface QuestionMeta {
  id: string;
  kind: FormatKind;
  indexInRound: number;
  totalInRound: number;
  roundIndex: number;
  roundName: string;
}

export interface RunSheetQuestion {
  id: string;
  kind: FormatKind;
  indexInRound: number;
  status: 'done' | 'current' | 'upcoming';
  label: string;
}

export interface RunSheetRound {
  id: string;
  index: number;
  name: string;
  rule: string;
  status: 'done' | 'current' | 'upcoming';
  questions: RunSheetQuestion[];
}

/**
 * Host-only preview of the next beat. Cue text is a prompt, category, or round
 * rule — never an answer, connection, date, or map target. Not sent to display or phones.
 */
export interface HostUpcoming {
  /** `next_press` is what the primary button does. `after_question` waits until this question ends. */
  timing: 'next_press' | 'after_question';
  beat: 'round_intro' | 'question' | 'scores' | 'final' | 'reset';
  title: string;
  formatName?: string;
  cue: string;
}

/**
 * Knowledge-based callout. Team name plus a fact about full marks.
 * `first_clue_lock` is host-only during `question_locked` and public from `question_revealed`.
 */
export type KnowledgeCallout =
  | { type: 'perfect_streak'; teamId: string; teamName: string; count: number }
  | { type: 'first_clue_lock'; teamId: string; teamName: string };

/** One team's points on one revealed question. No answer text. */
export interface HostScoreLine {
  teamId: string;
  teamName: string;
  points: number;
  verdict: Verdict;
}

/** Revealed-question scorecard included on the host view for results export. */
export interface HostScorecardRow {
  questionId: string;
  roundName: string;
  /** Stable label such as `R1 Q2`. */
  label: string;
  kind: FormatKind;
  max: number;
  lines: HostScoreLine[];
}

export interface BaseView {
  roomCode: string;
  nightId: string;
  nightTitle: string;
  venue: string;
  phase: Phase;
  roundIndex: number;
  roundCount: number;
  questionIndex: number;
  currentRound: RoundSummary | null;
  questionMeta: QuestionMeta | null;
  clock: ClockState | null;
  /** Authoritative server epoch ms when this view snapshot was produced. */
  serverNow: number;
  revision: number;
}

/** Authoritative snapshot for `/host`. Includes answers, markings, live totals, and run sheet. */
export interface HostView extends BaseView {
  role: 'host';
  showPromptOnPhones: boolean;
  runSheet: RunSheetRound[];
  /** Full question with answers and host notes during question_* phases. */
  question: Question | null;
  /** Public view of current question at current stage. */
  publicQuestion: PublicQuestion | null;
  /** Reveal payload for current question (always visible to the host). */
  reveal: RevealData | null;
  teams: HostTeamInfo[];
  teamStatuses: TeamQuestionStatus[];
  answers: Record<string, Answer>;
  markings: Record<string, Marking>;
  /** Always-live ranked leaderboard for the host. */
  leaderboard: TeamScore[];
  adjustments: ScoreAdjustment[];
  /** Spoiler-light preview of the next beat. Host console only. */
  upcoming: HostUpcoming;
  /** Perfect-streak and sharpest-lock callouts. First-clue locks may appear before the TV sees them. */
  callouts: KnowledgeCallout[];
  /** Points for every revealed question. Used by the host results export. No answer text. */
  scorecard: HostScorecardRow[];
  /** Recommended label for the host's primary ADVANCE button. */
  nextActionLabel: string;
}

/**
 * Leak-free snapshot for `/display` (pub TV).
 * - `question` is null before `question_open`.
 * - `reveal` and `teamResults` are null before `question_revealed`.
 * - `leaderboard` is null outside `round_scores` and `final`.
 */
export interface DisplayView extends BaseView {
  role: 'display';
  teams: PublicTeam[];
  question: PublicQuestion | null;
  reveal: RevealData | null;
  teamStatuses: TeamQuestionStatus[];
  teamResults: TeamRevealResult[] | null;
  leaderboard: TeamScore[] | null;
  /** Empty until reveal, round scores, or the podium. Never includes answer text. */
  callouts: KnowledgeCallout[];
}

/**
 * Leak-free snapshot for `/play` (team phone).
 * - `question` is null before `question_open`.
 * - `reveal` and `myMarking` are null before `question_revealed`.
 * - `leaderboard` is null outside `round_scores` and `final`.
 */
export interface TeamView extends BaseView {
  role: 'team';
  showPromptOnPhones: boolean;
  team: PublicTeam;
  myScore: TeamScore;
  question: PublicQuestion | null;
  reveal: RevealData | null;
  myAnswer: Answer | null;
  myMarking: Marking | null;
  teamCount: number;
  leaderboard: TeamScore[] | null;
  /** Same public callouts as the venue display. Empty until reveal, round scores, or the podium. */
  callouts: KnowledgeCallout[];
}

/** Union of all audience view snapshots sent over the `view` socket event. */
export type RoomView = HostView | DisplayView | TeamView;
