import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LatLng, MapViewSpec } from '../../../shared/formats/map/types';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  MapCanvas,
  invertSvgPoint,
  projectLatLng,
} from './MapCanvas';

const AUSTRALIA_COORDS: Array<{ name: string; coords: LatLng }> = [
  { name: 'Uluru', coords: { lat: -25.3444, lng: 131.0369 } },
  { name: 'Fremantle', coords: { lat: -32.0569, lng: 115.7439 } },
  { name: 'Sydney', coords: { lat: -33.8688, lng: 151.2093 } },
  { name: 'Melbourne', coords: { lat: -37.8136, lng: 144.9631 } },
  { name: 'Darwin', coords: { lat: -12.4634, lng: 130.8456 } },
  { name: 'Hobart', coords: { lat: -42.8821, lng: 147.3272 } },
  { name: 'Cape York', coords: { lat: -10.688, lng: 142.531 } },
  { name: 'Brisbane', coords: { lat: -27.4698, lng: 153.0251 } },
];

const WORLD_COORDS: Array<{ name: string; coords: LatLng }> = [
  { name: 'Atlanta', coords: { lat: 33.749, lng: -84.388 } },
  { name: 'Sydney', coords: { lat: -33.8688, lng: 151.2093 } },
  { name: 'London', coords: { lat: 51.5074, lng: -0.1278 } },
  { name: 'Tokyo', coords: { lat: 35.6762, lng: 139.6503 } },
  { name: 'Reykjavik', coords: { lat: 64.1466, lng: -21.9426 } },
  { name: 'Ushuaia', coords: { lat: -54.8019, lng: -68.303 } },
  { name: 'Null Island', coords: { lat: 0, lng: 0 } },
  { name: 'Suva', coords: { lat: -18.1416, lng: 178.4419 } },
  { name: 'Honolulu', coords: { lat: 21.3069, lng: -157.8583 } },
  { name: 'Cairo', coords: { lat: 30.0444, lng: 31.2357 } },
];

describe('MapCanvas projection round-trip', () => {
  it('round-trips project -> invert within ±0.01° for australia view', () => {
    for (const { name, coords } of AUSTRALIA_COORDS) {
      const projected = projectLatLng('australia', coords);
      expect(projected, `${name} should project`).not.toBeNull();
      const [x, y] = projected!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(MAP_WIDTH);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(MAP_HEIGHT);

      const inverted = invertSvgPoint('australia', projected!);
      expect(inverted, `${name} should invert`).not.toBeNull();
      expect(Math.abs(inverted!.lat - coords.lat), `${name} lat err`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(inverted!.lng - coords.lng), `${name} lng err`).toBeLessThanOrEqual(0.01);
    }
  });

  it('round-trips project -> invert within ±0.01° for world view', () => {
    for (const { name, coords } of WORLD_COORDS) {
      const projected = projectLatLng('world', coords);
      expect(projected, `${name} should project`).not.toBeNull();
      const [x, y] = projected!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(MAP_WIDTH);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(MAP_HEIGHT);

      const inverted = invertSvgPoint('world', projected!);
      expect(inverted, `${name} should invert`).not.toBeNull();
      expect(Math.abs(inverted!.lat - coords.lat), `${name} lat err`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(inverted!.lng - coords.lng), `${name} lng err`).toBeLessThanOrEqual(0.01);
    }
  });

  it('round-trips project -> invert within ±0.01° for custom bounding box views', () => {
    const views: Array<{ view: MapViewSpec; point: LatLng }> = [
      {
        view: { bounds: { minLat: 35, maxLat: 60, minLng: -10, maxLng: 30 } },
        point: { lat: 48.8566, lng: 2.3522 }, // Paris
      },
      {
        view: { bounds: { minLat: -47.5, maxLat: -34, minLng: 166, maxLng: 179 } },
        point: { lat: -41.2865, lng: 174.7762 }, // Wellington
      },
      {
        view: { bounds: { minLat: -22, maxLat: -12, minLng: 174, maxLng: -175 } },
        point: { lat: -18.1416, lng: 178.4419 }, // Suva (antimeridian crossing)
      },
    ];

    for (const { view, point } of views) {
      const projected = projectLatLng(view, point);
      expect(projected).not.toBeNull();
      const inverted = invertSvgPoint(view, projected!);
      expect(inverted).not.toBeNull();
      expect(Math.abs(inverted!.lat - point.lat)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(inverted!.lng - point.lng)).toBeLessThanOrEqual(0.01);
    }
  });

  it('returns null when inverting out-of-globe corners on the world view', () => {
    expect(invertSvgPoint('world', [0, 0])).toBeNull();
    expect(invertSvgPoint('world', [MAP_WIDTH, MAP_HEIGHT])).toBeNull();
    expect(invertSvgPoint('world', [10, 10])).toBeNull();
    expect(invertSvgPoint('world', [Number.NaN, 100])).toBeNull();
  });

  it('returns null when projecting invalid coordinates', () => {
    expect(projectLatLng('australia', { lat: 95, lng: 131 })).toBeNull();
    expect(projectLatLng('world', { lat: Number.NaN, lng: 0 })).toBeNull();
  });
});

describe('MapCanvas SVG rendering (offline, unlabelled)', () => {
  it('renders bundled offline SVG land outlines with zero place labels and no external URLs during play', () => {
    const html = renderToStaticMarkup(<MapCanvas view="australia" />);
    expect(html).toContain('<svg');
    expect(html).toContain('data-map-view="australia"');
    // Real path geometry from bundled world-atlas countries-50m.json
    expect(html.length).toBeGreaterThan(10_000);
    // Unlabelled map during play: no text nodes at all
    expect(html).not.toContain('<text');
    // Offline guarantee: zero external http(s) tile or CDN URLs
    expect(html).not.toMatch(/https?:\/\//i);
    // No target marker before reveal
    expect(html).not.toContain('data-target-marker');
  });

  it('renders world map offline with sphere outline and zero labels during play', () => {
    const html = renderToStaticMarkup(<MapCanvas view="world" />);
    expect(html).toContain('data-map-view="world"');
    expect(html).not.toContain('<text');
    expect(html).not.toMatch(/https?:\/\//i);
  });

  it('renders target, geodesic distance band rings, and team markers at reveal', () => {
    const html = renderToStaticMarkup(
      <MapCanvas
        view="australia"
        target={{ lat: -25.3444, lng: 131.0369 }}
        targetLabel="Uluru"
        bands={[
          { maxKm: 150, points: 5 },
          { maxKm: 400, points: 3 },
          { maxKm: 800, points: 2 },
          { maxKm: 1500, points: 1 },
        ]}
        markers={[
          {
            id: 't1',
            label: 'Quizzy Rascals',
            coords: { lat: -26.0, lng: 132.0 },
            detail: '121 km',
          },
        ]}
      />,
    );
    expect(html).toContain('data-target-marker="true"');
    expect(html).toContain('Uluru');
    expect(html).toContain('data-band-km="150"');
    expect(html).toContain('data-band-km="1500"');
    expect(html).toContain('data-team-marker="t1"');
    expect(html).toContain('Quizzy Rascals');
  });
});
