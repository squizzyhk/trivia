/**
 * Browser localStorage helpers for host PIN and team session persistence.
 * Safe in SSR, private browsing, and restricted storage environments.
 */

const HOST_PIN_KEY = 'squiz:host-pin';
const TEAM_SESSION_PREFIX = 'squiz:team-session:';

export interface SavedTeamSession {
  roomCode: string;
  teamId: string;
  secret: string;
  name: string;
}

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or blocked storage.
  }
  return null;
}

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

function teamKey(roomCode: string): string {
  return `${TEAM_SESSION_PREFIX}${normalizeRoomCode(roomCode)}`;
}

/** Load saved host console PIN, or null if none is stored. */
export function loadHostPin(): string | null {
  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(HOST_PIN_KEY);
    if (raw === null) return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

/** Persist host console PIN to localStorage (clears if empty). */
export function saveHostPin(pin: string): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    const trimmed = pin.trim();
    if (trimmed.length === 0) {
      storage.removeItem(HOST_PIN_KEY);
    } else {
      storage.setItem(HOST_PIN_KEY, trimmed);
    }
  } catch {
    // Ignore quota/security errors.
  }
}

/** Remove saved host PIN from localStorage. */
export function clearHostPin(): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(HOST_PIN_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Load saved team reconnect credentials for a room code, or null if absent/invalid. */
export function loadTeamSession(roomCode: string): SavedTeamSession | null {
  const normalizedCode = normalizeRoomCode(roomCode);
  if (!normalizedCode) return null;

  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(teamKey(normalizedCode));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const candidate = parsed as Partial<SavedTeamSession>;
    if (
      !isNonEmptyString(candidate.roomCode) ||
      !isNonEmptyString(candidate.teamId) ||
      !isNonEmptyString(candidate.secret) ||
      !isNonEmptyString(candidate.name)
    ) {
      return null;
    }

    const savedCode = normalizeRoomCode(candidate.roomCode);
    if (savedCode !== normalizedCode) return null;

    return {
      roomCode: savedCode,
      teamId: candidate.teamId.trim(),
      secret: candidate.secret.trim(),
      name: candidate.name.trim(),
    };
  } catch {
    return null;
  }
}

/** Persist team reconnect credentials so phone refresh/sleep resumes the same team. */
export function saveTeamSession(session: SavedTeamSession): void {
  const normalizedCode = normalizeRoomCode(session.roomCode);
  if (!normalizedCode) return;

  const storage = safeStorage();
  if (!storage) return;
  try {
    const normalized: SavedTeamSession = {
      roomCode: normalizedCode,
      teamId: session.teamId.trim(),
      secret: session.secret.trim(),
      name: session.name.trim(),
    };
    storage.setItem(teamKey(normalizedCode), JSON.stringify(normalized));
  } catch {
    // Ignore storage errors.
  }
}

/** Clear saved team credentials for a room code. */
export function clearTeamSession(roomCode: string): void {
  const normalizedCode = normalizeRoomCode(roomCode);
  if (!normalizedCode) return;

  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(teamKey(normalizedCode));
  } catch {
    // Ignore storage errors.
  }
}
