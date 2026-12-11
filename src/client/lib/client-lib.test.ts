import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server as SocketIOServer } from 'socket.io';
import { afterEach, describe, expect, it } from 'vitest';
import { BRAND } from '../../shared/brand';
import {
  SOCKET_EVENTS,
  type ActionAck,
  type ClientToServerEvents,
  type HelloAck,
  type HelloPayload,
  type ServerToClientEvents,
  type TeamAnswerAck,
} from '../../shared/protocol';
import type { ClockState, DisplayView, HostView, TeamView } from '../../shared/types';
import { createRoomSocket, fetchServerInfo, measureClockOffset } from './socket';
import {
  clearHostPin,
  clearTeamSession,
  loadHostPin,
  loadTeamSession,
  saveHostPin,
  saveTeamSession,
} from './storage';
import { computeCountdown } from './useCountdown';
import { RoomClient } from './useRoom';

// ---------------------------------------------------------------------------
// Minimal in-memory localStorage mock for Node test environment
// ---------------------------------------------------------------------------

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function makeBaseView(revision = 1) {
  return {
    roomCode: BRAND.defaultRoomCode,
    nightId: 'demo-night',
    nightTitle: `${BRAND.name} Demo Night`,
    venue: BRAND.defaultVenue,
    phase: 'lobby' as const,
    roundIndex: 0,
    roundCount: 5,
    questionIndex: 0,
    currentRound: null,
    questionMeta: null,
    clock: null,
    serverNow: Date.now(),
    revision,
  };
}

function makeDisplayView(revision = 1): DisplayView {
  return {
    ...makeBaseView(revision),
    role: 'display',
    teams: [],
    question: null,
    reveal: null,
    teamStatuses: [],
    teamResults: null,
    leaderboard: null,
    callouts: [],
  };
}

function makeHostView(revision = 1): HostView {
  return {
    ...makeBaseView(revision),
    role: 'host',
    showPromptOnPhones: false,
    runSheet: [],
    question: null,
    publicQuestion: null,
    reveal: null,
    teams: [],
    teamStatuses: [],
    answers: {},
    markings: {},
    leaderboard: [],
    adjustments: [],
    upcoming: {
      timing: 'next_press',
      beat: 'round_intro',
      title: 'Next',
      cue: 'Round rule',
    },
    callouts: [],
    scorecard: [],
    nextActionLabel: 'Start the night',
  };
}

function makeTeamView(teamId: string, name: string, revision = 1): TeamView {
  return {
    ...makeBaseView(revision),
    role: 'team',
    showPromptOnPhones: false,
    team: { id: teamId, name, connected: true },
    myScore: {
      teamId,
      teamName: name,
      rank: 1,
      total: 0,
      roundTotal: 0,
      adjustmentsTotal: 0,
    },
    question: null,
    reveal: null,
    myAnswer: null,
    myMarking: null,
    teamCount: 1,
    leaderboard: null,
    callouts: [],
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 6000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('storage helpers', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    }
  });

  it('safely returns null when window/localStorage is unavailable', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(loadHostPin()).toBeNull();
    expect(loadTeamSession('SQUIZ')).toBeNull();
    expect(() => saveHostPin('2468')).not.toThrow();
    expect(() => clearHostPin()).not.toThrow();
  });

  it('saves, trims, loads, and clears host PIN and team session case-insensitively', () => {
    const storage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: storage },
      configurable: true,
    });

    saveHostPin(' 2468 ');
    expect(loadHostPin()).toBe('2468');
    saveHostPin('   ');
    expect(loadHostPin()).toBeNull();

    saveTeamSession({
      roomCode: ' squiz ',
      teamId: 'team-1',
      secret: 'sec-123',
      name: 'Quizzy Rascals',
    });
    expect(loadTeamSession('SQUIZ')).toEqual({
      roomCode: 'SQUIZ',
      teamId: 'team-1',
      secret: 'sec-123',
      name: 'Quizzy Rascals',
    });

    // Rejects corrupt or mismatched entries
    storage.setItem('squiz:team-session:BAD', '{not-json');
    expect(loadTeamSession('BAD')).toBeNull();

    clearTeamSession('squiz');
    expect(loadTeamSession('SQUIZ')).toBeNull();
  });
});

describe('computeCountdown', () => {
  it('returns expired zero state when clock is null', () => {
    const value = computeCountdown(null, 0, 10_000);
    expect(value).toEqual({
      secondsLeft: 0,
      remainingMs: 0,
      fraction: 0,
      paused: false,
      urgent: false,
      expired: true,
    });
  });

  it('shows whole seconds, flags urgent in the last 5 seconds, and never goes negative', () => {
    const clock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: 30_000,
      durationMs: 30_000,
    };

    const at12s = computeCountdown(clock, 0, 18_000);
    expect(at12s.secondsLeft).toBe(12);
    expect(at12s.urgent).toBe(false);
    expect(at12s.expired).toBe(false);

    const at5s = computeCountdown(clock, 0, 25_001);
    expect(at5s.secondsLeft).toBe(5);
    expect(at5s.urgent).toBe(true);

    const at1s = computeCountdown(clock, 0, 29_500);
    expect(at1s.secondsLeft).toBe(1);
    expect(at1s.urgent).toBe(true);

    // Way past expiry: clamped at 0, never negative
    const past = computeCountdown(clock, 0, 999_999);
    expect(past.secondsLeft).toBe(0);
    expect(past.remainingMs).toBe(0);
    expect(past.expired).toBe(true);
    expect(past.urgent).toBe(false);
  });

  it('applies serverOffsetMs and handles paused clocks without negative values', () => {
    const clock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: 50_000,
      durationMs: 30_000,
    };

    // Server is 5000ms ahead of client clock
    const shifted = computeCountdown(clock, 5_000, 40_000);
    expect(shifted.secondsLeft).toBe(5);
    expect(shifted.urgent).toBe(true);

    const pausedClock: ClockState = {
      ...clock,
      pausedRemainingMs: -250,
    };
    const paused = computeCountdown(pausedClock, 0, 40_000);
    expect(paused.paused).toBe(true);
    expect(paused.secondsLeft).toBe(0);
    expect(paused.remainingMs).toBe(0);
    expect(paused.urgent).toBe(false);
  });
});

describe('fetchServerInfo fallback', () => {
  it('falls back to BRAND defaults when fetch fails', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    try {
      const info = await fetchServerInfo();
      expect(info.roomCode).toBe(BRAND.defaultRoomCode);
      expect(info.brandName).toBe(BRAND.name);
      expect(info.joinUrls[0]).toContain(`/play?room=${BRAND.defaultRoomCode}`);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('socket clock sync and RoomClient reconnect', () => {
  interface TestServer {
    port: number;
    url: string;
    hellos: HelloPayload[];
    close: () => Promise<void>;
  }

  async function startMockServer(opts: {
    port?: number;
    clockOffsetMs?: number;
    revision?: number;
    acceptPin?: string;
    onHostAction?: (action: unknown) => ActionAck;
    onTeamAnswer?: (payload: unknown) => TeamAnswerAck;
    onTeamFocus?: (payload: unknown) => void;
  } = {}): Promise<TestServer> {
    const httpServer = http.createServer();
    const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer);
    const hellos: HelloPayload[] = [];
    const clockOffsetMs = opts.clockOffsetMs ?? 0;
    const revision = opts.revision ?? 1;

    io.on('connection', (socket) => {
      socket.on(SOCKET_EVENTS.TIME_SYNC, (payload, ack) => {
        ack?.({ t0: payload.t0, serverNow: Date.now() + clockOffsetMs });
      });

      socket.on(SOCKET_EVENTS.HELLO, (payload, ack) => {
        hellos.push(payload);
        if (payload.role === 'host') {
          if (opts.acceptPin && payload.pin !== opts.acceptPin) {
            ack?.({ ok: false, error: 'Invalid host PIN' });
            return;
          }
          ack?.({ ok: true });
          socket.emit(SOCKET_EVENTS.VIEW, makeHostView(revision));
          return;
        }
        if (payload.role === 'display') {
          ack?.({ ok: true });
          socket.emit(SOCKET_EVENTS.VIEW, makeDisplayView(revision));
          return;
        }
        const teamId = payload.teamId ?? 'team-99';
        const secret = payload.secret ?? 'secret-abc';
        ack?.({ ok: true, teamId, secret });
        socket.emit(SOCKET_EVENTS.VIEW, makeTeamView(teamId, payload.name ?? 'Quizzy Rascals', revision));
      });

      socket.on(SOCKET_EVENTS.HOST_ACTION, (action, ack) => {
        ack?.(opts.onHostAction ? opts.onHostAction(action) : { ok: true });
      });

      socket.on(SOCKET_EVENTS.TEAM_ANSWER, (payload, ack) => {
        ack?.(opts.onTeamAnswer ? opts.onTeamAnswer(payload) : { ok: true, feedback: { accepted: true } });
      });

      socket.on(SOCKET_EVENTS.TEAM_FOCUS, (payload) => {
        opts.onTeamFocus?.(payload);
      });
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(opts.port ?? 0, '127.0.0.1', resolve);
    });
    const port = (httpServer.address() as AddressInfo).port;

    return {
      port,
      url: `http://127.0.0.1:${port}`,
      hellos,
      close: async () => {
        await io.close();
        if (httpServer.listening) {
          await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }
      },
    };
  }

  it('measures clock offset accurately via 5-sample median RTT', async () => {
    const server = await startMockServer({ clockOffsetMs: 2500 });
    const socket = createRoomSocket(server.url);
    try {
      await new Promise<void>((resolve) => {
        socket.once('connect', resolve);
        socket.connect();
      });
      const offset = await measureClockOffset(socket, 5);
      expect(offset).toBeGreaterThan(2200);
      expect(offset).toBeLessThan(2800);
    } finally {
      socket.disconnect();
      await server.close();
    }
  });

  it('exposes connecting -> live -> reconnecting -> live across a real server restart and resumes team session', async () => {
    let server = await startMockServer({ revision: 1 });
    const port = server.port;
    const url = server.url;

    const client = new RoomClient('team', {
      socketFactory: () => createRoomSocket(url),
      ackTimeoutMs: 4000,
      clockSyncSamples: 3,
    });

    const statuses: string[] = [];
    const unsub = client.subscribe(() => {
      const s = client.getSnapshot().status;
      if (statuses[statuses.length - 1] !== s) statuses.push(s);
    });

    try {
      const ack: HelloAck = await client.connect({ code: 'squiz', name: 'Quizzy Rascals' });
      expect(ack).toEqual({ ok: true, teamId: 'team-99', secret: 'secret-abc' });

      await waitFor(() => client.getSnapshot().view?.revision === 1);
      expect(client.getSnapshot().status).toBe('live');
      expect(client.getSnapshot().teamSession).toEqual({
        teamId: 'team-99',
        secret: 'secret-abc',
      });

      const answerAck = await client.sendAnswer('q1', { text: 'Melbourne' }, true);
      expect(answerAck).toEqual({ ok: true, feedback: { accepted: true } });

      // Simulate server crash/restart on the same port.
      await server.close();
      await waitFor(() => client.getSnapshot().status === 'reconnecting');
      // Last view remains available while reconnecting.
      expect(client.getSnapshot().view?.revision).toBe(1);

      // Restart server on the same port with a newer snapshot revision.
      server = await startMockServer({ port, revision: 2 });
      await waitFor(() => client.getSnapshot().status === 'live' && client.getSnapshot().view?.revision === 2);

      // Verify reconnect resumed with teamId + secret rather than fresh name join.
      expect(server.hellos[0]).toEqual({
        code: 'SQUIZ',
        role: 'team',
        teamId: 'team-99',
        secret: 'secret-abc',
      });
      expect(statuses).toContain('connecting');
      expect(statuses).toContain('live');
      expect(statuses).toContain('reconnecting');
    } finally {
      unsub();
      client.dispose();
      await server.close();
    }
  });

  it('transitions to error on rejected host PIN and succeeds with valid PIN + host actions', async () => {
    const receivedActions: unknown[] = [];
    const server = await startMockServer({
      acceptPin: '2468',
      onHostAction: (action) => {
        receivedActions.push(action);
        return { ok: true };
      },
    });

    const client = new RoomClient('host', {
      socketFactory: () => createRoomSocket(server.url),
      ackTimeoutMs: 4000,
      clockSyncSamples: 2,
    });

    try {
      const bad = await client.connect({ code: 'SQUIZ', pin: '0000' });
      expect(bad).toEqual({ ok: false, error: 'Invalid host PIN' });
      expect(client.getSnapshot().status).toBe('error');
      expect(client.getSnapshot().error).toBe('Invalid host PIN');

      const good = await client.connect({ code: 'SQUIZ', pin: '2468' });
      expect(good).toEqual({ ok: true });
      await waitFor(() => client.getSnapshot().status === 'live' && client.getSnapshot().view !== null);

      const actionAck = await client.sendHostAction({ type: 'ADVANCE' });
      expect(actionAck).toEqual({ ok: true });
      expect(receivedActions).toEqual([{ type: 'ADVANCE' }]);
    } finally {
      client.dispose();
      await server.close();
    }
  });
});
