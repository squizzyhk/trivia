/**
 * Quiet Web Audio tones for the host laptop. Never auto-starts.
 * The venue TV does not play these, so a one-laptop demo does not double them.
 */

export type VenueCue = 'unlock' | 'lock' | 'reveal' | 'final';

const TONES: Record<VenueCue, number[]> = {
  unlock: [660],
  lock: [523.25],
  reveal: [392, 523.25],
  final: [523.25, 659.25, 783.99],
};

let audioContext: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** Play one short cue. Swallows autoplay and missing-API failures. */
export function playVenueCue(kind: VenueCue): void {
  try {
    const ctx = context();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const tones = TONES[kind];
    tones.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + index * 0.07;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  } catch {
    // Autoplay policy or a host machine without Web Audio.
  }
}
