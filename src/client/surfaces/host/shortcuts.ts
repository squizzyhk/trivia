/**
 * Keyboard shortcut guards and phase copy helpers for the Host Console.
 */

import type { HostView, Phase } from '../../../shared/types';

export interface KeyboardEventLike {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target?: EventTarget | null;
}

export interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const EDITABLE_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);

/**
 * Returns true if `node` (or an ancestor) is a text field or form control
 * where Space / ArrowRight should never trigger ADVANCE.
 */
export function isEditableElement(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const el = node as ElementLike;

  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (EDITABLE_TAGS.has(tag)) return true;

  if (el.isContentEditable === true) return true;

  if (typeof el.getAttribute === 'function') {
    const contentEditable = el.getAttribute('contenteditable');
    if (contentEditable === '' || contentEditable === 'true' || contentEditable === 'plaintext-only') {
      return true;
    }
    const role = el.getAttribute('role')?.toLowerCase() ?? '';
    if (EDITABLE_ROLES.has(role)) return true;
  }

  if (typeof el.closest === 'function') {
    if (
      el.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]',
      )
    ) {
      return true;
    }
  }

  return false;
}

export interface AdvanceShortcutOptions {
  phase: Phase | null;
  enabled: boolean;
  modalOpen: boolean;
  activeElement?: unknown;
}

/**
 * Determine whether a keydown event should trigger the primary ADVANCE action.
 * Space and ArrowRight advance the night unless a text field has focus, a modal
 * is open, modifier keys are held, the key is repeating, or the night is on `final`.
 */
export function shouldTriggerAdvanceShortcut(
  event: KeyboardEventLike,
  options: AdvanceShortcutOptions,
): boolean {
  if (!options.enabled || options.modalOpen) return false;
  if (!options.phase || options.phase === 'final') return false;
  if (event.defaultPrevented || event.repeat) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;

  const isAdvanceKey =
    event.key === 'ArrowRight' || event.key === ' ' || event.code === 'Space';
  if (!isAdvanceKey) return false;
  if (event.key === ' ' || event.code === 'Space') {
    // Let keyboard users activate the focused button (pause, marking, etc.).
    for (const target of [event.target, options.activeElement]) {
      const el = target as ElementLike | undefined;
      if (el?.tagName?.toUpperCase() === 'BUTTON' || el?.closest?.('button, [role="button"]')) return false;
    }
  }

  if (isEditableElement(event.target) || isEditableElement(options.activeElement)) {
    return false;
  }

  return true;
}

/** `?` toggles the shortcut overlay. Shift+/ is the same key on a US layout. */
export function isHelpShortcut(event: KeyboardEventLike): boolean {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return false;
  return event.key === '?' || (event.key === '/' && event.shiftKey === true);
}

/** Clock keys: P pauses or resumes, + or = adds 10 seconds. */
export function isClockShortcut(event: KeyboardEventLike, kind: 'pause' | 'add_time'): boolean {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) {
    return false;
  }
  if (kind === 'pause') return event.key === 'p' || event.key === 'P';
  return event.key === '+' || event.key === '=' || event.code === 'NumpadAdd';
}

const PHASE_LABELS: Record<Phase, string> = {
  lobby: 'Lobby',
  round_intro: 'Round Intro',
  question_ready: 'Question Ready',
  question_open: 'Question Open',
  question_locked: 'Answers Locked',
  question_revealed: 'Answer Revealed',
  round_scores: 'Round Scores',
  final: 'Final Podium',
};

export function formatPhaseLabel(phase: Phase): string {
  return PHASE_LABELS[phase];
}

/** Short contextual hint displayed beneath the primary action button. */
export function describeNextStep(view: HostView): string {
  switch (view.phase) {
    case 'lobby':
      return view.teams.length === 0
        ? 'Opens Round 1 intro (teams can still join after starting)'
        : `${view.teams.length} ${view.teams.length === 1 ? 'team' : 'teams'} ready — opens Round 1 intro`;
    case 'round_intro':
      return `Shows Question 1 title card on the TV (prompt stays hidden until clock starts)`;
    case 'question_ready':
      return 'Publishes the question to the TV and phones and starts the server countdown';
    case 'question_open': {
      if (view.clock && view.clock.stageIndex + 1 < view.clock.stageCount) {
        return `Clue ${view.clock.stageIndex + 1} of ${view.clock.stageCount} — advances immediately to Clue ${view.clock.stageIndex + 2}`;
      }
      const locked = view.teamStatuses.filter((t) => t.locked).length;
      return `${locked}/${view.teams.length} teams locked — closes submissions and opens marking review`;
    }
    case 'question_locked':
      return 'Publishes the answer and awards marks on the TV and team phones';
    case 'question_revealed': {
      const hasMore =
        view.questionMeta !== null &&
        view.questionMeta.indexInRound + 1 < view.questionMeta.totalInRound;
      return hasMore
        ? `Moves to Question ${(view.questionMeta?.indexInRound ?? 0) + 2} of ${view.questionMeta?.totalInRound ?? 0}`
        : 'Displays the live leaderboard on the venue TV';
    }
    case 'round_scores': {
      const hasMoreRounds = view.roundIndex + 1 < view.roundCount;
      return hasMoreRounds
        ? `Starts Round ${view.roundIndex + 2} of ${view.roundCount}`
        : 'Displays the final podium and full night standings';
    }
    case 'final':
      return 'Opens reset. Keep joined teams stays ticked so a second sitting skips the rejoin. Export results is in the top bar.';
  }
}
