/**
 * Frozen client format UI registry wiring all five formats' Team, Display, and Host components.
 * Format workers (T07-T11) replace their individual component files without editing this registry.
 */

import type { FormatKind } from '../../shared/formats/contract';
import { ChronoDisplay } from './chrono/Display';
import { ChronoHost } from './chrono/Host';
import { ChronoTeam } from './chrono/Team';
import { ClassicDisplay } from './classic/Display';
import { ClassicHost } from './classic/Host';
import { ClassicTeam } from './classic/Team';
import { CluesDisplay } from './clues/Display';
import { CluesHost } from './clues/Host';
import { CluesTeam } from './clues/Team';
import type { FormatUI } from './contract';
import { MapDisplay } from './map/Display';
import { MapHost } from './map/Host';
import { MapTeam } from './map/Team';
import { WallDisplay } from './wall/Display';
import { WallHost } from './wall/Host';
import { WallTeam } from './wall/Team';

export type FormatUIRegistry = {
  [K in FormatKind]: FormatUI<K>;
};

/** Authoritative client UI registry for all five trivia formats. */
export const FORMAT_UI: FormatUIRegistry = {
  classic: { Team: ClassicTeam, Display: ClassicDisplay, Host: ClassicHost },
  clues: { Team: CluesTeam, Display: CluesDisplay, Host: CluesHost },
  wall: { Team: WallTeam, Display: WallDisplay, Host: WallHost },
  chrono: { Team: ChronoTeam, Display: ChronoDisplay, Host: ChronoHost },
  map: { Team: MapTeam, Display: MapDisplay, Host: MapHost },
};

/** Look up strongly-typed format UI components for a known literal FormatKind. */
export function getFormatUI<K extends FormatKind>(kind: K): FormatUI<K> {
  return FORMAT_UI[kind];
}

/**
 * Look up format UI components erased to the base union props for dynamic dispatch
 * inside generic surfaces (`/host`, `/display`, `/play`, `/dev`).
 */
export function getAnyFormatUI(kind: FormatKind): FormatUI<FormatKind> {
  return FORMAT_UI[kind] as unknown as FormatUI<FormatKind>;
}
