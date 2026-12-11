/**
 * Authenticated Host Console workspace layout.
 * Wires the primary ADVANCE button, Space/RightArrow keyboard shortcuts,
 * clock controls, run sheet, current stage/question panel, live team list,
 * and destructive action confirmation dialogs.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { stepKey, type ActionAck, type ServerInfo } from '../../../shared/protocol';
import type { HostAction, HostTeamInfo, HostView, Phase } from '../../../shared/types';
import { Button } from '../../components/Button';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { Logo } from '../../components/Logo';
import { downloadNightExport } from '../../lib/night-export';
import { loadHostCuesEnabled, saveHostCuesEnabled } from '../../lib/prefs';
import type { ConnectionStatus } from '../../lib/useRoom';
import { playVenueCue } from '../../lib/venue-cues';
import { RemoveTeamConfirmDialog, ResetNightConfirmDialog } from './ConfirmDialog';
import { ControlDeck } from './ControlDeck';
import { JoinInfoPanel } from './JoinInfoPanel';
import { RunSheet } from './RunSheet';
import { ShortcutHelp } from './ShortcutHelp';
import {
  formatPhaseLabel,
  isClockShortcut,
  isEditableElement,
  isHelpShortcut,
  shouldTriggerAdvanceShortcut,
} from './shortcuts';
import { StagePanel } from './StagePanel';
import { TeamListPanel } from './TeamListPanel';

export interface HostConsoleProps {
  view: HostView;
  status: ConnectionStatus;
  serverOffsetMs: number;
  serverInfo: ServerInfo | null;
  onAction: (action: HostAction) => Promise<ActionAck>;
  onSignOut: () => void;
}

export function HostConsole({
  view,
  status,
  serverOffsetMs,
  serverInfo,
  onAction,
  onSignOut,
}: HostConsoleProps) {
  const [pendingAdvance, setPendingAdvance] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<HostTeamInfo | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cuesOn, setCuesOn] = useState(() => loadHostCuesEnabled());
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const prevPhaseRef = useRef<Phase | null>(null);

  const isLive = status === 'live';
  const confirmOpen = removeTarget !== null || resetConfirmOpen;
  const modalOpen = confirmOpen || helpOpen;

  const dispatchAction = useCallback(
    async (action: HostAction): Promise<ActionAck> => {
      const ack = await onAction(action);
      if (!ack.ok) {
        setActionFeedback(ack.error);
      } else {
        setActionFeedback(null);
      }
      return ack;
    },
    [onAction],
  );

  const expectedStep = stepKey(view);
  const handleAdvance = useCallback(() => {
    if (!isLive || pendingAdvance || view.phase === 'final') return;
    setPendingAdvance(true);
    void dispatchAction({ type: 'ADVANCE', expectedStep }).finally(() => {
      setPendingAdvance(false);
    });
  }, [isLive, pendingAdvance, view.phase, expectedStep, dispatchAction]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = view.phase;
    if (!cuesOn || !prev || prev === view.phase) return;
    if (view.phase === 'question_locked') playVenueCue('lock');
    else if (view.phase === 'question_revealed') playVenueCue('reveal');
    else if (view.phase === 'final') playVenueCue('final');
  }, [view.phase, cuesOn]);

  // Space / RightArrow advance. ? opens help. P and + control the clock.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
      const typing = isEditableElement(event.target) || isEditableElement(activeEl);

      if (event.key === 'Escape' && helpOpen) {
        event.preventDefault();
        setHelpOpen(false);
        return;
      }

      if (!typing && !confirmOpen && isHelpShortcut(event)) {
        event.preventDefault();
        setHelpOpen((open) => !open);
        return;
      }

      if (
        shouldTriggerAdvanceShortcut(event, {
          phase: view.phase,
          enabled: isLive && !pendingAdvance,
          modalOpen,
          activeElement: activeEl,
        })
      ) {
        event.preventDefault();
        handleAdvance();
        return;
      }

      if (!isLive || modalOpen || typing || view.phase !== 'question_open' || !view.clock) return;

      if (isClockShortcut(event, 'pause')) {
        event.preventDefault();
        void dispatchAction(
          view.clock.pausedRemainingMs !== undefined
            ? { type: 'RESUME_CLOCK' }
            : { type: 'PAUSE_CLOCK' },
        );
        return;
      }

      if (isClockShortcut(event, 'add_time')) {
        event.preventDefault();
        void dispatchAction({ type: 'ADD_TIME', seconds: 10 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view.phase,
    view.clock,
    isLive,
    pendingAdvance,
    modalOpen,
    confirmOpen,
    helpOpen,
    handleAdvance,
    dispatchAction,
  ]);

  const handleOverride = useCallback(
    (teamId: string, points: number) => {
      if (!view.question) return;
      if (view.phase !== 'question_locked' && view.phase !== 'question_revealed') {
        setActionFeedback('Lock answers before overriding markings.');
        return;
      }
      void dispatchAction({
        type: 'OVERRIDE_MARKING',
        questionId: view.question.id,
        teamId,
        points,
      });
    },
    [view.question, view.phase, dispatchAction],
  );

  const handleAdjustScore = useCallback(
    async (teamId: string, delta: number, note?: string): Promise<boolean> => {
      const ack = await dispatchAction({
        type: 'ADJUST_SCORE',
        teamId,
        delta,
        ...(note ? { note } : {}),
      });
      return ack.ok;
    },
    [dispatchAction],
  );

  const handleRenameTeam = useCallback(
    async (teamId: string, name: string): Promise<string | null> => {
      const ack = await dispatchAction({
        type: 'RENAME_TEAM',
        teamId,
        name,
      });
      return ack.ok ? null : ack.error;
    },
    [dispatchAction],
  );

  const handleConfirmRemoveTeam = async () => {
    if (!removeTarget || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const ack = await dispatchAction({
        type: 'REMOVE_TEAM',
        teamId: removeTarget.id,
      });
      if (ack.ok) {
        setRemoveTarget(null);
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleConfirmResetNight = async (keepTeams: boolean) => {
    if (confirmBusy) return;
    setConfirmBusy(true);
    try {
      const ack = await dispatchAction({
        type: 'RESET_NIGHT',
        keepTeams,
      });
      if (ack.ok) {
        setResetConfirmOpen(false);
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] stage-grid-bg text-pub-ink">
      <div aria-hidden="true" className="pixel-checker-party !h-[6px] w-full" />
      <div className="mx-auto max-w-[1600px] px-4 py-4 lg:px-6 flex flex-col gap-4">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pixel-frame-sm bg-[#1b1245] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <a href="/" className="shrink-0" title="Home">
              <Logo size="sm" />
            </a>
            <span className="pixel-tag bg-brand-pink px-2.5 py-1 font-pixel text-[10px] font-bold uppercase tracking-wider text-pub-ink leading-none -rotate-1">
              Host Console
            </span>
            <span className="hidden md:inline text-xs font-semibold text-pub-muted truncate">
              {view.nightTitle} · {view.venue}
            </span>
            <span className="pixel-tag bg-brand-teal px-2.5 py-1 font-pixel text-[10px] font-bold uppercase text-ink-black leading-none">
              {formatPhaseLabel(view.phase)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <ConnectionBadge status={status} />
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={helpOpen}
              onClick={() => setHelpOpen(true)}
            >
              Shortcuts
            </Button>
            <Button
              size="sm"
              variant={cuesOn ? 'secondary' : 'ghost'}
              aria-pressed={cuesOn}
              title="Quiet tones on this laptop when answers lock, reveal, and the night finishes. Off until you turn them on. The TV stays silent."
              onClick={() => {
                const next = !cuesOn;
                setCuesOn(next);
                saveHostCuesEnabled(next);
                if (next) playVenueCue('unlock');
              }}
            >
              {cuesOn ? 'Cues on' : 'Cues'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!isLive}
              onClick={() => downloadNightExport(view)}
            >
              Export results
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!isLive}
              onClick={() => {
                setHelpOpen(false);
                setResetConfirmOpen(true);
              }}
            >
              Reset night
            </Button>
            <Button size="sm" variant="ghost" onClick={onSignOut}>
              Lock
            </Button>
          </div>
        </header>

        {/* Connection warning banner */}
        {status === 'reconnecting' && (
          <div
            role="status"
            className="pixel-frame-sm bg-[#352208] px-4 py-2.5 text-sm font-semibold text-brand-gold-bright"
          >
            Reconnecting to the room server… The night is unchanged. Controls resume when the link is back.
          </div>
        )}

        {/* Action error feedback banner */}
        {actionFeedback && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 pixel-frame-sm bg-[#3c1121] px-4 py-2.5 text-sm font-semibold text-[#ff9bb0]"
          >
            <span>{actionFeedback}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="shrink-0 font-pixel text-[10px] uppercase underline cursor-pointer text-brand-gold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Primary ADVANCE button + Clock Controls */}
        <ControlDeck
          view={view}
          serverOffsetMs={serverOffsetMs}
          isLive={isLive}
          pendingAdvance={pendingAdvance}
          onAdvance={handleAdvance}
          onPauseClock={() => void dispatchAction({ type: 'PAUSE_CLOCK' })}
          onResumeClock={() => void dispatchAction({ type: 'RESUME_CLOCK' })}
          onAddTime={(seconds) => void dispatchAction({ type: 'ADD_TIME', seconds })}
          onRequestReset={() => setResetConfirmOpen(true)}
        />

        {/* Three-column desktop workspace (1024px+): Run Sheet | Stage / Question | Teams */}
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_320px] xl:grid-cols-[280px_minmax(0,1fr)_360px] gap-4 items-start">
          {/* Left column: Run Sheet & Join Info */}
          <aside className="flex flex-col gap-4 order-2 lg:order-1">
            <RunSheet rounds={view.runSheet} phase={view.phase} />
            <JoinInfoPanel
              roomCode={view.roomCode}
              serverInfo={serverInfo}
              disabled={!isLive}
              onRequestReset={() => setResetConfirmOpen(true)}
            />
          </aside>

          {/* Center column: Current Stage / Question Panel */}
          <div className="min-w-0 order-1 lg:order-2">
            <StagePanel
              view={view}
              serverInfo={serverInfo}
              onOverride={handleOverride}
              onRequestReset={() => setResetConfirmOpen(true)}
            />
          </div>

          {/* Right column: Teams & Live Totals */}
          <aside className="order-3">
            <TeamListPanel
              view={view}
              disabled={!isLive}
              onAdjustScore={handleAdjustScore}
              onRenameTeam={handleRenameTeam}
              onRequestRemoveTeam={(team) => setRemoveTarget(team)}
            />
          </aside>
        </div>
      </div>

      {/* Destructive confirmation dialogs */}
      {removeTarget && (
        <RemoveTeamConfirmDialog
          teamName={removeTarget.name}
          busy={confirmBusy}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => void handleConfirmRemoveTeam()}
        />
      )}

      {resetConfirmOpen && (
        <ResetNightConfirmDialog
          teamCount={view.teams.length}
          busy={confirmBusy}
          onCancel={() => setResetConfirmOpen(false)}
          onConfirm={(keepTeams) => void handleConfirmResetNight(keepTeams)}
        />
      )}

      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
    </main>
  );
}
