import crypto from 'node:crypto';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import type { z } from 'zod';
import {
  createRoom,
  getCurrentQuestion,
  LATE_GRACE_MS,
  reduce as engineReduce,
  viewFor,
} from '../shared/engine/index';
import { FORMAT_MODULES, type FormatRegistry } from '../shared/formats/index';
import {
  type ActionAck,
  type ClientToServerEvents,
  type HelloAck,
  helloPayloadSchema,
  hostActionSchema,
  type ServerToClientEvents,
  SOCKET_EVENTS,
  type TeamAnswerAck,
  teamAnswerPayloadSchema,
  teamFocusPayloadSchema,
  type TimeSyncAck,
  timeSyncPayloadSchema,
} from '../shared/protocol';
import type { Audience, EngineAction, Night, RoomState } from '../shared/types';
import { loadRoomSnapshot, SnapshotStore } from './persistence';

export interface SocketData {
  audience?: Audience;
  roomCode?: string;
}

export type TypedIOServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export type TypedServerSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export interface RoomHostOptions {
  io: TypedIOServer;
  roomCode: string;
  hostPin: string;
  night: Night;
  clockScale?: number;
  dataDir: string;
  persist?: boolean;
  snapshotDebounceMs?: number;
  /** Grace window (ms) added after `clock.endsAt` before raising `STAGE_EXPIRED`. Defaults to `LATE_GRACE_MS`. */
  stageExpiryGraceMs?: number;
  formats?: FormatRegistry;
  reduceFn?: typeof engineReduce;
  now?: () => number;
}

function safeAck<T>(ack: ((res: T) => void) | undefined, value: T): void {
  if (typeof ack === 'function') {
    ack(value);
  }
}

function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'Invalid payload';
  const field = first.path.length > 0 ? `${first.path.join('.')}: ` : '';
  return `${field}${first.message}`;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Owns a single live trivia room: authoritative `RoomState`, Socket.IO audience rooms,
 * Zod-validated event handlers, per-room stage clock timer, full-snapshot broadcasts,
 * and debounced `.data/` persistence.
 */
export class RoomHost {
  readonly night: Night;
  readonly restoredFromSnapshot: boolean;
  private readonly io: TypedIOServer;
  private readonly hostPin: string;
  private readonly formats: FormatRegistry;
  private readonly reduceFn: typeof engineReduce;
  private readonly now: () => number;
  private readonly stageExpiryGraceMs: number;
  private readonly snapshots: SnapshotStore;
  private readonly teamSockets = new Map<string, Set<string>>();
  private readonly pinFailures = new Map<string, { count: number; until: number }>();

  private state: RoomState;
  private clockTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(options: RoomHostOptions) {
    this.io = options.io;
    this.night = options.night;
    this.hostPin = options.hostPin.trim();
    this.formats = options.formats ?? FORMAT_MODULES;
    this.reduceFn = options.reduceFn ?? engineReduce;
    this.now = options.now ?? (() => Date.now());
    this.stageExpiryGraceMs = options.stageExpiryGraceMs ?? LATE_GRACE_MS;

    const normalizedCode = options.roomCode.trim().toUpperCase();
    const clockScale =
      options.clockScale !== undefined &&
      Number.isFinite(options.clockScale) &&
      options.clockScale > 0
        ? options.clockScale
        : 1;

    this.snapshots = new SnapshotStore({
      dataDir: options.dataDir,
      code: normalizedCode,
      debounceMs: options.snapshotDebounceMs ?? 250,
      enabled: options.persist ?? true,
    });

    const restored =
      (options.persist ?? true)
        ? loadRoomSnapshot({
            dataDir: options.dataDir,
            code: normalizedCode,
            night: options.night,
            clockScale,
          })
        : null;

    if (restored) {
      this.state = restored;
      this.restoredFromSnapshot = true;
    } else {
      this.state = createRoom({
        code: normalizedCode,
        night: options.night,
        clockScale,
      });
      this.restoredFromSnapshot = false;
    }

    this.io.on('connection', (socket) => {
      this.attachSocket(socket);
    });

    this.armClockTimer();
  }

  /** Read-only access to the current authoritative `RoomState`. */
  getState(): RoomState {
    return this.state;
  }

  /** Flush any pending debounced snapshot to disk immediately. */
  flushSnapshot(): void {
    this.snapshots.flush();
  }

  /** Stop timers, flush snapshot to `.data/`, and prevent further state mutations. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearClockTimer();
    this.snapshots.flush();
  }

  private hostRoom(): string {
    return `room:${this.state.code}:host`;
  }

  private displayRoom(): string {
    return `room:${this.state.code}:display`;
  }

  private teamRoom(teamId: string): string {
    return `room:${this.state.code}:team:${teamId}`;
  }

  private attachSocket(socket: TypedServerSocket): void {
    socket.on(SOCKET_EVENTS.HELLO, (rawPayload, ack) => {
      this.handleHello(socket, rawPayload as unknown, ack);
    });

    socket.on(SOCKET_EVENTS.HOST_ACTION, (rawPayload, ack) => {
      this.handleHostAction(socket, rawPayload as unknown, ack);
    });

    socket.on(SOCKET_EVENTS.TEAM_ANSWER, (rawPayload, ack) => {
      this.handleTeamAnswer(socket, rawPayload as unknown, ack);
    });

    socket.on(SOCKET_EVENTS.TEAM_FOCUS, (rawPayload) => {
      this.handleTeamFocus(socket, rawPayload as unknown);
    });

    socket.on(SOCKET_EVENTS.TIME_SYNC, (rawPayload, ack) => {
      this.handleTimeSync(rawPayload as unknown, ack);
    });

    socket.on('disconnect', () => {
      this.handleDisconnect(socket);
    });
  }

  private handleHello(
    socket: TypedServerSocket,
    rawPayload: unknown,
    ack?: (res: HelloAck) => void,
  ): void {
    if (this.closed) {
      safeAck(ack, { ok: false, error: 'Server is shutting down' });
      return;
    }

    const parsed = helloPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      safeAck(ack, { ok: false, error: formatZodError(parsed.error) });
      return;
    }

    const payload = parsed.data;
    const requestedCode = payload.code.trim().toUpperCase();
    if (requestedCode !== this.state.code) {
      safeAck(ack, { ok: false, error: `Unknown room code "${payload.code}"` });
      return;
    }

    if (payload.role === 'host') {
      const peer = socket.handshake.address;
      const now = this.now();
      for (const [address, entry] of this.pinFailures) {
        if (entry.until <= now) this.pinFailures.delete(address);
      }
      const prior = this.pinFailures.get(peer);
      if (prior && prior.count >= 5) {
        safeAck(ack, { ok: false, error: 'Too many PIN attempts. Try again in a minute.' });
        return;
      }
      if (!timingSafeEquals(payload.pin, this.hostPin)) {
        this.pinFailures.set(peer, { count: (prior?.count ?? 0) + 1, until: prior?.until ?? now + 60_000 });
        safeAck(ack, { ok: false, error: 'Invalid host PIN' });
        return;
      }

      this.pinFailures.delete(peer);
      const leftChanged = this.leaveCurrentAudience(socket);
      socket.data.audience = { role: 'host' };
      socket.data.roomCode = this.state.code;
      void socket.join(this.hostRoom());

      safeAck(ack, { ok: true });
      if (leftChanged) {
        this.broadcastViews();
      } else {
        this.emitViewToSocket(socket);
      }
      return;
    }

    if (payload.role === 'display') {
      const leftChanged = this.leaveCurrentAudience(socket);
      socket.data.audience = { role: 'display' };
      socket.data.roomCode = this.state.code;
      void socket.join(this.displayRoom());

      safeAck(ack, { ok: true });
      if (leftChanged) {
        this.broadcastViews();
      } else {
        this.emitViewToSocket(socket);
      }
      return;
    }

    // Team role: resume existing session or join as a new team.
    if (payload.teamId && payload.secret) {
      const existing = Object.hasOwn(this.state.teams, payload.teamId) ? this.state.teams[payload.teamId] : undefined;
      if (!existing || !timingSafeEquals(existing.secret, payload.secret)) {
        safeAck(ack, {
          ok: false,
          error: 'Invalid team session. Please rejoin with a team name.',
        });
        return;
      }

      let stateChanged = false;
      if (payload.name !== undefined && payload.name !== existing.name) {
        const renameRes = this.applyAction({
          type: 'TEAM_RENAME',
          teamId: existing.id,
          name: payload.name,
        });
        if (renameRes.error) {
          safeAck(ack, { ok: false, error: renameRes.error });
          return;
        }
        stateChanged = stateChanged || renameRes.changed;
      }

      const leftChanged = this.leaveCurrentAudience(socket, existing.id);
      stateChanged = stateChanged || leftChanged;

      this.registerTeamSocket(socket, existing.id);

      const connRes = this.applyAction({
        type: 'TEAM_CONNECTION',
        teamId: existing.id,
        connected: true,
      });
      stateChanged = stateChanged || connRes.changed;

      safeAck(ack, { ok: true, teamId: existing.id, secret: existing.secret });
      if (stateChanged) {
        this.broadcastViews();
      } else {
        this.emitViewToSocket(socket);
      }
      return;
    }

    // Fresh team join.
    const teamId = `t_${crypto.randomBytes(6).toString('hex')}`;
    const secret = crypto.randomBytes(16).toString('hex');
    const joinRes = this.applyAction({
      type: 'TEAM_JOIN',
      teamId,
      name: payload.name ?? '',
      secret,
    });
    if (joinRes.error) {
      safeAck(ack, { ok: false, error: joinRes.error });
      return;
    }

    const leftChanged = this.leaveCurrentAudience(socket, teamId);
    this.registerTeamSocket(socket, teamId);

    safeAck(ack, { ok: true, teamId, secret });
    if (joinRes.changed || leftChanged) {
      this.broadcastViews();
    } else {
      this.emitViewToSocket(socket);
    }
  }

  private handleHostAction(
    socket: TypedServerSocket,
    rawPayload: unknown,
    ack?: (res: ActionAck) => void,
  ): void {
    if (this.closed) {
      safeAck(ack, { ok: false, error: 'Server is shutting down' });
      return;
    }

    if (socket.data.audience?.role !== 'host') {
      safeAck(ack, { ok: false, error: 'Host authentication required' });
      return;
    }

    const parsed = hostActionSchema.safeParse(rawPayload);
    if (!parsed.success) {
      safeAck(ack, { ok: false, error: formatZodError(parsed.error) });
      return;
    }

    const res = this.applyAction(parsed.data);
    if (res.error) {
      safeAck(ack, { ok: false, error: res.error });
      return;
    }

    safeAck(ack, { ok: true });
    if (res.changed) {
      this.broadcastViews();
    }
  }

  private handleTeamAnswer(
    socket: TypedServerSocket,
    rawPayload: unknown,
    ack?: (res: TeamAnswerAck) => void,
  ): void {
    if (this.closed) {
      safeAck(ack, { ok: false, error: 'Server is shutting down' });
      return;
    }

    const audience = socket.data.audience;
    if (audience?.role !== 'team') {
      safeAck(ack, { ok: false, error: 'Team authentication required' });
      return;
    }

    const parsed = teamAnswerPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      safeAck(ack, { ok: false, error: formatZodError(parsed.error) });
      return;
    }

    const res = this.applyAction({
      type: 'TEAM_ANSWER',
      teamId: audience.teamId,
      questionId: parsed.data.questionId,
      payload: parsed.data.payload,
      final: parsed.data.final,
    });

    if (res.error) {
      safeAck(ack, { ok: false, error: res.error });
      return;
    }

    safeAck(
      ack,
      res.feedback !== undefined ? { ok: true, feedback: res.feedback } : { ok: true },
    );
    if (res.changed) {
      this.broadcastViews();
    }
  }

  private handleTeamFocus(socket: TypedServerSocket, rawPayload: unknown): void {
    if (this.closed) return;

    const audience = socket.data.audience;
    if (audience?.role !== 'team') return;

    const parsed = teamFocusPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) return;

    const res = this.applyAction({
      type: 'TEAM_FOCUS',
      teamId: audience.teamId,
      questionId: parsed.data.questionId,
      visible: parsed.data.visible,
    });
    if (res.changed) {
      this.broadcastViews();
    }
  }

  private handleTimeSync(rawPayload: unknown, ack?: (res: TimeSyncAck) => void): void {
    const parsed = timeSyncPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) return;
    safeAck(ack, { t0: parsed.data.t0, serverNow: this.now() });
  }

  private handleDisconnect(socket: TypedServerSocket): void {
    if (this.closed) return;

    const audience = socket.data.audience;
    if (audience?.role !== 'team') return;

    const teamId = audience.teamId;
    const set = this.teamSockets.get(teamId);
    if (set) {
      set.delete(socket.id);
      if (set.size > 0) {
        return;
      }
      this.teamSockets.delete(teamId);
    }

    if (this.state.teams[teamId]) {
      const res = this.applyAction({
        type: 'TEAM_CONNECTION',
        teamId,
        connected: false,
      });
      if (res.changed) {
        this.broadcastViews();
      }
    }
  }

  private registerTeamSocket(socket: TypedServerSocket, teamId: string): void {
    socket.data.audience = { role: 'team', teamId };
    socket.data.roomCode = this.state.code;
    void socket.join(this.teamRoom(teamId));

    let set = this.teamSockets.get(teamId);
    if (!set) {
      set = new Set<string>();
      this.teamSockets.set(teamId, set);
    }
    set.add(socket.id);
  }

  private leaveCurrentAudience(
    socket: TypedServerSocket,
    keepConnectedTeamId?: string,
  ): boolean {
    const prev = socket.data.audience;
    if (!prev) return false;

    socket.data.audience = undefined;
    socket.data.roomCode = undefined;

    if (prev.role === 'host') {
      void socket.leave(this.hostRoom());
      return false;
    }

    if (prev.role === 'display') {
      void socket.leave(this.displayRoom());
      return false;
    }

    void socket.leave(this.teamRoom(prev.teamId));
    const set = this.teamSockets.get(prev.teamId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        this.teamSockets.delete(prev.teamId);
        if (prev.teamId !== keepConnectedTeamId && this.state.teams[prev.teamId]) {
          const res = this.applyAction({
            type: 'TEAM_CONNECTION',
            teamId: prev.teamId,
            connected: false,
          });
          return res.changed;
        }
      }
    }
    return false;
  }

  private applyAction(action: EngineAction): {
    changed: boolean;
    error?: string;
    feedback?: unknown;
  } {
    const result = this.reduceFn(this.state, action, {
      now: this.now(),
      night: this.night,
      formats: this.formats,
    });

    if (result.error) {
      return { changed: false, error: result.error };
    }

    if (result.state !== this.state) {
      this.state = result.state;
      this.pruneRemovedTeams();
      this.armClockTimer();
      this.snapshots.schedule(this.state);
      return { changed: true, feedback: result.feedback };
    }

    return { changed: false, feedback: result.feedback };
  }

  private pruneRemovedTeams(): void {
    for (const [teamId, socketIds] of this.teamSockets.entries()) {
      if (!this.state.teams[teamId]) {
        const room = this.teamRoom(teamId);
        for (const socketId of socketIds) {
          const sock = this.io.sockets.sockets.get(socketId);
          if (sock) {
            void sock.leave(room);
            sock.data.audience = undefined;
            sock.data.roomCode = undefined;
            sock.emit(SOCKET_EVENTS.TEAM_REVOKED);
          }
        }
        this.teamSockets.delete(teamId);
      }
    }
  }

  private clearClockTimer(): void {
    if (this.clockTimer !== null) {
      clearTimeout(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private armClockTimer(): void {
    this.clearClockTimer();
    if (this.closed) return;

    const clock = this.state.clock;
    if (
      this.state.phase !== 'question_open' ||
      clock === null ||
      clock.pausedRemainingMs !== undefined
    ) {
      return;
    }

    const question = getCurrentQuestion(this.state, this.night);
    if (!question) return;

    const expectedQuestionId = question.id;
    const expectedStageIndex = clock.stageIndex;
    const delayMs = Math.max(0, clock.endsAt + this.stageExpiryGraceMs - this.now());

    this.clockTimer = setTimeout(() => {
      this.clockTimer = null;
      this.onStageTimerFired(expectedQuestionId, expectedStageIndex);
    }, delayMs);
  }

  private onStageTimerFired(questionId: string, stageIndex: number): void {
    if (this.closed) return;

    const clock = this.state.clock;
    if (
      this.state.phase === 'question_open' &&
      clock !== null &&
      clock.pausedRemainingMs === undefined &&
      clock.stageIndex === stageIndex &&
      this.now() < clock.endsAt
    ) {
      // Guard against OS timer firing slightly early.
      const remaining = Math.max(1, clock.endsAt - this.now());
      this.clockTimer = setTimeout(() => {
        this.clockTimer = null;
        this.onStageTimerFired(questionId, stageIndex);
      }, remaining);
      return;
    }

    const res = this.applyAction({
      type: 'STAGE_EXPIRED',
      questionId,
      stageIndex,
    });
    if (res.changed) {
      this.broadcastViews();
    }
  }

  private hasSocketsInRoom(roomName: string): boolean {
    const room = this.io.sockets.adapter.rooms.get(roomName);
    return room !== undefined && room.size > 0;
  }

  private emitViewToSocket(socket: TypedServerSocket): void {
    const audience = socket.data.audience;
    if (!audience) return;
    const view = viewFor(this.state, this.night, audience, this.now(), this.formats);
    socket.emit(SOCKET_EVENTS.VIEW, view);
  }

  private broadcastViews(): void {
    const now = this.now();

    const hostRoom = this.hostRoom();
    if (this.hasSocketsInRoom(hostRoom)) {
      const hostView = viewFor(this.state, this.night, { role: 'host' }, now, this.formats);
      this.io.to(hostRoom).emit(SOCKET_EVENTS.VIEW, hostView);
    }

    const displayRoom = this.displayRoom();
    if (this.hasSocketsInRoom(displayRoom)) {
      const displayView = viewFor(this.state, this.night, { role: 'display' }, now, this.formats);
      this.io.to(displayRoom).emit(SOCKET_EVENTS.VIEW, displayView);
    }

    for (const teamId of this.teamSockets.keys()) {
      const teamRoom = this.teamRoom(teamId);
      if (this.hasSocketsInRoom(teamRoom)) {
        const teamView = viewFor(
          this.state,
          this.night,
          { role: 'team', teamId },
          now,
          this.formats,
        );
        this.io.to(teamRoom).emit(SOCKET_EVENTS.VIEW, teamView);
      }
    }
  }
}
