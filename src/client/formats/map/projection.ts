/**
 * Offline d3-geo projection and bundled world-atlas geometry helpers for Pin Drop.
 * Zero network calls — uses bundled `world-atlas/countries-50m.json` via `topojson-client`.
 * Owned by T11.
 */

import {
  geoCircle,
  geoConicEqualArea,
  geoGraticule,
  geoMercator,
  geoNaturalEarth1,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-50m.json';
import type {
  DistanceBand,
  LatLng,
  MapBounds,
  MapViewSpec,
} from '../../../shared/formats/map/types';
import { EARTH_RADIUS_KM, isValidLatLng } from '../../../shared/util/geo';

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 500;

type AtlasTopology = Parameters<typeof feature>[0];
type AtlasObject = NonNullable<Parameters<typeof mesh>[1]>;

interface CachedAtlasGeometry {
  land: GeoPermissibleObjects;
  borders: GeoPermissibleObjects;
}

interface CachedViewPaths {
  projection: GeoProjection;
  landPath: string;
  bordersPath: string;
  graticulePath: string;
  spherePath: string | null;
}

let cachedAtlas: CachedAtlasGeometry | null = null;
const viewCache = new Map<string, CachedViewPaths>();

function getAtlasGeometry(): CachedAtlasGeometry {
  if (cachedAtlas) return cachedAtlas;
  const topology = countriesAtlas as unknown as AtlasTopology;
  const objects = (topology as unknown as {
    objects: { land: AtlasObject; countries: AtlasObject };
  }).objects;

  const land = feature(topology, objects.land) as unknown as GeoPermissibleObjects;
  const borders = mesh(
    topology,
    objects.countries,
    (a, b) => a !== b,
  ) as unknown as GeoPermissibleObjects;

  cachedAtlas = { land, borders };
  return cachedAtlas;
}

export function mapViewKey(
  view: MapViewSpec,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): string {
  if (typeof view === 'string') {
    return `${view}:${width}x${height}`;
  }
  const { minLat, maxLat, minLng, maxLng } = view.bounds;
  return `bounds:${minLat},${maxLat},${minLng},${maxLng}:${width}x${height}`;
}

function createAustraliaProjection(width: number, height: number): GeoProjection {
  // Australian Albers Equal Area (standard parallels -18° and -36°, central meridian 134°E)
  // keeps shapes and distance rings across mainland Australia + Tasmania faithful.
  const auFrame: GeoPermissibleObjects = {
    type: 'MultiPoint',
    coordinates: [
      [112.5, -10],
      [134, -10],
      [154.5, -10],
      [112.5, -27],
      [154.5, -27],
      [112.5, -44],
      [134, -44],
      [154.5, -44],
    ],
  };

  return geoConicEqualArea()
    .parallels([-18, -36])
    .rotate([-134, 0])
    .fitExtent(
      [
        [36, 28],
        [width - 36, height - 28],
      ],
      auFrame,
    )
    .clipExtent([
      [-20, -20],
      [width + 20, height + 20],
    ]);
}

function createWorldProjection(width: number, height: number): GeoProjection {
  return geoNaturalEarth1().fitExtent(
    [
      [12, 12],
      [width - 12, height - 12],
    ],
    { type: 'Sphere' },
  );
}

function createBoundsProjection(
  bounds: MapBounds,
  width: number,
  height: number,
): GeoProjection {
  const minLat = Math.max(-82, Math.min(82, Math.min(bounds.minLat, bounds.maxLat)));
  const maxLat = Math.max(-82, Math.min(82, Math.max(bounds.minLat, bounds.maxLat)));
  const crossesAntimeridian = bounds.minLng > bounds.maxLng;
  const spanLng = crossesAntimeridian
    ? bounds.maxLng + 360 - bounds.minLng
    : bounds.maxLng - bounds.minLng;
  const centerLng = crossesAntimeridian
    ? (((bounds.minLng + bounds.maxLng + 360) / 2 + 180) % 360) - 180
    : (bounds.minLng + bounds.maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;

  const steps = 4;
  const coordinates: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const rawLng = bounds.minLng + spanLng * (i / steps);
    const lng = ((rawLng + 540) % 360) - 180;
    coordinates.push([lng, minLat], [lng, maxLat], [lng, midLat]);
  }

  return geoMercator()
    .rotate([-centerLng, 0])
    .fitExtent(
      [
        [24, 24],
        [width - 24, height - 24],
      ],
      { type: 'MultiPoint', coordinates },
    )
    .clipExtent([
      [-20, -20],
      [width + 20, height + 20],
    ]);
}

/**
 * Create a d3-geo projection configured for the given map view and SVG canvas dimensions.
 */
export function createMapProjection(
  view: MapViewSpec,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): GeoProjection {
  if (view === 'australia') {
    return createAustraliaProjection(width, height);
  }
  if (view === 'world') {
    return createWorldProjection(width, height);
  }
  return createBoundsProjection(view.bounds, width, height);
}

/**
 * Project a WGS84 latitude/longitude coordinate to SVG `[x, y]` coordinates.
 * Returns `null` if the coordinate is invalid or unprojectable.
 */
export function projectLatLng(
  view: MapViewSpec,
  coords: LatLng,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): [number, number] | null {
  if (!isValidLatLng(coords)) return null;
  const { projection } = getCachedViewPaths(view, width, height);
  const pt = projection([coords.lng, coords.lat]);
  if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
    return null;
  }
  return [pt[0], pt[1]];
}

/**
 * Invert an SVG `[x, y]` point back to WGS84 `{ lat, lng }` coordinates.
 * Guards against out-of-sphere clicks on curved world projections by verifying
 * that re-projecting the inverted coordinate lands back within 1 SVG unit.
 */
export function invertSvgPoint(
  view: MapViewSpec,
  point: readonly [number, number],
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): LatLng | null {
  const [x, y] = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const { projection } = getCachedViewPaths(view, width, height);
  if (typeof projection.invert !== 'function') return null;

  const inverted = projection.invert([x, y]);
  if (!inverted) return null;
  const [lng, lat] = inverted;
  const candidate: LatLng = {
    lat: lat === 0 ? 0 : lat,
    lng: lng === 0 ? 0 : lng,
  };
  if (!isValidLatLng(candidate)) return null;

  // Reject points outside the valid globe boundary (e.g. corners outside Natural Earth oval).
  const reprojected = projection([candidate.lng, candidate.lat]);
  if (!reprojected) return null;
  const pxErr = Math.hypot(reprojected[0] - x, reprojected[1] - y);
  if (pxErr > 1) return null;

  return candidate;
}

/**
 * Return memoised SVG path strings for land, country borders, graticule, and sphere outline.
 */
export function getCachedViewPaths(
  view: MapViewSpec,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): CachedViewPaths {
  const key = mapViewKey(view, width, height);
  const existing = viewCache.get(key);
  if (existing) return existing;

  const projection = createMapProjection(view, width, height);
  const pathGen = geoPath(projection).digits(1);
  const { land, borders } = getAtlasGeometry();
  const graticule =
    view === 'world'
      ? geoGraticule().step([30, 30])()
      : geoGraticule().step([10, 10])();

  const entry: CachedViewPaths = {
    projection,
    landPath: pathGen(land) ?? '',
    bordersPath: pathGen(borders) ?? '',
    graticulePath: pathGen(graticule) ?? '',
    spherePath: view === 'world' ? (pathGen({ type: 'Sphere' }) ?? null) : null,
  };

  // Bound cache size for arbitrary custom bounds views.
  if (viewCache.size > 24) {
    const firstKey = viewCache.keys().next().value;
    if (firstKey !== undefined) viewCache.delete(firstKey);
  }
  viewCache.set(key, entry);
  return entry;
}

/**
 * Build geodesic circle SVG path strings for each scoring distance band around `target`,
 * ordered outermost-first so inner rings paint cleanly on top of outer rings.
 */
export function buildBandRingPaths(
  view: MapViewSpec,
  target: LatLng,
  bands: readonly DistanceBand[],
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): Array<{ band: DistanceBand; path: string }> {
  if (!isValidLatLng(target) || bands.length === 0) return [];
  const { projection } = getCachedViewPaths(view, width, height);
  const pathGen = geoPath(projection).digits(1);

  const outermostFirst = [...bands].sort((a, b) => b.maxKm - a.maxKm);
  const result: Array<{ band: DistanceBand; path: string }> = [];

  for (const band of outermostFirst) {
    if (!Number.isFinite(band.maxKm) || band.maxKm <= 0) continue;
    const radiusDeg = Math.min(179.9, (band.maxKm / EARTH_RADIUS_KM) * (180 / Math.PI));
    const circle = geoCircle()
      .center([target.lng, target.lat])
      .radius(radiusDeg)
      .precision(2)();
    const d = pathGen(circle);
    if (d) {
      result.push({ band, path: d });
    }
  }
  return result;
}

/**
 * Build a great-circle SVG path connecting `from` and `to`.
 */
export function buildGeodesicLinePath(
  view: MapViewSpec,
  from: LatLng,
  to: LatLng,
  width: number = MAP_WIDTH,
  height: number = MAP_HEIGHT,
): string | null {
  if (!isValidLatLng(from) || !isValidLatLng(to)) return null;
  const { projection } = getCachedViewPaths(view, width, height);
  const pathGen = geoPath(projection).digits(1);
  return (
    pathGen({
      type: 'LineString',
      coordinates: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
    }) ?? null
  );
}
