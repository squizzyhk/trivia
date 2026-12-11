/**
 * Pure game engine barrel — final public API owned by T03 after T01.
 *
 * Exports:
 * - `createRoom` — create initial `RoomState` in `lobby`
 * - `reduce` — pure `(state, action, ctx) -> { state, error?, feedback? }` state machine
 * - `viewFor` — audience-scoped snapshot builder with strict no-leak enforcement
 * - `scoresOf` — derived ranked leaderboard with shared-rank tie handling
 */

export {
  getCurrentQuestion,
  getCurrentRound,
  nextActionLabel,
} from './phases';
export {
  createRoom,
  LATE_GRACE_MS,
  reduce,
  type CreateRoomOptions,
  type ReduceContext,
  type ReduceResult,
} from './reducer';
export { scoresOf } from './scores';
export { viewFor } from './views';
