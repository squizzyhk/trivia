import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, greatCircleKm } from '../../util/geo';
import { formatDistanceKm, mapModule, scoreDistance } from './logic';
import type { LatLng, MapAnswer, MapQuestion } from './types';

const ULURU_QUESTION: MapQuestion = {
  id: 'q-map-uluru',
  kind: 'map',
  prompt: 'Drop your pin on Uluru.',
  target: { lat: -25.3444, lng: 131.0369 },
  targetLabel: 'Uluru',
  view: 'australia',
  bands: [
    { maxKm: 150, points: 5 },
    { maxKm: 400, points: 3 },
    { maxKm: 800, points: 2 },
    { maxKm: 1500, points: 1 },
  ],
  timeSeconds: 45,
  hostNote: 'Northern Territory, south-west of Alice Springs.',
};

const ATLANTA_QUESTION: MapQuestion = {
  id: 'q-map-atlanta',
  kind: 'map',
  prompt: 'Drop your pin on the city that hosted the Summer Olympics immediately before Sydney.',
  target: { lat: 33.749, lng: -84.388 },
  targetLabel: 'Atlanta',
  view: 'world',
  bands: [
    { maxKm: 750, points: 5 },
    { maxKm: 1500, points: 3 },
    { maxKm: 3000, points: 2 },
    { maxKm: 5000, points: 1 },
  ],
  timeSeconds: 45,
};

/** Move due north/south along a meridian by an exact great-circle distance in km. */
function offsetNorthKm(origin: LatLng, km: number): LatLng {
  const deltaDeg = (km / EARTH_RADIUS_KM) * (180 / Math.PI);
  return { lat: origin.lat + deltaDeg, lng: origin.lng };
}

describe('mapModule', () => {
  it('exposes single stage duration and maxPoints', () => {
    expect(mapModule.stages(ULURU_QUESTION)).toEqual([45]);
    expect(mapModule.maxPoints(ULURU_QUESTION)).toBe(5);
    expect(mapModule.maxPoints({ ...ULURU_QUESTION, bands: [] })).toBe(0);
  });

  describe('toPublic (no-leak rule)', () => {
    it('returns prompt and view only (with contract metadata) and never leaks target or hostNote', () => {
      const pub = mapModule.toPublic(ULURU_QUESTION, 0);
      expect(pub.id).toBe(ULURU_QUESTION.id);
      expect(pub.kind).toBe('map');
      expect(pub.prompt).toBe(ULURU_QUESTION.prompt);
      expect(pub.view).toBe('australia');

      const raw = JSON.stringify(pub);
      expect(raw).not.toContain('target');
      expect(raw).not.toContain('targetLabel');
      expect(raw).not.toContain('hostNote');
      expect(raw).not.toContain(String(ULURU_QUESTION.target.lat));
      expect(raw).not.toContain(String(ULURU_QUESTION.target.lng));
      expect(raw).not.toContain('Alice Springs');
    });

    it('returns only prompt and view without leaking Atlanta target on world question', () => {
      const pub = mapModule.toPublic(ATLANTA_QUESTION, 0);
      expect(pub.prompt).toBe(ATLANTA_QUESTION.prompt);
      expect(pub.view).toBe('world');

      const raw = JSON.stringify(pub);
      expect(raw).not.toContain('Atlanta');
      expect(raw).not.toContain('33.749');
      expect(raw).not.toContain('-84.388');
    });

    it('deep-clones custom bounds view and bands so mutations do not affect the question', () => {
      const customBoundsQ: MapQuestion = {
        ...ULURU_QUESTION,
        view: { bounds: { minLat: -45, maxLat: -10, minLng: 112, maxLng: 155 } },
      };
      const pub = mapModule.toPublic(customBoundsQ, 0);
      expect(pub.view).toEqual(customBoundsQ.view);
      expect(pub.view).not.toBe(customBoundsQ.view);
      if (typeof pub.view !== 'string' && typeof customBoundsQ.view !== 'string') {
        pub.view.bounds.minLat = 0;
        expect(customBoundsQ.view.bounds.minLat).toBe(-45);
      }
      pub.bands[0].maxKm = 9999;
      expect(customBoundsQ.bands[0].maxKm).toBe(150);
    });
  });

  describe('submit validation and locking', () => {
    it('accepts valid draft updates and locks on final submission without mutating prev', () => {
      const first = mapModule.submit(
        ULURU_QUESTION,
        undefined,
        { lat: -25, lng: 131 },
        { stageIndex: 0, final: false },
      );
      expect('answer' in first).toBe(true);
      if (!('answer' in first)) return;
      expect(first.answer).toEqual({ pin: { lat: -25, lng: 131 }, locked: false });
      expect(mapModule.isLocked(first.answer)).toBe(false);

      const prevFrozen = Object.freeze({
        ...first.answer,
        pin: Object.freeze({ ...first.answer.pin! }),
      });

      const second = mapModule.submit(
        ULURU_QUESTION,
        prevFrozen,
        { lat: -25.3444, lng: 131.0369 },
        { stageIndex: 0, final: true },
      );
      expect('answer' in second).toBe(true);
      if (!('answer' in second)) return;
      expect(second.answer).toEqual({
        pin: { lat: -25.3444, lng: 131.0369 },
        locked: true,
      });
      expect(mapModule.isLocked(second.answer)).toBe(true);

      // Editing after lock is refused.
      const third = mapModule.submit(
        ULURU_QUESTION,
        second.answer,
        { lat: -33.8688, lng: 151.2093 },
        { stageIndex: 0, final: false },
      );
      expect('error' in third).toBe(true);
    });

    it('accepts valid boundary coordinates including ±90 and ±180', () => {
      for (const coords of [
        { lat: 0, lng: 0 },
        { lat: -0, lng: -0 },
        { lat: 90, lng: 180 },
        { lat: -90, lng: -180 },
      ]) {
        const res = mapModule.submit(ULURU_QUESTION, undefined, coords, {
          stageIndex: 0,
          final: false,
        });
        expect('answer' in res).toBe(true);
      }
    });

    it.each([
      null,
      undefined,
      'invalid',
      123,
      [],
      {},
      { lat: -25 },
      { lng: 131 },
      { lat: '-25', lng: 131 },
      { lat: -25, lng: '131' },
      { lat: Number.NaN, lng: 131 },
      { lat: -25, lng: Number.NaN },
      { lat: Number.POSITIVE_INFINITY, lng: 0 },
      { lat: 0, lng: Number.NEGATIVE_INFINITY },
      { lat: 90.001, lng: 0 },
      { lat: -90.001, lng: 0 },
      { lat: 0, lng: 180.001 },
      { lat: 0, lng: -180.001 },
    ])('refuses invalid coordinates payload: %j', (badPayload) => {
      const res = mapModule.submit(ULURU_QUESTION, undefined, badPayload, {
        stageIndex: 0,
        final: false,
      });
      expect('error' in res).toBe(true);
    });
  });

  describe('finalise', () => {
    it('locks an existing draft pin on expiry without mutating prev', () => {
      const draft: MapAnswer = Object.freeze({
        pin: Object.freeze({ lat: -25, lng: 131 }),
        locked: false,
      });
      const finalised = mapModule.finalise(ULURU_QUESTION, draft, { stageIndex: 0 });
      expect(finalised).toEqual({ pin: { lat: -25, lng: 131 }, locked: true });
      expect(draft.locked).toBe(false);
    });

    it('returns undefined when no pin was placed', () => {
      expect(mapModule.finalise(ULURU_QUESTION, undefined, { stageIndex: 0 })).toBeUndefined();
      expect(
        mapModule.finalise(ULURU_QUESTION, { pin: null, locked: false }, { stageIndex: 0 }),
      ).toBeUndefined();
    });
  });

  describe('mark and distance banding', () => {
    it('scores 0 with verdict none when no pin was placed', () => {
      expect(mapModule.mark(ULURU_QUESTION, undefined)).toEqual({
        points: 0,
        max: 5,
        verdict: 'none',
        detail: 'No pin dropped',
      });
      expect(mapModule.mark(ULURU_QUESTION, { pin: null, locked: true })).toEqual({
        points: 0,
        max: 5,
        verdict: 'none',
        detail: 'No pin dropped',
      });
    });

    it('awards full points for exact bullseye', () => {
      const marking = mapModule.mark(ULURU_QUESTION, {
        pin: ULURU_QUESTION.target,
        locked: true,
      });
      expect(marking.points).toBe(5);
      expect(marking.max).toBe(5);
      expect(marking.verdict).toBe('correct');
      expect(marking.detail).toBe('0 km away');
    });

    it('evaluates every Australia distance band boundary accurately (150, 400, 800, 1500 km)', () => {
      const cases: Array<{ km: number; expectedPoints: number; expectedVerdict: string }> = [
        { km: 0, expectedPoints: 5, expectedVerdict: 'correct' },
        { km: 149.9, expectedPoints: 5, expectedVerdict: 'correct' },
        { km: 150.1, expectedPoints: 3, expectedVerdict: 'partial' },
        { km: 399.9, expectedPoints: 3, expectedVerdict: 'partial' },
        { km: 400.1, expectedPoints: 2, expectedVerdict: 'partial' },
        { km: 799.9, expectedPoints: 2, expectedVerdict: 'partial' },
        { km: 800.1, expectedPoints: 1, expectedVerdict: 'partial' },
        { km: 1499.9, expectedPoints: 1, expectedVerdict: 'partial' },
        { km: 1500.1, expectedPoints: 0, expectedVerdict: 'wrong' },
        { km: 2500, expectedPoints: 0, expectedVerdict: 'wrong' },
      ];

      for (const c of cases) {
        const pin = offsetNorthKm(ULURU_QUESTION.target, c.km);
        const actualKm = greatCircleKm(pin, ULURU_QUESTION.target);
        expect(Math.abs(actualKm - c.km)).toBeLessThan(0.01);

        const marking = mapModule.mark(ULURU_QUESTION, { pin, locked: true });
        expect(marking.points).toBe(c.expectedPoints);
        expect(marking.verdict).toBe(c.expectedVerdict);
        expect(marking.max).toBe(5);
      }
    });

    it('treats exact boundary distances as inclusive (<= maxKm)', () => {
      expect(scoreDistance(0, ULURU_QUESTION.bands)).toBe(5);
      expect(scoreDistance(150, ULURU_QUESTION.bands)).toBe(5);
      expect(scoreDistance(150.0001, ULURU_QUESTION.bands)).toBe(3);
      expect(scoreDistance(400, ULURU_QUESTION.bands)).toBe(3);
      expect(scoreDistance(400.0001, ULURU_QUESTION.bands)).toBe(2);
      expect(scoreDistance(800, ULURU_QUESTION.bands)).toBe(2);
      expect(scoreDistance(800.0001, ULURU_QUESTION.bands)).toBe(1);
      expect(scoreDistance(1500, ULURU_QUESTION.bands)).toBe(1);
      expect(scoreDistance(1500.0001, ULURU_QUESTION.bands)).toBe(0);
    });

    it('evaluates world distance bands accurately (750, 1500, 3000, 5000 km)', () => {
      const cases = [
        { km: 500, pts: 5, verdict: 'correct' },
        { km: 749.9, pts: 5, verdict: 'correct' },
        { km: 750.1, pts: 3, verdict: 'partial' },
        { km: 1499.9, pts: 3, verdict: 'partial' },
        { km: 1500.1, pts: 2, verdict: 'partial' },
        { km: 2999.9, pts: 2, verdict: 'partial' },
        { km: 3000.1, pts: 1, verdict: 'partial' },
        { km: 4999.9, pts: 1, verdict: 'partial' },
        { km: 5000.1, pts: 0, verdict: 'wrong' },
      ];
      for (const c of cases) {
        const pin = offsetNorthKm(ATLANTA_QUESTION.target, c.km);
        const marking = mapModule.mark(ATLANTA_QUESTION, { pin, locked: true });
        expect(marking.points).toBe(c.pts);
        expect(marking.verdict).toBe(c.verdict);
      }
    });

    it('handles unsorted bands defensively by picking closest matching band', () => {
      const reversed = [...ULURU_QUESTION.bands].reverse();
      expect(scoreDistance(100, reversed)).toBe(5);
      expect(scoreDistance(350, reversed)).toBe(3);
      expect(scoreDistance(1600, reversed)).toBe(0);
    });

    it('formats distances cleanly', () => {
      expect(formatDistanceKm(0)).toBe('0 km');
      expect(formatDistanceKm(0.02)).toBe('0 km');
      expect(formatDistanceKm(0.4)).toBe('<1 km');
      expect(formatDistanceKm(240.4)).toBe('240 km');
      expect(formatDistanceKm(1500.2)).toBe('1,500 km');
    });
  });

  describe('toReveal', () => {
    it('returns cloned target, label, view, and bands', () => {
      const rev = mapModule.toReveal(ULURU_QUESTION);
      expect(rev).toEqual({
        target: ULURU_QUESTION.target,
        targetLabel: 'Uluru',
        view: 'australia',
        bands: ULURU_QUESTION.bands,
      });
      rev.target.lat = 0;
      expect(ULURU_QUESTION.target.lat).toBe(-25.3444);
    });
  });
});
