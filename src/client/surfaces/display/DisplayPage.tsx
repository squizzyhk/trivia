/**
 * Venue display (`/display`) — read-only 16:9 pub TV surface (T13).
 *
 * Connects automatically via `useRoom('display', ...)` using the active room code
 * from `/api/info` (or optional `?room=` query param, defaulting to `BRAND.defaultRoomCode`),
 * resolves the LAN-accessible `/play?room=<CODE>` join URL for the lobby QR, and
 * renders every night phase full-screen with zero scrollbars and automatic recovery.
 */

import { useEffect, useMemo, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import { fetchServerInfo } from '../../lib/socket';
import { useRoom } from '../../lib/useRoom';
import { DisplayStage, buildJoinUrl } from './DisplayStage';
import './display.css';

function readRoomQueryParam(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room')?.trim();
    return raw ? raw.toUpperCase() : null;
  } catch {
    return null;
  }
}

export function DisplayPage() {
  const queryRoomCode = useMemo(() => readRoomQueryParam(), []);
  const [roomCode, setRoomCode] = useState<string>(
    () => queryRoomCode ?? BRAND.defaultRoomCode,
  );
  const [serverJoinUrl, setServerJoinUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchServerInfo().then((info) => {
      if (!active) return;
      if (!queryRoomCode && info.roomCode) {
        setRoomCode(info.roomCode.trim().toUpperCase());
      }
      if (info.joinUrls.length > 0) {
        setServerJoinUrl(info.joinUrls[0]);
      }
    });
    return () => {
      active = false;
    };
  }, [queryRoomCode]);

  const credentials = useMemo(() => ({ code: roomCode }), [roomCode]);
  const { view, status, error, serverOffsetMs } = useRoom('display', credentials);

  const activeRoomCode = view?.roomCode ?? roomCode;
  const joinUrl = useMemo(
    () => buildJoinUrl(serverJoinUrl, activeRoomCode),
    [serverJoinUrl, activeRoomCode],
  );

  return (
    <DisplayStage
      view={view}
      status={status}
      error={error}
      serverOffsetMs={serverOffsetMs}
      joinUrl={joinUrl}
      roomCode={activeRoomCode}
    />
  );
}
