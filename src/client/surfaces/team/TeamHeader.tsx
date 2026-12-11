/**
 * Persistent compact handheld HUD header for the team controller (`/play`).
 * Shows pixel team avatar, team name, own score, and status lamp while leaving
 * maximum vertical room at 360x640 (including with an on-screen keyboard open).
 */

import { ConnectionBadge } from '../../components/ConnectionBadge';
import { PixelAvatar } from '../../components/PixelArt';
import type { ConnectionStatus } from '../../lib/useRoom';

export interface TeamHeaderProps {
  teamName: string;
  score: number;
  status: ConnectionStatus;
  hapticsOn?: boolean;
  onToggleHaptics?: () => void;
}

export function TeamHeader({
  teamName,
  score,
  status,
  hapticsOn = false,
  onToggleHaptics,
}: TeamHeaderProps) {
  return (
    <header className="sticky top-0 z-20 w-full bg-[#1b1245]">
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0 flex items-center gap-2">
          <PixelAvatar seed={teamName} className="w-6 h-6" />
          <span
            className="truncate font-display text-base sm:text-lg tracking-tight text-pub-ink pixel-shadow"
            title={teamName}
          >
            {teamName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            aria-label={`Score: ${score} ${score === 1 ? 'point' : 'points'}`}
            className="inline-flex items-baseline gap-1 pixel-tag bg-ink-black px-2 py-1 tabular-nums leading-none"
          >
            <span className="font-pixel text-xs font-bold text-brand-gold-bright">{score}</span>
            <span className="font-pixel text-[9px] text-pub-muted uppercase">
              {score === 1 ? 'pt' : 'pts'}
            </span>
          </span>
          <ConnectionBadge status={status} compact />
          {onToggleHaptics && (
            <button
              type="button"
              aria-pressed={hapticsOn}
              title="Short vibration when you lock in, when you score, and if you finish first. Off until you turn it on."
              onClick={onToggleHaptics}
              className={[
                'pixel-tag px-2 py-1 font-pixel text-[9px] font-bold uppercase leading-none cursor-pointer transition-colors',
                hapticsOn
                  ? 'bg-brand-teal text-ink-black'
                  : 'bg-pub-elevated text-pub-muted hover:text-pub-ink',
              ].join(' ')}
            >
              {hapticsOn ? 'Buzz on' : 'Buzz'}
            </button>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="pixel-checker-party !h-[5px] w-full" />
    </header>
  );
}
