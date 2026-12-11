/**
 * Host console PIN gate shown before authenticating with the room server.
 */

import { type FormEvent, useEffect, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import { Button } from '../../components/Button';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { Logo } from '../../components/Logo';
import { Panel } from '../../components/Panel';
import type { ConnectionStatus } from '../../lib/useRoom';

export interface PinGateProps {
  defaultRoomCode: string;
  initialPin?: string;
  status: ConnectionStatus;
  error: string | null;
  onSubmit: (roomCode: string, pin: string) => Promise<void>;
}

export function PinGate({
  defaultRoomCode,
  initialPin = '',
  status,
  error,
  onSubmit,
}: PinGateProps) {
  const [roomCode, setRoomCode] = useState(defaultRoomCode);
  const [pin, setPin] = useState(initialPin);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setRoomCode(defaultRoomCode);
  }, [defaultRoomCode]);

  const busy = submitting || status === 'connecting';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedCode = roomCode.trim().toUpperCase();
    const trimmedPin = pin.trim();
    if (!trimmedCode || !trimmedPin || busy) return;
    setSubmitting(true);
    try {
      await onSubmit(trimmedCode, trimmedPin);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[100dvh] stage-sunburst text-pub-ink flex flex-col">
      <div aria-hidden="true" className="pixel-checker-party !h-[6px] w-full shrink-0" />
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md flex flex-col gap-6">
          <div className="flex flex-col items-center text-center gap-3.5">
            <Logo size="md" showTagline className="items-center" />
            <div className="flex items-center gap-2.5">
              <span className="pixel-tag bg-brand-pink px-3 py-1 font-pixel text-[10px] font-bold uppercase tracking-widest text-pub-ink -rotate-1">
                Host Console
              </span>
              <ConnectionBadge status={status} />
            </div>
          </div>

          <Panel
            title="Unlock Host Console"
            subtitle={`Enter the host PIN printed in the ${BRAND.name} server console.`}
            tone="accent"
          >
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-gold">
                  Room Code
                </span>
                <input
                  type="text"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder={BRAND.defaultRoomCode}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={24}
                  className="pixel-well px-3.5 py-2.5 font-pixel text-base tracking-[0.2em] text-brand-gold uppercase placeholder:text-pub-muted/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
                  Host PIN
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter PIN"
                  autoComplete="current-password"
                  autoFocus
                  maxLength={32}
                  className="pixel-well px-3.5 py-2.5 text-lg font-bold tracking-[0.25em] text-pub-ink placeholder:tracking-normal placeholder:font-medium placeholder:text-pub-muted/50 focus:outline-none"
                />
              </label>

              {error && (
                <div
                  role="alert"
                  className="pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3.5 py-2.5 text-sm font-semibold text-[#ff9bb0]"
                >
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={busy || !roomCode.trim() || !pin.trim()}
              >
                {busy ? 'Connecting…' : 'Open Host Console'}
              </Button>
            </form>
          </Panel>

          <div className="flex items-center justify-between font-pixel text-[10px] uppercase text-pub-muted px-1">
            <a href="/" className="hover:text-brand-gold underline decoration-2 underline-offset-4">
              ← Back to {BRAND.name}
            </a>
            <a
              href="/display"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-brand-teal underline decoration-2 underline-offset-4"
            >
              Open Venue Display ↗
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
