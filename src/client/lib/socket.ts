/**
 * Typed Socket.IO client factory, 5-sample median RTT clock sync helper,
 * and `/api/info` fetcher.
 */

import { io, type Socket } from 'socket.io-client';
import { BRAND } from '../../shared/brand';
import {
  SOCKET_EVENTS,
  type ClientToServerEvents,
  type ServerInfo,
  type ServerToClientEvents,
  type TimeSyncAck,
} from '../../shared/protocol';
import { estimateClockOffset, type TimeSyncSample } from '../../shared/util/clock';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const TIME_SYNC_SAMPLE_TIMEOUT_MS = 2500;

/**
 * Create a typed Socket.IO client connected to `url` or the current origin
 * (proxied to port 3001 by Vite in dev, same port in prod).
 */
export function createRoomSocket(url?: string): TypedClientSocket {
  const opts = {
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    randomizationFactor: 0.3,
    timeout: 10000,
  };
  return url ? io(url, opts) : io(opts);
}

function requestTimeSyncSample(
  socket: TypedClientSocket,
  timeoutMs = TIME_SYNC_SAMPLE_TIMEOUT_MS,
): Promise<TimeSyncSample | null> {
  if (!socket.connected) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const t0 = Date.now();

    const finish = (sample: TimeSyncSample | null) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      socket.off('disconnect', onDisconnect);
      resolve(sample);
    };

    const onDisconnect = () => finish(null);
    const timer = globalThis.setTimeout(() => finish(null), timeoutMs);
    socket.once('disconnect', onDisconnect);

    socket.emit(SOCKET_EVENTS.TIME_SYNC, { t0 }, (ack: TimeSyncAck | undefined) => {
      const t1 = Date.now();
      if (ack && typeof ack.serverNow === 'number' && Number.isFinite(ack.serverNow)) {
        finish({ t0, serverNow: ack.serverNow, t1 });
      } else {
        finish(null);
      }
    });
  });
}

/**
 * Measure the server-to-client clock offset (`serverNow - localNow` in ms)
 * using the median of `samples` `time:sync` round trips (default 5).
 */
export async function measureClockOffset(
  socket: TypedClientSocket,
  samples = 5,
): Promise<number> {
  const targetSamples = Math.max(1, Math.floor(samples));
  const collected: TimeSyncSample[] = [];

  for (let i = 0; i < targetSamples; i += 1) {
    if (!socket.connected) break;
    const sample = await requestTimeSyncSample(socket);
    if (sample) {
      collected.push(sample);
    } else if (!socket.connected) {
      break;
    }
  }

  return Math.round(estimateClockOffset(collected));
}

function isValidServerInfo(value: unknown): value is ServerInfo {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<ServerInfo>;
  return (
    typeof candidate.roomCode === 'string' &&
    candidate.roomCode.trim().length > 0 &&
    Array.isArray(candidate.joinUrls) &&
    candidate.joinUrls.every((u) => typeof u === 'string' && u.length > 0) &&
    typeof candidate.brandName === 'string' &&
    candidate.brandName.trim().length > 0
  );
}

/**
 * Fetch join URLs, active room code, and brand name from `GET /api/info`.
 */
export async function fetchServerInfo(): Promise<ServerInfo> {
  try {
    const res = await fetch('/api/info', {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data: unknown = await res.json();
      if (isValidServerInfo(data) && data.joinUrls.length > 0) {
        return data;
      }
    }
  } catch {
    // Fall back to current origin when server info endpoint is unavailable.
  }

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173';
  return {
    roomCode: BRAND.defaultRoomCode,
    joinUrls: [`${origin}/play?room=${encodeURIComponent(BRAND.defaultRoomCode)}`],
    brandName: BRAND.name,
  };
}
