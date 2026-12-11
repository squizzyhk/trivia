import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { classicModule } from '../../../shared/formats/classic/logic';
import type { ClassicAnswer, ClassicQuestion } from '../../../shared/formats/classic/types';
import type { HostTeamInfo, TeamQuestionStatus, TeamRevealResult } from '../../../shared/types';
import { ClassicDisplay } from './Display';
import { ClassicHost } from './Host';
import { ClassicTeam } from './Team';

const QUESTION: ClassicQuestion = {
  id: 'q1-classic',
  kind: 'classic',
  prompt:
    'Add the number of players one AFL team has on the field to the number one netball team has on court. What is the total?',
  answer: '25',
  accepted: ['25', 'twenty five', 'twenty-five'],
  points: 2,
  timeSeconds: 30,
  category: 'Australian Sport',
  hostNote: '18 AFL + 7 netball = 25.',
  explanation: '18 on the AFL field plus 7 on the netball court makes 25.',
};

const PUB = classicModule.toPublic(QUESTION, 0);
const REVEAL = classicModule.toReveal(QUESTION);

const TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
  { id: 't3', name: 'Agatha Quiztie', connected: true, awayCount: 0, isAway: false },
];

describe('ClassicTeam', () => {
  it('hides the question prompt when showPromptOnPhones is false and uses >=16px input text', () => {
    const html = renderToStaticMarkup(
      <ClassicTeam
        question={PUB}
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

    expect(html).not.toContain(QUESTION.prompt);
    expect(html).toContain('Eyes on the big screen');
    expect(html).toContain('Lock in');
    // text-lg is 1.125rem (18px >= 16px, preventing iOS Safari zoom)
    expect(html).toContain('text-lg');
  });

  it('shows the question prompt when showPromptOnPhones is true', () => {
    const html = renderToStaticMarkup(
      <ClassicTeam
        question={PUB}
        answer={null}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        marking={null}
        showPromptOnPhones={true}
        locked={false}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );

    expect(html).toContain(QUESTION.prompt);
  });

  it('renders locked state without revealing right/wrong before reveal', () => {
    const html = renderToStaticMarkup(
      <ClassicTeam
        question={PUB}
        answer={{ text: '25', locked: true }}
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

    expect(html).toContain('Locked in');
    expect(html).toContain('Waiting for reveal');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('Correct!');
  });

  it('renders answer and verdict at reveal', () => {
    const html = renderToStaticMarkup(
      <ClassicTeam
        question={PUB}
        answer={{ text: '25', locked: true }}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={REVEAL}
        marking={{ points: 2, max: 2, verdict: 'correct', detail: 'Exact match' }}
        showPromptOnPhones={false}
        locked={true}
        onDraft={async () => ({ ok: true })}
        onLock={async () => ({ ok: true })}
      />,
    );

    expect(html).toContain('Correct!');
    expect(html).toContain('+2 / 2');
    expect(html).toContain(REVEAL.answer);
    expect(html).toContain(REVEAL.explanation!);
  });
});

describe('ClassicDisplay', () => {
  it('shows prompt and lock-in strip during play without leaking the answer', () => {
    const statuses: TeamQuestionStatus[] = [
      { teamId: 't1', teamName: 'Quizzy Rascals', connected: true, locked: true },
      { teamId: 't2', teamName: 'Les Quizerables', connected: true, locked: false },
    ];
    const html = renderToStaticMarkup(
      <ClassicDisplay
        question={PUB}
        clock={null}
        serverOffsetMs={0}
        phase="question_open"
        reveal={null}
        teamStatuses={statuses}
        teamResults={null}
      />,
    );

    expect(html).toContain(QUESTION.prompt);
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('Les Quizerables');
    expect(html).toContain('1 / 2');
    expect(html).not.toContain(QUESTION.explanation!);
  });

  it('shows canonical answer and each team result at reveal', () => {
    const results: TeamRevealResult<ClassicAnswer>[] = [
      {
        teamId: 't1',
        teamName: 'Quizzy Rascals',
        answer: { text: '25', locked: true },
        marking: { points: 2, max: 2, verdict: 'correct', detail: 'Exact match' },
      },
      {
        teamId: 't2',
        teamName: 'Les Quizerables',
        answer: { text: '26', locked: true },
        marking: { points: 0, max: 2, verdict: 'wrong', detail: 'No match' },
      },
    ];
    const html = renderToStaticMarkup(
      <ClassicDisplay
        question={PUB}
        clock={null}
        serverOffsetMs={0}
        phase="question_revealed"
        reveal={REVEAL}
        teamStatuses={[]}
        teamResults={results}
      />,
    );

    expect(html).toContain(REVEAL.answer);
    expect(html).toContain(REVEAL.explanation!);
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('+2');
    expect(html).toContain('Les Quizerables');
    expect(html).toContain('+0');
  });
});

describe('ClassicHost', () => {
  it('groups submissions by normalized text with team counts and accept/reject controls', () => {
    const answers: Record<string, ClassicAnswer> = {
      t1: { text: 'twenty-five', locked: true },
      t2: { text: 'Twenty Five!', locked: true },
      t3: { text: '26', locked: true },
    };
    const markings = {
      t1: classicModule.mark(QUESTION, answers.t1),
      t2: classicModule.mark(QUESTION, answers.t2),
      t3: classicModule.mark(QUESTION, answers.t3),
    };

    const html = renderToStaticMarkup(
      <ClassicHost
        question={QUESTION}
        publicQuestion={PUB}
        teams={TEAMS}
        answers={answers}
        markings={markings}
        phase="question_locked"
        stageIndex={0}
        onOverride={() => undefined}
      />,
    );

    expect(html).toContain(QUESTION.answer);
    expect(html).toContain(QUESTION.hostNote!);
    expect(html).toContain('2 teams');
    expect(html).toContain('1 team');
    expect(html).toContain('normalised: twenty five');
    expect(html).toContain('Accept +2');
    expect(html).toContain('Reject 0');
    expect(html).toContain('left ×1');
  });
});
