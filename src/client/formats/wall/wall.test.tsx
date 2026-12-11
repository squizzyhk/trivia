import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_NIGHT } from '../../../shared/content/demo-night';
import { wallModule } from '../../../shared/formats/wall/logic';
import type { WallAnswer, WallQuestion } from '../../../shared/formats/wall/types';
import type { HostTeamInfo, TeamQuestionStatus } from '../../../shared/types';
import { WallDisplay } from './Display';
import { WallHost } from './Host';
import { WallTeam } from './Team';

const WALL_Q = DEMO_NIGHT.rounds
  .flatMap((r) => r.questions)
  .find((q): q is WallQuestion => q.kind === 'wall')!;

const SAMPLE_TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
];

describe('Wall UI components (SSR & no-leak)', () => {
  it('renders WallTeam with 16 tiles, lives indicator, found groups at top, and reveal connections', () => {
    const pub = wallModule.toPublic(WALL_Q, 0);
    const reveal = wallModule.toReveal(WALL_Q);

    // Open phase, 0 found
    const openHtml = renderToStaticMarkup(
      <WallTeam
        question={pub}
        answer={null}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        marking={null}
        showPromptOnPhones={false}
        locked={false}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );
    expect(openHtml).toContain('0/4 groups');
    expect(openHtml).toContain('4/4 lives');
    for (const tile of pub.tiles) {
      expect(openHtml).toContain(tile.text);
    }
    // Connections never appear during play
    for (const g of WALL_Q.groups) {
      expect(openHtml).not.toContain(g.connection);
    }

    // Open phase with 1 group found and 1 wrong guess
    const group0Ids = reveal.groups[0].tiles.map((t) => t.id);
    const partialAnswer: WallAnswer = {
      foundGroups: [{ groupIndex: 0, tileIds: group0Ids }],
      livesLeft: 3,
      wrongGuesses: [[reveal.groups[1].tiles[0].id, reveal.groups[1].tiles[1].id, reveal.groups[2].tiles[0].id, reveal.groups[3].tiles[0].id]],
      locked: false,
    };
    const partialHtml = renderToStaticMarkup(
      <WallTeam
        question={pub}
        answer={partialAnswer}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        marking={null}
        showPromptOnPhones={false}
        locked={false}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );
    expect(partialHtml).toContain('1/4 groups');
    expect(partialHtml).toContain('3/4 lives');
    // Found group tiles appear before remaining tiles
    const foundPos = partialHtml.indexOf(reveal.groups[0].tiles[0].text);
    const unfoundPos = partialHtml.indexOf(reveal.groups[3].tiles[0].text);
    expect(foundPos).toBeGreaterThan(-1);
    expect(unfoundPos).toBeGreaterThan(foundPos);

    // Frozen at 0 lives
    const frozenAnswer: WallAnswer = {
      foundGroups: [{ groupIndex: 0, tileIds: group0Ids }],
      livesLeft: 0,
      wrongGuesses: [],
      locked: true,
    };
    const frozenHtml = renderToStaticMarkup(
      <WallTeam
        question={pub}
        answer={frozenAnswer}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        marking={null}
        showPromptOnPhones={false}
        locked={true}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );
    expect(frozenHtml).toContain('Out of lives');

    // Reveal phase shows all 4 connections and score
    const revealHtml = renderToStaticMarkup(
      <WallTeam
        question={pub}
        answer={partialAnswer}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={reveal}
        marking={wallModule.mark(WALL_Q, partialAnswer)}
        showPromptOnPhones={false}
        locked={true}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );
    for (const g of WALL_Q.groups) {
      expect(revealHtml).toContain(g.connection);
    }
    expect(revealHtml).toContain('Found');
    expect(revealHtml).toContain('Missed');
  });

  it('renders WallDisplay with 16 tiles & counts only before reveal, and 4 connections at reveal', () => {
    const pub = wallModule.toPublic(WALL_Q, 0);
    const reveal = wallModule.toReveal(WALL_Q);
    const statuses: TeamQuestionStatus[] = [
      { teamId: 't1', teamName: 'Quizzy Rascals', connected: true, locked: false, progress: { count: 2, max: 4 } },
      { teamId: 't2', teamName: 'Les Quizerables', connected: true, locked: true, progress: { count: 4, max: 4 } },
    ];

    const openHtml = renderToStaticMarkup(
      <WallDisplay
        question={pub}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        teamStatuses={statuses}
        teamResults={null}
      />,
    );
    for (const tile of pub.tiles) {
      expect(openHtml).toContain(tile.text);
    }
    expect(openHtml).toContain('Quizzy Rascals');
    expect(openHtml).toContain('2/4');
    expect(openHtml).toContain('4/4');
    expect(openHtml).toContain('Cleared');
    for (const g of WALL_Q.groups) {
      expect(openHtml).not.toContain(g.connection);
    }

    const revealHtml = renderToStaticMarkup(
      <WallDisplay
        question={pub}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={reveal}
        teamStatuses={statuses}
        teamResults={[
          {
            teamId: 't1',
            teamName: 'Quizzy Rascals',
            marking: { points: 2, max: 6, verdict: 'partial', detail: '2/4 groups' },
          },
          {
            teamId: 't2',
            teamName: 'Les Quizerables',
            marking: { points: 6, max: 6, verdict: 'correct', detail: '4/4 groups (+2 clear bonus)' },
          },
        ]}
      />,
    );
    for (const g of WALL_Q.groups) {
      expect(revealHtml).toContain(g.connection);
    }
    expect(revealHtml).toContain('+6');
    expect(revealHtml).toContain('+2');
  });

  it('renders WallHost with solved wall, host note, and per-team progress', () => {
    const pub = wallModule.toPublic(WALL_Q, 0);
    const reveal = wallModule.toReveal(WALL_Q);
    const ans1: WallAnswer = {
      foundGroups: [{ groupIndex: 0, tileIds: reveal.groups[0].tiles.map((t) => t.id) }],
      livesLeft: 3,
      wrongGuesses: [['t0', 't1', 't2', 't3']],
      locked: false,
    };

    const hostHtml = renderToStaticMarkup(
      <WallHost
        question={WALL_Q}
        publicQuestion={pub}
        teams={SAMPLE_TEAMS}
        answers={{ t1: ans1 }}
        markings={{ t1: wallModule.mark(WALL_Q, ans1) }}
        phase="question_open"
        stageIndex={0}
        onOverride={() => undefined}
      />,
    );

    for (const g of WALL_Q.groups) {
      expect(hostHtml).toContain(g.connection);
      for (const tile of g.tiles) {
        expect(hostHtml).toContain(tile);
      }
    }
    expect(hostHtml).toContain('Quizzy Rascals');
    expect(hostHtml).toContain('1/4 groups');
    expect(hostHtml).toContain('3/4 lives');
    expect(hostHtml).toContain('1 wrong');
    expect(hostHtml).toContain('Les Quizerables');
  });
});
