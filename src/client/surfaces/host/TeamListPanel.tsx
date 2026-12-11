/**
 * Live Team List & Score Management panel for the Host Console.
 *
 * Shows for each team:
 * - Live rank and live total score (always up to date)
 * - Connected status dot
 * - Locked-in status & format progress during active questions
 * - Away signal (`left the app ×N` / `Away now`)
 * - Quick -1 / +1 score adjustments + expandable custom delta & note form
 * - Inline rename (2..24 chars)
 * - Remove team trigger (opens destructive confirmation dialog)
 */

import { type FormEvent, useState } from 'react';
import { TEAM_NAME_MAX, TEAM_NAME_MIN } from '../../../shared/protocol';
import type {
  HostTeamInfo,
  HostView,
  Marking,
  TeamQuestionStatus,
  TeamScore,
} from '../../../shared/types';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { PixelAvatar } from '../../components/PixelArt';

export interface TeamListPanelProps {
  view: HostView;
  disabled?: boolean;
  onAdjustScore: (teamId: string, delta: number, note?: string) => Promise<boolean>;
  onRenameTeam: (teamId: string, name: string) => Promise<string | null>;
  onRequestRemoveTeam: (team: HostTeamInfo) => void;
}

interface MergedTeamRow {
  team: HostTeamInfo;
  score: TeamScore;
  status?: TeamQuestionStatus;
  marking?: Marking;
}

export function TeamListPanel({
  view,
  disabled = false,
  onAdjustScore,
  onRenameTeam,
  onRequestRemoveTeam,
}: TeamListPanelProps) {
  const [renamingTeamId, setRenamingTeamId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);

  const [adjustingTeamId, setAdjustingTeamId] = useState<string | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('1');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);

  const teamById = new Map(view.teams.map((t) => [t.id, t]));
  const statusById = new Map(view.teamStatuses.map((s) => [s.teamId, s]));
  const scoreById = new Map(view.leaderboard.map((s) => [s.teamId, s]));

  // Order teams by live leaderboard ranking; append any team not yet in leaderboard.
  const rows: MergedTeamRow[] = [];
  const seen = new Set<string>();
  for (const score of view.leaderboard) {
    const team = teamById.get(score.teamId);
    if (!team) continue;
    seen.add(team.id);
    rows.push({
      team,
      score,
      status: statusById.get(team.id),
      marking: view.markings[team.id],
    });
  }
  for (const team of view.teams) {
    if (seen.has(team.id)) continue;
    rows.push({
      team,
      score: scoreById.get(team.id) ?? {
        teamId: team.id,
        teamName: team.name,
        rank: rows.length + 1,
        total: 0,
        roundTotal: 0,
        adjustmentsTotal: 0,
      },
      status: statusById.get(team.id),
      marking: view.markings[team.id],
    });
  }

  const connectedCount = view.teams.filter((t) => t.connected).length;
  const lockedCount = view.teamStatuses.filter((s) => s.locked).length;
  const inQuestionActivity =
    view.phase === 'question_open' ||
    view.phase === 'question_locked' ||
    view.phase === 'question_revealed';

  const startRename = (team: HostTeamInfo) => {
    setAdjustingTeamId(null);
    setRenamingTeamId(team.id);
    setRenameDraft(team.name);
    setRenameError(null);
  };

  const cancelRename = () => {
    setRenamingTeamId(null);
    setRenameDraft('');
    setRenameError(null);
  };

  const submitRename = async (e: FormEvent, teamId: string) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (trimmed.length < TEAM_NAME_MIN) {
      setRenameError(`At least ${TEAM_NAME_MIN} characters required`);
      return;
    }
    if (trimmed.length > TEAM_NAME_MAX) {
      setRenameError(`At most ${TEAM_NAME_MAX} characters allowed`);
      return;
    }
    setRenameBusy(true);
    setRenameError(null);
    try {
      const err = await onRenameTeam(teamId, trimmed);
      if (err) {
        setRenameError(err);
      } else {
        cancelRename();
      }
    } finally {
      setRenameBusy(false);
    }
  };

  const toggleCustomAdjust = (teamId: string) => {
    setRenamingTeamId(null);
    if (adjustingTeamId === teamId) {
      setAdjustingTeamId(null);
      setAdjustNote('');
      setAdjustDelta('1');
    } else {
      setAdjustingTeamId(teamId);
      setAdjustDelta('1');
      setAdjustNote('');
    }
  };

  const submitCustomAdjust = async (e: FormEvent, teamId: string) => {
    e.preventDefault();
    const delta = Number(adjustDelta);
    if (!Number.isFinite(delta) || delta === 0 || delta < -100 || delta > 100) return;
    setAdjustBusy(true);
    try {
      const ok = await onAdjustScore(teamId, delta, adjustNote.trim() || undefined);
      if (ok) {
        setAdjustingTeamId(null);
        setAdjustDelta('1');
        setAdjustNote('');
      }
    } finally {
      setAdjustBusy(false);
    }
  };

  const subtitle =
    view.teams.length === 0
      ? 'No teams joined yet'
      : inQuestionActivity
        ? `${connectedCount}/${view.teams.length} online · ${lockedCount}/${view.teams.length} locked`
        : `${connectedCount}/${view.teams.length} online`;

  return (
    <Panel title={`Teams & Live Totals (${view.teams.length})`} subtitle={subtitle} padding="sm">
      {rows.length === 0 ? (
        <div className="pixel-well px-4 py-8 text-center text-xs font-medium text-pub-muted">
          Waiting for tables to scan the QR code or join room{' '}
          <strong className="font-pixel text-brand-gold">{view.roomCode}</strong>.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map(({ team, score, status, marking }) => {
            const isRenaming = renamingTeamId === team.id;
            const isAdjusting = adjustingTeamId === team.id;

            return (
              <li
                key={team.id}
                data-team-id={team.id}
                className="pixel-frame-sm bg-pub-elevated p-2.5 flex flex-col gap-2"
              >
                {/* Top row: rank, avatar, connection lamp, team name, live total */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <span className="border border-ink-black bg-ink-black px-1.5 py-0.5 font-pixel text-[10px] font-bold text-brand-gold tabular-nums shrink-0">
                      #{score.rank}
                    </span>
                    <div className="relative shrink-0">
                      <PixelAvatar seed={team.name} dimmed={!team.connected} className="w-6 h-6" />
                      <span
                        className={[
                          'absolute -bottom-0.5 -right-0.5 h-2 w-2 border border-ink-black',
                          team.connected ? 'bg-brand-green' : 'bg-brand-red',
                        ].join(' ')}
                        title={team.connected ? 'Connected' : 'Disconnected'}
                        aria-label={team.connected ? 'Connected' : 'Disconnected'}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-pub-ink leading-snug truncate">
                        {team.name}
                      </div>

                      {/* Stamps: locked-in, progress, away count, pending marks */}
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {!team.connected && (
                          <span className="border border-ink-black bg-brand-red px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase text-pub-ink leading-none">
                            Offline
                          </span>
                        )}

                        {inQuestionActivity && (
                          <span
                            className={[
                              'border border-ink-black px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none',
                              status?.locked
                                ? 'bg-brand-green text-ink-black'
                                : 'bg-ink-black text-pub-muted',
                            ].join(' ')}
                          >
                            {status?.locked ? 'Locked' : 'Open'}
                          </span>
                        )}

                        {inQuestionActivity && status?.progress && (
                          <span className="border border-ink-black bg-[#120d2d] px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-teal tabular-nums leading-none">
                            {status.progress.label ??
                              `${status.progress.count}/${status.progress.max}`}
                          </span>
                        )}

                        {view.phase === 'question_locked' && marking && (
                          <span className="border border-ink-black bg-brand-teal text-ink-black px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none">
                            +{marking.points} pending
                          </span>
                        )}

                        {view.phase === 'question_revealed' && marking && (
                          <span
                            className={[
                              'border border-ink-black px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none',
                              marking.points > 0
                                ? 'bg-brand-green text-ink-black'
                                : 'bg-[#120d2d] text-pub-muted',
                            ].join(' ')}
                          >
                            +{marking.points} this Q
                          </span>
                        )}

                        {team.isAway && (
                          <span
                            className="border border-ink-black bg-brand-red px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase text-pub-ink leading-none"
                            title="Team tab is currently hidden"
                          >
                            Away now
                          </span>
                        )}

                        {team.awayCount > 0 && (
                          <span
                            className="border border-ink-black bg-brand-amber px-1.5 py-0.5 text-[10px] font-bold text-ink-black tabular-nums leading-none"
                            title="Times this team hid or left the app during an open question"
                          >
                            left the app ×{team.awayCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Live total */}
                  <div className="text-right shrink-0">
                    <div
                      data-testid={`team-total-${team.id}`}
                      className="font-display text-2xl leading-none text-brand-gold-bright pixel-shadow tabular-nums"
                    >
                      {score.total}
                    </div>
                    {score.adjustmentsTotal !== 0 && (
                      <div className="mt-0.5 font-mono text-[10px] font-bold text-brand-teal tabular-nums">
                        adj {score.adjustmentsTotal > 0 ? `+${score.adjustmentsTotal}` : score.adjustmentsTotal}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick controls: -1, +1, custom adjust, rename, remove */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t-2 border-ink-black pt-2">
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={disabled}
                      aria-label={`Subtract 1 point from ${team.name}`}
                      onClick={() => void onAdjustScore(team.id, -1)}
                      className="!min-h-7 !px-2 !py-0.5 !text-xs font-mono"
                    >
                      −1
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={disabled}
                      aria-label={`Add 1 point to ${team.name}`}
                      onClick={() => void onAdjustScore(team.id, 1)}
                      className="!min-h-7 !px-2 !py-0.5 !text-xs font-mono"
                    >
                      +1
                    </Button>
                    <Button
                      size="sm"
                      variant={isAdjusting ? 'primary' : 'ghost'}
                      disabled={disabled}
                      onClick={() => toggleCustomAdjust(team.id)}
                      className="!min-h-7 !px-2 !py-0.5 !text-xs"
                    >
                      Adjust
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant={isRenaming ? 'primary' : 'ghost'}
                      disabled={disabled}
                      onClick={() => (isRenaming ? cancelRename() : startRename(team))}
                      className="!min-h-7 !px-2 !py-0.5 !text-xs"
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => onRequestRemoveTeam(team)}
                      className="!min-h-7 !px-2 !py-0.5 !text-xs text-brand-red hover:!text-brand-red hover:!bg-brand-red/15"
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                {/* Inline custom score adjustment form */}
                {isAdjusting && (
                  <form
                    onSubmit={(e) => void submitCustomAdjust(e, team.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setAdjustingTeamId(null);
                      }
                    }}
                    className="flex flex-col gap-2 pixel-well p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5">
                        <span className="font-pixel text-[9px] uppercase text-pub-muted">Delta:</span>
                        <input
                          type="number"
                          min={-100}
                          max={100}
                          step={1}
                          autoFocus
                          value={adjustDelta}
                          onChange={(e) => setAdjustDelta(e.target.value)}
                          className="w-20 border-2 border-ink-black bg-pub-surface px-2 py-1 text-xs font-mono font-bold text-pub-ink focus:border-brand-gold focus:outline-none"
                        />
                      </label>
                      <input
                        type="text"
                        value={adjustNote}
                        onChange={(e) => setAdjustNote(e.target.value)}
                        placeholder="Note (optional)"
                        maxLength={120}
                        className="min-w-0 flex-1 border-2 border-ink-black bg-pub-surface px-2 py-1 text-xs text-pub-ink placeholder:text-pub-muted/60 focus:border-brand-gold focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setAdjustingTeamId(null)}
                        className="!min-h-7 !px-2 !py-0.5 !text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={
                          adjustBusy ||
                          !Number.isFinite(Number(adjustDelta)) ||
                          Number(adjustDelta) === 0 ||
                          Number(adjustDelta) < -100 ||
                          Number(adjustDelta) > 100
                        }
                        className="!min-h-7 !px-2.5 !py-0.5 !text-xs"
                      >
                        Apply
                      </Button>
                    </div>
                  </form>
                )}

                {/* Inline rename form */}
                {isRenaming && (
                  <form
                    onSubmit={(e) => void submitRename(e, team.id)}
                    className="flex flex-col gap-2 pixel-well p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        minLength={TEAM_NAME_MIN}
                        maxLength={TEAM_NAME_MAX}
                        autoFocus
                        aria-label={`New name for ${team.name}`}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelRename();
                          }
                        }}
                        className="min-w-0 flex-1 border-2 border-ink-black bg-pub-surface px-2 py-1 text-xs font-semibold text-pub-ink focus:border-brand-gold focus:outline-none"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={renameBusy}
                        className="!min-h-7 !px-2.5 !py-0.5 !text-xs"
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={cancelRename}
                        className="!min-h-7 !px-2 !py-0.5 !text-xs"
                      >
                        Cancel
                      </Button>
                    </div>
                    {renameError && <p className="text-[11px] text-brand-red">{renameError}</p>}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Recent manual adjustments audit log */}
      {view.adjustments.length > 0 && (
        <div className="mt-3 border-t-2 border-ink-black pt-3">
          <div className="font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-muted mb-1.5">
            Manual adjustments ({view.adjustments.length})
          </div>
          <ul className="flex flex-col gap-1 max-h-32 overflow-y-auto text-xs">
            {[...view.adjustments].reverse().map((adj) => {
              const name = teamById.get(adj.teamId)?.name ?? 'Removed team';
              return (
                <li
                  key={adj.id}
                  className="flex items-baseline justify-between gap-2 border border-ink-black bg-[#120d2d] px-2 py-1"
                >
                  <span className="truncate text-pub-muted">
                    <strong className="text-pub-ink">{name}</strong>
                    {adj.note ? ` · ${adj.note}` : ''}
                  </span>
                  <span
                    className={[
                      'shrink-0 font-mono font-semibold tabular-nums',
                      adj.delta >= 0 ? 'text-brand-green' : 'text-brand-red',
                    ].join(' ')}
                  >
                    {adj.delta > 0 ? `+${adj.delta}` : adj.delta}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Panel>
  );
}
