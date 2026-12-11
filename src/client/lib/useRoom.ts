/**
 * Room socket lifecycle hook providing full-snapshot sync, automatic reconnection,
 * clock-offset measurement, and typed emitters for Host, Display, and Team surfaces.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SOCKET_EVENTS,
  type ActionAck,
  type HelloAck,
  type HelloPayload,
  type TeamAnswerAck,
} from '../../shared/protocol';
import type {
  DisplayView,
  HostAction,
  HostView,
  Role,
  RoomView,
  TeamView,
} from '../../shared/types';
import { createRoomSocket, measureClockOffset, type TypedClientSocket } from './socket';

/** Surface socket/session connection lifecycle state. */
export type ConnectionStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error';

export interface UseRoomCredentials {
  code: string;
  /** Host console PIN (when role === 'host'). */
  pin?: string;
  /** Team name (when joining as a new team or renaming in lobby). */
  name?: string;
  /** Existing teamId (when resuming a team session). */
  teamId?: string;
  /** Existing team secret (when resuming a team session). */
  secret?: string;
}

export type ViewForRole<R extends Role> = R extends 'host'
  ? HostView
  : R extends 'display'
    ? DisplayView
    : TeamView;

export interface UseRoomResult<R extends Role> {
  /** Latest authoritative snapshot for this audience, or null before initial view arrives. */
  view: ViewForRole<R> | null;
  /** Current connection status (`connecting`, `live`, `reconnecting`, etc.). */
  status: ConnectionStatus;
  /** Latest authentication or transport error message, if any. */
  error: string | null;
  /** Measured clock offset (`serverNow - clientNow`) in milliseconds. */
  serverOffsetMs: number;
  /** Active team credentials returned by `hello` (team role only). */
  teamSession: { teamId: string; secret: string } | null;
  /** Connect or re-authenticate using the supplied credentials. */
  connect: (credentials: UseRoomCredentials) => Promise<HelloAck>;
  /** Disconnect from the room and reset local session state. */
  disconnect: () => void;
  /** Emit a `host:action` event and await its server acknowledgement. */
  sendHostAction: (action: HostAction) => Promise<ActionAck>;
  /** Emit a `team:answer` draft or lock-in event and await its server acknowledgement. */
  sendAnswer: (
    questionId: string,
    payload: unknown,
    final: boolean,
  ) => Promise<TeamAnswerAck>;
  /** Emit a `team:focus` visibility event (no acknowledgement). */
  sendFocus: (questionId: string, visible: boolean) => void;
}

export interface RoomClientSnapshot<R extends Role> {
  view: ViewForRole<R> | null;
  status: ConnectionStatus;
  error: string | null;
  serverOffsetMs: number;
  teamSession: { teamId: string; secret: string } | null;
}

export interface RoomClientOptions {
  /** Optional custom socket factory (used in tests to target a local test server). */
  socketFactory?: () => TypedClientSocket;
  /** Timeout (ms) for waiting on initial socket connection / hello ack. Defaults to 8000. */
  ackTimeoutMs?: number;
  /** Number of `time:sync` samples to take after `hello`. Defaults to 5. */
  clockSyncSamples?: number;
}

const DEFAULT_ACK_TIMEOUT_MS = 8000;
const SERVER_DISCONNECT_RETRY_MS = 500;

function buildHelloPayload(role: Role, credentials: UseRoomCredentials): HelloPayload {
  const code = credentials.code.trim().toUpperCase();
  if (role === 'host') {
    return {
      code,
      role: 'host',
      pin: (credentials.pin ?? '').trim(),
    };
  }
  if (role === 'display') {
    return {
      code,
      role: 'display',
    };
  }

  const teamId = credentials.teamId?.trim();
  const secret = credentials.secret?.trim();
  const name = credentials.name?.trim();
  return {
    code,
    role: 'team',
    ...(teamId && secret ? { teamId, secret } : {}),
    ...(name ? { name } : {}),
  };
}

/**
 * Framework-agnostic room socket controller backing `useRoom`.
 * Manages connection, `hello` authentication, automatic reconnect & re-hello on
 * server restart, 5-sample RTT clock sync, and typed event emitters.
 */
export class RoomClient<R extends Role> {
  private readonly role: R;
  private readonly socketFactory: () => TypedClientSocket;
  private readonly ackTimeoutMs: number;
  private readonly clockSyncSamples: number;
  private readonly listeners = new Set<() => void>();

  private socket: TypedClientSocket | null = null;
  private activeCredentials: UseRoomCredentials | null = null;
  private pendingConnectResolver: ((ack: HelloAck) => void) | null = null;
  private pendingConnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private serverDisconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private attemptId = 0;
  private hasSyncedClockThisConnection = false;
  private disposed = false;

  private snapshot: RoomClientSnapshot<R> = {
    view: null,
    status: 'idle',
    error: null,
    serverOffsetMs: 0,
    teamSession: null,
  };

  constructor(role: R, options: RoomClientOptions = {}) {
    this.role = role;
    this.socketFactory = options.socketFactory ?? createRoomSocket;
    this.ackTimeoutMs = options.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;
    this.clockSyncSamples = options.clockSyncSamples ?? 5;
  }

  getSnapshot(): RoomClientSnapshot<R> {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setSnapshot(patch: Partial<RoomClientSnapshot<R>>): void {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolvePendingConnect(ack: HelloAck): void {
    if (this.pendingConnectTimer !== null) {
      globalThis.clearTimeout(this.pendingConnectTimer);
      this.pendingConnectTimer = null;
    }
    const resolver = this.pendingConnectResolver;
    this.pendingConnectResolver = null;
    if (resolver) {
      resolver(ack);
    }
  }

  private clearServerDisconnectTimer(): void {
    if (this.serverDisconnectTimer !== null) {
      globalThis.clearTimeout(this.serverDisconnectTimer);
      this.serverDisconnectTimer = null;
    }
  }

  private ensureSocket(): TypedClientSocket {
    if (this.socket) return this.socket;

    const socket = this.socketFactory();
    this.socket = socket;

    socket.on('connect', () => {
      if (this.disposed || this.socket !== socket) return;
      this.clearServerDisconnectTimer();
      this.hasSyncedClockThisConnection = false;

      if (!this.activeCredentials) return;
      void this.performHello(socket, this.attemptId);
    });

    socket.on('disconnect', (reason) => {
      if (this.disposed || this.socket !== socket) return;
      this.hasSyncedClockThisConnection = false;

      if (!this.activeCredentials || reason === 'io client disconnect') {
        return;
      }

      this.setSnapshot({ status: 'reconnecting' });

      // Socket.IO does not auto-reconnect when the server explicitly kicks the socket.
      if (reason === 'io server disconnect') {
        this.clearServerDisconnectTimer();
        this.serverDisconnectTimer = globalThis.setTimeout(() => {
          this.serverDisconnectTimer = null;
          if (!this.disposed && this.socket === socket && this.activeCredentials && !socket.connected) {
            socket.connect();
          }
        }, SERVER_DISCONNECT_RETRY_MS);
      }
    });

    socket.on('connect_error', () => {
      if (this.disposed || this.socket !== socket) return;
      if (this.activeCredentials && this.snapshot.status !== 'error') {
        this.setSnapshot({ status: 'reconnecting' });
      }
    });

    socket.io.on('reconnect_attempt', () => {
      if (this.disposed || this.socket !== socket) return;
      if (this.activeCredentials && this.snapshot.status !== 'error') {
        this.setSnapshot({ status: 'reconnecting' });
      }
    });

    socket.on(SOCKET_EVENTS.TEAM_REVOKED, () => {
      if (this.role !== 'team' || this.disposed || this.socket !== socket) return;
      this.disconnect();
      this.setSnapshot({ status: 'error', error: 'Your table was removed. Join again to play.' });
    });

    socket.on(SOCKET_EVENTS.VIEW, (incoming: RoomView) => {
      if (this.disposed || this.socket !== socket) return;
      if (incoming.role !== this.role) return;

      const patch: Partial<RoomClientSnapshot<R>> = {
        view: incoming as ViewForRole<R>,
      };

      // Use snapshot serverNow as an immediate rough clock offset until RTT sync finishes.
      if (
        !this.hasSyncedClockThisConnection &&
        typeof incoming.serverNow === 'number' &&
        Number.isFinite(incoming.serverNow)
      ) {
        patch.serverOffsetMs = Math.round(incoming.serverNow - Date.now());
      }

      this.setSnapshot(patch);
    });

    return socket;
  }

  private async performHello(socket: TypedClientSocket, expectedAttemptId: number): Promise<void> {
    const creds = this.activeCredentials;
    if (!creds || !socket.connected) return;

    const payload = buildHelloPayload(this.role, creds);

    const ack = await new Promise<HelloAck>((resolve) => {
      let settled = false;
      const finish = (res: HelloAck) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        socket.off('disconnect', onDisconnect);
        resolve(res);
      };

      const onDisconnect = () =>
        finish({ ok: false, error: 'Connection lost during handshake' });
      const timer = globalThis.setTimeout(
        () => finish({ ok: false, error: 'Server did not respond to handshake' }),
        this.ackTimeoutMs,
      );
      socket.once('disconnect', onDisconnect);

      socket.emit(SOCKET_EVENTS.HELLO, payload, (response: HelloAck | undefined) => {
        if (response && typeof response.ok === 'boolean') {
          finish(response);
        } else {
          finish({ ok: false, error: 'Invalid handshake response from server' });
        }
      });
    });

    if (this.disposed || this.socket !== socket || this.attemptId !== expectedAttemptId) {
      return;
    }

    if (!ack.ok) {
      // If we lost transport mid-handshake, remain in reconnecting so Socket.IO retries.
      if (!socket.connected && this.activeCredentials) {
        this.setSnapshot({ status: 'reconnecting' });
        return;
      }

      // Server explicitly rejected credentials (bad PIN, taken name, unknown session).
      this.activeCredentials = null;
      this.setSnapshot({
        status: 'error',
        error: ack.error,
        ...(this.role === 'host' || /invalid team session|unknown room code/i.test(ack.error)
          ? { view: null, teamSession: null } : {}),
      });
      socket.disconnect();
      this.resolvePendingConnect(ack);
      return;
    }

    // Handshake succeeded!
    let nextTeamSession = this.snapshot.teamSession;
    if (this.role === 'team') {
      const teamId = ack.teamId ?? creds.teamId ?? nextTeamSession?.teamId;
      const secret = ack.secret ?? creds.secret ?? nextTeamSession?.secret;
      if (teamId && secret) {
        nextTeamSession = { teamId, secret };
        // Switch stored credentials to resume mode so automatic reconnects after a
        // Wi-Fi drop or server restart resume the same team without colliding on name.
        this.activeCredentials = {
          code: creds.code.trim().toUpperCase(),
          teamId,
          secret,
        };
      }
    }

    this.setSnapshot({
      status: 'live',
      error: null,
      teamSession: nextTeamSession,
    });
    this.resolvePendingConnect(ack);

    // Measure precise server clock offset in the background.
    void measureClockOffset(socket, this.clockSyncSamples).then((offsetMs) => {
      if (
        this.disposed ||
        this.socket !== socket ||
        !socket.connected ||
        this.attemptId !== expectedAttemptId
      ) {
        return;
      }
      this.hasSyncedClockThisConnection = true;
      this.setSnapshot({ serverOffsetMs: offsetMs });
    });
  }

  connect(credentials: UseRoomCredentials): Promise<HelloAck> {
    if (this.disposed) {
      return Promise.resolve({ ok: false, error: 'Room client has been disposed' });
    }

    // Cancel any previous pending connect promise.
    this.resolvePendingConnect({ ok: false, error: 'Superseded by a new connection attempt' });
    this.clearServerDisconnectTimer();

    const normalizedCode = credentials.code.trim().toUpperCase();
    const nextCreds: UseRoomCredentials = {
      ...credentials,
      code: normalizedCode,
    };
    this.activeCredentials = nextCreds;
    const currentAttempt = ++this.attemptId;

    const existingTeamSession =
      this.role === 'team' && nextCreds.teamId && nextCreds.secret
        ? { teamId: nextCreds.teamId.trim(), secret: nextCreds.secret.trim() }
        : this.snapshot.teamSession;

    this.setSnapshot({
      status: 'connecting',
      error: null,
      teamSession: existingTeamSession,
    });

    const socket = this.ensureSocket();

    return new Promise<HelloAck>((resolve) => {
      this.pendingConnectResolver = resolve;
      this.pendingConnectTimer = globalThis.setTimeout(() => {
        if (this.attemptId !== currentAttempt) return;
        this.resolvePendingConnect({
          ok: false,
          error: 'Could not reach the server. Still trying to reconnect…',
        });
      }, this.ackTimeoutMs);

      if (socket.connected) {
        void this.performHello(socket, currentAttempt);
      } else {
        socket.connect();
      }
    });
  }

  disconnect(): void {
    this.attemptId += 1;
    this.activeCredentials = null;
    this.hasSyncedClockThisConnection = false;
    this.clearServerDisconnectTimer();
    this.resolvePendingConnect({ ok: false, error: 'Disconnected' });

    if (this.socket) {
      this.socket.disconnect();
    }

    this.setSnapshot({
      view: null,
      status: 'idle',
      error: null,
      serverOffsetMs: 0,
      teamSession: null,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.attemptId += 1;
    this.activeCredentials = null;
    this.clearServerDisconnectTimer();
    this.resolvePendingConnect({ ok: false, error: 'Disposed' });

    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.off('reconnect_attempt');
      this.socket.disconnect();
      this.socket = null;
    }

    this.listeners.clear();
  }

  sendHostAction(action: HostAction): Promise<ActionAck> {
    const socket = this.socket;
    if (!socket || !socket.connected || this.snapshot.status !== 'live') {
      return Promise.resolve({ ok: false, error: 'Not connected to the room' });
    }

    return new Promise<ActionAck>((resolve) => {
      let settled = false;
      const finish = (res: ActionAck) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        socket.off('disconnect', onDisconnect);
        resolve(res);
      };

      const onDisconnect = () => finish({ ok: false, error: 'Connection lost' });
      const timer = globalThis.setTimeout(
        () => finish({ ok: false, error: 'Action timed out' }),
        this.ackTimeoutMs,
      );
      socket.once('disconnect', onDisconnect);

      socket.emit(SOCKET_EVENTS.HOST_ACTION, action, (ack: ActionAck | undefined) => {
        if (ack && typeof ack.ok === 'boolean') {
          finish(ack);
        } else {
          finish({ ok: false, error: 'Invalid server response' });
        }
      });
    });
  }

  sendAnswer(questionId: string, payload: unknown, final: boolean): Promise<TeamAnswerAck> {
    const socket = this.socket;
    if (!socket || !socket.connected || this.snapshot.status !== 'live') {
      return Promise.resolve({ ok: false, error: 'Not connected to the room' });
    }

    return new Promise<TeamAnswerAck>((resolve) => {
      let settled = false;
      const finish = (res: TeamAnswerAck) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        socket.off('disconnect', onDisconnect);
        resolve(res);
      };

      const onDisconnect = () => finish({ ok: false, error: 'Connection lost' });
      const timer = globalThis.setTimeout(
        () => finish({ ok: false, error: 'Submission timed out' }),
        this.ackTimeoutMs,
      );
      socket.once('disconnect', onDisconnect);

      socket.emit(
        SOCKET_EVENTS.TEAM_ANSWER,
        { questionId, payload, final },
        (ack: TeamAnswerAck | undefined) => {
          if (ack && typeof ack.ok === 'boolean') {
            finish(ack);
          } else {
            finish({ ok: false, error: 'Invalid server response' });
          }
        },
      );
    });
  }

  sendFocus(questionId: string, visible: boolean): void {
    const socket = this.socket;
    if (!socket || !socket.connected || this.snapshot.status !== 'live') return;
    socket.emit(SOCKET_EVENTS.TEAM_FOCUS, { questionId, visible });
  }
}

/**
 * Subscribe a surface (`'host'`, `'display'`, or `'team'`) to the live room snapshot
 * and obtain typed action/answer emitters.
 *
 * Pass `initialCredentials` to connect automatically on mount (e.g. display room code,
 * saved host PIN, or saved team session), or pass `null`/`undefined` and call `connect(...)`
 * after the user submits a PIN or join form.
 */
export function useRoom<R extends Role>(
  role: R,
  initialCredentials?: UseRoomCredentials | null,
): UseRoomResult<R> {
  // Extract primitive fields so inline object literals do not trigger reconnect loops.
  const initCode = initialCredentials?.code;
  const initPin = initialCredentials?.pin;
  const initName = initialCredentials?.name;
  const initTeamId = initialCredentials?.teamId;
  const initSecret = initialCredentials?.secret;
  const hasInitialCredentials = Boolean(
    initialCredentials && initCode && initCode.trim().length > 0,
  );

  const clientRef = useRef<RoomClient<R> | null>(null);
  const [snapshot, setSnapshot] = useState<RoomClientSnapshot<R>>(() => ({
    view: null,
    status: hasInitialCredentials ? 'connecting' : 'idle',
    error: null,
    serverOffsetMs: 0,
    teamSession: null,
  }));

  // Create and subscribe to RoomClient on mount; dispose cleanly on unmount or role change.
  useEffect(() => {
    const client = new RoomClient<R>(role);
    clientRef.current = client;
    setSnapshot(client.getSnapshot());

    const unsubscribe = client.subscribe(() => {
      setSnapshot(client.getSnapshot());
    });

    return () => {
      unsubscribe();
      client.dispose();
      if (clientRef.current === client) {
        clientRef.current = null;
      }
    };
  }, [role]);

  useEffect(() => {
    if (!hasInitialCredentials || !initCode) return;
    const client = clientRef.current;
    if (!client) return;

    void client.connect({
      code: initCode,
      ...(initPin !== undefined ? { pin: initPin } : {}),
      ...(initName !== undefined ? { name: initName } : {}),
      ...(initTeamId !== undefined ? { teamId: initTeamId } : {}),
      ...(initSecret !== undefined ? { secret: initSecret } : {}),
    });
  }, [role, hasInitialCredentials, initCode, initPin, initName, initTeamId, initSecret]);

  const connect = useCallback((credentials: UseRoomCredentials): Promise<HelloAck> => {
    const client = clientRef.current;
    if (!client) {
      return Promise.resolve({ ok: false, error: 'Room client not ready' });
    }
    return client.connect(credentials);
  }, []);

  const disconnect = useCallback(() => {
    clientRef.current?.disconnect();
  }, []);

  const sendHostAction = useCallback((action: HostAction): Promise<ActionAck> => {
    const client = clientRef.current;
    if (!client) {
      return Promise.resolve({ ok: false, error: 'Not connected to the room' });
    }
    return client.sendHostAction(action);
  }, []);

  const sendAnswer = useCallback(
    (questionId: string, payload: unknown, final: boolean): Promise<TeamAnswerAck> => {
      const client = clientRef.current;
      if (!client) {
        return Promise.resolve({ ok: false, error: 'Not connected to the room' });
      }
      return client.sendAnswer(questionId, payload, final);
    },
    [],
  );

  const sendFocus = useCallback((questionId: string, visible: boolean) => {
    clientRef.current?.sendFocus(questionId, visible);
  }, []);

  return {
    view: snapshot.view,
    status: snapshot.status,
    error: snapshot.error,
    serverOffsetMs: snapshot.serverOffsetMs,
    teamSession: snapshot.teamSession,
    connect,
    disconnect,
    sendHostAction,
    sendAnswer,
    sendFocus,
  };
}
