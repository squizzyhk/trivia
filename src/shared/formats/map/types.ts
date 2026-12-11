/**
 * Map Pinpoint ("Pin Drop") format types — drop a pin on an unlabelled SVG map.
 * Initial contract created by T01; logic and tests owned by T11.
 */

export interface LatLng {
  /** Latitude in decimal degrees (-90..90). */
  lat: number;
  /** Longitude in decimal degrees (-180..180). */
  lng: number;
}

export type MapViewPreset = 'australia' | 'world';

export interface MapBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/** Viewport framing for the unlabelled map: named preset or explicit lat/lng bounding box. */
export type MapViewSpec = MapViewPreset | { bounds: MapBounds };

/** Distance band for scoring. Must be ordered ascending by `maxKm` and descending by `points`. */
export interface DistanceBand {
  maxKm: number;
  points: number;
}

export interface MapQuestion {
  id: string;
  kind: 'map';
  /** Prompt shown on display and phone (e.g. "Drop your pin on Uluru."). */
  prompt: string;
  /** True geographic target. Never sent before reveal. */
  target: LatLng;
  /** Human-readable place name shown at reveal and in the host console. */
  targetLabel: string;
  /** Map framing preset or bounding box. */
  view: MapViewSpec;
  /** Distance bands from closest/highest-scoring to farthest/lowest-scoring. */
  bands: DistanceBand[];
  /** Clock length in seconds (demo default: 45). */
  timeSeconds: number;
  /** Optional host note. */
  hostNote?: string;
}

export interface MapAnswer {
  /** Team's placed pin coordinate, or null if no pin has been dropped yet. */
  pin: LatLng | null;
  /** True once locked in by the team or finalised on clock expiry. */
  locked: boolean;
}

export interface MapPayload {
  lat: number;
  lng: number;
}

/** Public view during play. Contains prompt, map framing, and scoring bands — never target coordinates. */
export interface MapPublic {
  id: string;
  kind: 'map';
  prompt: string;
  view: MapViewSpec;
  bands: DistanceBand[];
}

/** Reveal data shown at `question_revealed`. */
export interface MapReveal {
  target: LatLng;
  targetLabel: string;
  view: MapViewSpec;
  bands: DistanceBand[];
}
