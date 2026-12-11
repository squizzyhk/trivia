/**
 * Crisp integer-grid retro pixel-art SVG sprites for game-show accents,
 * deterministic Quiplash-style team avatars, lives hearts, crown, and surface icons.
 */

export function PixelMascot({
  mood = 'happy',
  className = 'w-14 h-14',
}: {
  mood?: 'happy' | 'hyped' | 'think';
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={className}
    >
      {/* Tiny pixel antenna / sparkle tuft */}
      <rect x="7" y="0" width="2" height="2" fill="#ff3b9a" />
      <rect x="6" y="1" width="1" height="1" fill="#ffd426" />
      <rect x="9" y="1" width="1" height="1" fill="#ffd426" />
      <rect x="7" y="2" width="2" height="1" fill="#090617" />
      {/* Offset shadow */}
      <rect x="3" y="5" width="12" height="9" fill="#090617" />
      <rect x="4" y="14" width="10" height="1" fill="#090617" />
      {/* Character outline */}
      <rect x="3" y="3" width="10" height="1" fill="#090617" />
      <rect x="2" y="4" width="12" height="9" fill="#090617" />
      <rect x="3" y="13" width="10" height="1" fill="#090617" />
      {/* Raised little arcade arms when hyped */}
      {mood === 'hyped' && (
        <>
          <rect x="0" y="5" width="2" height="4" fill="#090617" />
          <rect x="1" y="6" width="1" height="2" fill="#fff4d6" />
          <rect x="14" y="5" width="2" height="4" fill="#090617" />
          <rect x="14" y="6" width="1" height="2" fill="#fff4d6" />
        </>
      )}
      {/* Cream face fill + warm shading */}
      <rect x="3" y="4" width="10" height="9" fill="#fff4d6" />
      <rect x="3" y="4" width="10" height="1" fill="#ffffff" />
      <rect x="3" y="12" width="10" height="1" fill="#e8cf94" />
      {/* Rosy magenta cheek pixels */}
      <rect x="3" y="9" width="2" height="1" fill="#ff6fd8" />
      <rect x="11" y="9" width="2" height="1" fill="#ff6fd8" />
      {/* Quirky asymmetrical eyes */}
      {mood === 'think' ? (
        <>
          <rect x="4" y="6" width="3" height="1" fill="#090617" />
          <rect x="5" y="7" width="2" height="2" fill="#090617" />
          <rect x="5" y="7" width="1" height="1" fill="#18e6d5" />
          <rect x="9" y="5" width="3" height="1" fill="#090617" />
          <rect x="9" y="6" width="3" height="3" fill="#090617" />
          <rect x="10" y="6" width="1" height="1" fill="#ffffff" />
        </>
      ) : (
        <>
          <rect x="4" y="6" width="3" height="3" fill="#090617" />
          <rect x="5" y="6" width="1" height="1" fill="#ffffff" />
          <rect x="9" y="5" width="3" height="4" fill="#090617" />
          <rect x="10" y="6" width="1" height="1" fill="#ffffff" />
        </>
      )}
      {/* Mouth */}
      {mood === 'hyped' ? (
        <>
          <rect x="5" y="10" width="6" height="2" fill="#090617" />
          <rect x="6" y="10" width="4" height="1" fill="#ffffff" />
          <rect x="7" y="11" width="2" height="1" fill="#ff3b9a" />
        </>
      ) : mood === 'think' ? (
        <>
          <rect x="6" y="10" width="3" height="1" fill="#090617" />
          <rect x="9" y="11" width="1" height="1" fill="#090617" />
        </>
      ) : (
        <>
          <rect x="5" y="10" width="1" height="1" fill="#090617" />
          <rect x="6" y="11" width="4" height="1" fill="#090617" />
          <rect x="10" y="10" width="1" height="1" fill="#090617" />
        </>
      )}
      {/* Game-show host bowtie */}
      <rect x="5" y="13" width="2" height="3" fill="#090617" />
      <rect x="9" y="13" width="2" height="3" fill="#090617" />
      <rect x="7" y="14" width="2" height="2" fill="#090617" />
      <rect x="5" y="14" width="2" height="1" fill="#ff3b9a" />
      <rect x="9" y="14" width="2" height="1" fill="#ff3b9a" />
      <rect x="7" y="14" width="2" height="1" fill="#ffd426" />
    </svg>
  );
}

const AVATAR_PALETTES = [
  { body: '#ffd426', hi: '#ffec7a', lo: '#e08e00', accent: '#ff3b9a' },
  { body: '#ff3b9a', hi: '#ff8cc4', lo: '#b81568', accent: '#ffd426' },
  { body: '#18e6d5', hi: '#8cfaf0', lo: '#009c8e', accent: '#ff3b9a' },
  { body: '#3ce856', hi: '#9affaa', lo: '#179b2b', accent: '#ffd426' },
  { body: '#ff9214', hi: '#ffc46b', lo: '#c45800', accent: '#18e6d5' },
  { body: '#a87dff', hi: '#d6c2ff', lo: '#653bc4', accent: '#3ce856' },
] as const;

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic chunky pixel-art buddy portrait badge keyed to a team name/ID. */
export function PixelAvatar({
  seed,
  dimmed = false,
  className = 'w-7 h-7',
}: {
  seed: string;
  dimmed?: boolean;
  className?: string;
}) {
  const hash = hashSeed(seed);
  const palette = dimmed
    ? { body: '#4c417d', hi: '#6a5ea1', lo: '#2f2654', accent: '#8b7fc4' }
    : AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
  const eyes = (hash >>> 3) % 4;
  const mouth = (hash >>> 6) % 4;
  const hat = (hash >>> 9) % 4;

  return (
    <svg
      viewBox="0 0 10 10"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={['shrink-0 border-2 border-ink-black bg-ink-black', className].join(' ')}
    >
      {/* Background tile */}
      <rect x="0" y="0" width="10" height="10" fill={palette.body} />
      <rect x="0" y="0" width="10" height="1" fill={palette.hi} />
      <rect x="0" y="9" width="10" height="1" fill={palette.lo} />
      {/* Top flair */}
      {hat === 1 && (
        <>
          <rect x="2" y="0" width="2" height="2" fill={palette.accent} />
          <rect x="6" y="0" width="2" height="2" fill={palette.accent} />
        </>
      )}
      {hat === 2 && <rect x="1" y="0" width="8" height="2" fill={palette.accent} />}
      {hat === 3 && (
        <>
          <rect x="4" y="0" width="2" height="2" fill={palette.accent} />
          <rect x="3" y="1" width="4" height="1" fill={palette.accent} />
        </>
      )}
      {/* Eyes */}
      {eyes === 0 && (
        <>
          <rect x="2" y="3" width="2" height="2" fill="#090617" />
          <rect x="6" y="3" width="2" height="2" fill="#090617" />
          <rect x="2" y="3" width="1" height="1" fill="#fff8e7" />
          <rect x="6" y="3" width="1" height="1" fill="#fff8e7" />
        </>
      )}
      {eyes === 1 && (
        <>
          {/* Pixel shades */}
          <rect x="1" y="3" width="8" height="2" fill="#090617" />
          <rect x="2" y="3" width="2" height="1" fill="#fff8e7" />
          <rect x="6" y="3" width="1" height="1" fill="#fff8e7" />
        </>
      )}
      {eyes === 2 && (
        <>
          {/* Quirky mismatched big/small eyes */}
          <rect x="2" y="4" width="2" height="1" fill="#090617" />
          <rect x="6" y="3" width="2" height="2" fill="#090617" />
          <rect x="7" y="3" width="1" height="1" fill="#fff8e7" />
        </>
      )}
      {eyes === 3 && (
        <>
          {/* Big bright eyes */}
          <rect x="2" y="3" width="2" height="2" fill="#fff8e7" />
          <rect x="6" y="3" width="2" height="2" fill="#fff8e7" />
          <rect x="3" y="4" width="1" height="1" fill="#090617" />
          <rect x="6" y="4" width="1" height="1" fill="#090617" />
        </>
      )}
      {/* Mouth */}
      {mouth === 0 && (
        <>
          <rect x="2" y="6" width="1" height="1" fill="#090617" />
          <rect x="3" y="7" width="4" height="1" fill="#090617" />
          <rect x="7" y="6" width="1" height="1" fill="#090617" />
        </>
      )}
      {mouth === 1 && (
        <>
          <rect x="2" y="6" width="6" height="2" fill="#090617" />
          <rect x="3" y="6" width="4" height="1" fill="#fff8e7" />
        </>
      )}
      {mouth === 2 && <rect x="4" y="6" width="2" height="2" fill="#090617" />}
      {mouth === 3 && (
        <>
          <rect x="3" y="7" width="3" height="1" fill="#090617" />
          <rect x="6" y="6" width="2" height="1" fill="#090617" />
        </>
      )}
    </svg>
  );
}

export function PixelCrown({ className = 'w-8 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 13 9"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={className}
    >
      <rect x="0" y="1" width="2" height="7" fill="#090617" />
      <rect x="11" y="1" width="2" height="7" fill="#090617" />
      <rect x="5" y="0" width="3" height="3" fill="#090617" />
      <rect x="2" y="3" width="9" height="5" fill="#090617" />
      <rect x="1" y="8" width="11" height="1" fill="#090617" />
      <rect x="1" y="2" width="1" height="5" fill="#ffd426" />
      <rect x="2" y="4" width="9" height="3" fill="#ffd426" />
      <rect x="6" y="1" width="1" height="3" fill="#ffec7a" />
      <rect x="5" y="3" width="3" height="2" fill="#ffec7a" />
      <rect x="11" y="2" width="1" height="5" fill="#ff9214" />
      <rect x="1" y="7" width="11" height="1" fill="#ff9214" />
      <rect x="6" y="5" width="1" height="1" fill="#ff3b9a" />
      <rect x="3" y="5" width="1" height="1" fill="#18e6d5" />
      <rect x="9" y="5" width="1" height="1" fill="#18e6d5" />
    </svg>
  );
}

export function PixelSpark({
  color = '#ffd426',
  className = 'w-4 h-4',
}: {
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 7 7"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={className}
    >
      <rect x="3" y="0" width="1" height="7" fill={color} />
      <rect x="0" y="3" width="7" height="1" fill={color} />
      <rect x="2" y="2" width="3" height="3" fill={color} />
      <rect x="3" y="3" width="1" height="1" fill="#ffffff" />
    </svg>
  );
}

export function PixelHeart({
  alive,
  danger = false,
  className = 'w-4 h-4',
}: {
  alive: boolean;
  danger?: boolean;
  className?: string;
}) {
  const fill = !alive ? '#241a52' : danger ? '#ff385c' : '#ff3b9a';
  const hi = !alive ? '#352870' : '#ffaad5';
  return (
    <svg
      viewBox="0 0 9 8"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={className}
    >
      <rect x="1" y="0" width="2" height="1" fill="#090617" />
      <rect x="6" y="0" width="2" height="1" fill="#090617" />
      <rect x="0" y="1" width="9" height="3" fill="#090617" />
      <rect x="1" y="4" width="7" height="1" fill="#090617" />
      <rect x="2" y="5" width="5" height="1" fill="#090617" />
      <rect x="3" y="6" width="3" height="1" fill="#090617" />
      <rect x="4" y="7" width="1" height="1" fill="#090617" />
      <rect x="1" y="1" width="2" height="3" fill={fill} />
      <rect x="6" y="1" width="2" height="3" fill={fill} />
      <rect x="3" y="2" width="3" height="2" fill={fill} />
      <rect x="2" y="4" width="5" height="1" fill={fill} />
      <rect x="3" y="5" width="3" height="1" fill={fill} />
      <rect x="4" y="6" width="1" height="1" fill={fill} />
      <rect x="2" y="1" width="1" height="1" fill={hi} />
    </svg>
  );
}

export function PixelBolt({
  color = '#ffd426',
  className = 'w-3.5 h-4',
}: {
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 7 9"
      fill="none"
      aria-hidden="true"
      data-pixel-art="true"
      className={className}
    >
      <rect x="3" y="0" width="3" height="1" fill="#090617" />
      <rect x="2" y="1" width="4" height="2" fill="#090617" />
      <rect x="0" y="3" width="7" height="3" fill="#090617" />
      <rect x="1" y="6" width="4" height="2" fill="#090617" />
      <rect x="1" y="8" width="2" height="1" fill="#090617" />
      <rect x="3" y="1" width="2" height="1" fill={color} />
      <rect x="2" y="2" width="2" height="1" fill={color} />
      <rect x="1" y="4" width="5" height="1" fill={color} />
      <rect x="3" y="5" width="2" height="1" fill={color} />
      <rect x="2" y="6" width="2" height="1" fill={color} />
      <rect x="2" y="7" width="1" height="1" fill="#ffffff" />
    </svg>
  );
}

export function PixelIconDeck({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" fill="none" aria-hidden="true" data-pixel-art="true" className={className}>
      <rect x="1" y="3" width="12" height="10" fill="#090617" />
      <rect x="2" y="4" width="10" height="8" fill="#ffd426" />
      <rect x="2" y="4" width="10" height="1" fill="#ffec7a" />
      <rect x="2" y="11" width="10" height="1" fill="#ff9214" />
      {/* Mini VU screen */}
      <rect x="3" y="5" width="8" height="3" fill="#090617" />
      <rect x="4" y="6" width="2" height="1" fill="#3ce856" />
      <rect x="7" y="6" width="1" height="1" fill="#ffd426" />
      <rect x="9" y="6" width="1" height="1" fill="#ff3b9a" />
      {/* Sliders / buzzer keys */}
      <rect x="3" y="9" width="2" height="2" fill="#ff3b9a" />
      <rect x="6" y="9" width="2" height="2" fill="#090617" />
      <rect x="9" y="9" width="2" height="2" fill="#18e6d5" />
    </svg>
  );
}

export function PixelIconTv({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" fill="none" aria-hidden="true" data-pixel-art="true" className={className}>
      {/* Rabbit ears */}
      <rect x="3" y="0" width="1" height="1" fill="#ffd426" />
      <rect x="4" y="1" width="1" height="1" fill="#090617" />
      <rect x="5" y="2" width="1" height="1" fill="#090617" />
      <rect x="10" y="0" width="1" height="1" fill="#ff3b9a" />
      <rect x="9" y="1" width="1" height="1" fill="#090617" />
      <rect x="8" y="2" width="1" height="1" fill="#090617" />
      {/* Box */}
      <rect x="1" y="3" width="12" height="9" fill="#090617" />
      <rect x="2" y="4" width="10" height="7" fill="#18e6d5" />
      <rect x="2" y="4" width="10" height="1" fill="#8cfaf0" />
      <rect x="3" y="5" width="6" height="5" fill="#161036" />
      <rect x="4" y="6" width="2" height="1" fill="#ffd426" />
      <rect x="4" y="8" width="4" height="1" fill="#ff3b9a" />
      {/* Dials */}
      <rect x="10" y="5" width="1" height="1" fill="#090617" />
      <rect x="10" y="7" width="1" height="1" fill="#090617" />
      {/* Feet */}
      <rect x="3" y="12" width="2" height="1" fill="#090617" />
      <rect x="9" y="12" width="2" height="1" fill="#090617" />
    </svg>
  );
}

export function PixelIconPhone({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" fill="none" aria-hidden="true" data-pixel-art="true" className={className}>
      <rect x="3" y="1" width="8" height="12" fill="#090617" />
      <rect x="4" y="2" width="6" height="10" fill="#3ce856" />
      <rect x="4" y="2" width="6" height="1" fill="#9affaa" />
      <rect x="5" y="3" width="4" height="5" fill="#161036" />
      <rect x="6" y="4" width="2" height="1" fill="#ffd426" />
      <rect x="6" y="6" width="2" height="1" fill="#18e6d5" />
      {/* Big buzzer button */}
      <rect x="5" y="9" width="4" height="2" fill="#ff3b9a" />
      <rect x="6" y="9" width="2" height="1" fill="#ffaad5" />
    </svg>
  );
}
