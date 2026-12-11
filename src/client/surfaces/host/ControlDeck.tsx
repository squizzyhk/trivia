/**
 * Top broadcast control deck for the Host Console:
 * - One oversized arcade primary button displaying `view.nextActionLabel` (Space / RightArrow)
 * - Live stage countdown + Pause/Resume, +10s, and End stage now switch controls
 */

import type { HostView } from '../../../shared/types';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { KnowledgeCallouts } from '../../components/KnowledgeCallouts';
import { describeNextStep } from './shortcuts';

export interface ControlDeckProps {
  view: HostView;
  serverOffsetMs: number;
  isLive: boolean;
  pendingAdvance: boolean;
  onAdvance: () => void;
  onPauseClock: () => void;
  onResumeClock: () => void;
  onAddTime: (seconds: number) => void;
  onRequestReset: () => void;
}

export function ControlDeck({
  view,
  serverOffsetMs,
  isLive,
  pendingAdvance,
  onAdvance,
  onPauseClock,
  onResumeClock,
  onAddTime,
  onRequestReset,
}: ControlDeckProps) {
  const isFinal = view.phase === 'final';
  const clockActive = view.phase === 'question_open' && view.clock !== null;
  const isPaused = clockActive && view.clock?.pausedRemainingMs !== undefined;

  const stageLabel =
    clockActive && view.clock && view.clock.stageCount > 1
      ? `${view.question?.kind === 'clues' ? 'Clue' : 'Stage'} ${view.clock.stageIndex + 1}/${view.clock.stageCount}`
      : 'Clock';

  const handlePrimaryClick = () => {
    if (isFinal) {
      onRequestReset();
    } else {
      onAdvance();
    }
  };

  const lockedCount = view.teamStatuses.filter((t) => t.locked).length;
  const showLockSummary =
    view.phase === 'question_open' || view.phase === 'question_locked';

  return (
    <section
      aria-label="Night and clock controls"
      className="pixel-frame-gold bg-[#261a5e] p-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
        {/* Primary ADVANCE plunger button */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <Button
            variant={isFinal ? 'danger' : 'primary'}
            size="xl"
            fullWidth
            disabled={!isLive || pendingAdvance}
            onClick={handlePrimaryClick}
            data-testid="primary-advance-button"
            className="justify-between text-left"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="font-display text-2xl sm:text-3xl tracking-tight truncate">
                {pendingAdvance ? 'Advancing…' : view.nextActionLabel}
              </span>
              {showLockSummary && view.teams.length > 0 && (
                <span className="shrink-0 border-2 border-ink-black bg-ink-black text-brand-teal px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tabular-nums">
                  {lockedCount}/{view.teams.length} locked
                </span>
              )}
            </span>

            {!isFinal && (
              <span className="hidden sm:inline-flex shrink-0 items-center gap-1 border-2 border-ink-black bg-stage-cream text-ink-black px-2 py-1 font-pixel text-[10px] font-bold shadow-[2px_2px_0_0_#090617]">
                <kbd>Space</kbd>
                <span aria-hidden="true">/</span>
                <kbd>→</kbd>
              </span>
            )}
          </Button>
          <p className="text-xs font-semibold text-pub-muted px-1">{describeNextStep(view)}</p>
        </div>

        {/* Clock controls */}
        <div className="flex flex-wrap items-center gap-2.5 lg:border-l-[3px] lg:border-ink-black lg:pl-4 shrink-0">
          <Countdown
            clock={view.clock}
            serverOffsetMs={serverOffsetMs}
            size="md"
            label={stageLabel}
          />

          <div className="flex items-center gap-1.5">
            {isPaused ? (
              <Button
                size="sm"
                variant="success"
                disabled={!isLive || !clockActive}
                onClick={onResumeClock}
              >
                Resume
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={!isLive || !clockActive}
                onClick={onPauseClock}
              >
                Pause
              </Button>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={!isLive || !clockActive}
              onClick={() => onAddTime(10)}
            >
              +10s
            </Button>

            <Button
              size="sm"
              variant="secondary"
              disabled={!isLive || !clockActive || pendingAdvance}
              onClick={onAdvance}
              title={
                view.clock && view.clock.stageIndex + 1 < view.clock.stageCount
                  ? 'Advance to the next clue stage immediately'
                  : 'Lock answers immediately'
              }
            >
              End stage now
            </Button>
          </div>
        </div>
      </div>

      <div
        data-testid="host-next-up"
        className="mt-3 pixel-well border-l-[4px] border-l-brand-pink px-3.5 py-2.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-ink-black bg-brand-pink px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase tracking-wider text-pub-ink leading-none">
            Host only
          </span>
          <span className="text-xs font-bold text-brand-gold">{view.upcoming.title}</span>
          {view.upcoming.formatName && (
            <span className="font-pixel text-[9px] uppercase tracking-wider text-brand-teal">
              · {view.upcoming.formatName}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm font-medium leading-snug text-pub-ink">{view.upcoming.cue}</p>
      </div>

      {view.callouts.length > 0 && (
        <div className="mt-2.5">
          <KnowledgeCallouts
            callouts={view.callouts}
            variant="compact"
            heldForReveal={view.phase === 'question_locked'}
          />
        </div>
      )}
    </section>
  );
}
