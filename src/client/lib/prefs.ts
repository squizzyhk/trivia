/**
 * Local preference flags for optional live-night feedback.
 * Safe when storage is missing (SSR, private browsing).
 */

const HOST_CUES_KEY = 'squiz:host-cues';
const HAPTICS_KEY = 'squiz:haptics';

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

function readFlag(key: string): boolean {
  const storage = safeStorage();
  if (!storage) return false;
  try {
    return storage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(key, on ? '1' : '0');
  } catch {
    // Ignore quota and privacy errors.
  }
}

/** Host laptop sound cues. Off until the host opts in. */
export function loadHostCuesEnabled(): boolean {
  return readFlag(HOST_CUES_KEY);
}

export function saveHostCuesEnabled(on: boolean): void {
  writeFlag(HOST_CUES_KEY, on);
}

/** Team-phone vibration. Off until that table opts in. */
export function loadHapticsEnabled(): boolean {
  return readFlag(HAPTICS_KEY);
}

export function saveHapticsEnabled(on: boolean): void {
  writeFlag(HAPTICS_KEY, on);
}
