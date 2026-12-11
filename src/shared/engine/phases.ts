/**
 * Phase lookup, question search, and primary host action label helpers.
 */

import type { Night, Question, RoomState, Round } from '../types';

/** Return the active Round for the current `state.roundIndex`, or null if out of bounds. */
export function getCurrentRound(state: RoomState, night: Night): Round | null {
  return night.rounds[state.roundIndex] ?? null;
}

/** Return the active Question for the current round/question indices, or null if out of bounds. */
export function getCurrentQuestion(state: RoomState, night: Night): Question | null {
  const round = getCurrentRound(state, night);
  if (!round) return null;
  return round.questions[state.questionIndex] ?? null;
}

/** Look up any question in the night by its id, or null if not found. */
export function findQuestionById(night: Night, questionId: string): Question | null {
  for (const round of night.rounds) {
    for (const question of round.questions) {
      if (question.id === questionId) {
        return question;
      }
    }
  }
  return null;
}

/**
 * Human-readable label for the host's primary ADVANCE button given the current phase,
 * stage, and remaining questions/rounds.
 */
export function nextActionLabel(state: RoomState, night: Night): string {
  switch (state.phase) {
    case 'lobby':
      return 'Start the night';
    case 'round_intro':
      return 'First question';
    case 'question_ready':
      return 'Start clock';
    case 'question_open': {
      if (state.clock && state.clock.stageIndex + 1 < state.clock.stageCount) {
        return 'Next clue';
      }
      return 'Lock answers';
    }
    case 'question_locked':
      return 'Reveal answer';
    case 'question_revealed': {
      const round = getCurrentRound(state, night);
      const hasMoreQuestions = round !== null && state.questionIndex + 1 < round.questions.length;
      return hasMoreQuestions ? 'Next question' : 'Show scores';
    }
    case 'round_scores': {
      const hasMoreRounds = state.roundIndex + 1 < night.rounds.length;
      return hasMoreRounds ? 'Next round' : 'Finish night';
    }
    case 'final':
      return 'Reset night';
  }
}
