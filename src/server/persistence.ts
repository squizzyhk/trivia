import fs from 'node:fs';
import path from 'node:path';
import type { Night, RoomState } from '../shared/types';
import { restoreSnapshot } from './snapshot-schema';

function sanitizeRoomCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
}

/** Resolve the snapshot path `.data/room-<CODE>.json` inside `dataDir`. */
export function snapshotFilePath(dataDir: string, code: string): string {
  return path.join(dataDir, `room-${sanitizeRoomCode(code)}.json`);
}

export interface LoadSnapshotOptions {
  dataDir: string;
  code: string;
  night: Night;
  /** Current server clockScale; applied to restored state so env overrides take effect. */
  clockScale?: number;
}

/**
 * Load a previously persisted `RoomState` snapshot from `.data/room-<CODE>.json`.
 * Returns `null` if no file exists, the JSON is invalid, or the nightId/code/version does not match.
 * All teams are restored with `connected: false` and `isAway: false` because no sockets exist at boot.
 */
export function loadRoomSnapshot(options: LoadSnapshotOptions): RoomState | null {
  const filePath = snapshotFilePath(options.dataDir, options.code);
  if (!fs.existsSync(filePath)) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }

  return restoreSnapshot(raw, options.night, options.code.trim().toUpperCase(), options.clockScale);
}

export interface SnapshotStoreOptions {
  dataDir: string;
  code: string;
  debounceMs?: number;
  enabled?: boolean;
}

/**
 * Debounced JSON snapshot writer for `.data/room-<CODE>.json`.
 * Coalesces rapid state transitions (default 250 ms) and supports synchronous flush on shutdown.
 */
export class SnapshotStore {
  readonly filePath: string;
  private readonly dataDir: string;
  private readonly debounceMs: number;
  private readonly enabled: boolean;
  private pending: RoomState | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: SnapshotStoreOptions) {
    this.dataDir = options.dataDir;
    this.filePath = snapshotFilePath(options.dataDir, options.code);
    this.debounceMs = options.debounceMs ?? 250;
    this.enabled = options.enabled ?? true;
  }

  /** Queue a debounced write of `state`. */
  schedule(state: RoomState): void {
    if (!this.enabled) return;
    this.pending = state;
    // A busy room must still checkpoint periodically while drafts keep arriving.
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.debounceMs);
  }

  /** Immediately write any pending snapshot to disk and cancel pending timers. */
  flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.enabled || this.pending === null) return;
    try {
      this.writeState(this.pending);
      this.pending = null;
    } catch (error) {
      // Keep the live room running and the last good snapshot intact; retry on next flush.
      console.error('Room snapshot was not saved:', error);
    }
  }

  /** Cancel any pending write without flushing. */
  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = null;
  }

  private writeState(state: RoomState): void {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const serialized = `${JSON.stringify(state, null, 2)}\n`;
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, serialized, { mode: 0o600 });
      fs.renameSync(tmpPath, this.filePath);
    } catch (error) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore temp file cleanup error.
      }
      throw error;
    }
  }
}
