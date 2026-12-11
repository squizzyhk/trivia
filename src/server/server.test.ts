import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as createClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { BRAND } from '../shared/brand';
import { DEMO_NIGHT } from '../shared/content/demo-night';
import {
  type ActionAck,
  type ClientToServerEvents,
  type HelloAck,
  type ServerInfo,
  type ServerToClientEvents,
  SOCKET_EVENTS,
  type TeamAnswerAck,
  type TimeSyncAck,
} from '../shared/protocol';
import type { RoomView } from '../shared/types';
import { resolveServerConfig, startTriviaServer, type TriviaServerHandle } from './index';
import { resolveHostPin } from './host-pin';

type TestClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const openServers: TriviaServerHandle[] = [];
const openSockets: TestClientSocket[] = [];
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squiz-server-test-'));
  tempDirs.push(dir);
  return dir;
}

function connectClient(url: string): Promise<TestClientSocket> {
  return new Promise((resolve, reject) => {
    const socket: TestClientSocket = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    openSockets.push(socket);
    const onConnect = () => {
      socket.off('connect_error', onError);
      resolve(socket);
    };
    const onError = (err: Error) => {
      socket.off('connect', onConnect);
      reject(err);
    };
    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });
}

function nextView(socket: TestClientSocket, timeoutMs = 2000): Promise<RoomView> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(SOCKET_EVENTS.VIEW, onView);
      reject(new Error('Timed out waiting for view'));
    }, timeoutMs);
    const onView = (view: RoomView) => {
      clearTimeout(timer);
      resolve(view);
    };
    socket.once(SOCKET_EVENTS.VIEW, onView);
  });
}

function waitForView(
  socket: TestClientSocket,
  predicate: (view: RoomView) => boolean,
  timeoutMs = 2000,
): Promise<RoomView> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(SOCKET_EVENTS.VIEW, onView);
      reject(new Error('Timed out waiting for matching view'));
    }, timeoutMs);
    const onView = (view: RoomView) => {
      if (predicate(view)) {
        clearTimeout(timer);
        socket.off(SOCKET_EVENTS.VIEW, onView);
        resolve(view);
      }
    };
    socket.on(SOCKET_EVENTS.VIEW, onView);
  });
}

function emitRawAck<T>(socket: TestClientSocket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ack on ${event}`)), 2000);
    (socket as unknown as { emit: (ev: string, data: unknown, cb: (res: T) => void) => void }).emit(
      event,
      payload,
      (res: T) => {
        clearTimeout(timer);
        resolve(res);
      },
    );
  });
}

afterEach(async () => {
  while (openSockets.length > 0) {
    const s = openSockets.pop()!;
    s.disconnect();
  }
  while (openServers.length > 0) {
    const srv = openServers.pop()!;
    await srv.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('T04 Server (in-process HTTP + Socket.IO)', () => {
  it('keeps the generated PIN local across restarts and throttles failed authentication across sockets', async () => {
    const dataDir = makeTempDir();
    const pin = resolveHostPin(undefined, dataDir, true);
    expect(pin).toMatch(/^\d{6}$/);
    expect(resolveHostPin(undefined, dataDir, true)).toBe(pin);
    let now = 1000;
    const server = await startTriviaServer({ port: 0, roomCode: 'SQUIZ', hostPin: pin, now: () => now, dataDir, quiet: true });
    openServers.push(server);
    const client = await connectClient(server.url);
    for (let i = 0; i < 5; i++) {
      expect((await emitRawAck<HelloAck>(client, SOCKET_EVENTS.HELLO, { role: 'host', code: 'SQUIZ', pin: 'invalid' })).ok).toBe(false);
    }
    const next = await connectClient(server.url);
    const login = () => emitRawAck<HelloAck>(next, SOCKET_EVENTS.HELLO, { role: 'host', code: 'SQUIZ', pin });
    expect(await login()).toMatchObject({ ok: false, error: expect.stringMatching(/too many/i) });
    now += 60_001;
    expect(await login()).toEqual({ ok: true });
    expect(await (await fetch(`${server.url}/api/info`)).json()).not.toHaveProperty('hostPin');
  });

  it('connects host, display, and 2 teams with correct audience views and REST endpoints', async () => {
    const dataDir = makeTempDir();
    const server = await startTriviaServer({
      port: 0,
      roomCode: 'SQUIZ',
      hostPin: '4321',
      dataDir,
      publicUrl: 'https://quiz.example.com',
      quiet: true,
    });
    openServers.push(server);

    // Verify /api/health and /api/info
    const healthRes = await fetch(`${server.url}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const infoRes = await fetch(`${server.url}/api/info`);
    expect(infoRes.status).toBe(200);
    const info = (await infoRes.json()) as ServerInfo;
    expect(info).toEqual({
      roomCode: 'SQUIZ',
      joinUrls: ['https://quiz.example.com/play?room=SQUIZ'],
      brandName: BRAND.name,
    });

    const [host, display, team1, team2] = await Promise.all([
      connectClient(server.url),
      connectClient(server.url),
      connectClient(server.url),
      connectClient(server.url),
    ]);

    const hostViewP = nextView(host);
    const hostAck = await emitRawAck<HelloAck>(host, SOCKET_EVENTS.HELLO, {
      code: 'squiz',
      role: 'host',
      pin: '4321',
    });
    expect(hostAck).toEqual({ ok: true });
    const hostView = await hostViewP;
    expect(hostView.role).toBe('host');
    expect(hostView.roomCode).toBe('SQUIZ');

    const displayViewP = nextView(display);
    const displayAck = await emitRawAck<HelloAck>(display, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'display',
    });
    expect(displayAck).toEqual({ ok: true });
    const displayView = await displayViewP;
    expect(displayView.role).toBe('display');
    expect(displayView.question).toBeNull();
    expect(displayView.reveal).toBeNull();

    const team1ViewP = nextView(team1);
    const team1Ack = await emitRawAck<HelloAck>(team1, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'Quizzy Rascals',
    });
    expect(team1Ack.ok).toBe(true);
    if (!team1Ack.ok) throw new Error('expected ok');
    expect(team1Ack.teamId).toBeTruthy();
    expect(team1Ack.secret).toBeTruthy();
    const team1View = await team1ViewP;
    expect(team1View.role).toBe('team');
    if (team1View.role === 'team') {
      expect(team1View.team.name).toBe('Quizzy Rascals');
      expect(team1View.teamCount).toBe(1);
    }

    const hostSeesTeam2P = waitForView(
      host,
      (v) => v.role === 'host' && v.teams.length === 2,
    );
    const displaySeesTeam2P = waitForView(
      display,
      (v) => v.role === 'display' && v.teams.length === 2,
    );
    const team2ViewP = nextView(team2);

    const team2Ack = await emitRawAck<HelloAck>(team2, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'The Squizzards',
    });
    expect(team2Ack.ok).toBe(true);

    const [team2View, hostAfter2, displayAfter2] = await Promise.all([
      team2ViewP,
      hostSeesTeam2P,
      displaySeesTeam2P,
    ]);
    expect(team2View.role).toBe('team');
    if (team2View.role === 'team') {
      expect(team2View.team.name).toBe('The Squizzards');
      expect(team2View.teamCount).toBe(2);
    }
    if (hostAfter2.role === 'host') {
      expect(hostAfter2.teams.map((t) => t.name)).toEqual(['Quizzy Rascals', 'The Squizzards']);
    }
    if (displayAfter2.role === 'display') {
      expect(displayAfter2.teams.map((t) => t.name)).toEqual(['Quizzy Rascals', 'The Squizzards']);
    }

    // time:sync returns serverNow and echoes t0
    const syncRes = await emitRawAck<TimeSyncAck>(team1, SOCKET_EVENTS.TIME_SYNC, {
      t0: 1234567890,
    });
    expect(syncRes.t0).toBe(1234567890);
    expect(typeof syncRes.serverNow).toBe('number');
    expect(Math.abs(syncRes.serverNow - Date.now())).toBeLessThan(5000);
  });

  it('refuses wrong PIN, wrong room code, unauthorized host:action, and malformed payloads without crashing', async () => {
    const dataDir = makeTempDir();
    const server = await startTriviaServer({
      port: 0,
      roomCode: 'SQUIZ',
      hostPin: '2468',
      dataDir,
      quiet: true,
    });
    openServers.push(server);

    const [badHost, team, display, unauth] = await Promise.all([
      connectClient(server.url),
      connectClient(server.url),
      connectClient(server.url),
      connectClient(server.url),
    ]);

    // Wrong PIN refused
    const wrongPin = await emitRawAck<HelloAck>(badHost, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'host',
      pin: '0000',
    });
    expect(wrongPin.ok).toBe(false);

    // Wrong room code refused
    const wrongRoom = await emitRawAck<HelloAck>(badHost, SOCKET_EVENTS.HELLO, {
      code: 'NOPE',
      role: 'host',
      pin: '2468',
    });
    expect(wrongRoom.ok).toBe(false);

    // Join as team and display
    const teamJoin = await emitRawAck<HelloAck>(team, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'Les Quizerables',
    });
    expect(teamJoin.ok).toBe(true);

    const displayJoin = await emitRawAck<HelloAck>(display, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'display',
    });
    expect(displayJoin.ok).toBe(true);

    // Team cannot send host:action
    const teamHostAction = await emitRawAck<ActionAck>(team, SOCKET_EVENTS.HOST_ACTION, {
      type: 'ADVANCE',
    });
    expect(teamHostAction.ok).toBe(false);

    // Display cannot send host:action or team:answer
    const displayHostAction = await emitRawAck<ActionAck>(display, SOCKET_EVENTS.HOST_ACTION, {
      type: 'ADVANCE',
    });
    expect(displayHostAction.ok).toBe(false);

    const displayAnswer = await emitRawAck<TeamAnswerAck>(display, SOCKET_EVENTS.TEAM_ANSWER, {
      questionId: DEMO_NIGHT.rounds[0].questions[0].id,
      payload: { text: '25' },
      final: true,
    });
    expect(displayAnswer.ok).toBe(false);

    // Unauthenticated socket cannot send host:action
    const unauthAction = await emitRawAck<ActionAck>(unauth, SOCKET_EVENTS.HOST_ACTION, {
      type: 'ADVANCE',
    });
    expect(unauthAction.ok).toBe(false);

    // Malformed payloads are refused gracefully without crashing
    expect((await emitRawAck<HelloAck>(unauth, SOCKET_EVENTS.HELLO, null)).ok).toBe(false);
    expect(
      (await emitRawAck<HelloAck>(unauth, SOCKET_EVENTS.HELLO, { role: 'team', code: 'SQUIZ' })).ok,
    ).toBe(false);
    expect(
      (
        await emitRawAck<HelloAck>(unauth, SOCKET_EVENTS.HELLO, {
          role: 'team',
          code: 'SQUIZ',
          name: 'X',
        })
      ).ok,
    ).toBe(false);
    expect(
      (await emitRawAck<TeamAnswerAck>(team, SOCKET_EVENTS.TEAM_ANSWER, { bad: true })).ok,
    ).toBe(false);

    // Malformed fire-and-forget team:focus and time:sync do not crash server
    (team as unknown as { emit: (ev: string, data: unknown) => void }).emit(
      SOCKET_EVENTS.TEAM_FOCUS,
      { questionId: 123, visible: 'nope' },
    );
    (team as unknown as { emit: (ev: string, data: unknown) => void }).emit(
      SOCKET_EVENTS.TIME_SYNC,
      { t0: 'not-a-number' },
    );

    // Authenticate real host and send malformed host:action, then valid host:action
    const goodHostAck = await emitRawAck<HelloAck>(badHost, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'host',
      pin: '2468',
    });
    expect(goodHostAck.ok).toBe(true);

    const badHostAction = await emitRawAck<ActionAck>(badHost, SOCKET_EVENTS.HOST_ACTION, {
      type: 'ADD_TIME',
      seconds: -10,
    });
    expect(badHostAction.ok).toBe(false);

    const validAdvance = await emitRawAck<ActionAck>(badHost, SOCKET_EVENTS.HOST_ACTION, {
      type: 'ADVANCE',
    });
    expect(validAdvance).toEqual({ ok: true });
    expect(server.roomHost.getState().phase).toBe('round_intro');
  });

  it('reconnects a team using teamId and secret, tracks away focus, and runs the per-room clock timer with pause/resume', async () => {
    const dataDir = makeTempDir();
    let now = 10_000;
    const firstQuestionId = DEMO_NIGHT.rounds[0].questions[0].id;
    const server = await startTriviaServer({
      port: 0,
      roomCode: 'SQUIZ',
      hostPin: '2468',
      clockScale: 0.005, // 30s * 0.005 = 150ms stage
      stageExpiryGraceMs: 0,
      now: () => now,
      dataDir,
      quiet: true,
    });
    openServers.push(server);

    const host = await connectClient(server.url);
    expect(
      await emitRawAck<HelloAck>(host, SOCKET_EVENTS.HELLO, {
        code: 'SQUIZ',
        role: 'host',
        pin: '2468',
      }),
    ).toEqual({ ok: true });

    const teamFirst = await connectClient(server.url);
    const joinAck = await emitRawAck<HelloAck>(teamFirst, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'Agatha Quiztie',
    });
    expect(joinAck.ok).toBe(true);
    if (!joinAck.ok || !joinAck.teamId || !joinAck.secret) throw new Error('expected team creds');
    const { teamId, secret } = joinAck;

    // Disconnect marks team disconnected
    const hostSeesDisconnectP = waitForView(
      host,
      (v) => v.role === 'host' && v.teams.some((t) => t.id === teamId && !t.connected),
    );
    teamFirst.disconnect();
    await hostSeesDisconnectP;

    // Wrong secret refused
    const teamRetry = await connectClient(server.url);
    const badResume = await emitRawAck<HelloAck>(teamRetry, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      teamId,
      secret: 'wrong-secret',
    });
    expect(badResume.ok).toBe(false);

    // Valid teamId + secret resumes same team (with lobby rename)
    const hostSeesReconnectP = waitForView(
      host,
      (v) =>
        v.role === 'host' &&
        v.teams.some((t) => t.id === teamId && t.connected && t.name === 'Agatha Returns'),
    );
    const teamResumeViewP = nextView(teamRetry);
    const goodResume = await emitRawAck<HelloAck>(teamRetry, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      teamId,
      secret,
      name: 'Agatha Returns',
    });
    expect(goodResume).toEqual({ ok: true, teamId, secret });
    const [resumeView] = await Promise.all([teamResumeViewP, hostSeesReconnectP]);
    expect(resumeView.role).toBe('team');
    if (resumeView.role === 'team') {
      expect(resumeView.team.id).toBe(teamId);
      expect(resumeView.team.name).toBe('Agatha Returns');
    }

    // Advance lobby -> round_intro -> question_ready -> question_open (150ms timer)
    await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE' });
    await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE' });
    await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE' });
    expect(server.roomHost.getState().phase).toBe('question_open');

    // Pause clock immediately — should prevent expiry while paused
    expect(
      await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, { type: 'PAUSE_CLOCK' }),
    ).toEqual({ ok: true });

    // Team sends away signal + answer while question is open
    const hostSeesAwayP = waitForView(
      host,
      (v) => v.role === 'host' && v.teams.some((t) => t.id === teamId && t.awayCount === 1),
    );
    teamRetry.emit(SOCKET_EVENTS.TEAM_FOCUS, { questionId: firstQuestionId, visible: false });
    await hostSeesAwayP;

    const answerAck = await emitRawAck<TeamAnswerAck>(teamRetry, SOCKET_EVENTS.TEAM_ANSWER, {
      questionId: firstQuestionId,
      payload: { text: '25' },
      final: true,
    });
    expect(answerAck.ok).toBe(true);

    // Wait longer than stage duration while paused: must stay question_open
    now += 200;
    await new Promise((r) => setTimeout(r, 200));
    expect(server.roomHost.getState().phase).toBe('question_open');

    // Resume clock -> timer fires STAGE_EXPIRED and broadcasts question_locked
    const lockedBroadcastP = waitForView(
      teamRetry,
      (v) => v.phase === 'question_locked',
      1500,
    );
    expect(
      await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, { type: 'RESUME_CLOCK' }),
    ).toEqual({ ok: true });

    now += 151;
    const lockedView = await lockedBroadcastP;
    expect(lockedView.phase).toBe('question_locked');
    expect(server.roomHost.getState().phase).toBe('question_locked');
  });

  it('restores room state and teams from .data/ across server restarts', async () => {
    const dataDir = makeTempDir();

    // First server instance
    const server1 = await startTriviaServer({
      port: 0,
      roomCode: 'SQUIZ',
      hostPin: '2468',
      dataDir,
      snapshotDebounceMs: 250,
      quiet: true,
    });
    openServers.push(server1);

    const host1 = await connectClient(server1.url);
    const team1 = await connectClient(server1.url);

    await emitRawAck<HelloAck>(host1, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'host',
      pin: '2468',
    });
    const joinAck = await emitRawAck<HelloAck>(team1, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'Quizzy Rascals',
    });
    expect(joinAck.ok).toBe(true);
    if (!joinAck.ok || !joinAck.teamId || !joinAck.secret) throw new Error('expected team creds');
    const { teamId, secret } = joinAck;

    await emitRawAck<ActionAck>(host1, SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE' });
    await emitRawAck<ActionAck>(host1, SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE' });
    expect(server1.roomHost.getState().phase).toBe('question_ready');

    // Close first server immediately (flushes pending debounced snapshot to .data/)
    host1.disconnect();
    team1.disconnect();
    await server1.close();
    openServers.pop();

    // Restart second server pointing at the same .data/ directory
    const server2 = await startTriviaServer({
      port: 0,
      roomCode: 'SQUIZ',
      hostPin: '2468',
      dataDir,
      quiet: true,
    });
    openServers.push(server2);

    expect(server2.roomHost.restoredFromSnapshot).toBe(true);
    expect(server2.roomHost.getState().phase).toBe('question_ready');
    expect(server2.roomHost.getState().teams[teamId]?.name).toBe('Quizzy Rascals');
    expect(server2.roomHost.getState().teams[teamId]?.connected).toBe(false);

    // Team reconnects to restarted server with its saved teamId + secret
    const team2 = await connectClient(server2.url);
    const viewP = nextView(team2);
    const resumeAck = await emitRawAck<HelloAck>(team2, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      teamId,
      secret,
    });
    expect(resumeAck).toEqual({ ok: true, teamId, secret });
    const view = await viewP;
    expect(view.role).toBe('team');
    expect(view.phase).toBe('question_ready');
    if (view.role === 'team') {
      expect(view.team.id).toBe(teamId);
      expect(view.team.name).toBe('Quizzy Rascals');
    }
  });

  it('prunes removed team sockets and serves static SPA assets in --prod mode', async () => {
    const dataDir = makeTempDir();
    const clientDistDir = makeTempDir();
    fs.writeFileSync(path.join(clientDistDir, 'index.html'), '<!doctype html><title>SPA</title>');
    fs.writeFileSync(path.join(clientDistDir, 'asset.txt'), 'static-ok');

    const cfg = resolveServerConfig(
      {
        PORT: '4040',
        SQUIZ_ROOM_CODE: 'pub42',
        SQUIZ_HOST_PIN: '9999',
        SQUIZ_CLOCK_SCALE: '0.25',
        SQUIZ_PUBLIC_URL: 'https://venue.example.com',
      },
      ['node', 'index.ts', '--prod'],
    );
    expect(cfg.isProd).toBe(true);
    expect(cfg.port).toBe(4040);
    expect(cfg.roomCode).toBe('PUB42');
    expect(cfg.hostPin).toBe('9999');
    expect(cfg.clockScale).toBe(0.25);
    expect(cfg.publicUrl).toBe('https://venue.example.com');

    const server = await startTriviaServer({
      port: 0,
      isProd: true,
      clientDistDir,
      roomCode: 'SQUIZ',
      hostPin: '2468',
      dataDir,
      quiet: true,
    });
    openServers.push(server);

    // Static asset, SPA fallback, API routes, and unknown API 404
    const assetRes = await fetch(`${server.url}/asset.txt`);
    expect(assetRes.status).toBe(200);
    expect(await assetRes.text()).toBe('static-ok');

    const spaRes = await fetch(`${server.url}/host`);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toContain('<title>SPA</title>');

    const missingApiRes = await fetch(`${server.url}/api/does-not-exist`);
    expect(missingApiRes.status).toBe(404);

    // REMOVE_TEAM revokes removed team's ability to submit answers
    const [host, team] = await Promise.all([
      connectClient(server.url),
      connectClient(server.url),
    ]);
    await emitRawAck<HelloAck>(host, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'host',
      pin: '2468',
    });
    const joinAck = await emitRawAck<HelloAck>(team, SOCKET_EVENTS.HELLO, {
      code: 'SQUIZ',
      role: 'team',
      name: 'Booted Table',
    });
    expect(joinAck.ok).toBe(true);
    if (!joinAck.ok || !joinAck.teamId) throw new Error('expected teamId');

    expect(
      await emitRawAck<ActionAck>(host, SOCKET_EVENTS.HOST_ACTION, {
        type: 'REMOVE_TEAM',
        teamId: joinAck.teamId,
      }),
    ).toEqual({ ok: true });

    const answerAfterRemove = await emitRawAck<TeamAnswerAck>(team, SOCKET_EVENTS.TEAM_ANSWER, {
      questionId: DEMO_NIGHT.rounds[0].questions[0].id,
      payload: { text: '25' },
      final: true,
    });
    expect(answerAfterRemove.ok).toBe(false);
  });
});
