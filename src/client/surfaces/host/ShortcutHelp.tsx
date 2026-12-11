/**
 * Host shortcut cheat-sheet. Opened with `?`. Does not advance the night.
 */

import { useEffect, useId } from 'react';
import { BRAND } from '../../../shared/brand';
import { Button } from '../../components/Button';

const ROWS: { keys: string; action: string }[] = [
  { keys: 'Space or →', action: 'Primary button — start, next clue, lock, reveal, scores' },
  { keys: 'P', action: 'Pause or resume the question clock' },
  { keys: '+ or =', action: 'Add 10 seconds to the open clock' },
  { keys: '?', action: 'Open or close this list' },
  { keys: 'Esc', action: 'Close this list, or cancel Remove / Reset' },
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg pixel-frame-gold bg-pub-surface p-6 pixel-pop">
        <span className="inline-block pixel-tag bg-brand-teal text-ink-black px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tracking-widest -rotate-1">
          {BRAND.name} host
        </span>
        <h2 id={titleId} className="mt-2 font-display text-3xl text-pub-ink pixel-shadow">
          Keyboard shortcuts
        </h2>
        <p className="mt-2 text-sm text-pub-muted leading-relaxed">
          Keys do nothing while you are typing a team name or score, or while Remove / Reset is open.
          Cues play on this laptop only, and only after you turn them on.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {ROWS.map((row) => (
            <li
              key={row.keys}
              className="flex items-center justify-between gap-4 pixel-well px-3 py-2"
            >
              <kbd className="shrink-0 pixel-tag bg-stage-cream text-ink-black px-2 py-0.5 font-pixel text-[10px] font-bold">
                {row.keys}
              </kbd>
              <span className="text-sm font-medium text-pub-ink text-right">{row.action}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end">
          <Button variant="secondary" onClick={onClose} autoFocus>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
