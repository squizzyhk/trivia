import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { startTriviaServer } from '../../../server/index';
import { BRAND } from '../../../shared/brand';
import { DEMO_NIGHT } from '../../../shared/content/demo-night';
import { createRoom, reduce, viewFor } from '../../../shared/engine/index';
import type { ServerInfo } from '../../../shared/protocol';
import type { HostView, Phase, RoomState } from '../../../shared/types';
import { createRoomSocket } from '../../lib/socket';
import { RoomClient } from '../../lib/useRoom';
import { RemoveTeamConfirmDialog, ResetNightConfirmDialog } from './ConfirmDialog';
import { HostConsole } from './HostConsole';
import { PinGate } from './PinGate';
import {
  describeNextStep,
  formatPhaseLabel,
  isClockShortcut,
  isEditableElement,
  isHelpShortcut,
  shouldTriggerAdvanceShortcut,
} from './shortcuts';

const MOCK_SERVER_INFO: ServerInfo = {
  roomCode: BRAND.defaultRoomCode,
  joinUrls: [`http://192.168.1.50:5173/play?room=${BRAND.defaultRoomCode}`],
  brandName: BRAND.name,
};

function step(
  state: RoomState,
  action: Parameters<typeof reduce>[1],
  now = 1_000_000,
): RoomState {
  const res = reduce(state, action, { now, night: DEMO_NIGHT });
  if (res.error) {
    throw new Error(`Unexpected reduce error for ${action.type}: ${res.error}`);
  }
  return res.state;
}

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

describe('Host keyboard shortcuts', () => {
  it('allows Space and ArrowRight to advance across active non-final phases', () => {
    const phases: Phase[] = [
      'lobby',
      'round_intro',
      'question_ready',
      'question_open',
      'question_locked',
      'question_revealed',
      'round_scores',
    ];

    for (const phase of phases) {
      expect(
        shouldTriggerAdvanceShortcut(
          { key: ' ', code: 'Space', target: { tagName: 'BODY' } as unknown as EventTarget },
          { phase, enabled: true, modalOpen: false },
        ),
      ).toBe(true);

      expect(
        shouldTriggerAdvanceShortcut(
          { key: 'ArrowRight', target: { tagName: 'BUTTON' } as unknown as EventTarget },
          { phase, enabled: true, modalOpen: false },
        ),
      ).toBe(true);
    }
  });

  it('blocks Space and ArrowRight when a text field, select, or contentEditable element has focus', () => {
    expect(shouldTriggerAdvanceShortcut(
      { key: ' ', target: { tagName: 'BUTTON' } as unknown as EventTarget },
      { phase: 'question_open', enabled: true, modalOpen: false },
    )).toBe(false);
    const editableTargets = [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
      { tagName: 'DIV', getAttribute: (name: string) => (name === 'contenteditable' ? 'true' : null) },
      { tagName: 'DIV', getAttribute: (name: string) => (name === 'role' ? 'textbox' : null) },
      { tagName: 'SPAN', closest: () => ({ tagName: 'INPUT' }) },
    ];

    for (const target of editableTargets) {
      expect(isEditableElement(target)).toBe(true);
      expect(
        shouldTriggerAdvanceShortcut(
          { key: ' ', code: 'Space', target: target as unknown as EventTarget },
          { phase: 'question_ready', enabled: true, modalOpen: false },
        ),
      ).toBe(false);
      expect(
        shouldTriggerAdvanceShortcut(
          { key: 'ArrowRight', target: { tagName: 'BODY' } as unknown as EventTarget },
          { phase: 'question_ready', enabled: true, modalOpen: false, activeElement: target },
        ),
      ).toBe(false);
    }
  });

  it('blocks shortcuts when a confirmation dialog is open, on final phase, on repeat, or with modifiers', () => {
    const bodyTarget = { tagName: 'BODY' } as unknown as EventTarget;

    expect(
      shouldTriggerAdvanceShortcut(
        { key: ' ', code: 'Space', target: bodyTarget },
        { phase: 'lobby', enabled: true, modalOpen: true },
      ),
    ).toBe(false);

    expect(
      shouldTriggerAdvanceShortcut(
        { key: 'ArrowRight', target: bodyTarget },
        { phase: 'final', enabled: true, modalOpen: false },
      ),
    ).toBe(false);

    expect(
      shouldTriggerAdvanceShortcut(
        { key: ' ', code: 'Space', repeat: true, target: bodyTarget },
        { phase: 'lobby', enabled: true, modalOpen: false },
      ),
    ).toBe(false);

    expect(
      shouldTriggerAdvanceShortcut(
        { key: 'ArrowRight', ctrlKey: true, target: bodyTarget },
        { phase: 'lobby', enabled: true, modalOpen: false },
      ),
    ).toBe(false);

    expect(
      shouldTriggerAdvanceShortcut(
        { key: 'Enter', target: bodyTarget },
        { phase: 'lobby', enabled: true, modalOpen: false },
      ),
    ).toBe(false);
  });

  it('treats ? as help and P / + as clock keys, ignoring modifiers and repeats', () => {
    expect(isHelpShortcut({ key: '?' })).toBe(true);
    expect(isHelpShortcut({ key: '/', shiftKey: true })).toBe(true);
    expect(isHelpShortcut({ key: '?', ctrlKey: true })).toBe(false);
    expect(isHelpShortcut({ key: '?', repeat: true })).toBe(false);
    expect(isClockShortcut({ key: 'p' }, 'pause')).toBe(true);
    expect(isClockShortcut({ key: 'P' }, 'pause')).toBe(true);
    expect(isClockShortcut({ key: 'p', metaKey: true }, 'pause')).toBe(false);
    expect(isClockShortcut({ key: '+' }, 'add_time')).toBe(true);
    expect(isClockShortcut({ key: '=' }, 'add_time')).toBe(true);
    expect(isClockShortcut({ key: 'p' }, 'add_time')).toBe(false);
  });
});

describe('Host UI rendering across phases and formats', () => {
  it('renders PinGate using BRAND defaults and displays authentication errors', () => {
    const html = renderToStaticMarkup(
      <PinGate
        defaultRoomCode={BRAND.defaultRoomCode}
        status="error"
        error="Invalid host PIN"
        onSubmit={async () => undefined}
      />,
    );

    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.defaultRoomCode);
    expect(html).toContain('Invalid host PIN');
    expect(html).toContain('Open Host Console');
  });

  it('renders destructive confirmation dialogs for removing a team and resetting the night', () => {
    const removeHtml = renderToStaticMarkup(
      <RemoveTeamConfirmDialog
        teamName="Quizzy Rascals"
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(removeHtml).toContain('role="dialog"');
    expect(removeHtml).toContain('Quizzy Rascals');
    expect(removeHtml).toContain('Remove team');
    expect(removeHtml).toContain('Cancel');

    const resetHtml = renderToStaticMarkup(
      <ResetNightConfirmDialog
        teamCount={4}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(resetHtml).toContain('role="dialog"');
    expect(resetHtml).toContain('Reset the night?');
    expect(resetHtml).toContain('Keep joined teams');
    expect(resetHtml).toContain('4 teams stay connected');
    expect(resetHtml).toContain('Reset night');
  });

  it('renders HostConsole across every phase and all five format Host views', () => {
    let state = createRoom({ code: BRAND.defaultRoomCode, night: DEMO_NIGHT });
    let now = 2_000_000;

    state = step(state, { type: 'TEAM_JOIN', teamId: 't1', name: 'Quizzy Rascals', secret: 's1' }, now);
    state = step(state, { type: 'TEAM_JOIN', teamId: 't2', name: 'Les Quizerables', secret: 's2' }, now);
    state = step(state, { type: 'TEAM_CONNECTION', teamId: 't2', connected: false }, now);

    const renderView = (view: HostView) =>
      renderToStaticMarkup(
        <HostConsole
          view={view}
          status="live"
          serverOffsetMs={0}
          serverInfo={MOCK_SERVER_INFO}
          onAction={async () => ({ ok: true })}
          onSignOut={() => undefined}
        />,
      );

    // Lobby
    const lobbyView = viewFor(state, DEMO_NIGHT, { role: 'host' }, now);
    const lobbyHtml = renderView(lobbyView);
    expect(lobbyHtml).toContain('Start the night');
    expect(lobbyHtml).toContain(MOCK_SERVER_INFO.joinUrls[0]);
    expect(lobbyHtml).toContain('Run Sheet');
    expect(lobbyHtml).toContain('Quizzy Rascals');
    expect(lobbyHtml).toContain('Les Quizerables');
    expect(lobbyHtml).toContain('Offline');
    expect(lobbyHtml).toContain('Reset night');
    expect(lobbyHtml).toContain('Host only');
    expect(lobbyHtml).toContain('Export results');
    expect(lobbyHtml).toContain('Shortcuts');
    expect(lobbyHtml).toContain('data-testid="host-next-up"');

    // Round 1 Intro
    state = step(state, { type: 'ADVANCE' }, now);
    const introView = viewFor(state, DEMO_NIGHT, { role: 'host' }, now);
    const introHtml = renderView(introView);
    expect(introHtml).toContain('Quick Squiz');
    expect(introHtml).toContain('First question');
    expect(formatPhaseLabel(introView.phase)).toBe('Round Intro');

    // Question 1 Ready -> Open (with team answer + away count + pause)
    state = step(state, { type: 'ADVANCE' }, now);
    const readyHtml = renderView(viewFor(state, DEMO_NIGHT, { role: 'host' }, now));
    expect(readyHtml).toContain('Start clock');
    expect(readyHtml).toContain('Preview only');

    state = step(state, { type: 'ADVANCE' }, now);
    state = step(
      state,
      { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false },
      now,
    );
    state = step(
      state,
      { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: true },
      now,
    );
    state = step(
      state,
      { type: 'TEAM_FOCUS', teamId: 't1', questionId: 'q1-classic', visible: false },
      now,
    );
    state = step(
      state,
      { type: 'TEAM_ANSWER', teamId: 't1', questionId: 'q1-classic', payload: { text: 'twenty-five' }, final: true },
      now,
    );
    state = step(
      state,
      { type: 'TEAM_ANSWER', teamId: 't2', questionId: 'q1-classic', payload: { text: 'Twenty Five' }, final: true },
      now,
    );
    state = step(state, { type: 'PAUSE_CLOCK' }, now + 5000);
    const openPausedHtml = renderView(viewFor(state, DEMO_NIGHT, { role: 'host' }, now + 5000));
    expect(openPausedHtml).toContain('Lock answers');
    expect(openPausedHtml).toContain('Resume');
    expect(openPausedHtml).toContain('+10s');
    expect(openPausedHtml).toContain('End stage now');
    expect(openPausedHtml).toContain('left the app ×2');
    expect(openPausedHtml).toContain('Away now');

    // Question 1 Locked (grouped marking review)
    state = step(state, { type: 'ADVANCE' }, now + 6000);
    const lockedHtml = renderView(viewFor(state, DEMO_NIGHT, { role: 'host' }, now + 6000));
    expect(lockedHtml).toContain('Reveal answer');
    expect(lockedHtml).toContain('2 teams');
    expect(lockedHtml).toContain('Accept +2');
    expect(lockedHtml).toContain('+2 pending');

    // Walk remaining demo night to verify every format Host component (clues, wall, chrono, map), round_scores, and final render cleanly
    const renderedFormats = new Set<string>(['classic']);
    let sawRoundScores = false;
    let safety = 0;

    while (state.phase !== 'final' && safety < 200) {
      safety += 1;
      now += 1000;
      state = step(state, { type: 'ADVANCE' }, now);
      const v = viewFor(state, DEMO_NIGHT, { role: 'host' }, now);
      const desc = describeNextStep(v);
      expect(desc.length).toBeGreaterThan(0);

      if (v.phase === 'round_scores' && !sawRoundScores) {
        sawRoundScores = true;
        const scoresHtml = renderView(v);
        expect(scoresHtml).toContain('Round Scores');
      }

      if (v.phase === 'question_open' && v.question && !renderedFormats.has(v.question.kind)) {
        renderedFormats.add(v.question.kind);
        const fmtHtml = renderView(v);
        if (v.question.kind === 'map') {
          expect(fmtHtml).toContain(v.question.prompt);
          expect(fmtHtml).toContain(v.question.targetLabel);
        } else if (v.question.kind === 'wall') {
          expect(fmtHtml).toContain('Solved Wall');
          expect(fmtHtml).toContain(v.question.groups[0].connection);
        } else if (v.question.kind === 'clues') {
          expect(fmtHtml).toContain('Next clue');
          expect(fmtHtml).toContain(v.question.answer);
        } else if (v.question.kind === 'chrono') {
          expect(fmtHtml).toContain('Correct order');
        }
      }
    }

    expect(renderedFormats).toEqual(new Set(['classic', 'clues', 'wall', 'chrono', 'map']));
    expect(sawRoundScores).toBe(true);
    expect(state.phase).toBe('final');

    const finalHtml = renderView(viewFor(state, DEMO_NIGHT, { role: 'host' }, now));
    expect(finalHtml).toContain('Final Standings');
    expect(finalHtml).toContain('Reset night');
  });
});

describe('Host console live server integration', () => {
  it('runs the full demo night start to finish with ADVANCE, supports clock controls, overrides, score adjustments, team management, and reset', async () => {
    const server = await startTriviaServer({
      port: 0,
      persist: false,
      quiet: true,
      clockScale: 10, // Long clocks so host drives transitions deterministically
      hostPin: '9876',
    });

    const host = new RoomClient('host', {
      socketFactory: () => createRoomSocket(server.url),
      ackTimeoutMs: 4000,
      clockSyncSamples: 1,
    });
    const teamA = new RoomClient('team', {
      socketFactory: () => createRoomSocket(server.url),
      ackTimeoutMs: 4000,
      clockSyncSamples: 1,
    });
    const teamB = new RoomClient('team', {
      socketFactory: () => createRoomSocket(server.url),
      ackTimeoutMs: 4000,
      clockSyncSamples: 1,
    });

    try {
      // 1. PIN gate check: bad PIN fails, valid PIN connects.
      const badAck = await host.connect({ code: server.info.roomCode, pin: '0000' });
      expect(badAck.ok).toBe(false);

      const okAck = await host.connect({ code: server.info.roomCode, pin: '9876' });
      expect(okAck).toEqual({ ok: true });
      await waitFor(() => host.getSnapshot().view !== null);

      // 2. Two teams join.
      const joinA = await teamA.connect({ code: server.info.roomCode, name: 'Quizzy Rascals' });
      const joinB = await teamB.connect({ code: server.info.roomCode, name: 'Agatha Quiztie' });
      expect(joinA.ok && joinB.ok).toBe(true);
      const teamAId = joinA.ok ? joinA.teamId! : '';
      const teamBId = joinB.ok ? joinB.teamId! : '';

      await waitFor(() => (host.getSnapshot().view?.teams.length ?? 0) === 2);

      // 3. Advance to Round 1 Q1 open, test clock pause / resume / +10s.
      expect(host.getSnapshot().view?.nextActionLabel).toBe('Start the night');
      await host.sendHostAction({ type: 'ADVANCE' }); // round_intro
      await host.sendHostAction({ type: 'ADVANCE' }); // question_ready
      await host.sendHostAction({ type: 'ADVANCE' }); // question_open
      await waitFor(() => host.getSnapshot().view?.phase === 'question_open');

      const initialDuration = host.getSnapshot().view?.clock?.durationMs ?? 0;
      const pauseAck = await host.sendHostAction({ type: 'PAUSE_CLOCK' });
      expect(pauseAck).toEqual({ ok: true });
      await waitFor(() => host.getSnapshot().view?.clock?.pausedRemainingMs !== undefined);

      const addAck = await host.sendHostAction({ type: 'ADD_TIME', seconds: 10 });
      expect(addAck).toEqual({ ok: true });
      await waitFor(
        () => (host.getSnapshot().view?.clock?.durationMs ?? 0) === initialDuration + 10_000,
      );

      const resumeAck = await host.sendHostAction({ type: 'RESUME_CLOCK' });
      expect(resumeAck).toEqual({ ok: true });
      await waitFor(() => host.getSnapshot().view?.clock?.pausedRemainingMs === undefined);

      // Teams submit answers: Team A correct ("25"), Team B wrong ("24").
      const q1Id = host.getSnapshot().view!.question!.id;
      await teamA.sendAnswer(q1Id, { text: '25' }, true);
      await teamB.sendAnswer(q1Id, { text: '24' }, true);

      // Lock answers via primary ADVANCE.
      await host.sendHostAction({ type: 'ADVANCE' });
      await waitFor(() => host.getSnapshot().view?.phase === 'question_locked');
      expect(host.getSnapshot().view?.markings[teamAId]?.points).toBe(2);
      expect(host.getSnapshot().view?.markings[teamBId]?.points).toBe(0);

      // Reveal answer, then override Team B's marking and verify leaderboard total updates immediately.
      await host.sendHostAction({ type: 'ADVANCE' });
      await waitFor(() => host.getSnapshot().view?.phase === 'question_revealed');
      expect(
        host.getSnapshot().view?.leaderboard.find((s) => s.teamId === teamBId)?.total,
      ).toBe(0);

      const ovrAck = await host.sendHostAction({
        type: 'OVERRIDE_MARKING',
        questionId: q1Id,
        teamId: teamBId,
        points: 2,
      });
      expect(ovrAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.leaderboard.find((s) => s.teamId === teamBId)?.total === 2,
      );

      // Simultaneous group-override burst (matching ClassicHost / CluesHost group buttons).
      const groupAcks = await Promise.all([
        host.sendHostAction({
          type: 'OVERRIDE_MARKING',
          questionId: q1Id,
          teamId: teamAId,
          points: 2,
        }),
        host.sendHostAction({
          type: 'OVERRIDE_MARKING',
          questionId: q1Id,
          teamId: teamBId,
          points: 2,
        }),
      ]);
      expect(groupAcks).toEqual([{ ok: true }, { ok: true }]);

      // Manual score adjustment updates totals immediately (+3 and -1).
      const adjPlusAck = await host.sendHostAction({
        type: 'ADJUST_SCORE',
        teamId: teamAId,
        delta: 3,
        note: 'Best team name',
      });
      expect(adjPlusAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.leaderboard.find((s) => s.teamId === teamAId)?.total === 5,
      );

      const adjMinusAck = await host.sendHostAction({
        type: 'ADJUST_SCORE',
        teamId: teamAId,
        delta: -1,
      });
      expect(adjMinusAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.leaderboard.find((s) => s.teamId === teamAId)?.total === 4,
      );

      // Rename team.
      const renameAck = await host.sendHostAction({
        type: 'RENAME_TEAM',
        teamId: teamBId,
        name: 'The Squizzards',
      });
      expect(renameAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.teams.find((t) => t.id === teamBId)?.name === 'The Squizzards',
      );

      // Drive the rest of the demo night all the way to `final` using ONLY ADVANCE.
      let steps = 0;
      while (host.getSnapshot().view?.phase !== 'final' && steps < 150) {
        const prevRev = host.getSnapshot().view?.revision ?? 0;
        const advAck = await host.sendHostAction({ type: 'ADVANCE' });
        expect(advAck).toEqual({ ok: true });
        await waitFor(() => (host.getSnapshot().view?.revision ?? 0) > prevRev);
        steps += 1;
      }

      const finalView = host.getSnapshot().view!;
      expect(finalView.phase).toBe('final');
      expect(finalView.nextActionLabel).toBe('Reset night');
      expect(finalView.runSheet.every((r) => r.status === 'done')).toBe(true);
      expect(finalView.leaderboard.find((s) => s.teamId === teamAId)?.total).toBe(4);
      expect(finalView.leaderboard.find((s) => s.teamId === teamBId)?.total).toBe(2);

      // Remove Team B and verify removal.
      const removeAck = await host.sendHostAction({ type: 'REMOVE_TEAM', teamId: teamBId });
      expect(removeAck).toEqual({ ok: true });
      await waitFor(() => (host.getSnapshot().view?.teams.length ?? 0) === 1);

      // Reset night keeping teams -> back to lobby with 1 team and 0 points.
      const resetKeepAck = await host.sendHostAction({ type: 'RESET_NIGHT', keepTeams: true });
      expect(resetKeepAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.phase === 'lobby' &&
          host.getSnapshot().view?.teams.length === 1 &&
          host.getSnapshot().view?.leaderboard[0]?.total === 0,
      );

      // Reset night clearing teams -> 0 teams in lobby.
      const resetClearAck = await host.sendHostAction({ type: 'RESET_NIGHT', keepTeams: false });
      expect(resetClearAck).toEqual({ ok: true });
      await waitFor(
        () =>
          host.getSnapshot().view?.phase === 'lobby' &&
          host.getSnapshot().view?.teams.length === 0,
      );
    } finally {
      host.dispose();
      teamA.dispose();
      teamB.dispose();
      await server.close();
    }
  });
});
