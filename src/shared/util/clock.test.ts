import { describe, expect, it } from 'vitest';
import {
  LATE_GRACE_MS,
  estimateClockOffset,
  estimatedServerNow,
  isExpired,
  remainingMs,
  remainingSeconds,
  sampleOffsetMs,
  scaleDurationMs,
} from './clock';

describe('sampleOffsetMs and estimateClockOffset', () => {
  it('estimates positive offset when client clock lags server', () => {
    // Client sends at 1000, receives at 1100 (midpoint 1050); server clock is 3050 -> +2000 ms
    expect(sampleOffsetMs({ t0: 1000, serverNow: 3050, t1: 1100 })).toBe(2000);
  });

  it('estimates negative offset when client clock leads server', () => {
    // Midpoint 5050, server clock 4550 -> -500 ms
    expect(sampleOffsetMs({ t0: 5000, serverNow: 4550, t1: 5100 })).toBe(-500);
  });

  it('uses the median across 5 round trips, resisting an outlier spike', () => {
    const samples = [
      { t0: 1000, serverNow: 1550, t1: 1100 }, // offset +500
      { t0: 2000, serverNow: 2560, t1: 2100 }, // offset +510
      { t0: 3000, serverNow: 3540, t1: 3100 }, // offset +490
      { t0: 4000, serverNow: 4550, t1: 4100 }, // offset +500
      { t0: 5000, serverNow: 5900, t1: 5020 }, // asymmetric spike: offset +890
    ];
    expect(estimateClockOffset(samples)).toBe(500);
  });

  it('averages the two middle samples for even counts and returns 0 when empty', () => {
    expect(estimateClockOffset([])).toBe(0);
    const samples = [
      { t0: 0, serverNow: 100, t1: 0 },
      { t0: 0, serverNow: 200, t1: 0 },
      { t0: 0, serverNow: 300, t1: 0 },
      { t0: 0, serverNow: 1000, t1: 0 },
    ];
    expect(estimateClockOffset(samples)).toBe(250);
  });

  it('ignores non-finite samples', () => {
    const samples = [
      { t0: 0, serverNow: Number.NaN, t1: 10 },
      { t0: 100, serverNow: 400, t1: 200 }, // offset +250
    ];
    expect(estimateClockOffset(samples)).toBe(250);
  });
});

describe('remainingMs and remainingSeconds', () => {
  it('computes remaining ms from endsAt and clamps to 0', () => {
    expect(remainingMs(10_000, 7_250)).toBe(2_750);
    expect(remainingMs(10_000, 10_000)).toBe(0);
    expect(remainingMs(10_000, 12_500)).toBe(0);
  });

  it('applies clock offset so client matches server countdown', () => {
    // Server endsAt = 20_000. True server now = 15_000 (5_000 ms left).
    // Client clock is 2_000 ms behind (localNow = 13_000, offsetMs = +2_000).
    expect(estimatedServerNow(13_000, 2_000)).toBe(15_000);
    expect(remainingMs(20_000, 13_000, 2_000)).toBe(5_000);

    // Client clock is 3_000 ms ahead (localNow = 18_000, offsetMs = -3_000).
    expect(remainingMs(20_000, 18_000, -3_000)).toBe(5_000);
  });

  it('rounds up whole seconds for display countdowns and never goes negative', () => {
    expect(remainingSeconds(10_000, 9_999)).toBe(1);
    expect(remainingSeconds(10_000, 9_000)).toBe(1);
    expect(remainingSeconds(10_000, 8_999)).toBe(2);
    expect(remainingSeconds(10_000, 10_000)).toBe(0);
    expect(remainingSeconds(10_000, 15_000)).toBe(0);
  });
});

describe('isExpired and scaleDurationMs', () => {
  it('enforces expiry with optional network grace period', () => {
    expect(LATE_GRACE_MS).toBe(500);
    expect(isExpired(10_000, 10_000)).toBe(false);
    expect(isExpired(10_000, 10_001)).toBe(true);
    expect(isExpired(10_000, 10_500, LATE_GRACE_MS)).toBe(false);
    expect(isExpired(10_000, 10_501, LATE_GRACE_MS)).toBe(true);
  });

  it('scales stage durations in seconds to milliseconds', () => {
    expect(scaleDurationMs(30)).toBe(30_000);
    expect(scaleDurationMs(30, 0.5)).toBe(15_000);
    expect(scaleDurationMs(20, 0.05)).toBe(1_000);
    expect(scaleDurationMs(30, 0)).toBe(0);
  });
});
