import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../../../shared/brand';
import { DEMO_NIGHT } from '../../../shared/content/demo-night';
import { FORMAT_KINDS } from '../../../shared/formats/contract';
import { FORMAT_META, getAnyFormatModule } from '../../../shared/formats/index';
import type { HostTeamInfo, Phase } from '../../../shared/types';
import { App } from '../../App';
import { getAnyFormatUI } from '../../formats/registry';

const SAMPLE_TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
];

describe('App routing and /dev format playground', () => {
  it.each(['/', '/host', '/display', '/play', '/dev'])(
    'renders route %s with brand logo',
    (route) => {
      const html = renderToStaticMarkup(<App pathname={route} />);
      expect(html).toContain(BRAND.name);
    },
  );

  it('lists all five formats and renders Team, Display, and Host panes in /dev', () => {
    const html = renderToStaticMarkup(<App pathname="/dev" />);
    for (const kind of FORMAT_KINDS) {
      expect(html).toContain(FORMAT_META[kind].defaultRoundName);
      expect(html).toContain(kind);
    }
    expect(html).toContain('Team Controller');
    expect(html).toContain('Venue Display');
    expect(html).toContain('Host Console');
    expect(html).toContain('Phase:');
    expect(html).toContain('Stage:');
  });

  it.each(FORMAT_KINDS)(
    'renders stub Team, Display, and Host components for format %s across phases',
    (kind) => {
      const question = DEMO_NIGHT.rounds
        .flatMap((r) => r.questions)
        .find((q) => q.kind === kind)!;
      const mod = getAnyFormatModule(kind);
      const ui = getAnyFormatUI(kind);
      const pub = mod.toPublic(question, 0);
      const reveal = mod.toReveal(question);
      const phases: Phase[] = ['question_open', 'question_locked', 'question_revealed'];

      for (const phase of phases) {
        const isRevealed = phase === 'question_revealed';
        const teamHtml = renderToStaticMarkup(
          <ui.Team
            question={pub}
            answer={null}
            clock={null}
            serverOffsetMs={0}
            phase={phase}
            reveal={isRevealed ? reveal : null}
            marking={isRevealed ? mod.mark(question, undefined) : null}
            showPromptOnPhones={false}
            locked={phase !== 'question_open'}
            onDraft={async () => ({ ok: true })}
            onLock={async () => ({ ok: true })}
          />,
        );
        expect(teamHtml.length).toBeGreaterThan(0);

        const displayHtml = renderToStaticMarkup(
          <ui.Display
            question={pub}
            clock={null}
            serverOffsetMs={0}
            phase={phase}
            reveal={isRevealed ? reveal : null}
            teamStatuses={SAMPLE_TEAMS.map((t) => ({
              teamId: t.id,
              teamName: t.name,
              connected: t.connected,
              locked: false,
            }))}
            teamResults={
              isRevealed
                ? SAMPLE_TEAMS.map((t) => ({
                    teamId: t.id,
                    teamName: t.name,
                    marking: mod.mark(question, undefined),
                  }))
                : null
            }
          />,
        );
        expect(displayHtml.length).toBeGreaterThan(0);

        const hostHtml = renderToStaticMarkup(
          <ui.Host
            question={question}
            publicQuestion={pub}
            teams={SAMPLE_TEAMS}
            answers={{}}
            markings={{}}
            phase={phase}
            stageIndex={0}
            onOverride={() => undefined}
          />,
        );
        expect(hostHtml.length).toBeGreaterThan(0);
      }
    },
  );
});
