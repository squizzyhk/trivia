import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cluesModule } from '../../../shared/formats/clues/logic';
import type { CluesAnswer, CluesQuestion } from '../../../shared/formats/clues/types';
import type { HostTeamInfo, TeamQuestionStatus } from '../../../shared/types';
import { CluesDisplay } from './Display';
import { CluesHost } from './Host';
import { CluesTeam } from './Team';

const SAMPLE_Q: CluesQuestion = {
  id: 'q-clues-ui-test',
  kind: 'clues',
  category: 'Who am I?',
  clues: [
    'Clue one hardest text.',
    'Clue two harder text.',
    'Clue three medium text.',
    'Clue four easiest text.',
  ],
  values: [5, 3, 2, 1],
  stageSeconds: 20,
  answer: 'Phar Lap',
  accepted: ['Phar Lap', 'Pharlap'],
  hostNote: 'Born in NZ, legend in Australia.',
  explanation: 'Won the 1930 Melbourne Cup.',
};

const TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
  { id: 't3', name: 'Agatha Quiztie', connected: true, awayCount: 0, isAway: false },
];

describe('Slow Reveal UI components (Team, Display, Host)', () => {
  describe('CluesDisplay', () => {
    it.each([
      { stage: 0, worth: 'Worth 5' },
      { stage: 1, worth: 'Worth 3' },
      { stage: 2, worth: 'Worth 2' },
      { stage: 3, worth: 'Worth 1' },
    ])('stacks clues 1..n with prominent "$worth" at stage $stage', ({ stage, worth }) => {
      const pub = cluesModule.toPublic(SAMPLE_Q, stage);
      const statuses: TeamQuestionStatus[] = [
        { teamId: 't1', teamName: 'Quizzy Rascals', connected: true, locked: true },
        { teamId: 't2', teamName: 'Les Quizerables', connected: true, locked: false },
      ];
      const html = renderToStaticMarkup(
        <CluesDisplay
          question={pub}
          clock={null}
          serverOffsetMs={0}
          phase="question_open"
          reveal={null}
          teamStatuses={statuses}
          teamResults={null}
        />,
      );

      expect(html).toContain(worth);
      expect(html).toContain('Who am I?');
      expect(html).toContain('1 / 2 locked in');
      expect(html).toContain('Quizzy Rascals');
      expect(html).toContain('Les Quizerables');
      expect(html).not.toContain(SAMPLE_Q.answer);

      for (let i = 0; i <= stage; i++) {
        expect(html).toContain(SAMPLE_Q.clues[i]);
      }
      for (let i = stage + 1; i < SAMPLE_Q.clues.length; i++) {
        expect(html).not.toContain(SAMPLE_Q.clues[i]);
      }
    });

    it('shows the canonical answer and team results at reveal', () => {
      const pub = cluesModule.toPublic(SAMPLE_Q, 3);
      const reveal = cluesModule.toReveal(SAMPLE_Q);
      const a1: CluesAnswer = { text: 'Phar Lap', locked: true, lockedStage: 1 };
      const a2: CluesAnswer = { text: 'Makybe Diva', locked: true, lockedStage: 0 };

      const html = renderToStaticMarkup(
        <CluesDisplay
          question={pub}
          clock={null}
          serverOffsetMs={0}
          phase="question_revealed"
          reveal={reveal}
          teamStatuses={[]}
          teamResults={[
            { teamId: 't1', teamName: 'Quizzy Rascals', answer: a1, marking: cluesModule.mark(SAMPLE_Q, a1) },
            { teamId: 't2', teamName: 'Les Quizerables', answer: a2, marking: cluesModule.mark(SAMPLE_Q, a2) },
          ]}
        />,
      );

      expect(html).toContain('Phar Lap');
      expect(html).toContain('Won the 1930 Melbourne Cup.');
      expect(html).toContain('+3');
      expect(html).toContain('Clue 2');
      expect(html).toContain('Makybe Diva');
    });
  });

  describe('CluesTeam', () => {
    it('shows current value on the Lock in button and respects showPromptOnPhones', () => {
      const pub = cluesModule.toPublic(SAMPLE_Q, 1);

      const htmlNoPrompt = renderToStaticMarkup(
        <CluesTeam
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
      expect(htmlNoPrompt).toContain('Lock in for 3 pts');
      expect(htmlNoPrompt).not.toContain(SAMPLE_Q.clues[0]);
      expect(htmlNoPrompt).not.toContain(SAMPLE_Q.clues[1]);
      expect(htmlNoPrompt).not.toContain(SAMPLE_Q.answer);

      const htmlWithPrompt = renderToStaticMarkup(
        <CluesTeam
          question={pub}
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
      expect(htmlWithPrompt).toContain(SAMPLE_Q.clues[0]);
      expect(htmlWithPrompt).toContain(SAMPLE_Q.clues[1]);
      expect(htmlWithPrompt).not.toContain(SAMPLE_Q.clues[2]);
    });

    it('renders a clear locked state without leaking right/wrong before reveal', () => {
      const pub = cluesModule.toPublic(SAMPLE_Q, 2);
      const lockedAns: CluesAnswer = { text: 'Wrong Horse', locked: true, lockedStage: 1 };

      const html = renderToStaticMarkup(
        <CluesTeam
          question={pub}
          answer={lockedAns}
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
      expect(html).toContain('Wrong Horse');
      expect(html).toContain('Clue 2');
      expect(html).toContain('3 pts');
      expect(html).not.toContain('Correct!');
      expect(html).not.toContain('Not quite');
      expect(html).not.toContain(SAMPLE_Q.answer);
    });

    it('renders answer and personal marking at reveal', () => {
      const pub = cluesModule.toPublic(SAMPLE_Q, 3);
      const ans: CluesAnswer = { text: 'Phar Lap', locked: true, lockedStage: 0 };
      const marking = cluesModule.mark(SAMPLE_Q, ans);

      const html = renderToStaticMarkup(
        <CluesTeam
          question={pub}
          answer={ans}
          clock={null}
          serverOffsetMs={0}
          phase="question_revealed"
          reveal={cluesModule.toReveal(SAMPLE_Q)}
          marking={marking}
          showPromptOnPhones={false}
          locked={true}
          onDraft={async () => ({ ok: true })}
          onLock={async () => ({ ok: true })}
        />,
      );

      expect(html).toContain('Phar Lap');
      expect(html).toContain('Correct!');
      expect(html).toContain('+5');
    });
  });

  describe('CluesHost', () => {
    it('shows all four clues, the answer, lock timing per team, and grouped answers when locked', () => {
      const pub = cluesModule.toPublic(SAMPLE_Q, 1);
      const answers: Record<string, CluesAnswer> = {
        t1: { text: 'Phar Lap', locked: true, lockedStage: 0 },
        t2: { text: 'phar lap!', locked: true, lockedStage: 2 },
        t3: { text: 'Makybe Diva', locked: true, lockedStage: 3 },
      };
      const markings = {
        t1: cluesModule.mark(SAMPLE_Q, answers.t1),
        t2: cluesModule.mark(SAMPLE_Q, answers.t2),
        t3: cluesModule.mark(SAMPLE_Q, answers.t3),
      };

      const html = renderToStaticMarkup(
        <CluesHost
          question={SAMPLE_Q}
          publicQuestion={pub}
          teams={TEAMS}
          answers={answers}
          markings={markings}
          phase="question_locked"
          stageIndex={3}
          onOverride={() => undefined}
        />,
      );

      // All four clues visible to host
      for (const clue of SAMPLE_Q.clues) {
        expect(html).toContain(clue);
      }
      expect(html).toContain(SAMPLE_Q.answer);
      expect(html).toContain(SAMPLE_Q.hostNote!);
      // Lock stages per team
      expect(html).toContain('Clue 1 · 5 pts');
      expect(html).toContain('Clue 3 · 2 pts');
      expect(html).toContain('Clue 4 · 1 pt');
      // Grouped answers section merges "Phar Lap" and "phar lap!"
      expect(html).toContain('Grouped Answers (2)');
      expect(html).toContain('×2');
    });
  });
});
