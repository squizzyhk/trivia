/** Network grace period (ms) allowed by the server after stage `endsAt`. */
export const LATE_GRACE_MS = 500;

export interface TimeSyncSample {
  /** Client local timestamp (ms) when `time:sync` was sent. */
  readonly t0: number;
  /** Server timestamp (ms) returned in the `time:sync` acknowledgement. */
  readonly serverNow: number;
  /** Client local timestamp (ms) when the acknowledgement was received. */
  readonly t1: number;
}

/**
 * Estimate `serverNow - clientNow` (ms) from a single round-trip sync sample,
 * assuming symmetric network latency: `serverNow - (t0 + t1) / 2`.
 *
 * Adding the returned offset to a local client timestamp yields the estimated
 * server timestamp.
 */
export function sampleOffsetMs(sample: TimeSyncSample): number {
  const midpoint = (sample.t0 + sample.t1) / 2;
  return sample.serverNow - midpoint;
}

/**
 * Estimate clock offset (`serverNow - clientNow` in ms) from multiple sync
 * samples using the median offset (robust against transient network spikes).
 * Returns `0` if no valid finite samples are provided.
 */
export function estimateClockOffset(samples: readonly TimeSyncSample[]): number {
  const offsets: number[] = [];
  for (const sample of samples) {
    const offset = sampleOffsetMs(sample);
    if (Number.isFinite(offset)) {
      offsets.push(offset);
    }
  }
  if (offsets.length === 0) return 0;

  offsets.sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2);
  if (offsets.length % 2 === 1) {
    return offsets[mid];
  }
  return (offsets[mid - 1] + offsets[mid]) / 2;
}

/** Convert a local timestamp to estimated server time using `offsetMs`. */
export function estimatedServerNow(localNow: number, offsetMs: number): number {
  return localNow + offsetMs;
}

/**
 * Compute remaining milliseconds until `endsAt`, clamped to `>= 0`.
 * Pass `offsetMs` on clients (`serverNow - clientNow`); omit or pass `0` on
 * the server where `now` is already server time.
 */
export function remainingMs(
  endsAt: number,
  now: number,
  offsetMs = 0,
): number {
  if (!Number.isFinite(endsAt) || !Number.isFinite(now)) return 0;
  const effectiveNow = now + (Number.isFinite(offsetMs) ? offsetMs : 0);
  return Math.max(0, endsAt - effectiveNow);
}

/**
 * Compute whole seconds remaining for display countdowns (`Math.ceil(ms / 1000)`),
 * clamped to `>= 0`.
 */
export function remainingSeconds(
  endsAt: number,
  now: number,
  offsetMs = 0,
): number {
  return Math.ceil(remainingMs(endsAt, now, offsetMs) / 1000);
}

/**
 * Return true if `now` is strictly past `endsAt + graceMs`.
 * On the server, pass `LATE_GRACE_MS` when checking answer submissions.
 */
export function isExpired(
  endsAt: number,
  now: number,
  graceMs = 0,
): boolean {
  return now > endsAt + graceMs;
}

/**
 * Convert a stage duration in seconds to milliseconds, scaled by `clockScale`
 * (e.g. `SQUIZ_CLOCK_SCALE`).
 */
export function scaleDurationMs(seconds: number, clockScale = 1): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(clockScale)) return 0;
  return Math.max(0, Math.round(seconds * 1000 * clockScale));
}
