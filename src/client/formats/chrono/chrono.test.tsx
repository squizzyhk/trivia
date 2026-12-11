import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { chronoModule } from '../../../shared/formats/chrono/logic';
import type { ChronoQuestion } from '../../../shared/formats/chrono/types';
import type { HostTeamInfo } from '../../../shared/types';
import { ChronoDisplay } from './Display';
import { ChronoHost } from './Host';
import { ChronoTeam } from './Team';

const QUESTION: ChronoQuestion = {
  id: 'q-chrono-ui-test',
  kind: 'chrono',
  prompt: 'Order these Australian moments, earliest first.',
  items: [
    { id: 'federation', label: 'Federation of Australia', sortValue: 1901, displayDate: '1901' },
    { id: 'harbour-bridge', label: 'Sydney Harbour Bridge opens', sortValue: 1932, displayDate: '1932' },
    { id: 'melb-olympics', label: 'Melbourne hosts the Olympics', sortValue: 1956, displayDate: '1956' },
    { id: 'decimal-currency', label: 'Decimal currency arrives', sortValue: 1966, displayDate: '1966' },
    { id: 'opera-house', label: 'Sydney Opera House opens', sortValue: 1973, displayDate: '1973' },
  ],
  timeSeconds: 60,
  scoring: { exact: 5, oneOut: 3, twoOut: 1 },
  hostNote: '1901 -> 1932 -> 1956 -> 1966 -> 1973.',
};

const TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
];

describe('Chrono UI components', () => {
  const pub = chronoModule.toPublic(QUESTION, 0);
  const reveal = chronoModule.toReveal(QUESTION);

  it('ChronoTeam renders Earliest/Latest markers, up/down buttons, drag regions, and no dates before reveal', () => {
    const html = renderToStaticMarkup(
      <ChronoTeam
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

    expect(html).toContain('Earliest');
    expect(html).toContain('Latest');
    expect(html).toContain('Lock in order');
    expect(html).toContain('Drag to reorder');
    expect(html).toContain('Move Federation of Australia up');
    expect(html).toContain('Move Federation of Australia down');
    for (const item of QUESTION.items) {
      expect(html).toContain(item.label);
      expect(html).not.toContain(item.displayDate);
    }
  });

  it('ChronoTeam renders reveal dates and score after question_revealed', () => {
    const order = [
      'harbour-bridge',
      'melb-olympics',
      'decimal-currency',
      'opera-house',
      'federation',
    ];
    const marking = chronoModule.mark(QUESTION, { order, locked: true });
    const html = renderToStaticMarkup(
      <ChronoTeam
        question={pub}
        answer={{ order, locked: true }}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={reveal}
        marking={marking}
        showPromptOnPhones={false}
        locked={true}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );

    expect(html).toContain('Correct order');
    expect(html).toContain('Your order');
    expect(html).toContain('1 item out of place');
    for (const item of QUESTION.items) {
      expect(html).toContain(item.displayDate);
    }
  });

  it('ChronoDisplay hides dates during play and shows chronological dates and scores at reveal', () => {
    const openHtml = renderToStaticMarkup(
      <ChronoDisplay
        question={pub}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        teamStatuses={[
          { teamId: 't1', teamName: 'Quizzy Rascals', connected: true, locked: true },
          { teamId: 't2', teamName: 'Les Quizerables', connected: true, locked: false },
        ]}
        teamResults={null}
      />,
    );

    expect(openHtml).toContain(QUESTION.prompt);
    expect(openHtml).toContain('Quizzy Rascals');
    for (const item of QUESTION.items) {
      expect(openHtml).toContain(item.label);
      expect(openHtml).not.toContain(item.displayDate);
    }

    const perfectOrder = QUESTION.items.map((i) => i.id);
    const revealHtml = renderToStaticMarkup(
      <ChronoDisplay
        question={pub}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={reveal}
        teamStatuses={[]}
        teamResults={[
          {
            teamId: 't1',
            teamName: 'Quizzy Rascals',
            answer: { order: perfectOrder, locked: true },
            marking: chronoModule.mark(QUESTION, { order: perfectOrder, locked: true }),
          },
        ]}
      />,
    );

    expect(revealHtml).toContain('Correct Timeline');
    expect(revealHtml).toContain('Quizzy Rascals');
    expect(revealHtml).toContain('+5');
    for (const item of QUESTION.items) {
      expect(revealHtml).toContain(item.displayDate);
    }
  });

  it('ChronoHost shows correct order with dates, team orders, and override buttons', () => {
    const order = QUESTION.items.map((i) => i.id);
    const marking = chronoModule.mark(QUESTION, { order, locked: true });
    const html = renderToStaticMarkup(
      <ChronoHost
        question={QUESTION}
        publicQuestion={pub}
        teams={TEAMS}
        answers={{ t1: { order, locked: true } }}
        markings={{ t1: marking }}
        phase="question_locked"
        stageIndex={0}
        onOverride={() => undefined}
      />,
    );

    expect(html).toContain('Correct order');
    expect(html).toContain('Host note:');
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('5/5');
    expect(html).toContain('Set pts:');
    for (const item of QUESTION.items) {
      expect(html).toContain(item.displayDate);
    }
  });
});
