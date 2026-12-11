/**
 * Frozen Socket.IO + REST protocol definitions and Zod 4 validation schemas
 * for every client-to-server payload.
 */

import { z } from 'zod';
import type { HostAction, RoomView, RoomState } from './types';

/** Canonical Socket.IO event names shared by server and client. */
export const SOCKET_EVENTS = {
  HELLO: 'hello',
  HOST_ACTION: 'host:action',
  TEAM_ANSWER: 'team:answer',
  TEAM_FOCUS: 'team:focus',
  TIME_SYNC: 'time:sync',
  VIEW: 'view',
  TEAM_REVOKED: 'team:revoked',
} as const;

export const TEAM_NAME_MIN = 2;
export const TEAM_NAME_MAX = 24;

/** Validated team name: trimmed, 2..24 characters (uniqueness is checked case-insensitively by engine). */
export const teamNameSchema = z
  .string()
  .trim()
  .min(TEAM_NAME_MIN, `Team name must be at least ${TEAM_NAME_MIN} characters`)
  .max(TEAM_NAME_MAX, `Team name must be at most ${TEAM_NAME_MAX} characters`);

const roomCodeSchema = z.string().trim().min(1, 'Room code is required').max(24);

// ---------------------------------------------------------------------------
// client -> server: `hello`
// ---------------------------------------------------------------------------

export const hostHelloSchema = z.object({
  code: roomCodeSchema,
  role: z.literal('host'),
  pin: z.string().trim().min(1, 'Host PIN is required').max(32),
});

export const displayHelloSchema = z.object({
  code: roomCodeSchema,
  role: z.literal('display'),
});

/**
 * Team hello supports three flows:
 * 1. Fresh join: `{ code, role: 'team', name }`
 * 2. Reconnect/resume: `{ code, role: 'team', teamId, secret }`
 * 3. Lobby rename while resuming: `{ code, role: 'team', teamId, secret, name }`
 */
export const teamHelloSchema = z.object({
  code: roomCodeSchema,
  role: z.literal('team'),
  name: teamNameSchema.optional(),
  teamId: z.string().min(1).max(64).optional(),
  secret: z.string().min(1).max(128).optional(),
});

export const helloPayloadSchema = z
  .discriminatedUnion('role', [hostHelloSchema, displayHelloSchema, teamHelloSchema])
  .superRefine((val, ctx) => {
    if (val.role === 'team') {
      const hasResume = Boolean(val.teamId && val.secret);
      const hasName = Boolean(val.name);
      if (!hasResume && !hasName) {
        ctx.addIssue({
          code: 'custom',
          message: 'Provide a team name to join, or teamId and secret to resume',
          path: ['name'],
        });
      }
      if ((val.teamId && !val.secret) || (!val.teamId && val.secret)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Both teamId and secret are required to resume a team session',
          path: ['secret'],
        });
      }
    }
  });

export type HelloPayload = z.infer<typeof helloPayloadSchema>;

export type HelloAck =
  | { ok: true; teamId?: string; secret?: string }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// client -> server: `host:action`
// ---------------------------------------------------------------------------

export const hostActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ADVANCE'), expectedStep: z.string().max(100).optional() }),
  z.object({ type: z.literal('PAUSE_CLOCK') }),
  z.object({ type: z.literal('RESUME_CLOCK') }),
  z.object({
    type: z.literal('ADD_TIME'),
    seconds: z.number().int().min(1).max(600),
  }),
  z.object({
    type: z.literal('OVERRIDE_MARKING'),
    questionId: z.string().min(1),
    teamId: z.string().min(1),
    points: z.number().finite().min(0).max(100),
  }),
  z.object({
    type: z.literal('ADJUST_SCORE'),
    teamId: z.string().min(1),
    delta: z.number().finite().min(-100).max(100),
    note: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('RENAME_TEAM'),
    teamId: z.string().min(1),
    name: teamNameSchema,
  }),
  z.object({
    type: z.literal('REMOVE_TEAM'),
    teamId: z.string().min(1),
  }),
  z.object({
    type: z.literal('RESET_NIGHT'),
    keepTeams: z.boolean(),
  }),
]);

// Compile-time guard verifying the Zod schema stays in lockstep with HostAction.
type _AssertHostActionMatch = z.infer<typeof hostActionSchema> extends HostAction
  ? HostAction extends z.infer<typeof hostActionSchema>
    ? true
    : never
  : never;
const _hostActionMatch: _AssertHostActionMatch = true;
void _hostActionMatch;

export type ActionAck = { ok: true } | { ok: false; error: string };

/** Unchanged by team drafts, joins and score edits; changes when the next button means something new. */
export function stepKey(room: Pick<RoomState, 'phase' | 'roundIndex' | 'questionIndex' | 'clock'>): string {
  return `${room.phase}:${room.roundIndex}:${room.questionIndex}:${room.clock?.stageIndex ?? '-'}`;
}

// ---------------------------------------------------------------------------
// client -> server: `team:answer`
// ---------------------------------------------------------------------------

export const teamAnswerPayloadSchema = z.object({
  questionId: z.string().min(1),
  payload: z.unknown(),
  final: z.boolean(),
});

export type TeamAnswerPayload = z.infer<typeof teamAnswerPayloadSchema>;

export type TeamAnswerAck =
  | { ok: true; feedback?: unknown }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// client -> server: `team:focus`
// ---------------------------------------------------------------------------

export const teamFocusPayloadSchema = z.object({
  questionId: z.string().min(1),
  visible: z.boolean(),
});

export type TeamFocusPayload = z.infer<typeof teamFocusPayloadSchema>;

// ---------------------------------------------------------------------------
// client -> server: `time:sync`
// ---------------------------------------------------------------------------

export const timeSyncPayloadSchema = z.object({
  t0: z.number().finite(),
});

export type TimeSyncPayload = z.infer<typeof timeSyncPayloadSchema>;

export interface TimeSyncAck {
  t0: number;
  serverNow: number;
}

// ---------------------------------------------------------------------------
// Socket.IO typed event maps & REST payloads
// ---------------------------------------------------------------------------

export interface ClientToServerEvents {
  [SOCKET_EVENTS.HELLO]: (payload: HelloPayload, ack?: (res: HelloAck) => void) => void;
  [SOCKET_EVENTS.HOST_ACTION]: (payload: HostAction, ack?: (res: ActionAck) => void) => void;
  [SOCKET_EVENTS.TEAM_ANSWER]: (
    payload: TeamAnswerPayload,
    ack?: (res: TeamAnswerAck) => void,
  ) => void;
  [SOCKET_EVENTS.TEAM_FOCUS]: (payload: TeamFocusPayload) => void;
  [SOCKET_EVENTS.TIME_SYNC]: (
    payload: TimeSyncPayload,
    ack?: (res: TimeSyncAck) => void,
  ) => void;
}

export interface ServerToClientEvents {
  [SOCKET_EVENTS.VIEW]: (view: RoomView) => void;
  [SOCKET_EVENTS.TEAM_REVOKED]: () => void;
}

/** Response shape for `GET /api/info`. */
export interface ServerInfo {
  roomCode: string;
  joinUrls: string[];
  brandName: string;
}

/** Response shape for `GET /api/health`. */
export interface HealthResponse {
  ok: true;
}
