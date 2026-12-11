/**
 * Map Pinpoint ("Pin Drop") format rules — great-circle distance banding,
 * strict coordinate validation, and leak-free public views.
 * Owned by T11.
 */

import { greatCircleKm, isValidLatLng } from '../../util/geo';
import type { FormatModule, Marking, Verdict } from '../contract';
import type {
  DistanceBand,
  LatLng,
  MapAnswer,
  MapPublic,
  MapQuestion,
  MapReveal,
  MapViewSpec,
} from './types';

function cloneViewSpec(view: MapViewSpec): MapViewSpec {
  return typeof view === 'string' ? view : { bounds: { ...view.bounds } };
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

/**
 * Format a distance in kilometres into a deterministic human-readable string
 * (e.g. "0 km", "<1 km", "240 km", "1,500 km").
 */
export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '—';
  if (km < 0.05) return '0 km';
  if (km < 1) return '<1 km';
  return `${Math.round(km).toLocaleString('en-US')} km`;
}

/**
 * Compute points awarded for a given great-circle distance against distance bands.
 * Bands are evaluated from closest (`maxKm` ascending) to farthest; the first band
 * satisfying `distanceKm <= band.maxKm` wins. Returns 0 if outside every band.
 */
export function scoreDistance(
  distanceKm: number,
  bands: readonly DistanceBand[],
): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || bands.length === 0) {
    return 0;
  }
  const ordered = [...bands].sort((a, b) =>
    a.maxKm !== b.maxKm ? a.maxKm - b.maxKm : b.points - a.points,
  );
  for (const band of ordered) {
    if (distanceKm <= band.maxKm) {
      return band.points;
    }
  }
  return 0;
}

/**
 * Validate and extract a `{ lat, lng }` coordinate from an untrusted payload.
 */
function parseLatLngPayload(payload: unknown): { coords: LatLng } | { error: string } {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { error: 'Invalid map coordinates' };
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.lat !== 'number' || typeof record.lng !== 'number') {
    return { error: 'Invalid map coordinates' };
  }
  const coords: LatLng = {
    lat: normalizeZero(record.lat),
    lng: normalizeZero(record.lng),
  };
  if (!isValidLatLng(coords)) {
    return { error: 'Coordinates out of range' };
  }
  return { coords };
}

export const mapModule: FormatModule<
  MapQuestion,
  MapAnswer,
  MapPublic,
  MapReveal
> = {
  kind: 'map',

  stages(q) {
    return [q.timeSeconds];
  },

  maxPoints(q) {
    return q.bands.length > 0 ? Math.max(...q.bands.map((b) => b.points)) : 0;
  },

  toPublic(q) {
    return {
      id: q.id,
      kind: 'map',
      prompt: q.prompt,
      view: cloneViewSpec(q.view),
      bands: q.bands.map((b) => ({ maxKm: b.maxKm, points: b.points })),
    };
  },

  submit(_q, prev, payload, ctx) {
    if (prev?.locked) {
      return { error: 'Pin is already locked' };
    }
    const parsed = parseLatLngPayload(payload);
    if ('error' in parsed) {
      return parsed;
    }
    return {
      answer: {
        pin: parsed.coords,
        locked: ctx.final,
      },
    };
  },

  finalise(_q, prev) {
    if (!prev || !prev.pin || !isValidLatLng(prev.pin)) {
      return undefined;
    }
    return {
      pin: { lat: prev.pin.lat, lng: prev.pin.lng },
      locked: true,
    };
  },

  mark(q, answer): Marking {
    const max = this.maxPoints(q);
    if (!answer || !answer.pin || !isValidLatLng(answer.pin)) {
      return {
        points: 0,
        max,
        verdict: 'none',
        detail: 'No pin dropped',
      };
    }

    const distanceKm = greatCircleKm(answer.pin, q.target);
    const points = scoreDistance(distanceKm, q.bands);
    let verdict: Verdict;
    if (points > 0 && points >= max) {
      verdict = 'correct';
    } else if (points > 0) {
      verdict = 'partial';
    } else {
      verdict = 'wrong';
    }

    return {
      points,
      max,
      verdict,
      detail: `${formatDistanceKm(distanceKm)} away`,
    };
  },

  isLocked(answer) {
    return Boolean(answer?.locked);
  },

  toReveal(q) {
    return {
      target: { lat: q.target.lat, lng: q.target.lng },
      targetLabel: q.targetLabel,
      view: cloneViewSpec(q.view),
      bands: q.bands.map((b) => ({ maxKm: b.maxKm, points: b.points })),
    };
  },
};
