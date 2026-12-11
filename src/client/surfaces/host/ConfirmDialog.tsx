/**
 * Accessible confirmation dialogs for destructive host actions (remove team, reset night).
 */

import { useEffect, useId, useState } from 'react';
import { Button } from '../../components/Button';

export interface RemoveTeamConfirmProps {
  teamName: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function RemoveTeamConfirmDialog({
  teamName,
  busy = false,
  onCancel,
  onConfirm,
}: RemoveTeamConfirmProps) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="w-full max-w-md pixel-frame-lg bg-pub-surface overflow-hidden pixel-pop">
        <div className="bg-brand-red border-b-[3px] border-ink-black px-5 py-2 font-pixel text-[10px] font-bold uppercase tracking-widest text-pub-ink pixel-shadow">
          Danger Zone
        </div>
        <div className="p-6">
          <h2 id={titleId} className="font-display text-2xl text-pub-ink pixel-shadow">
            Remove &ldquo;{teamName}&rdquo;?
          </h2>
          <p className="mt-2 text-sm text-pub-muted leading-relaxed">
            This removes the team from the room and permanently deletes their submitted answers,
            markings, and manual score adjustments. This cannot be undone.
          </p>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={onCancel} disabled={busy} autoFocus>
              Cancel
            </Button>
            <Button variant="danger" onClick={onConfirm} disabled={busy}>
              {busy ? 'Removing…' : 'Remove team'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface ResetNightConfirmProps {
  teamCount: number;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (keepTeams: boolean) => void;
}

export function ResetNightConfirmDialog({
  teamCount,
  busy = false,
  onCancel,
  onConfirm,
}: ResetNightConfirmProps) {
  const titleId = useId();
  const [keepTeams, setKeepTeams] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="w-full max-w-md pixel-frame-lg bg-pub-surface overflow-hidden pixel-pop">
        <div className="bg-brand-red border-b-[3px] border-ink-black px-5 py-2 font-pixel text-[10px] font-bold uppercase tracking-widest text-pub-ink pixel-shadow">
          Danger Zone
        </div>
        <div className="p-6">
          <h2 id={titleId} className="font-display text-2xl text-pub-ink pixel-shadow">
            Reset the night?
          </h2>
          <p className="mt-2 text-sm text-pub-muted leading-relaxed">
            Resets the room back to the lobby and clears all answers, markings, and manual score
            adjustments.
          </p>

          <label className="mt-4 flex items-start gap-3 pixel-well p-3 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepTeams}
              onChange={(e) => setKeepTeams(e.target.checked)}
              disabled={busy}
              className="mt-0.5 h-4 w-4 accent-brand-gold"
            />
            <div>
              <div className="font-bold text-pub-ink">Keep joined teams</div>
              <div className="text-xs text-pub-muted mt-0.5">
                {keepTeams
                  ? `${teamCount} ${teamCount === 1 ? 'team stays' : 'teams stay'} connected in the lobby with scores reset to 0.`
                  : 'Removes all teams so tables must rejoin from scratch.'}
              </div>
            </div>
          </label>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={onCancel} disabled={busy} autoFocus>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => onConfirm(keepTeams)} disabled={busy}>
              {busy ? 'Resetting…' : 'Reset night'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
