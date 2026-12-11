/**
 * Short vibration patterns for team phones. Callers check the opt-in flag first.
 */

export function pulseHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration blocked or unsupported.
  }
}
