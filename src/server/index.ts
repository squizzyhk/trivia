import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { BRAND } from '../shared/brand';
import { DEMO_NIGHT } from '../shared/content/demo-night';
import type { reduce as engineReduce } from '../shared/engine/index';
import type { FormatRegistry } from '../shared/formats/index';
import type {
  ClientToServerEvents,
  HealthResponse,
  ServerInfo,
  ServerToClientEvents,
} from '../shared/protocol';
import type { Night } from '../shared/types';
import { buildServerInfo, formatBootBanner } from './lan';
import { resolveHostPin } from './host-pin';
import { RoomHost, type SocketData, type TypedIOServer } from './room-host';

export interface ServerConfig {
  port: number;
  host?: string;
  isProd: boolean;
  roomCode: string;
  hostPin?: string;
  clockScale: number;
  publicUrl?: string;
  dataDir: string;
  clientPort?: number;
}

export interface CreateTriviaServerOptions extends Partial<ServerConfig> {
  night?: Night;
  clientDistDir?: string;
  persist?: boolean;
  snapshotDebounceMs?: number;
  stageExpiryGraceMs?: number;
  formats?: FormatRegistry;
  reduceFn?: typeof engineReduce;
  now?: () => number;
  quiet?: boolean;
}

export interface TriviaServerHandle {
  app: Express;
  httpServer: http.Server;
  io: TypedIOServer;
  roomHost: RoomHost;
  port: number;
  url: string;
  info: ServerInfo;
  close: () => Promise<void>;
}

const DEFAULT_DEV_SERVER_PORT = 3001;
const DEFAULT_PROD_PORT = 3000;
const DEFAULT_VITE_PORT = 5173;

function parsePort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : fallback;
}

function parseClockScale(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 1;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/** Read server configuration from CLI args and environment variables. */
export function resolveServerConfig(
  env: NodeJS.ProcessEnv = process.env,
  argv: string[] = process.argv,
): ServerConfig {
  const isProd = argv.includes('--prod');
  const port = parsePort(env.PORT, isProd ? DEFAULT_PROD_PORT : DEFAULT_DEV_SERVER_PORT);
  const roomCode = (env.SQUIZ_ROOM_CODE?.trim() || BRAND.defaultRoomCode).toUpperCase();
  const hostPin = env.SQUIZ_HOST_PIN?.trim() || undefined;
  const clockScale = parseClockScale(env.SQUIZ_CLOCK_SCALE);
  const publicUrl = env.SQUIZ_PUBLIC_URL?.trim() || undefined;
  const dataDir = path.resolve(process.cwd(), '.data');

  return {
    port,
    isProd,
    roomCode,
    hostPin,
    clockScale,
    publicUrl,
    dataDir,
  };
}

/**
 * Create and start an Express 5 + Socket.IO 4 trivia server instance.
 * Pass `port: 0` in tests to bind an ephemeral port on localhost.
 */
export async function startTriviaServer(
  options: CreateTriviaServerOptions = {},
): Promise<TriviaServerHandle> {
  const envConfig = resolveServerConfig();
  const isProd = options.isProd ?? envConfig.isProd;
  const requestedPort = options.port ?? envConfig.port;
  const roomCode = (options.roomCode?.trim() || envConfig.roomCode).toUpperCase();
  if (roomCode.length > 24) throw new Error('SQUIZ_ROOM_CODE must be at most 24 characters');
  const clockScale =
    options.clockScale !== undefined && Number.isFinite(options.clockScale) && options.clockScale > 0
      ? options.clockScale
      : envConfig.clockScale;
  const configuredUrl = options.publicUrl !== undefined ? options.publicUrl : envConfig.publicUrl;
  let publicUrl: string | undefined;
  if (configuredUrl?.trim()) {
    const url = new URL(configuredUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('SQUIZ_PUBLIC_URL must be an HTTP(S) URL without credentials');
    }
    publicUrl = url.origin;
  }
  const dataDir = options.dataDir ?? envConfig.dataDir;
  const hostPin = resolveHostPin(options.hostPin ?? envConfig.hostPin, dataDir, options.persist ?? true);
  const night = options.night ?? DEMO_NIGHT;

  const app = express();
  app.use(express.json());

  let boundPort = requestedPort;
  const getClientPort = (): number => {
    if (options.clientPort !== undefined) return options.clientPort;
    return isProd ? boundPort : DEFAULT_VITE_PORT;
  };

  const getServerInfo = (): ServerInfo =>
    buildServerInfo({
      roomCode,
      clientPort: getClientPort(),
      publicUrl,
    });

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { ok: true };
    res.json(body);
  });

  app.get('/api/info', (_req, res) => {
    res.json(getServerInfo());
  });

  if (isProd) {
    const clientDist = options.clientDistDir ?? path.resolve(process.cwd(), 'dist', 'client');
    app.all('/api/{*splat}', (_req, res) => {
      res.status(404).json({ error: 'Not found' });
    });
    app.use(express.static(clientDist));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const io: TypedIOServer = new SocketIOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer);

  const roomHost = new RoomHost({
    io,
    roomCode,
    hostPin,
    night,
    clockScale,
    dataDir,
    persist: options.persist ?? true,
    snapshotDebounceMs: options.snapshotDebounceMs,
    stageExpiryGraceMs: options.stageExpiryGraceMs,
    formats: options.formats,
    reduceFn: options.reduceFn,
    now: options.now,
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };
    httpServer.once('error', onError);
    httpServer.once('listening', onListening);

    if (options.host) {
      httpServer.listen(requestedPort, options.host);
    } else {
      httpServer.listen(requestedPort);
    }
  });

  const addr = httpServer.address() as AddressInfo | null;
  boundPort = addr?.port ?? requestedPort;
  const info = getServerInfo();
  const url = `http://localhost:${boundPort}`;

  if (!options.quiet) {
    console.log(
      formatBootBanner({
        mode: isProd ? 'prod' : 'dev',
        port: boundPort,
        clientPort: getClientPort(),
        info,
        hostPin,
        nightTitle: night.title,
        venue: night.venue,
        clockScale,
        restoredFromSnapshot: roomHost.restoredFromSnapshot,
      }),
    );
  }

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    roomHost.close();
    io.disconnectSockets(true);
    httpServer.closeIdleConnections?.();
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
    if (httpServer.listening) {
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  };

  return {
    app,
    httpServer,
    io,
    roomHost,
    port: boundPort,
    url,
    info,
    close,
  };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const current = path.resolve(fileURLToPath(import.meta.url));
  const invoked = path.resolve(entry);
  if (process.platform === 'win32') {
    return current.toLowerCase() === invoked.toLowerCase();
  }
  return current === invoked;
}

if (isMainModule()) {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }

  startTriviaServer().then(
    (handle) => {
      const shutdown = () => {
        void handle.close().finally(() => {
          process.exit(0);
        });
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    },
    (err: unknown) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    },
  );
}
