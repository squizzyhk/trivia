/**
 * Derived leaderboard scoring with revealed-question summation, manual adjustments,
 * and standard competition ranking (ties share rank: 1, 1, 3).
 */

import type { Night, RoomState, TeamScore } from '../types';

/**
 * Derive ranked leaderboard scores from revealed question markings plus manual
 * adjustments. Scores are never stored in RoomState and input is never mutated.
 * Ties share the same 1-based competition rank (e.g. 1, 1, 3).
 */
export function scoresOf(state: RoomState, night: Night): TeamScore[] {
  const activeTeams = state.teamOrder
    .map((teamId) => state.teams[teamId])
    .filter((team): team is NonNullable<typeof team> => team !== undefined);

  if (activeTeams.length === 0) {
    return [];
  }

  const currentRound =
    state.phase === 'lobby' ? null : (night.rounds[state.roundIndex] ?? null);
  const currentRoundQuestionIds = new Set(
    currentRound ? currentRound.questions.map((q) => q.id) : [],
  );

  const revealedQuestionIds: string[] = [];
  for (const round of night.rounds) {
    for (const question of round.questions) {
      if (state.questions[question.id]?.revealed) {
        revealedQuestionIds.push(question.id);
      }
    }
  }

  const lastRevealedQuestionId =
    revealedQuestionIds.length > 0
      ? revealedQuestionIds[revealedQuestionIds.length - 1]
      : undefined;

  const adjustmentsByTeam = new Map<string, number>();
  for (const adj of state.adjustments) {
    adjustmentsByTeam.set(adj.teamId, (adjustmentsByTeam.get(adj.teamId) ?? 0) + adj.delta);
  }

  const rows: TeamScore[] = activeTeams.map((team) => {
    let questionTotal = 0;
    let roundTotal = 0;

    for (const qId of revealedQuestionIds) {
      const pts = state.questions[qId]?.markings[team.id]?.points ?? 0;
      questionTotal += pts;
      if (currentRoundQuestionIds.has(qId)) {
        roundTotal += pts;
      }
    }

    const adjustmentsTotal = adjustmentsByTeam.get(team.id) ?? 0;
    const total = questionTotal + adjustmentsTotal;

    const row: TeamScore = {
      teamId: team.id,
      teamName: team.name,
      rank: 1,
      total,
      roundTotal,
      adjustmentsTotal,
    };

    if (lastRevealedQuestionId !== undefined) {
      row.lastQuestionPoints =
        state.questions[lastRevealedQuestionId]?.markings[team.id]?.points ?? 0;
    }

    return row;
  });

  // Stable sort by total descending; ties preserve join order (`teamOrder`).
  rows.sort((a, b) => b.total - a.total);

  // Standard competition ranking (1, 1, 3).
  let currentRank = 1;
  for (let i = 0; i < rows.length; i++) {
    if (i > 0 && rows[i].total < rows[i - 1].total) {
      currentRank = i + 1;
    }
    rows[i].rank = currentRank;
  }

  return rows;
}
