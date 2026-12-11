/**
 * Page Visibility API away signal for the team controller (`/play`).
 *
 * Emits `team:focus` (`visible: false`) ONLY when the browser tab becomes hidden
 * during an open question (`phase === 'question_open'`), and emits `visible: true`
 * if the team returns to the tab while that same question is still open.
 * Never fires during lobby, intros, locked, revealed, or score phases.
 */

import { useEffect, useRef } from 'react';
import type { Phase } from '../../../shared/types';
import type { ConnectionStatus } from '../../lib/useRoom';

export interface AwaySignalOptions {
  status: ConnectionStatus;
  phase: Phase | null;
  questionId: string | null;
  sendFocus: (questionId: string, visible: boolean) => void;
}

export interface AwaySignalTracker {
  /** Handle a `visibilitychange` event with the current document visibility state. */
  handleVisibilityChange: (hidden: boolean) => void;
  /** Reset tracked away state when question or phase changes. */
  reset: () => void;
}

/**
 * Pure controller for away-signal transitions, easily testable without a DOM.
 */
export function createAwaySignalTracker(
  getState: () => {
    active: boolean;
    questionId: string | null;
    sendFocus: (questionId: string, visible: boolean) => void;
  },
): AwaySignalTracker {
  let reportedAwayForQuestionId: string | null = null;

  return {
    handleVisibilityChange(hidden: boolean) {
      const { active, questionId, sendFocus } = getState();
      if (!active || !questionId) {
        if (!hidden) {
          reportedAwayForQuestionId = null;
        }
        return;
      }

      if (hidden) {
        if (reportedAwayForQuestionId === questionId) return;
        reportedAwayForQuestionId = questionId;
        sendFocus(questionId, false);
      } else if (reportedAwayForQuestionId === questionId) {
        reportedAwayForQuestionId = null;
        sendFocus(questionId, true);
      }
    },

    reset() {
      reportedAwayForQuestionId = null;
    },
  };
}

/**
 * Subscribe to `document` `visibilitychange` events and emit `team:focus`
 * only when the tab is hidden during an open question.
 */
export function useAwaySignal({
  status,
  phase,
  questionId,
  sendFocus,
}: AwaySignalOptions): void {
  const active = status === 'live' && phase === 'question_open' && Boolean(questionId);
  const stateRef = useRef({ active, questionId, sendFocus });
  stateRef.current = { active, questionId, sendFocus };

  const trackerRef = useRef<AwaySignalTracker | null>(null);
  if (trackerRef.current === null) {
    trackerRef.current = createAwaySignalTracker(() => stateRef.current);
  }

  // Clear tracked away state whenever we leave the open question or switch questions.
  useEffect(() => {
    if (!active) {
      trackerRef.current?.reset();
    }
  }, [active, questionId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const onVisibilityChange = () => {
      const hidden = document.hidden || document.visibilityState === 'hidden';
      trackerRef.current?.handleVisibilityChange(hidden);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);
}
