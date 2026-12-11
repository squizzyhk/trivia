/**
 * Join info card (room code, LAN join URLs, QR preview toggle, TV shortcut)
 * and destructive Reset Night trigger.
 */

import { useState } from 'react';
import type { ServerInfo } from '../../../shared/protocol';
import { Button } from '../../components/Button';
import { JoinQR } from '../../components/JoinQR';
import { Panel } from '../../components/Panel';

export interface JoinInfoPanelProps {
  roomCode: string;
  serverInfo: ServerInfo | null;
  onRequestReset: () => void;
  disabled?: boolean;
}

export function JoinInfoPanel({
  roomCode,
  serverInfo,
  onRequestReset,
  disabled = false,
}: JoinInfoPanelProps) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const fallbackOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173';
  const urls =
    serverInfo && serverInfo.joinUrls.length > 0
      ? serverInfo.joinUrls
      : [`${fallbackOrigin}/play?room=${encodeURIComponent(roomCode)}`];
  const primaryUrl = urls[0];

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => {
        setCopiedUrl((prev) => (prev === url ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API unavailable (e.g. insecure context on LAN HTTP).
    }
  };

  return (
    <Panel title="Room & Join Info" padding="sm">
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex items-center justify-between pixel-well px-3 py-2">
          <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
            Room code
          </span>
          <span className="font-pixel text-lg font-bold tracking-[0.2em] text-brand-gold">
            {roomCode}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted">
            Team join URL
          </span>
          {urls.map((url) => (
            <div
              key={url}
              className="flex items-center justify-between gap-2 pixel-well px-2.5 py-1.5"
            >
              <span className="font-mono text-xs text-pub-ink/95 break-all">{url}</span>
              <button
                type="button"
                onClick={() => void handleCopy(url)}
                className="shrink-0 pixel-btn-sm bg-pub-elevated px-2 py-1 font-pixel text-[9px] font-bold uppercase text-brand-gold cursor-pointer"
              >
                {copiedUrl === url ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowQr((s) => !s)}
            className="flex-1"
          >
            {showQr ? 'Hide QR' : 'Show QR'}
          </Button>
          <a
            href="/display"
            target="_blank"
            rel="noopener noreferrer"
            className="pixel-btn-sm inline-flex flex-1 items-center justify-center gap-1 bg-brand-teal [--btn-hi:#8cfaf0] [--btn-lo:#009c8e] px-3 py-1.5 min-h-9 text-xs font-bold uppercase tracking-wider text-ink-black"
          >
            Open TV ↗
          </a>
        </div>

        {showQr && (
          <div className="flex justify-center pt-1">
            <JoinQR url={primaryUrl} roomCode={roomCode} size={160} showUrl={false} />
          </div>
        )}

        <div className="border-t-2 border-ink-black pt-3">
          <Button
            size="sm"
            variant="danger"
            fullWidth
            disabled={disabled}
            onClick={onRequestReset}
          >
            Reset night
          </Button>
        </div>
      </div>
    </Panel>
  );
}
