import { describe, expect, it } from 'vitest';
import type { HostTeamInfo } from '../../types';
import {
  classicModule,
  groupClassicSubmissions,
  MAX_CLASSIC_ANSWER_LENGTH,
} from './logic';
import type { ClassicAnswer, ClassicQuestion } from './types';

const MELBOURNE_Q: ClassicQuestion = {
  id: 'q-melb',
  kind: 'classic',
  prompt:
    'Which Australian state capital is named after the British Prime Minister who was in office when Queen Victoria came to the throne?',
  answer: 'Melbourne',
  accepted: ['Melbourne'],
  points: 2,
  timeSeconds: 30,
  category: 'Australian History',
  hostNote: 'Named after Viscount Melbourne (PM in 1837).',
  explanation: 'Melbourne was named in 1837 after British Prime Minister Lord Melbourne.',
};

const NUMERIC_Q: ClassicQuestion = {
  id: 'q-25',
  kind: 'classic',
  prompt:
    'Add the number of players one AFL team has on the field to the number one netball team has on court. What is the total?',
  answer: '25',
  accepted: ['25', 'twenty five', 'twenty-five'],
  points: 2,
  timeSeconds: 30,
};

const LONG_WORD_Q: ClassicQuestion = {
  id: 'q-qld',
  kind: 'classic',
  prompt: 'Which Australian state is known as the Sunshine State?',
  answer: 'Queensland',
  accepted: ['Queensland'],
  points: 2,
  timeSeconds: 30,
};

const SHORT_WORD_Q: ClassicQuestion = {
  id: 'q-rome',
  kind: 'classic',
  prompt: 'What is the capital city of Italy?',
  answer: 'Rome',
  accepted: ['Rome'],
  points: 2,
  timeSeconds: 30,
};

const TEAMS: HostTeamInfo[] = [
  { id: 't1', name: 'Quizzy Rascals', connected: true, awayCount: 0, isAway: false },
  { id: 't2', name: 'Les Quizerables', connected: true, awayCount: 1, isAway: false },
  { id: 't3', name: 'Agatha Quiztie', connected: true, awayCount: 0, isAway: false },
  { id: 't4', name: 'The Squizzards', connected: true, awayCount: 2, isAway: true },
];

describe('classicModule metadata and views', () => {
  it('returns single stage with question timeSeconds and maxPoints', () => {
    expect(classicModule.kind).toBe('classic');
    expect(classicModule.stages(MELBOURNE_Q)).toEqual([30]);
    expect(classicModule.maxPoints(MELBOURNE_Q)).toBe(2);
  });

  it('toPublic returns prompt, points, and optional category without leaking answer data', () => {
    const pub = classicModule.toPublic(MELBOURNE_Q, 0);
    expect(pub).toEqual({
      id: 'q-melb',
      kind: 'classic',
      prompt: MELBOURNE_Q.prompt,
      points: 2,
      category: 'Australian History',
    });

    const serialised = JSON.stringify(pub);
    expect(serialised).not.toContain('Melbourne');
    expect(serialised).not.toContain('Viscount');
    expect(serialised).not.toContain('Lord Melbourne');
    expect('answer' in pub).toBe(false);
    expect('accepted' in pub).toBe(false);
    expect('hostNote' in pub).toBe(false);
    expect('explanation' in pub).toBe(false);

    const noCatPub = classicModule.toPublic(NUMERIC_Q, 0);
    expect('category' in noCatPub).toBe(false);
  });

  it('toReveal returns answer, copied accepted list, and optional explanation', () => {
    const rev = classicModule.toReveal(MELBOURNE_Q);
    expect(rev).toEqual({
      answer: 'Melbourne',
      accepted: ['Melbourne'],
      explanation: MELBOURNE_Q.explanation,
    });
    rev.accepted.push('mutated');
    expect(MELBOURNE_Q.accepted).toEqual(['Melbourne']);

    const noExpRev = classicModule.toReveal(NUMERIC_Q);
    expect('explanation' in noExpRev).toBe(false);
  });
});

describe('classicModule submit, lock-then-edit, and draft-then-expiry', () => {
  it('accepts drafts and allows updating them without mutating prev', () => {
    const res1 = classicModule.submit(
      MELBOURNE_Q,
      undefined,
      { text: 'Melb' },
      { stageIndex: 0, final: false },
    );
    expect('answer' in res1).toBe(true);
    if (!('answer' in res1)) return;

    const firstDraft = Object.freeze(res1.answer);
    expect(firstDraft).toEqual({ text: 'Melb', locked: false });
    expect(classicModule.isLocked(firstDraft)).toBe(false);

    const res2 = classicModule.submit(
      MELBOURNE_Q,
      firstDraft,
      { text: 'Melbourne' },
      { stageIndex: 0, final: false },
    );
    expect('answer' in res2).toBe(true);
    if (!('answer' in res2)) return;
    expect(res2.answer).toEqual({ text: 'Melbourne', locked: false });
    expect(firstDraft.text).toBe('Melb');
  });

  it('refuses any draft or final edit after locking in', () => {
    const lockedRes = classicModule.submit(
      MELBOURNE_Q,
      undefined,
      { text: 'Sydney' },
      { stageIndex: 0, final: true },
    );
    expect('answer' in lockedRes).toBe(true);
    if (!('answer' in lockedRes)) return;

    const locked = Object.freeze(lockedRes.answer);
    expect(locked).toEqual({ text: 'Sydney', locked: true });
    expect(classicModule.isLocked(locked)).toBe(true);

    const editDraft = classicModule.submit(
      MELBOURNE_Q,
      locked,
      { text: 'Melbourne' },
      { stageIndex: 0, final: false },
    );
    expect(editDraft).toEqual({ error: 'Answer is already locked' });

    const editFinal = classicModule.submit(
      MELBOURNE_Q,
      locked,
      { text: 'Melbourne' },
      { stageIndex: 0, final: true },
    );
    expect(editFinal).toEqual({ error: 'Answer is already locked' });
  });

  it('locks a live draft on expiry via finalise and scores it', () => {
    const draftRes = classicModule.submit(
      MELBOURNE_Q,
      undefined,
      { text: 'Melbourne' },
      { stageIndex: 0, final: false },
    );
    expect('answer' in draftRes).toBe(true);
    if (!('answer' in draftRes)) return;

    const draft = Object.freeze(draftRes.answer);
    expect(classicModule.isLocked(draft)).toBe(false);

    const finalised = classicModule.finalise(MELBOURNE_Q, draft, { stageIndex: 0 });
    expect(finalised).toEqual({ text: 'Melbourne', locked: true });
    expect(draft.locked).toBe(false);
    expect(classicModule.isLocked(finalised)).toBe(true);

    const marking = classicModule.mark(MELBOURNE_Q, finalised);
    expect(marking).toEqual({
      points: 2,
      max: 2,
      verdict: 'correct',
      detail: 'Exact match',
    });

    // Editing after finalise is also refused
    const afterExpiry = classicModule.submit(
      MELBOURNE_Q,
      finalised,
      { text: 'Perth' },
      { stageIndex: 0, final: true },
    );
    expect('error' in afterExpiry).toBe(true);
  });

  it('finalise returns undefined when team submitted nothing', () => {
    expect(classicModule.finalise(MELBOURNE_Q, undefined, { stageIndex: 0 })).toBeUndefined();
    expect(classicModule.isLocked(undefined)).toBe(false);
  });

  it('rejects malformed payloads and overly long text', () => {
    expect('error' in classicModule.submit(MELBOURNE_Q, undefined, null, { stageIndex: 0, final: false })).toBe(true);
    expect('error' in classicModule.submit(MELBOURNE_Q, undefined, 'Melbourne', { stageIndex: 0, final: false })).toBe(true);
    expect('error' in classicModule.submit(MELBOURNE_Q, undefined, {}, { stageIndex: 0, final: false })).toBe(true);
    expect('error' in classicModule.submit(MELBOURNE_Q, undefined, { text: 25 }, { stageIndex: 0, final: false })).toBe(true);

    const tooLong = 'a'.repeat(MAX_CLASSIC_ANSWER_LENGTH + 1);
    expect('error' in classicModule.submit(MELBOURNE_Q, undefined, { text: tooLong }, { stageIndex: 0, final: true })).toBe(true);
  });
});

describe('classicModule mark', () => {
  it('marks exact and normalized answers as correct', () => {
    const exact = classicModule.mark(MELBOURNE_Q, { text: 'Melbourne', locked: true });
    expect(exact).toEqual({ points: 2, max: 2, verdict: 'correct', detail: 'Exact match' });

    const norm = classicModule.mark(MELBOURNE_Q, { text: '  the MELBOURNE! ', locked: true });
    expect(norm).toEqual({ points: 2, max: 2, verdict: 'correct', detail: 'Exact match' });

    // Alternate accepted answers
    expect(classicModule.mark(NUMERIC_Q, { text: '25', locked: true }).verdict).toBe('correct');
    expect(classicModule.mark(NUMERIC_Q, { text: 'twenty-five', locked: true }).verdict).toBe('correct');
    expect(classicModule.mark(NUMERIC_Q, { text: 'Twenty Five!', locked: true }).verdict).toBe('correct');
  });

  it('marks fuzzy-correct typos within edit-distance thresholds as correct', () => {
    // Length 9 ("melbourne") -> distance 1 allowed
    const fuzzy1 = classicModule.mark(MELBOURNE_Q, { text: 'Melborne', locked: true });
    expect(fuzzy1.points).toBe(2);
    expect(fuzzy1.max).toBe(2);
    expect(fuzzy1.verdict).toBe('correct');
    expect(fuzzy1.detail).toContain('Fuzzy');

    // Length 10 ("queensland") -> distance 2 allowed
    const fuzzy2 = classicModule.mark(LONG_WORD_Q, { text: 'Quenslnd', locked: true });
    expect(fuzzy2.points).toBe(2);
    expect(fuzzy2.verdict).toBe('correct');
    expect(fuzzy2.detail).toContain('Fuzzy');
  });

  it('marks wrong answers, excessive typos, and mismatched numbers as wrong', () => {
    const wrong = classicModule.mark(MELBOURNE_Q, { text: 'Sydney', locked: true });
    expect(wrong).toEqual({ points: 0, max: 2, verdict: 'wrong', detail: 'No match' });

    // Length 9 ("melbourne"): distance 2 rejected
    expect(classicModule.mark(MELBOURNE_Q, { text: 'Melborn', locked: true }).verdict).toBe('wrong');

    // Length 4 ("rome"): distance 1 rejected
    expect(classicModule.mark(SHORT_WORD_Q, { text: 'Roma', locked: true }).verdict).toBe('wrong');

    // Numeric answers must match exactly
    expect(classicModule.mark(NUMERIC_Q, { text: '26', locked: true })).toEqual({
      points: 0,
      max: 2,
      verdict: 'wrong',
      detail: 'No match',
    });

    // Punctuation-only non-empty input
    expect(classicModule.mark(MELBOURNE_Q, { text: '???', locked: true }).verdict).toBe('wrong');
  });

  it('marks undefined, empty, or whitespace-only answers as verdict none with 0 points', () => {
    expect(classicModule.mark(MELBOURNE_Q, undefined)).toEqual({
      points: 0,
      max: 2,
      verdict: 'none',
      detail: 'No answer',
    });
    expect(classicModule.mark(MELBOURNE_Q, { text: '', locked: true })).toEqual({
      points: 0,
      max: 2,
      verdict: 'none',
      detail: 'No answer',
    });
    expect(classicModule.mark(MELBOURNE_Q, { text: '   \n\t ', locked: true })).toEqual({
      points: 0,
      max: 2,
      verdict: 'none',
      detail: 'No answer',
    });
  });
});

describe('groupClassicSubmissions', () => {
  it('groups submissions by normalized text, counts teams, and places empty answers last', () => {
    const answers: Record<string, ClassicAnswer> = {
      t1: { text: 'Melbourne', locked: true },
      t2: { text: '  the melbourne! ', locked: true },
      t3: { text: 'Sydney', locked: true },
      // t4 has no answer
    };
    const markings = {
      t1: classicModule.mark(MELBOURNE_Q, answers.t1),
      t2: classicModule.mark(MELBOURNE_Q, answers.t2),
      t3: classicModule.mark(MELBOURNE_Q, answers.t3),
      t4: classicModule.mark(MELBOURNE_Q, undefined),
    };

    const groups = groupClassicSubmissions(TEAMS, answers, markings, MELBOURNE_Q);
    expect(groups).toHaveLength(3);

    // Biggest non-empty group first
    expect(groups[0].normalized).toBe('melbourne');
    expect(groups[0].teamIds).toEqual(['t1', 't2']);
    expect(groups[0].rawVariants).toEqual(['Melbourne', 'the melbourne!']);
    expect(groups[0].status).toBe('accepted');
    expect(groups[0].autoMatch.matched).toBe(true);
    expect(groups[0].autoMatch.exact).toBe(true);

    // Single wrong answer next
    expect(groups[1].normalized).toBe('sydney');
    expect(groups[1].teamIds).toEqual(['t3']);
    expect(groups[1].status).toBe('rejected');
    expect(groups[1].autoMatch.matched).toBe(false);

    // Empty group last
    expect(groups[2].isEmpty).toBe(true);
    expect(groups[2].displayText).toBe('No answer');
    expect(groups[2].teamIds).toEqual(['t4']);
    expect(groups[2].status).toBe('rejected');
  });

  it('tracks pending, mixed, and overridden states across a group', () => {
    const answers: Record<string, ClassicAnswer> = {
      t1: { text: 'twenty-five', locked: true },
      t2: { text: 'Twenty Five', locked: true },
    };

    // Pending before markings exist
    const pendingGroups = groupClassicSubmissions(TEAMS.slice(0, 2), answers, {}, NUMERIC_Q);
    expect(pendingGroups).toHaveLength(1);
    expect(pendingGroups[0].normalized).toBe('twenty five');
    expect(pendingGroups[0].status).toBe('pending');
    expect(pendingGroups[0].anyOverridden).toBe(false);

    // Mixed if one team was overridden individually
    const mixedGroups = groupClassicSubmissions(
      TEAMS.slice(0, 2),
      answers,
      {
        t1: { points: 2, max: 2, verdict: 'correct', overridden: true },
        t2: { points: 0, max: 2, verdict: 'wrong' },
      },
      NUMERIC_Q,
    );
    expect(mixedGroups[0].status).toBe('mixed');
    expect(mixedGroups[0].anyOverridden).toBe(true);
  });
});
