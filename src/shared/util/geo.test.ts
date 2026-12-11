import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, greatCircleKm, isValidLatLng } from './geo';

describe('greatCircleKm', () => {
  const SYDNEY = { lat: -33.8688, lng: 151.2093 };
  const MELBOURNE = { lat: -37.8136, lng: 144.9631 };

  it('computes Sydney to Melbourne as 713 km ± 5', () => {
    const d = greatCircleKm(SYDNEY, MELBOURNE);
    expect(d).toBeGreaterThanOrEqual(708);
    expect(d).toBeLessThanOrEqual(718);
  });

  it('is symmetric and returns 0 for identical coordinates', () => {
    expect(greatCircleKm(SYDNEY, SYDNEY)).toBe(0);
    expect(greatCircleKm(SYDNEY, MELBOURNE)).toBeCloseTo(
      greatCircleKm(MELBOURNE, SYDNEY),
      10,
    );
  });

  it('handles antipodal points without NaN', () => {
    const d = greatCircleKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(d).toBeCloseTo(Math.PI * EARTH_RADIUS_KM, 3);

    const poles = greatCircleKm({ lat: 90, lng: 0 }, { lat: -90, lng: 0 });
    expect(poles).toBeCloseTo(Math.PI * EARTH_RADIUS_KM, 3);
  });

  it('takes the shortest path across the antimeridian', () => {
    const d = greatCircleKm({ lat: 0, lng: 179 }, { lat: 0, lng: -179 });
    // 2 degrees along the equator ≈ 222.39 km
    const twoDegreesKm = (2 / 360) * (2 * Math.PI * EARTH_RADIUS_KM);
    expect(d).toBeCloseTo(twoDegreesKm, 2);
  });

  it('gives accurate distance for poles regardless of longitude', () => {
    expect(greatCircleKm({ lat: 90, lng: 10 }, { lat: 90, lng: -140 })).toBeCloseTo(
      0,
      10,
    );
  });
});

describe('isValidLatLng', () => {
  it('accepts valid coordinates including boundaries', () => {
    expect(isValidLatLng({ lat: -25.3444, lng: 131.0369 })).toBe(true);
    expect(isValidLatLng({ lat: 90, lng: 180 })).toBe(true);
    expect(isValidLatLng({ lat: -90, lng: -180 })).toBe(true);
  });

  it('rejects out-of-range and non-finite coordinates', () => {
    expect(isValidLatLng({ lat: 90.1, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: -90.1, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: 0, lng: 180.1 })).toBe(false);
    expect(isValidLatLng({ lat: 0, lng: -180.1 })).toBe(false);
    expect(isValidLatLng({ lat: Number.NaN, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: 0, lng: Number.POSITIVE_INFINITY })).toBe(false);
  });
});
