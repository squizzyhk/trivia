import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../../../shared/brand';
import { DEMO_NIGHT } from '../../../shared/content/demo-night';
import { createRoom, reduce, viewFor } from '../../../shared/engine/index';
import type { DisplayView, EngineAction, RoomState, TeamScore } from '../../../shared/types';
import { DisplayStage, buildJoinUrl } from './DisplayStage';

const BASE_NOW = 1_750_000_000_000;

function apply(state: RoomState, action: EngineAction, now = BASE_NOW): RoomState {
  const res = reduce(state, action, { now, night: DEMO_NIGHT });
  if (res.error) {
    throw new Error(`Unexpected reducer error for ${action.type}: ${res.error}`);
  }
  return res.state;
}

function setupLobbyWithTeams(): RoomState {
  let state = createRoom({
    code: BRAND.defaultRoomCode,
    night: DEMO_NIGHT,
    clockScale: 1,
  });
  state = apply(state, {
    type: 'TEAM_JOIN',
    teamId: 't1',
    name: 'Quizzy Rascals',
    secret: 'sec-1',
  });
  state = apply(state, {
    type: 'TEAM_JOIN',
    teamId: 't2',
    name: 'Les Quizerables',
    secret: 'sec-2',
  });
  state = apply(state, {
    type: 'TEAM_JOIN',
    teamId: 't3',
    name: 'Agatha Quiztie',
    secret: 'sec-3',
  });
  return state;
}

function renderStage(
  view: DisplayView | null,
  overrides: Partial<Parameters<typeof DisplayStage>[0]> = {},
): string {
  const roomCode = view?.roomCode ?? BRAND.defaultRoomCode;
  return renderToStaticMarkup(
    <DisplayStage
      view={view}
      status="live"
      error={null}
      serverOffsetMs={0}
      joinUrl={`http://192.168.1.42:5173/play?room=${encodeURIComponent(roomCode)}`}
      roomCode={roomCode}
      {...overrides}
    />,
  );
}

describe('Venue Display (T13)', () => {
  it('buildJoinUrl points to /play?room=<CODE> and preserves LAN origin', () => {
    expect(
      buildJoinUrl('http://192.168.1.50:5173/play?room=OLD', BRAND.defaultRoomCode),
    ).toBe(`http://192.168.1.50:5173/play?room=${BRAND.defaultRoomCode}`);

    expect(buildJoinUrl('http://10.0.0.8:3000', 'pub9')).toBe(
      'http://10.0.0.8:3000/play?room=PUB9',
    );

    expect(buildJoinUrl(null, BRAND.defaultRoomCode)).toContain(
      `/play?room=${BRAND.defaultRoomCode}`,
    );
  });

  it('renders connecting screen before first snapshot with zero controls', () => {
    const html = renderStage(null, { status: 'connecting' });
    expect(html).toContain('data-phase="connecting"');
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.tagline);
    expect(html).toContain(BRAND.defaultRoomCode);
    expect(html).toContain('data-status="connecting"');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<input');
  });

  it('shows a clear Reconnecting badge and alert banner on disconnect, then clears when live', () => {
    const state = setupLobbyWithTeams();
    const view = viewFor(state, DEMO_NIGHT, { role: 'display' }, BASE_NOW);

    const reconnectingHtml = renderStage(view, { status: 'reconnecting' });
    expect(reconnectingHtml).toContain('data-testid="reconnect-banner"');
    expect(reconnectingHtml).toContain('Reconnecting');
    expect(reconnectingHtml).toContain('data-status="reconnecting"');
    // Keeps the current phase visible beneath the banner while recovering
    expect(reconnectingHtml).toContain('Quizzy Rascals');

    const liveHtml = renderStage(view, { status: 'live' });
    expect(liveHtml).not.toContain('data-testid="reconnect-banner"');
    expect(liveHtml).toContain('data-status="live"');
  });

  it('renders lobby with brand logo, tagline, scannable QR to /play?room=SQUIZ, room code, and teams', () => {
    const state = setupLobbyWithTeams();
    const view = viewFor(state, DEMO_NIGHT, { role: 'display' }, BASE_NOW);
    const joinUrl = `http://192.168.1.42:5173/play?room=${BRAND.defaultRoomCode}`;
    const html = renderStage(view, { joinUrl });

    expect(html).toContain('data-phase="lobby"');
    expect(html).toContain('h-dvh w-screen overflow-hidden');
    expect(html).toContain('tv-display-root');
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.tagline);
    expect(html).toContain(BRAND.defaultRoomCode);
    expect(html).toContain(joinUrl);
    expect(html).toContain('<svg');
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('Les Quizerables');
    expect(html).toContain('Agatha Quiztie');
    // Read-only TV display: no interactive controls
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<input');
  });

  it('renders round_intro and question_ready without leaking question text or answers', () => {
    let state = setupLobbyWithTeams();
    state = apply(state, { type: 'ADVANCE' }); // -> round_intro
    const introView = viewFor(state, DEMO_NIGHT, { role: 'display' }, BASE_NOW);
    const introHtml = renderStage(introView);

    expect(introHtml).toContain('data-phase="round_intro"');
    expect(introHtml).toContain('Round 1 of 5');
    expect(introHtml).toContain(DEMO_NIGHT.rounds[0].name);
    expect(introHtml).toContain(DEMO_NIGHT.rounds[0].rule);
    expect(introHtml).not.toContain('AFL');

    state = apply(state, { type: 'ADVANCE' }); // -> question_ready
    const readyView = viewFor(state, DEMO_NIGHT, { role: 'display' }, BASE_NOW);
    const readyHtml = renderStage(readyView);

    expect(readyHtml).toContain('data-phase="question_ready"');
    expect(readyHtml).toContain('Question 1 of 3');
    expect(readyHtml).not.toContain('AFL');
    expect(readyHtml).not.toContain('netball');
  });

  it('drives all five formats through open, locked, and revealed with strict no-leak enforcement', () => {
    let state = setupLobbyWithTeams();
    let now = BASE_NOW;

    // Walk every round in DEMO_NIGHT and check the first question of each format
    const seenKinds = new Set<string>();

    while (state.phase !== 'final') {
      if (state.phase === 'question_open') {
        const openView = viewFor(state, DEMO_NIGHT, { role: 'display' }, now);
        const kind = openView.question?.kind;
        expect(kind).toBeTruthy();

        if (kind) {
          seenKinds.add(kind);
          const round = DEMO_NIGHT.rounds[state.roundIndex];
          const fullQ = round.questions[state.questionIndex];

          // Lock in team 1 on first classic question to verify lock-in strip
          if (fullQ.id === 'q1-classic') {
            state = apply(
              state,
              {
                type: 'TEAM_ANSWER',
                teamId: 't1',
                questionId: fullQ.id,
                payload: { text: '25' },
                final: true,
              },
              now + 1000,
            );
          }

          const currentOpenView = viewFor(state, DEMO_NIGHT, { role: 'display' }, now + 1000);
          const openHtml = renderStage(currentOpenView);
          expect(openHtml).toContain('data-phase="question_open"');
          expect(openHtml).toContain(`data-format-kind="${kind}"`);
          expect(openHtml).toContain('role="timer"');

          // Assert no answer leaks while open
          if (fullQ.kind === 'classic') {
            expect(openHtml).not.toContain(fullQ.explanation ?? 'impossible-sentinel');
            if (fullQ.id === 'q1-classic') {
              expect(openHtml).toContain('1 / 3 locked');
            }
          } else if (fullQ.kind === 'clues') {
            expect(openHtml).not.toContain(fullQ.answer);
            expect(openHtml).not.toContain(fullQ.clues[1]);
          } else if (fullQ.kind === 'wall') {
            for (const g of fullQ.groups) {
              expect(openHtml).not.toContain(g.connection);
            }
          } else if (fullQ.kind === 'chrono') {
            for (const item of fullQ.items) {
              expect(openHtml).not.toContain(item.displayDate);
            }
          } else if (fullQ.kind === 'map') {
            if (!fullQ.prompt.includes(fullQ.targetLabel)) {
              expect(openHtml).not.toContain(fullQ.targetLabel);
            }
            expect(openHtml).not.toContain('data-target-marker="true"');
            expect(openHtml).not.toContain(fullQ.target.lat.toFixed(2));
          }

          // Advance through all remaining stages to reach question_locked
          while (state.phase === 'question_open') {
            now += 5000;
            state = apply(state, { type: 'ADVANCE' }, now);
          }
          expect(state.phase).toBe('question_locked');

          const lockedView = viewFor(state, DEMO_NIGHT, { role: 'display' }, now);
          const lockedHtml = renderStage(lockedView);
          expect(lockedHtml).toContain('data-phase="question_locked"');
          expect(lockedHtml).toContain('Locked. Answers are in.');
          expect(lockedHtml).not.toContain('role="timer"');

          if (fullQ.kind === 'clues') {
            expect(lockedHtml).not.toContain(fullQ.answer);
          } else if (fullQ.kind === 'wall') {
            for (const g of fullQ.groups) {
              expect(lockedHtml).not.toContain(g.connection);
            }
          } else if (fullQ.kind === 'chrono') {
            for (const item of fullQ.items) {
              expect(lockedHtml).not.toContain(item.displayDate);
            }
          } else if (fullQ.kind === 'map') {
            expect(lockedHtml).not.toContain('data-target-marker="true"');
          }

          // Advance to question_revealed
          now += 2000;
          state = apply(state, { type: 'ADVANCE' }, now);
          expect(state.phase).toBe('question_revealed');

          const revealView = viewFor(state, DEMO_NIGHT, { role: 'display' }, now);
          const revealHtml = renderStage(revealView);
          expect(revealHtml).toContain('data-phase="question_revealed"');
          expect(revealHtml).toContain('Answer Reveal');

          if (fullQ.kind === 'classic') {
            expect(revealHtml).toContain(fullQ.answer);
          } else if (fullQ.kind === 'clues') {
            expect(revealHtml).toContain(fullQ.answer);
          } else if (fullQ.kind === 'wall') {
            for (const g of fullQ.groups) {
              expect(revealHtml).toContain(g.connection);
            }
          } else if (fullQ.kind === 'chrono') {
            for (const item of fullQ.items) {
              expect(revealHtml).toContain(item.displayDate);
            }
          } else if (fullQ.kind === 'map') {
            expect(revealHtml).toContain('data-target-marker="true"');
            expect(revealHtml).toContain(fullQ.targetLabel);
          }
        }
      }

      now += 1000;
      state = apply(state, { type: 'ADVANCE' }, now);
    }

    expect(seenKinds).toEqual(new Set(['classic', 'clues', 'wall', 'chrono', 'map']));
  });

  it('client-side defense-in-depth suppresses reveal data if erroneously present before question_revealed', () => {
    let state = setupLobbyWithTeams();
    state = apply(state, { type: 'ADVANCE' }); // round_intro
    state = apply(state, { type: 'ADVANCE' }); // question_ready
    state = apply(state, { type: 'ADVANCE' }); // question_open (classic)

    const openView = viewFor(state, DEMO_NIGHT, { role: 'display' }, BASE_NOW);
    const leakedView: DisplayView = {
      ...openView,
      reveal: {
        answer: 'SECRET-ANSWER-SHOULD-NOT-SHOW',
        accepted: ['SECRET-ANSWER-SHOULD-NOT-SHOW'],
      },
    };

    const html = renderStage(leakedView);
    expect(html).not.toContain('SECRET-ANSWER-SHOULD-NOT-SHOW');
  });

  it('renders round_scores and final leaderboards with shared ranks for ties and podium on final', () => {
    const tiedScores: TeamScore[] = [
      {
        teamId: 't1',
        teamName: 'Quizzy Rascals',
        rank: 1,
        total: 18,
        roundTotal: 6,
        adjustmentsTotal: 0,
      },
      {
        teamId: 't2',
        teamName: 'Les Quizerables',
        rank: 1,
        total: 18,
        roundTotal: 6,
        adjustmentsTotal: 0,
      },
      {
        teamId: 't3',
        teamName: 'Agatha Quiztie',
        rank: 3,
        total: 12,
        roundTotal: 4,
        adjustmentsTotal: 0,
      },
    ];

    const baseState = setupLobbyWithTeams();
    const baseView = viewFor(baseState, DEMO_NIGHT, { role: 'display' }, BASE_NOW);

    const roundScoresView: DisplayView = {
      ...baseView,
      phase: 'round_scores',
      roundIndex: 0,
      currentRound: {
        id: DEMO_NIGHT.rounds[0].id,
        index: 0,
        name: DEMO_NIGHT.rounds[0].name,
        rule: DEMO_NIGHT.rounds[0].rule,
        questionCount: DEMO_NIGHT.rounds[0].questions.length,
      },
      leaderboard: tiedScores,
    };

    const roundScoresHtml = renderStage(roundScoresView);
    expect(roundScoresHtml).toContain('data-phase="round_scores"');
    expect(roundScoresHtml).toContain('Leaderboard');
    expect(roundScoresHtml).toContain('data-rank="1"');
    expect(roundScoresHtml).toContain('data-rank="3"');
    expect(roundScoresHtml).not.toContain('data-rank="2"');
    // Both tied leaders display #1
    expect((roundScoresHtml.match(/#1</g) ?? []).length).toBe(2);
    expect(roundScoresHtml).toContain('#3<');
    expect(roundScoresHtml).toContain('+6');

    const finalView: DisplayView = {
      ...baseView,
      phase: 'final',
      roundIndex: DEMO_NIGHT.rounds.length - 1,
      currentRound: null,
      leaderboard: tiedScores,
    };

    const finalHtml = renderStage(finalView);
    expect(finalHtml).toContain('data-phase="final"');
    expect(finalHtml).toContain(`Thanks for playing ${BRAND.name}`);
    expect(finalHtml).toContain(BRAND.tagline);
    expect(finalHtml).toContain('Quizzy Rascals');
    expect(finalHtml).toContain('Les Quizerables');
    expect(finalHtml).toContain('Agatha Quiztie');
    // Podium + full table both show shared #1 ranks and #3 (no #2)
    expect(finalHtml).not.toContain('#2<');
    expect((finalHtml.match(/#1</g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
