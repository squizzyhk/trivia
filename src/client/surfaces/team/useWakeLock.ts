/**
 * Best-effort Screen Wake Lock hook for team phones (`/play`).
 *
 * Keeps the table's screen awake where the browser permits it (HTTPS / localhost).
 * Automatically re-acquires when the tab returns to visibility and fails silently
 * on plain HTTP LAN or unsupported browsers.
 */

import { useEffect } from 'react';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export interface WakeLockController {
  acquire: () => Promise<boolean>;
  release: () => Promise<void>;
}

/**
 * Imperative wake-lock wrapper that handles acquisition, idempotent release,
 * and silent fallback when the Wake Lock API is unavailable or rejected.
 */
export function createWakeLockController(
  nav: NavigatorWithWakeLock | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as NavigatorWithWakeLock)
    : undefined,
): WakeLockController {
  let sentinel: WakeLockSentinelLike | null = null;
  let active = true;

  return {
    async acquire(): Promise<boolean> {
      if (!active || !nav?.wakeLock?.request) return false;
      if (sentinel && !sentinel.released) return true;
      try {
        const next = await nav.wakeLock.request('screen');
        if (!active) {
          await next.release().catch(() => undefined);
          return false;
        }
        sentinel = next;
        return true;
      } catch {
        // Expected on plain HTTP LAN, low battery mode, or backgrounded tab.
        return false;
      }
    },

    async release(): Promise<void> {
      active = false;
      const current = sentinel;
      sentinel = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors.
        }
      }
    },
  };
}

export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;

    const controller = createWakeLockController();

    const tryAcquire = () => {
      if (document.visibilityState === 'visible') {
        void controller.acquire();
      }
    };

    tryAcquire();
    document.addEventListener('visibilitychange', tryAcquire);

    return () => {
      document.removeEventListener('visibilitychange', tryAcquire);
      void controller.release();
    };
  }, [enabled]);
}
