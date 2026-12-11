/**
 * Countdown hook tracking server-owned stage clocks with clock-offset compensation,
 * backed by shared clock math utilities.
 */

import { useEffect, useState } from 'react';
import type { ClockState } from '../../shared/types';
import {
  remainingMs as calcRemainingMs,
  remainingSeconds as calcRemainingSeconds,
} from '../../shared/util/clock';

export interface CountdownValue {
  /** Whole seconds remaining, clamped to >= 0 (never negative). */
  secondsLeft: number;
  /** Milliseconds remaining, clamped to >= 0. */
  remainingMs: number;
  /** Remaining fraction in [0, 1]. */
  fraction: number;
  /** True when the server clock is paused. */
  paused: boolean;
  /** True when running with 5 seconds or fewer remaining (warning highlight). */
  urgent: boolean;
  /** True when remaining time has reached 0. */
  expired: boolean;
}

const EMPTY_COUNTDOWN: CountdownValue = {
  secondsLeft: 0,
  remainingMs: 0,
  fraction: 0,
  paused: false,
  urgent: false,
  expired: true,
};

/**
 * Pure countdown calculation from a `ClockState`, server clock offset, and local timestamp.
 * Guarantees `remainingMs >= 0` and `secondsLeft >= 0`.
 */
export function computeCountdown(
  clock: ClockState | null,
  serverOffsetMs: number,
  nowMs: number,
): CountdownValue {
  if (!clock) return EMPTY_COUNTDOWN;

  const paused = clock.pausedRemainingMs !== undefined;
  let remMs: number;
  let secondsLeft: number;

  if (paused) {
    const rawPaused = clock.pausedRemainingMs ?? 0;
    remMs = Number.isFinite(rawPaused) ? Math.max(0, rawPaused) : 0;
    secondsLeft = Math.ceil(remMs / 1000);
  } else {
    remMs = calcRemainingMs(clock.endsAt, nowMs, serverOffsetMs);
    secondsLeft = calcRemainingSeconds(clock.endsAt, nowMs, serverOffsetMs);
  }

  const durationMs = Number.isFinite(clock.durationMs) ? clock.durationMs : 0;
  const fraction = durationMs > 0 ? Math.min(1, Math.max(0, remMs / durationMs)) : 0;

  return {
    secondsLeft,
    remainingMs: remMs,
    fraction,
    paused,
    urgent: !paused && remMs > 0 && secondsLeft <= 5,
    expired: remMs <= 0,
  };
}

/**
 * Subscribe to a live countdown derived from a server `ClockState` and measured
 * `serverOffsetMs` (`serverNow - clientNow`).
 */
export function useCountdown(
  clock: ClockState | null,
  serverOffsetMs = 0,
): CountdownValue {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const endsAt = clock?.endsAt;
  const pausedRemainingMs = clock?.pausedRemainingMs;
  const isPaused = pausedRemainingMs !== undefined;

  useEffect(() => {
    setNowMs(Date.now());
    if (!clock || isPaused) {
      return;
    }

    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [clock, endsAt, isPaused, serverOffsetMs]);

  return computeCountdown(clock, serverOffsetMs, nowMs);
}
