import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { Server as SocketIOServer } from 'socket.io';
import { afterEach, describe, expect, it } from 'vitest';
import { RoomHost } from '../../../server/room-host';
import { BRAND } from '../../../shared/brand';
import { DEMO_NIGHT } from '../../../shared/content/demo-night';
import { createRoom, reduce, viewFor } from '../../../shared/engine/index';
import type { FormatKind } from '../../../shared/formats/contract';
import type { ClientToServerEvents, ServerToClientEvents } from '../../../shared/protocol';
import type { Phase, RoomState, TeamView } from '../../../shared/types';
import { createRoomSocket } from '../../lib/socket';
import { clearTeamSession, loadTeamSession, saveTeamSession } from '../../lib/storage';
import { RoomClient } from '../../lib/useRoom';
import { JoinForm, validateJoinInputs } from './JoinForm';
import { TeamHeader } from './TeamHeader';
import { TeamPage } from './TeamPage';
import {
  FinalView,
  isTeamAnswerLocked,
  LobbyView,
  QuestionReadyView,
  QuestionStageView,
  RoundIntroView,
  RoundScoresView,
} from './TeamViews';
import { createAwaySignalTracker } from './useAwaySignal';
import { createWakeLockController } from './useWakeLock';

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

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

function advanceRoom(state: RoomState, steps: number, now = 1_700_000_000_000): RoomState {
  let current = state;
  for (let i = 0; i < steps; i++) {
    const res = reduce(current, { type: 'ADVANCE' }, { now: now + i * 1000, night: DEMO_NIGHT });
    if (res.error) throw new Error(`ADVANCE failed at step ${i}: ${res.error}`);
    current = res.state;
  }
  return current;
}

describe('JoinForm and validation', () => {
  it('validates room code and team name length bounds', () => {
    expect(validateJoinInputs('   ', 'Quizzy Rascals').ok).toBe(false);
    expect(validateJoinInputs('SQUIZ', 'A').ok).toBe(false);
    expect(validateJoinInputs('SQUIZ', 'A'.repeat(25)).ok).toBe(false);
    expect(validateJoinInputs(' squiz ', '  Quizzy Rascals  ')).toEqual({
      ok: true,
      code: 'SQUIZ',
      name: 'Quizzy Rascals',
    });
  });

  it('renders pre-filled room code, >=16px inputs, and taken-name error alert', () => {
    const html = renderToStaticMarkup(
      <JoinForm
        initialRoomCode="SQUIZ"
        initialName="Quizzy Rascals"
        error="That team name is already taken"
        onJoin={() => undefined}
      />,
    );

    expect(html).toContain('value="SQUIZ"');
    expect(html).toContain('value="Quizzy Rascals"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('That team name is already taken');
    expect(html).toContain('Join table');
    expect(html).toContain('text-base');
  });
});

describe('TeamHeader, TeamViews, and TeamPage phase rendering', () => {
  const NOW = 1_700_000_000_000;

  function makeJoinedRoom(): RoomState {
    let state = createRoom({ code: BRAND.defaultRoomCode, night: DEMO_NIGHT });
    state = reduce(
      state,
      { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' },
      { now: NOW, night: DEMO_NIGHT },
    ).state;
    state = reduce(
      state,
      { type: 'TEAM_JOIN', teamId: 't2', name: 'Les Quizerables', secret: 's2' },
      { now: NOW + 100, night: DEMO_NIGHT },
    ).state;
    return state;
  }

  it('renders TeamPage join screen cleanly in SSR', () => {
    const html = renderToStaticMarkup(<TeamPage />);
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.tagline);
    expect(html).toContain('Join the game');
    expect(html).toContain('Join table');
  });

  it('renders compact TeamHeader with team name, score, and compact connection dot', () => {
    const html = renderToStaticMarkup(
      <TeamHeader teamName="Quizzy Rascals" score={14} status="live" />,
    );
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('14');
    expect(html).toContain('pts');
    expect(html).toContain('data-status="live"');
    expect(html).not.toContain('>Live<');
  });

  it('renders lobby, round_intro, question_ready, round_scores, and final views', () => {
    const lobbyState = makeJoinedRoom();
    const lobbyView = viewFor(lobbyState, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW);
    const lobbyHtml = renderToStaticMarkup(
      <LobbyView view={lobbyView} onRename={async () => ({ ok: true })} onLeave={() => undefined} />,
    );
    expect(lobbyHtml).toContain('Quizzy Rascals');
    expect(lobbyHtml).toContain('Eyes on the big screen');
    expect(lobbyHtml).toContain('2 tables in the lobby');
    expect(lobbyHtml).toContain('Rename');

    const introState = advanceRoom(lobbyState, 1, NOW);
    const introView = viewFor(introState, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW);
    const introHtml = renderToStaticMarkup(<RoundIntroView view={introView} />);
    expect(introHtml).toContain('Round 1 of');
    expect(introHtml).toContain('Quick Squiz');
    expect(introHtml).toContain('Eyes on the big screen');

    const readyState = advanceRoom(introState, 1, NOW);
    const readyView = viewFor(readyState, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW);
    const readyHtml = renderToStaticMarkup(<QuestionReadyView view={readyView} />);
    expect(readyHtml).toContain('Question 1 of');
    expect(readyHtml).toContain('Eyes on the big screen');

    // Fast-forward to round_scores and final
    let state = readyState;
    let guard = 0;
    let roundScoresView: TeamView | null = null;
    while (state.phase !== 'final' && guard < 200) {
      state = advanceRoom(state, 1, NOW + guard * 1000);
      if (state.phase === 'round_scores' && !roundScoresView) {
        roundScoresView = viewFor(state, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW);
      }
      guard += 1;
    }

    expect(roundScoresView).not.toBeNull();
    const scoresHtml = renderToStaticMarkup(<RoundScoresView view={roundScoresView!} />);
    expect(scoresHtml).toContain('Leaderboard');
    expect(scoresHtml).toContain('Quizzy Rascals');
    expect(scoresHtml).toContain('You');

    const finalView = viewFor(state, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW);
    const finalHtml = renderToStaticMarkup(<FinalView view={finalView} onLeave={() => undefined} />);
    expect(finalHtml).toContain(`Thanks for playing ${BRAND.name}`);
    expect(finalHtml).toContain('Final Podium');
  });

  it('renders QuestionStageView for all five formats and disables inputs when locked', () => {
    let state = makeJoinedRoom();
    const seenKinds = new Set<FormatKind>();
    let guard = 0;

    while (state.phase !== 'final' && seenKinds.size < 5 && guard < 200) {
      state = advanceRoom(state, 1, NOW + guard * 1000);
      if (state.phase === 'question_open') {
        const openView = viewFor(state, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW + guard * 1000);
        if (openView.question && !seenKinds.has(openView.question.kind)) {
          seenKinds.add(openView.question.kind);
          expect(isTeamAnswerLocked(openView.question, openView.myAnswer, 'question_open')).toBe(
            false,
          );
          const openHtml = renderToStaticMarkup(
            <QuestionStageView
              view={openView}
              serverOffsetMs={0}
              lastFeedback={undefined}
              onDraft={async () => ({ ok: true })}
              onLock={async () => ({ ok: true })}
            />,
          );
          expect(openHtml).toContain('role="timer"');

          // Advance to locked (might take multiple stages for clues)
          let lockedState = state;
          while (lockedState.phase === 'question_open') {
            lockedState = advanceRoom(lockedState, 1, NOW + guard * 1000);
          }
          const lockedView = viewFor(
            lockedState,
            DEMO_NIGHT,
            { role: 'team', teamId: 't1' },
            NOW + guard * 1000,
          );
          expect(
            isTeamAnswerLocked(lockedView.question, lockedView.myAnswer, 'question_locked'),
          ).toBe(true);
          const lockedHtml = renderToStaticMarkup(
            <QuestionStageView
              view={lockedView}
              serverOffsetMs={0}
              lastFeedback={undefined}
              onDraft={async () => ({ ok: true })}
              onLock={async () => ({ ok: true })}
            />,
          );
          expect(lockedHtml).toContain('Locked');

          const revealedState = advanceRoom(lockedState, 1, NOW + guard * 1000);
          const revealedView = viewFor(
            revealedState,
            DEMO_NIGHT,
            { role: 'team', teamId: 't1' },
            NOW + guard * 1000,
          );
          const revealedHtml = renderToStaticMarkup(
            <QuestionStageView
              view={revealedView}
              serverOffsetMs={0}
              lastFeedback={undefined}
              onDraft={async () => ({ ok: true })}
              onLock={async () => ({ ok: true })}
            />,
          );
          expect(revealedHtml).toContain('pts');
          state = revealedState;
        }
      }
      guard += 1;
    }

    expect(seenKinds.size).toBe(5);
  });

  it('disables classic input immediately after locking in during question_open', () => {
    let state = advanceRoom(makeJoinedRoom(), 3, NOW); // lobby -> round_intro -> question_ready -> question_open (q1 classic)
    const qId = DEMO_NIGHT.rounds[0].questions[0].id;
    state = reduce(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: qId, payload: { text: '25' }, final: true },
      { now: NOW + 1000, night: DEMO_NIGHT },
    ).state;

    const view = viewFor(state, DEMO_NIGHT, { role: 'team', teamId: 't1' }, NOW + 1000);
    expect(isTeamAnswerLocked(view.question, view.myAnswer, view.phase)).toBe(true);

    const html = renderToStaticMarkup(
      <QuestionStageView
        view={view}
        serverOffsetMs={0}
        lastFeedback={undefined}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );
    expect(html).toContain('Locked in');
    expect(html).toContain('disabled=""');
  });
});

describe('Away signal tracker (Page Visibility API)', () => {
  it('fires on tab hidden during question_open and NEVER during other phases', () => {
    const emitted: Array<{ questionId: string; visible: boolean }> = [];
    let state: { active: boolean; questionId: string | null } = {
      active: false,
      questionId: null,
    };

    const tracker = createAwaySignalTracker(() => ({
      ...state,
      sendFocus: (questionId, visible) => {
        emitted.push({ questionId, visible });
      },
    }));

    const nonOpenPhases: Phase[] = [
      'lobby',
      'round_intro',
      'question_ready',
      'question_locked',
      'question_revealed',
      'round_scores',
      'final',
    ];

    // Hidden during every non-open phase must not fire
    for (const phase of nonOpenPhases) {
      state = { active: false, questionId: phase.startsWith('question_') ? 'q1' : null };
      tracker.handleVisibilityChange(true);
      tracker.handleVisibilityChange(false);
    }
    expect(emitted).toEqual([]);

    // Open question: hidden fires visible=false once, visible fires visible=true once
    state = { active: true, questionId: 'q1' };
    tracker.handleVisibilityChange(true);
    tracker.handleVisibilityChange(true); // duplicate hidden ignored
    expect(emitted).toEqual([{ questionId: 'q1', visible: false }]);

    tracker.handleVisibilityChange(false);
    tracker.handleVisibilityChange(false); // duplicate visible ignored
    expect(emitted).toEqual([
      { questionId: 'q1', visible: false },
      { questionId: 'q1', visible: true },
    ]);

    // Switching away a second time on the same open question fires again
    tracker.handleVisibilityChange(true);
    expect(emitted).toEqual([
      { questionId: 'q1', visible: false },
      { questionId: 'q1', visible: true },
      { questionId: 'q1', visible: false },
    ]);

    // Question locks while away -> returning visible outside open phase does not emit
    state = { active: false, questionId: 'q1' };
    tracker.reset();
    tracker.handleVisibilityChange(false);
    expect(emitted).toHaveLength(3);
  });
});

describe('Wake lock controller', () => {
  it('fails silently when Wake Lock API is unavailable or rejected, and acquires/releases when supported', async () => {
    const unavailable = createWakeLockController(undefined);
    expect(await unavailable.acquire()).toBe(false);
    await expect(unavailable.release()).resolves.toBeUndefined();

    const rejected = createWakeLockController({
      wakeLock: {
        request: async () => {
          throw new Error('NotAllowedError');
        },
      },
    });
    expect(await rejected.acquire()).toBe(false);

    let released = false;
    const supported = createWakeLockController({
      wakeLock: {
        request: async () => ({
          get released() {
            return released;
          },
          release: async () => {
            released = true;
          },
        }),
      },
    });
    expect(await supported.acquire()).toBe(true);
    await supported.release();
    expect(released).toBe(true);
  });
});

describe('Live RoomHost + RoomClient team session integration', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    }
  });

  it('rejects taken names, resumes team + mid-question answer after refresh, disables edits after lock, and reports away only when open', async () => {
    const storage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: storage },
      configurable: true,
    });

    const httpServer = http.createServer();
    const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer);
    const roomHost = new RoomHost({
      io,
      roomCode: BRAND.defaultRoomCode,
      hostPin: '876543',
      night: DEMO_NIGHT,
      dataDir: path.join(os.tmpdir(), `squiz-t14-${Date.now()}`),
      persist: false,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', resolve);
    });
    const port = (httpServer.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}`;

    const host = new RoomClient('host', {
      socketFactory: () => createRoomSocket(url),
      clockSyncSamples: 1,
    });
    const team1 = new RoomClient('team', {
      socketFactory: () => createRoomSocket(url),
      clockSyncSamples: 1,
    });
    const duplicateTeam = new RoomClient('team', {
      socketFactory: () => createRoomSocket(url),
      clockSyncSamples: 1,
    });
    let refreshedTeam: RoomClient<'team'> | null = null;

    try {
      // 1. Host connects & team1 joins
      const hostAck = await host.connect({ code: BRAND.defaultRoomCode, pin: '876543' });
      expect(hostAck.ok).toBe(true);

      const joinAck = await team1.connect({ code: BRAND.defaultRoomCode, name: 'Quizzy Rascals' });
      expect(joinAck.ok).toBe(true);
      if (!joinAck.ok || !joinAck.teamId || !joinAck.secret) {
        throw new Error('Expected team credentials');
      }

      saveTeamSession({
        roomCode: BRAND.defaultRoomCode,
        teamId: joinAck.teamId,
        secret: joinAck.secret,
        name: 'Quizzy Rascals',
      });

      // 2. Duplicate name (case-insensitive) gets a clear rejection message
      const dupAck = await duplicateTeam.connect({
        code: BRAND.defaultRoomCode,
        name: 'quizzy rascals',
      });
      expect(dupAck.ok).toBe(false);
      if (!dupAck.ok) {
        expect(dupAck.error.toLowerCase()).toContain('already taken');
      }

      // 3. Advance to Round 1 Q1 (question_open)
      await host.sendHostAction({ type: 'ADVANCE' }); // round_intro
      await host.sendHostAction({ type: 'ADVANCE' }); // question_ready
      await host.sendHostAction({ type: 'ADVANCE' }); // question_open

      await waitFor(() => team1.getSnapshot().view?.phase === 'question_open');
      const openQ = team1.getSnapshot().view!.question!;
      expect(openQ.kind).toBe('classic');

      // 4. Draft an answer, then simulate full browser refresh mid-question
      const draftAck = await team1.sendAnswer(openQ.id, { text: '25' }, false);
      expect(draftAck.ok).toBe(true);
      await waitFor(() => {
        const ans = team1.getSnapshot().view?.myAnswer;
        return ans !== null && ans !== undefined && 'text' in ans && ans.text === '25';
      });

      team1.dispose();

      // Reload from localStorage just like TeamPage does on refresh
      const restored = loadTeamSession(BRAND.defaultRoomCode);
      expect(restored).toEqual({
        roomCode: BRAND.defaultRoomCode,
        teamId: joinAck.teamId,
        secret: joinAck.secret,
        name: 'Quizzy Rascals',
      });

      refreshedTeam = new RoomClient('team', {
        socketFactory: () => createRoomSocket(url),
        clockSyncSamples: 1,
      });
      const resumeAck = await refreshedTeam.connect({
        code: restored!.roomCode,
        teamId: restored!.teamId,
        secret: restored!.secret,
      });
      expect(resumeAck.ok).toBe(true);

      await waitFor(() => refreshedTeam!.getSnapshot().view?.phase === 'question_open');
      const resumedView = refreshedTeam.getSnapshot().view!;
      expect(resumedView.team.id).toBe(joinAck.teamId);
      expect(resumedView.team.name).toBe('Quizzy Rascals');
      expect(resumedView.myAnswer).toEqual({ text: '25', locked: false });

      // 5. Away signal fires during question_open -> increments awayCount on server
      const awayTracker = createAwaySignalTracker(() => {
        const snap = refreshedTeam!.getSnapshot();
        return {
          active: snap.status === 'live' && snap.view?.phase === 'question_open',
          questionId: snap.view?.question?.id ?? null,
          sendFocus: (qId, visible) => refreshedTeam!.sendFocus(qId, visible),
        };
      });

      awayTracker.handleVisibilityChange(true);
      await waitFor(() => roomHost.getState().teams[joinAck.teamId!]?.awayCount === 1);
      expect(roomHost.getState().teams[joinAck.teamId!].isAway).toBe(true);

      awayTracker.handleVisibilityChange(false);
      await waitFor(() => roomHost.getState().teams[joinAck.teamId!]?.isAway === false);

      // 6. Lock in answer -> locked becomes true and subsequent edit is rejected
      const lockAck = await refreshedTeam.sendAnswer(openQ.id, { text: '25' }, true);
      expect(lockAck.ok).toBe(true);
      await waitFor(() =>
        isTeamAnswerLocked(
          refreshedTeam!.getSnapshot().view?.question ?? null,
          refreshedTeam!.getSnapshot().view?.myAnswer ?? null,
          refreshedTeam!.getSnapshot().view?.phase ?? 'lobby',
        ),
      );

      const postLockEdit = await refreshedTeam.sendAnswer(openQ.id, { text: '26' }, false);
      expect(postLockEdit.ok).toBe(false);

      // 7. Lock question on host -> away signal during question_locked does NOT increment awayCount
      await host.sendHostAction({ type: 'ADVANCE' }); // question_locked
      await waitFor(() => refreshedTeam!.getSnapshot().view?.phase === 'question_locked');
      awayTracker.handleVisibilityChange(true);
      await new Promise((r) => setTimeout(r, 60));
      expect(roomHost.getState().teams[joinAck.teamId!].awayCount).toBe(1);

      await host.sendHostAction({ type: 'REMOVE_TEAM', teamId: joinAck.teamId });
      await waitFor(() => refreshedTeam!.getSnapshot().status === 'error');
      expect(refreshedTeam.getSnapshot().view).toBeNull();
      expect(refreshedTeam.getSnapshot().teamSession).toBeNull();

      clearTeamSession(BRAND.defaultRoomCode);
      expect(loadTeamSession(BRAND.defaultRoomCode)).toBeNull();
    } finally {
      refreshedTeam?.dispose();
      duplicateTeam.dispose();
      team1.dispose();
      host.dispose();
      roomHost.close();
      await io.close();
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  });
});
