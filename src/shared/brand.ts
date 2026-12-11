/**
 * Single source of truth for brand identity, defaults, and palette tokens.
 * Never hard-code the product name elsewhere in source; always import `BRAND`.
 */
export const BRAND = {
  /** Working product name. */
  name: 'SquizQuiz',
  /** Demo tagline displayed on the landing page and venue lobby. */
  tagline: 'No Googling. Just knowing.',
  /** Default single-room join code (overridable via SQUIZ_ROOM_CODE). */
  defaultRoomCode: 'SQUIZ',
  /** Fictional pub venue name used in the built-in demo night. */
  defaultVenue: 'The Squiz Arms',
  /** Palette hex values mirroring the @theme tokens in src/client/styles.css. */
  colors: {
    bg: '#161036',
    surface: '#231954',
    elevated: '#312474',
    border: '#5d4ac2',
    ink: '#fff8e7',
    muted: '#c7bef0',
    inkBlack: '#090617',
    cream: '#fff4d6',
    gold: '#ffd426',
    goldBright: '#ffec7a',
    amber: '#ff9214',
    pink: '#ff3b9a',
    teal: '#18e6d5',
    green: '#3ce856',
    red: '#ff385c',
    /** Accent colours for the four resolved Connecting Wall groups. */
    wall: ['#ffd426', '#3ce856', '#36d9ff', '#ff6fd8'] as const,
  },
} as const;

export type Brand = typeof BRAND;
