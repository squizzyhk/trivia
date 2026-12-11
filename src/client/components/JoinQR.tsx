/**
 * Shared JoinQR component — preserves frozen T01 prop contract.
 * Styled as a punchy cream Quiplash-meets-arcade show ticket while keeping a crisp
 * white quiet zone around the black QR code for effortless dark-pub scanning.
 */

import { QRCodeSVG } from 'qrcode.react';

export interface JoinQRProps {
  /** Full join URL (e.g. "http://192.168.1.10:5173/play?room=SQUIZ"). */
  url: string;
  /** Room code displayed prominently alongside the QR code. */
  roomCode: string;
  /** QR code width/height in pixels. Defaults to 220. */
  size?: number;
  /** Whether to show the plain-text URL beneath the QR code. Defaults to true. */
  showUrl?: boolean;
  className?: string;
}

export function JoinQR({
  url,
  roomCode,
  size = 220,
  showUrl = true,
  className = '',
}: JoinQRProps) {
  const trimmedUrl = url.trim();
  const displayCode = roomCode.trim().toUpperCase();

  return (
    <div
      className={[
        'inline-flex flex-col items-center pixel-frame-cream overflow-hidden text-center max-w-full',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Ticket header band */}
      <div className="w-full bg-brand-pink border-b-[3px] border-ink-black px-4 py-1.5 flex items-center justify-between gap-2">
        <span className="h-2 w-2 bg-brand-gold border border-ink-black shrink-0" aria-hidden="true" />
        <span className="font-pixel text-[11px] font-bold uppercase tracking-[0.18em] text-pub-ink pixel-shadow">
          Scan To Join
        </span>
        <span className="h-2 w-2 bg-brand-gold border border-ink-black shrink-0" aria-hidden="true" />
      </div>

      <div className="flex flex-col items-center gap-3.5 p-4 sm:p-5 w-full">
        <div className="bg-white p-2.5 border-[3px] border-ink-black shadow-[3px_3px_0_0_#090617]">
          <QRCodeSVG
            value={trimmedUrl}
            size={size}
            level="M"
            bgColor="#ffffff"
            fgColor="#000000"
            marginSize={2}
            title={`Scan to join room ${displayCode}`}
          />
        </div>

        {/* Ticket tear perforation */}
        <div
          aria-hidden="true"
          className="w-full border-t-[3px] border-dashed border-ink-black/35"
        />

        <div className="flex flex-col items-center gap-1 w-full">
          <div className="font-pixel text-[10px] font-bold uppercase tracking-[0.22em] text-ink-black/70">
            Room code
          </div>
          <div className="w-full bg-ink-black px-4 py-1.5 border-2 border-ink-black shadow-[3px_3px_0_0_#ff3b9a] font-pixel text-2xl sm:text-3xl font-bold tracking-[0.22em] text-brand-gold">
            {displayCode}
          </div>
        </div>

        {showUrl && trimmedUrl && (
          <div className="max-w-full border-2 border-ink-black bg-white/90 px-2.5 py-1 font-mono text-[11px] sm:text-xs font-semibold text-ink-black break-all">
            {trimmedUrl}
          </div>
        )}
      </div>
    </div>
  );
}
