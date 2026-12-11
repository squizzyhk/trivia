/**
 * Shared retro arcade cartridge block styling for the four Connecting Wall groups,
 * backed by the `--color-wall-1..4` theme tokens in `src/client/styles.css`.
 */

export interface WallGroupTheme {
  /** Solid beveled pixel tile styling with AAA dark-ink contrast (`#090617` on wall accent). */
  tileSolid: string;
  /** Container frame for a solved or revealed group. */
  card: string;
  /** Group connection heading colour. */
  heading: string;
  /** Sharp stamp badge matching the group accent. */
  badge: string;
  /** Solid square block pip for progress indicators. */
  dot: string;
}

const TILE_BEVEL =
  'border-2 border-ink-black text-ink-black [box-shadow:inset_0_2px_0_rgb(255_255_255/0.45),inset_0_-3px_0_rgb(9_6_23/0.28)]';

export const WALL_GROUP_THEMES: readonly WallGroupTheme[] = [
  {
    tileSolid: `bg-wall-1 ${TILE_BEVEL}`,
    card: 'border-2 border-ink-black bg-[#3a2f0f] [box-shadow:inset_4px_0_0_#ffd426,3px_3px_0_0_#090617]',
    heading: 'text-wall-1',
    badge: 'border-ink-black bg-wall-1 text-ink-black',
    dot: 'bg-wall-1',
  },
  {
    tileSolid: `bg-wall-2 ${TILE_BEVEL}`,
    card: 'border-2 border-ink-black bg-[#12381c] [box-shadow:inset_4px_0_0_#3ce856,3px_3px_0_0_#090617]',
    heading: 'text-wall-2',
    badge: 'border-ink-black bg-wall-2 text-ink-black',
    dot: 'bg-wall-2',
  },
  {
    tileSolid: `bg-wall-3 ${TILE_BEVEL}`,
    card: 'border-2 border-ink-black bg-[#0f3145] [box-shadow:inset_4px_0_0_#36d9ff,3px_3px_0_0_#090617]',
    heading: 'text-wall-3',
    badge: 'border-ink-black bg-wall-3 text-ink-black',
    dot: 'bg-wall-3',
  },
  {
    tileSolid: `bg-wall-4 ${TILE_BEVEL}`,
    card: 'border-2 border-ink-black bg-[#3f143b] [box-shadow:inset_4px_0_0_#ff6fd8,3px_3px_0_0_#090617]',
    heading: 'text-wall-4',
    badge: 'border-ink-black bg-wall-4 text-ink-black',
    dot: 'bg-wall-4',
  },
] as const;

export function getWallGroupTheme(groupIndex: number): WallGroupTheme {
  const len = WALL_GROUP_THEMES.length;
  const idx = ((groupIndex % len) + len) % len;
  return WALL_GROUP_THEMES[idx];
}
