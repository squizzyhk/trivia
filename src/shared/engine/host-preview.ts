/**
 * Host-only prep cues, revealed scorecard, and knowledge callouts.
 * Display and team snapshots must never receive upcoming cues or the scorecard.
 * Callouts that do go on the TV carry a team name and a count — never an answer.
 */

import { FORMAT_META, getAnyFormatModule } from '../formats/index';
import type { Answer, Marking, Question } from '../formats/contract';
import type {
  HostScorecardRow,
  HostUpcoming,
  KnowledgeCallout,
  Night,
  Phase,
  RoomState,
} from '../types';
import { getCurrentQuestion } from './phases';

const PUBLIC_CALLOUT_PHASES = new Set<Phase>(['question_revealed', 'round_scores', 'final']);
const MAX_CALLOUTS = 4;

/**
 * Spoken cue for one question. Reads only fields that are safe for the host
 * to glance at before the TV shows the question. Never returns answer text,
 * accepted aliases, host notes, explanations, wall connections, sort dates,
 * or map targets.
 */
export function hostSafeQuestionCue(question: Question): { formatName: string; cue: string } {
  const formatName = FORMAT_META[question.kind].name;
  switch (question.kind) {
    case 'classic':
      return { formatName, cue: question.prompt };
    case 'clues':
      return {
        formatName,
        cue: `${question.category} · ${question.clues.length} clues, one lock`,
      };
    case 'wall':
      return {
        formatName,
        cue: question.prompt?.trim() || 'Sort the tiles into four hidden groups.',
      };
    case 'chrono':
      return { formatName, cue: question.prompt };
    case 'map':
      return { formatName, cue: question.prompt };
  }
}

function emptyUpcoming(title: string, cue: string): HostUpcoming {
  return { timing: 'next_press', beat: 'round_intro', title, cue };
}

/** What the host should prep next. Host view only. */
export function hostUpcoming(state: RoomState, night: Night): HostUpcoming {
  if (state.phase === 'final') {
    return {
      timing: 'next_press',
      beat: 'reset',
      title: 'Night complete',
      cue: 'Reset returns the room to the lobby. Leave Keep joined teams ticked so tables stay seated. Export results first if you want the scorecard.',
    };
  }

  if (state.phase === 'lobby') {
    const round = night.rounds[0];
    if (!round) return emptyUpcoming('No rounds loaded', 'This night has no rounds.');
    const first = round.questions[0];
    return {
      timing: 'next_press',
      beat: 'round_intro',
      title: `Next · Round 1 · ${round.name}`,
      ...(first ? { formatName: FORMAT_META[first.kind].name } : {}),
      cue: round.rule,
    };
  }

  if (state.phase === 'round_intro') {
    const round = night.rounds[state.roundIndex];
    const question = round?.questions[0];
    if (!round || !question) return emptyUpcoming('Next question', 'No question in this round.');
    const safe = hostSafeQuestionCue(question);
    return {
      timing: 'next_press',
      beat: 'question',
      title: `Next · ${round.name} · Q1 of ${round.questions.length}`,
      formatName: safe.formatName,
      cue: safe.cue,
    };
  }

  if (state.phase === 'round_scores') {
    const next = night.rounds[state.roundIndex + 1];
    if (!next) {
      return {
        timing: 'next_press',
        beat: 'final',
        title: 'Next · Final podium',
        cue: 'Puts the full night standings on the TV.',
      };
    }
    const first = next.questions[0];
    return {
      timing: 'next_press',
      beat: 'round_intro',
      title: `Next · Round ${state.roundIndex + 2} · ${next.name}`,
      ...(first ? { formatName: FORMAT_META[first.kind].name } : {}),
      cue: next.rule,
    };
  }

  const round = night.rounds[state.roundIndex];
  const nextQuestion = round?.questions[state.questionIndex + 1];
  if (round && nextQuestion) {
    const safe = hostSafeQuestionCue(nextQuestion);
    return {
      timing: 'after_question',
      beat: 'question',
      title: `After this question · ${round.name} · Q${state.questionIndex + 2} of ${round.questions.length}`,
      formatName: safe.formatName,
      cue: safe.cue,
    };
  }

  const roundName = round?.name ?? 'this round';
  return {
    timing: 'after_question',
    beat: 'scores',
    title: `After this question · ${roundName} scores`,
    cue: 'No further questions in this round. The TV will show the leaderboard.',
  };
}

function isFirstClueLock(answer: Answer | undefined, marking: Marking | undefined): boolean {
  if (!answer || !marking || marking.verdict !== 'correct' || marking.points <= 0) return false;
  if (!('locked' in answer) || !('lockedStage' in answer)) return false;
  return answer.locked === true && answer.lockedStage === 0;
}

type PerfectStreak = Extract<KnowledgeCallout, { type: 'perfect_streak' }>;

function perfectStreaks(state: RoomState, night: Night): PerfectStreak[] {
  const revealedIds: string[] = [];
  for (const round of night.rounds) {
    for (const question of round.questions) {
      if (state.questions[question.id]?.revealed) revealedIds.push(question.id);
    }
  }

  const streaks: PerfectStreak[] = [];
  for (const teamId of state.teamOrder) {
    const team = state.teams[teamId];
    if (!team) continue;
    let count = 0;
    for (const questionId of revealedIds) {
      const marking = state.questions[questionId]?.markings[teamId];
      count = marking?.verdict === 'correct' ? count + 1 : 0;
    }
    if (count >= 2) {
      streaks.push({ type: 'perfect_streak', teamId, teamName: team.name, count });
    }
  }
  return streaks;
}

/**
 * Knowledge callouts.
 * `public` is empty until reveal, round scores, or the podium.
 * `host` may also include a first-clue lock while answers are locked for marking.
 */
export function knowledgeCallouts(
  state: RoomState,
  night: Night,
  audience: 'host' | 'public',
): KnowledgeCallout[] {
  const showPublic = PUBLIC_CALLOUT_PHASES.has(state.phase);
  const showHostLock = audience === 'host' && state.phase === 'question_locked';
  if (!showPublic && !showHostLock) return [];

  const callouts: KnowledgeCallout[] = [];

  if (state.phase === 'question_revealed' || showHostLock) {
    const question = getCurrentQuestion(state, night);
    if (question?.kind === 'clues') {
      const record = state.questions[question.id];
      if (record) {
        for (const teamId of state.teamOrder) {
          const team = state.teams[teamId];
          if (!team) continue;
          if (!isFirstClueLock(record.answers[teamId], record.markings[teamId])) continue;
          callouts.push({ type: 'first_clue_lock', teamId, teamName: team.name });
        }
      }
    }
  }

  if (showPublic) {
    const streaks = perfectStreaks(state, night).sort(
      (a, b) => b.count - a.count || a.teamName.localeCompare(b.teamName),
    );
    callouts.push(...streaks);
  }

  return callouts.slice(0, MAX_CALLOUTS);
}

/** Revealed questions only, points and verdicts, no answer text. Host view only. */
export function hostScorecard(state: RoomState, night: Night): HostScorecardRow[] {
  const rows: HostScorecardRow[] = [];
  night.rounds.forEach((round, roundIndex) => {
    round.questions.forEach((question, questionIndex) => {
      const record = state.questions[question.id];
      if (!record?.revealed) return;
      const max = getAnyFormatModule(question.kind).maxPoints(question);
      rows.push({
        questionId: question.id,
        roundName: round.name,
        label: `R${roundIndex + 1} Q${questionIndex + 1}`,
        kind: question.kind,
        max,
        lines: state.teamOrder.flatMap((teamId) => {
          const team = state.teams[teamId];
          if (!team) return [];
          const marking = record.markings[teamId];
          return [
            {
              teamId,
              teamName: team.name,
              points: marking?.points ?? 0,
              verdict: marking?.verdict ?? 'none',
            },
          ];
        }),
      });
    });
  });
  return rows;
}
