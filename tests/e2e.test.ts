import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as createClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildBotProfiles,
  DEFAULT_BOT_NAMES,
  parseBotCliArgs,
  startBotFleet,
  type BotFleetHandle,
} from '../scripts/bots';
import { startTriviaServer, type TriviaServerHandle } from '../src/server/index';
import { BRAND } from '../src/shared/brand';
import { DEMO_NIGHT } from '../src/shared/content/demo-night';
import {
  type ActionAck,
  type ClientToServerEvents,
  type HelloAck,
  type ServerInfo,
  type ServerToClientEvents,
  SOCKET_EVENTS,
  stepKey,
} from '../src/shared/protocol';
import type {
  DisplayView,
  HostView,
  Question,
  RoomView,
  TeamScore,
  TeamView,
} from '../src/shared/types';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const openServers: TriviaServerHandle[] = [];
const openSockets: TestSocket[] = [];
const openFleets: BotFleetHandle[] = [];
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squiz-e2e-'));
  tempDirs.push(dir);
  return dir;
}

class ViewTracker<V extends RoomView> {
  latest: V | null = null;
  readonly history: V[] = [];
  private waiters: Array<{
    predicate: (view: V) => boolean;
    resolve: (view: V) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  constructor(
    socket: TestSocket,
    private readonly role: V['role'],
  ) {
    socket.on(SOCKET_EVENTS.VIEW, (view) => {
      if (view.role !== this.role) return;
      const typed = view as V;
      this.latest = typed;
      this.history.push(typed);
      this.flush();
    });
  }

  waitFor(
    predicate: (view: V) => boolean,
    description: string,
    timeoutMs = 15_000,
  ): Promise<V> {
    if (this.latest && predicate(this.latest)) {
      return Promise.resolve(this.latest);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.resolve !== resolve);
        reject(
          new Error(
            `Timed out waiting for ${description} (role=${this.role}, phase=${this.latest?.phase}, rev=${this.latest?.revision})`,
          ),
        );
      }, timeoutMs);
      this.waiters.push({ predicate, resolve, reject, timer });
    });
  }

  private flush(): void {
    if (!this.latest) return;
    const current = this.latest;
    const remaining: typeof this.waiters = [];
    for (const waiter of this.waiters) {
      if (waiter.predicate(current)) {
        clearTimeout(waiter.timer);
        waiter.resolve(current);
      } else {
        remaining.push(waiter);
      }
    }
    this.waiters = remaining;
  }

  dispose(): void {
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
    }
    this.waiters = [];
  }
}

function connectSocket(url: string): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const socket: TestSocket = createClient(url, {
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

function emitHello(
  socket: TestSocket,
  payload:
    | { code: string; role: 'host'; pin: string }
    | { code: string; role: 'display' },
): Promise<HelloAck> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('hello ack timed out')), 5000);
    socket.emit(SOCKET_EVENTS.HELLO, payload, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function emitHostAdvance(socket: TestSocket, expectedStep?: string): Promise<ActionAck> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('host:action ack timed out')), 5000);
    socket.emit(SOCKET_EVENTS.HOST_ACTION, { type: 'ADVANCE', expectedStep }, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function indexQuestions(): Map<string, Question> {
  const map = new Map<string, Question>();
  for (const round of DEMO_NIGHT.rounds) {
    for (const q of round.questions) {
      map.set(q.id, q);
    }
  }
  return map;
}

/**
 * Independently verified expected points per question for the 4 canonical bots
 * across the entire DEMO_NIGHT (5 rounds, 11 questions, max 47).
 */
const EXPECTED_QUESTION_POINTS: Record<string, Record<string, number>> = {
  // Round 1: Quick Squiz (2 pts each, max 6)
  'q1-classic': {
    'Quizzy Rascals': 2, // exact "25"
    'Les Quizerables': 2, // accepted "twenty-five"
    'Agatha Quiztie': 0, // numeric mismatch "26"
    'The Squizzards': 2, // unlocked draft "twenty five" finalised on clock expiry
  },
  'q1-classic-2': {
    'Quizzy Rascals': 2, // exact "International orange"
    'Les Quizerables': 2, // fuzzy dist-1 "Ornge"
    'Agatha Quiztie': 2, // exact "Orange"
    'The Squizzards': 0, // wrong "Black"
  },
  'q1-classic-3': {
    'Quizzy Rascals': 2, // exact "Melbourne"
    'Les Quizerables': 0, // wrong "Adelaide"
    'Agatha Quiztie': 2, // fuzzy dist-1 "Melborne"
    'The Squizzards': 0, // wrong "Sydney"
  },
  // Round 2: Slow Reveal (5-3-2-1, max 10)
  'q2-clues': {
    'Quizzy Rascals': 5, // clue 1
    'Les Quizerables': 3, // clue 2
    'Agatha Quiztie': 2, // clue 3
    'The Squizzards': 0, // wrong early lock on clue 1
  },
  'q2-clues-2': {
    'Quizzy Rascals': 3, // clue 2
    'Les Quizerables': 0, // wrong early lock on clue 1
    'Agatha Quiztie': 5, // clue 1
    'The Squizzards': 1, // unlocked draft on clue 3 finalised at clue 4 expiry
  },
  // Round 3: The Wall (1 per group + 2 clear bonus, max 6)
  'q3-wall': {
    'Quizzy Rascals': 6, // 4/4 clean sweep (3 found + 4th auto-completed)
    'Les Quizerables': 6, // 1 wrong red herring, then 4/4 clear
    'Agatha Quiztie': 2, // 2/4 found, then 4 wrong -> frozen
    'The Squizzards': 0, // 0/4 found, 4 wrong -> frozen
  },
  // Round 4: Timeline (5/3/1/0 by LIS, max 10)
  'q4-chrono': {
    'Quizzy Rascals': 5, // 0 out
    'Les Quizerables': 1, // 2 out
    'Agatha Quiztie': 3, // 1 out
    'The Squizzards': 0, // reversed (4 out)
  },
  'q4-chrono-2': {
    'Quizzy Rascals': 3, // 1 out
    'Les Quizerables': 5, // 0 out
    'Agatha Quiztie': 5, // 0 out
    'The Squizzards': 1, // 2 out
  },
  // Round 5: Pin Drop (5/3/2/1/0 by great-circle km, max 15)
  'q5-map': {
    'Quizzy Rascals': 5, // ~33 km from Uluru
    'Les Quizerables': 3, // ~340 km (Alice Springs)
    'Agatha Quiztie': 2, // ~622 km
    'The Squizzards': 0, // >2,100 km (Sydney)
  },
  'q5-map-2': {
    'Quizzy Rascals': 5, // ~16 km from Fremantle
    'Les Quizerables': 1, // ~1,197 km
    'Agatha Quiztie': 5, // ~14 km
    'The Squizzards': 3, // ~254 km
  },
  'q5-map-3': {
    'Quizzy Rascals': 3, // ~1,200 km from Atlanta (NYC)
    'Les Quizerables': 1, // ~3,110 km (LA)
    'Agatha Quiztie': 5, // ~91 km
    'The Squizzards': 0, // ~14,900 km (Sydney)
  },
};

const EXPECTED_ROUND_LEADERBOARDS: Array<
  Array<{ teamName: string; rank: number; total: number }>
> = [
  // After Round 1: Quick Squiz (shared 2nd place tie!)
  [
    { teamName: 'Quizzy Rascals', rank: 1, total: 6 },
    { teamName: 'Les Quizerables', rank: 2, total: 4 },
    { teamName: 'Agatha Quiztie', rank: 2, total: 4 },
    { teamName: 'The Squizzards', rank: 4, total: 2 },
  ],
  // After Round 2: Slow Reveal
  [
    { teamName: 'Quizzy Rascals', rank: 1, total: 14 },
    { teamName: 'Agatha Quiztie', rank: 2, total: 11 },
    { teamName: 'Les Quizerables', rank: 3, total: 7 },
    { teamName: 'The Squizzards', rank: 4, total: 3 },
  ],
  // After Round 3: The Wall (shared 2nd place tie!)
  [
    { teamName: 'Quizzy Rascals', rank: 1, total: 20 },
    { teamName: 'Les Quizerables', rank: 2, total: 13 },
    { teamName: 'Agatha Quiztie', rank: 2, total: 13 },
    { teamName: 'The Squizzards', rank: 4, total: 3 },
  ],
  // After Round 4: Timeline
  [
    { teamName: 'Quizzy Rascals', rank: 1, total: 28 },
    { teamName: 'Agatha Quiztie', rank: 2, total: 21 },
    { teamName: 'Les Quizerables', rank: 3, total: 19 },
    { teamName: 'The Squizzards', rank: 4, total: 4 },
  ],
  // After Round 5: Pin Drop (Final totals out of 47)
  [
    { teamName: 'Quizzy Rascals', rank: 1, total: 41 },
    { teamName: 'Agatha Quiztie', rank: 2, total: 33 },
    { teamName: 'Les Quizerables', rank: 3, total: 24 },
    { teamName: 'The Squizzards', rank: 4, total: 7 },
  ],
];

function summarizeLeaderboard(
  rows: readonly TeamScore[] | null,
): Array<{ teamName: string; rank: number; total: number }> {
  expect(rows).not.toBeNull();
  return (rows ?? []).map(({ teamName, rank, total }) => ({ teamName, rank, total }));
}

function assertDisplayViewNoLeak(
  view: DisplayView,
  questionsById: ReadonlyMap<string, Question>,
): void {
  const fullJson = JSON.stringify(view);
  expect(fullJson).not.toContain('awayCount');
  expect(fullJson).not.toContain('isAway');
  expect(fullJson).not.toContain('"secret"');

  if (view.phase !== 'question_revealed') {
    expect(view.reveal).toBeNull();
    expect(view.teamResults).toBeNull();
  }
  if (view.phase !== 'round_scores' && view.phase !== 'final') {
    expect(view.leaderboard).toBeNull();
  }
  if (
    view.phase === 'lobby' ||
    view.phase === 'round_intro' ||
    view.phase === 'question_ready' ||
    view.phase === 'round_scores' ||
    view.phase === 'final'
  ) {
    expect(view.question).toBeNull();
    return;
  }

  if (view.phase === 'question_open' || view.phase === 'question_locked') {
    expect(view.question).not.toBeNull();
    const pub = view.question!;
    const qJson = JSON.stringify(pub);
    const full = questionsById.get(pub.id);
    expect(full).toBeDefined();
    expect(qJson).not.toContain('"hostNote"');
    expect(qJson).not.toContain('"explanation"');

    if (pub.kind === 'classic' && full?.kind === 'classic') {
      expect(qJson).not.toContain('"answer"');
      expect(qJson).not.toContain('"accepted"');
    } else if (pub.kind === 'clues' && full?.kind === 'clues') {
      expect(qJson).not.toContain('"answer"');
      expect(qJson).not.toContain('"accepted"');
      expect(pub.clues.length).toBe(pub.stageIndex + 1);
      for (let i = pub.stageIndex + 1; i < full.clues.length; i++) {
        expect(qJson).not.toContain(full.clues[i]);
      }
    } else if (pub.kind === 'wall' && full?.kind === 'wall') {
      expect(pub.tiles).toHaveLength(16);
      expect(qJson).not.toContain('"groups"');
      for (const group of full.groups) {
        expect(qJson).not.toContain(group.connection);
      }
    } else if (pub.kind === 'chrono' && full?.kind === 'chrono') {
      expect(qJson).not.toContain('"sortValue"');
      expect(qJson).not.toContain('"displayDate"');
      for (const item of full.items) {
        expect(qJson).not.toContain(item.displayDate);
      }
    } else if (pub.kind === 'map' && full?.kind === 'map') {
      expect(qJson).not.toContain('"target"');
      expect(qJson).not.toContain('"targetLabel"');
      expect(qJson).not.toContain(String(full.target.lat));
      expect(qJson).not.toContain(String(full.target.lng));
    }
  }
}

function assertTeamViewNoLeak(view: TeamView): void {
  const fullJson = JSON.stringify(view);
  expect(fullJson).not.toContain('awayCount');
  expect(fullJson).not.toContain('isAway');
  expect(fullJson).not.toContain('"secret"');

  if (view.phase !== 'question_revealed') {
    expect(view.reveal).toBeNull();
    expect(view.myMarking).toBeNull();
  }
  if (view.phase !== 'round_scores' && view.phase !== 'final') {
    expect(view.leaderboard).toBeNull();
  }
  // DEMO_NIGHT has showPromptOnPhones = false: eyes stay up on the venue screen.
  if (view.question?.kind === 'classic') {
    expect(view.question.prompt).toBe('');
  }
  if (view.question?.kind === 'clues') {
    expect(view.question.clues).toEqual([]);
  }
}

afterEach(async () => {
  while (openFleets.length > 0) {
    openFleets.pop()!.stop();
  }
  while (openSockets.length > 0) {
    openSockets.pop()!.disconnect();
  }
  while (openServers.length > 0) {
    await openServers.pop()!.close();
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('T15 End-to-End: full DEMO_NIGHT with scripted host and 4 bots (clock scale 0.05)', () => {
  it('drives all 5 rounds and 11 questions over real sockets and matches exact final totals', async () => {
    const dataDir = makeTempDir();
    const server = await startTriviaServer({
      port: 0,
      roomCode: BRAND.defaultRoomCode,
      hostPin: '876543',
      clockScale: 0.05,
      dataDir,
      persist: true,
      quiet: true,
    });
    openServers.push(server);

    // Sanity-check REST endpoints on the live server.
    const healthRes = await fetch(`${server.url}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const infoRes = await fetch(`${server.url}/api/info`);
    expect(infoRes.status).toBe(200);
    const info = (await infoRes.json()) as ServerInfo;
    expect(info.roomCode).toBe(BRAND.defaultRoomCode);
    expect(info.brandName).toBe(BRAND.name);

    // Connect host and venue display clients.
    const [hostSocket, displaySocket] = await Promise.all([
      connectSocket(server.url),
      connectSocket(server.url),
    ]);
    const host = new ViewTracker<HostView>(hostSocket, 'host');
    const display = new ViewTracker<DisplayView>(displaySocket, 'display');

    try {
      expect(
        await emitHello(hostSocket, {
          code: BRAND.defaultRoomCode,
          role: 'host',
          pin: '876543',
        }),
      ).toEqual({ ok: true });

      expect(
        await emitHello(displaySocket, {
          code: BRAND.defaultRoomCode,
          role: 'display',
        }),
      ).toEqual({ ok: true });

      await host.waitFor((v) => v.phase === 'lobby', 'host lobby');
      await display.waitFor((v) => v.phase === 'lobby', 'display lobby');

      // Connect the four canonical bot teams using scripts/bots.ts.
      const teamViewsByBot = new Map<string, TeamView[]>();
      const fleet = await startBotFleet({
        url: server.url,
        roomCode: BRAND.defaultRoomCode,
        teams: 4,
        quiet: true,
        reconnection: false,
        onView(botName, view) {
          let list = teamViewsByBot.get(botName);
          if (!list) {
            list = [];
            teamViewsByBot.set(botName, list);
          }
          list.push(view);
        },
      });
      openFleets.push(fleet);

      expect(fleet.bots.map((b) => b.name)).toEqual([...DEFAULT_BOT_NAMES]);

      const lobbyHost = await host.waitFor(
        (v) => v.phase === 'lobby' && v.teams.length === 4 && v.teams.every((t) => t.connected),
        '4 bots in host lobby',
      );
      const lobbyDisplay = await display.waitFor(
        (v) => v.phase === 'lobby' && v.teams.length === 4,
        '4 bots in display lobby',
      );
      expect(lobbyHost.teams.map((t) => t.name)).toEqual([...DEFAULT_BOT_NAMES]);
      expect(lobbyDisplay.teams.map((t) => t.name)).toEqual([...DEFAULT_BOT_NAMES]);

      const teamIdByName = new Map(lobbyHost.teams.map((t) => [t.name, t.id]));
      const naturalExpiryQuestions: string[] = [];

      const advanceHost = async (): Promise<void> => {
        const ack = await emitHostAdvance(hostSocket, host.latest ? stepKey(host.latest) : undefined);
        expect(ack).toEqual({ ok: true });
      };

      // Walk through the full DEMO_NIGHT: lobby -> 5 rounds (11 questions) -> final.
      await advanceHost(); // lobby -> round_intro (Round 0)

      for (let rIdx = 0; rIdx < DEMO_NIGHT.rounds.length; rIdx++) {
        const round = DEMO_NIGHT.rounds[rIdx];
        const introHost = await host.waitFor(
          (v) => v.phase === 'round_intro' && v.roundIndex === rIdx,
          `round_intro ${round.id}`,
        );
        expect(introHost.currentRound?.name).toBe(round.name);
        await display.waitFor(
          (v) => v.phase === 'round_intro' && v.roundIndex === rIdx,
          `display round_intro ${round.id}`,
        );

        for (let qIdx = 0; qIdx < round.questions.length; qIdx++) {
          const question = round.questions[qIdx];

          await advanceHost(); // -> question_ready
          await host.waitFor(
            (v) =>
              v.phase === 'question_ready' &&
              v.roundIndex === rIdx &&
              v.questionIndex === qIdx,
            `question_ready ${question.id}`,
          );
          const readyDisplay = await display.waitFor(
            (v) =>
              v.phase === 'question_ready' &&
              v.roundIndex === rIdx &&
              v.questionIndex === qIdx,
            `display question_ready ${question.id}`,
          );
          expect(readyDisplay.question).toBeNull();

          await advanceHost(); // -> question_open
          await host.waitFor(
            (v) =>
              v.phase === 'question_open' &&
              v.questionMeta?.id === question.id,
            `question_open ${question.id}`,
          );
          await display.waitFor(
            (v) =>
              v.phase === 'question_open' &&
              v.questionMeta?.id === question.id &&
              v.question !== null,
            `display question_open ${question.id}`,
          );

          // Unified host rule: wait until either the real server clock locks the question
          // OR all 4 teams have locked in, then advance remaining stages to lock.
          const afterPlay = await host.waitFor(
            (v) =>
              v.questionMeta?.id === question.id &&
              (v.phase === 'question_locked' ||
                (v.phase === 'question_open' &&
                  v.teamStatuses.length === 4 &&
                  v.teamStatuses.every((s) => s.locked))),
            `all locked or clock expired on ${question.id}`,
            15_000,
          );

          if (afterPlay.phase === 'question_locked') {
            naturalExpiryQuestions.push(question.id);
          } else {
            // Advance any remaining clue stages and lock answers once all teams are locked.
            while (host.latest?.phase === 'question_open') {
              const prevRev = host.latest.revision;
              await advanceHost();
              await host.waitFor(
                (v) => v.revision > prevRev,
                `host advance while locking ${question.id}`,
              );
            }
          }

          const lockedHost = await host.waitFor(
            (v) => v.phase === 'question_locked' && v.questionMeta?.id === question.id,
            `question_locked ${question.id}`,
          );
          const lockedDisplay = await display.waitFor(
            (v) => v.phase === 'question_locked' && v.questionMeta?.id === question.id,
            `display question_locked ${question.id}`,
          );
          expect(lockedDisplay.reveal).toBeNull();
          expect(lockedDisplay.teamResults).toBeNull();

          // Assert per-question automatic markings on the locked host snapshot.
          const expectedPts = EXPECTED_QUESTION_POINTS[question.id];
          expect(expectedPts).toBeDefined();
          for (const botName of DEFAULT_BOT_NAMES) {
            const tId = teamIdByName.get(botName)!;
            expect(lockedHost.markings[tId]?.points, `${question.id} -> ${botName}`).toBe(
              expectedPts[botName],
            );
          }

          // Spot-check format-specific answer states at lock.
          if (question.id === 'q1-classic') {
            const sqId = teamIdByName.get('The Squizzards')!;
            expect(lockedHost.answers[sqId]).toEqual({ text: 'twenty five', locked: true });
          } else if (question.id === 'q2-clues-2') {
            const sqId = teamIdByName.get('The Squizzards')!;
            expect(lockedHost.answers[sqId]).toEqual({
              text: 'Platypus',
              locked: true,
              lockedStage: 3,
            });
          } else if (question.id === 'q3-wall') {
            const agId = teamIdByName.get('Agatha Quiztie')!;
            const sqId = teamIdByName.get('The Squizzards')!;
            expect(lockedHost.answers[agId]).toMatchObject({ livesLeft: 0, locked: true });
            expect(lockedHost.answers[sqId]).toMatchObject({ livesLeft: 0, locked: true });
          }

          // Reveal answer.
          await advanceHost(); // -> question_revealed
          await host.waitFor(
            (v) => v.phase === 'question_revealed' && v.questionMeta?.id === question.id,
            `question_revealed ${question.id}`,
          );
          const revealedDisplay = await display.waitFor(
            (v) => v.phase === 'question_revealed' && v.questionMeta?.id === question.id,
            `display question_revealed ${question.id}`,
          );
          expect(revealedDisplay.reveal).not.toBeNull();
          expect(revealedDisplay.leaderboard).toBeNull();
          expect(revealedDisplay.teamResults).toHaveLength(4);
          for (const result of revealedDisplay.teamResults ?? []) {
            expect(result.marking.points).toBe(expectedPts[result.teamName]);
          }
        }

        // End of round -> round_scores leaderboard.
        await advanceHost(); // -> round_scores
        const scoresHost = await host.waitFor(
          (v) => v.phase === 'round_scores' && v.roundIndex === rIdx,
          `round_scores ${round.id}`,
        );
        const scoresDisplay = await display.waitFor(
          (v) => v.phase === 'round_scores' && v.roundIndex === rIdx,
          `display round_scores ${round.id}`,
        );
        expect(summarizeLeaderboard(scoresHost.leaderboard)).toEqual(
          EXPECTED_ROUND_LEADERBOARDS[rIdx],
        );
        expect(summarizeLeaderboard(scoresDisplay.leaderboard)).toEqual(
          EXPECTED_ROUND_LEADERBOARDS[rIdx],
        );

        await advanceHost(); // -> next round_intro or final
      }

      // Final podium & standings verification.
      const finalHost = await host.waitFor((v) => v.phase === 'final', 'host final');
      const finalDisplay = await display.waitFor((v) => v.phase === 'final', 'display final');

      const expectedFinal = EXPECTED_ROUND_LEADERBOARDS[EXPECTED_ROUND_LEADERBOARDS.length - 1];
      expect(summarizeLeaderboard(finalHost.leaderboard)).toEqual(expectedFinal);
      expect(summarizeLeaderboard(finalDisplay.leaderboard)).toEqual(expectedFinal);
      expect(finalHost.runSheet.every((r) => r.status === 'done')).toBe(true);

      // Verify both unlocked-draft questions genuinely expired via the server's clock timer.
      expect(naturalExpiryQuestions).toContain('q1-classic');
      expect(naturalExpiryQuestions).toContain('q2-clues-2');

      // Verify away signal recorded on host for The Squizzards (and 0 for others).
      const squizzardsHostInfo = finalHost.teams.find((t) => t.name === 'The Squizzards');
      expect(squizzardsHostInfo?.awayCount).toBe(1);

      // Verify each bot team received its final standings matching the leaderboard.
      for (const bot of fleet.bots) {
        const expected = expectedFinal.find((row) => row.teamName === bot.name)!;
        const botFinal = await new Promise<TeamView>((resolve, reject) => {
          const check = () => {
            const v = bot.getLatestView();
            if (v?.phase === 'final') {
              resolve(v);
              return true;
            }
            return false;
          };
          if (check()) return;
          const timer = setTimeout(
            () => reject(new Error(`Bot ${bot.name} did not reach final phase`)),
            5000,
          );
          const onView = (v: RoomView) => {
            if (v.role === 'team' && v.phase === 'final') {
              clearTimeout(timer);
              bot.socket.off(SOCKET_EVENTS.VIEW, onView);
              resolve(v);
            }
          };
          bot.socket.on(SOCKET_EVENTS.VIEW, onView);
        });
        expect(botFinal.myScore.total).toBe(expected.total);
        expect(botFinal.myScore.rank).toBe(expected.rank);
        expect(summarizeLeaderboard(botFinal.leaderboard)).toEqual(expectedFinal);
      }

      // Audit EVERY DisplayView and TeamView received over the wire for strict no-leak.
      const questionsById = indexQuestions();
      expect(display.history.length).toBeGreaterThan(20);
      for (const view of display.history) {
        assertDisplayViewNoLeak(view, questionsById);
      }
      for (const botName of DEFAULT_BOT_NAMES) {
        const views = teamViewsByBot.get(botName) ?? [];
        expect(views.length).toBeGreaterThan(20);
        for (const view of views) {
          assertTeamViewNoLeak(view);
        }
      }
    } finally {
      host.dispose();
      display.dispose();
    }
  }, 45_000);
});

describe('T15 Bot CLI & profile configuration', () => {
  it('resumes the same bot after a graceful server restart', async () => {
    const config = { host: '127.0.0.1', dataDir: makeTempDir(), roomCode: 'RESTART', quiet: true };
    const first = await startTriviaServer({ ...config, port: 0 });
    openServers.push(first);
    const fleet = await startBotFleet({ url: first.url, roomCode: config.roomCode, teams: 1, quiet: true });
    openFleets.push(fleet);
    const id = fleet.bots[0].teamId;
    await first.close();
    const second = await startTriviaServer({ ...config, port: first.port });
    openServers.push(second);
    await vi.waitFor(() => expect(second.roomHost.getState().teams[id]?.connected).toBe(true), { timeout: 5000 });
    expect(second.roomHost.getState().teamOrder).toEqual([id]);
  });

  it('parses CLI flags and builds valid unique team profiles', () => {
    expect(parseBotCliArgs([], {})).toEqual({
      teams: 4,
      url: undefined,
      roomCode: BRAND.defaultRoomCode,
      quiet: false,
      help: false,
    });

    expect(
      parseBotCliArgs(['--teams', '4', '--url', 'http://localhost:3000', '--room', 'pub1', '-q'], {}),
    ).toEqual({
      teams: 4,
      url: 'http://localhost:3000',
      roomCode: 'PUB1',
      quiet: true,
      help: false,
    });

    expect(
      parseBotCliArgs(['--teams=6', '--room=squiz', '--help'], {
        SQUIZ_SERVER_URL: 'http://127.0.0.1:3001',
      }),
    ).toEqual({
      teams: 6,
      url: 'http://127.0.0.1:3001',
      roomCode: 'SQUIZ',
      quiet: false,
      help: true,
    });

    expect(() => parseBotCliArgs(['--teams', '0'], {})).toThrow();
    expect(() => parseBotCliArgs(['--teams', '31'], {})).toThrow();
    expect(() => parseBotCliArgs(['--unknown'], {})).toThrow();

    const four = buildBotProfiles(4);
    expect(four.map((p) => p.name)).toEqual([...DEFAULT_BOT_NAMES]);

    const ten = buildBotProfiles(10);
    expect(ten).toHaveLength(10);
    const uniqueNames = new Set(ten.map((p) => p.name.toLowerCase()));
    expect(uniqueNames.size).toBe(10);
    for (const profile of ten) {
      expect(profile.name.length).toBeGreaterThanOrEqual(2);
      expect(profile.name.length).toBeLessThanOrEqual(24);
    }
  });
});
