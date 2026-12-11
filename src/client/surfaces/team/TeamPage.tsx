/**
 * Team controller surface (`/play`) — phone-first (360x640+).
 *
 * Responsibilities:
 * - Join with room code (pre-filled from `?room=` QR link) and unique team name.
 * - Persist team credentials (`teamId`, `secret`) via `storage.ts` and resume seamlessly
 *   across page refresh, phone sleep, or Wi-Fi drops.
 * - Persistent compact header with team name, own score, and connection dot.
 * - Render waiting screens for non-question phases and format `Team` components
 *   from the client format registry for open/locked/revealed questions.
 * - Emit Page Visibility away signal ONLY during an open question.
 * - Hold a best-effort Screen Wake Lock while joined.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import type { TeamAnswerAck } from '../../../shared/protocol';
import { Button } from '../../components/Button';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { Logo } from '../../components/Logo';
import { Panel } from '../../components/Panel';
import { pulseHaptic } from '../../lib/haptics';
import { loadHapticsEnabled, saveHapticsEnabled } from '../../lib/prefs';
import { fetchServerInfo } from '../../lib/socket';
import {
  clearTeamSession,
  loadTeamSession,
  saveTeamSession,
  type SavedTeamSession,
} from '../../lib/storage';
import { useRoom, type UseRoomCredentials } from '../../lib/useRoom';
import { JoinForm } from './JoinForm';
import { TeamHeader } from './TeamHeader';
import {
  FinalView,
  isTeamAnswerLocked,
  LobbyView,
  QuestionReadyView,
  QuestionStageView,
  RoundIntroView,
  RoundScoresView,
} from './TeamViews';
import { useAwaySignal } from './useAwaySignal';
import { useWakeLock } from './useWakeLock';

interface RoomQueryInfo {
  code: string;
  explicit: boolean;
}

function roomCodeFromQuery(): RoomQueryInfo {
  if (typeof window === 'undefined') {
    return { code: BRAND.defaultRoomCode, explicit: false };
  }
  const param = new URLSearchParams(window.location.search).get('room');
  if (param && param.trim().length > 0) {
    return { code: param.trim().toUpperCase(), explicit: true };
  }
  return { code: BRAND.defaultRoomCode, explicit: false };
}

function syncRoomQueryParam(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const current = url.searchParams.get('room')?.trim().toUpperCase();
    const normalized = code.trim().toUpperCase();
    if (normalized && current !== normalized && (current || normalized !== BRAND.defaultRoomCode)) {
      url.searchParams.set('room', normalized);
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // Ignore history restrictions in sandboxed environments.
  }
}

interface FeedbackRecord {
  questionId: string;
  feedback: unknown;
}

export function TeamPage() {
  const [queryInfo] = useState<RoomQueryInfo>(() => roomCodeFromQuery());
  const [defaultRoomCode, setDefaultRoomCode] = useState<string>(queryInfo.code);
  const [savedSession, setSavedSession] = useState<SavedTeamSession | null>(() =>
    loadTeamSession(queryInfo.code),
  );
  const [initialCreds, setInitialCreds] = useState<UseRoomCredentials | null>(() => {
    const existing = loadTeamSession(queryInfo.code);
    if (!existing) return null;
    return {
      code: existing.roomCode,
      teamId: existing.teamId,
      secret: existing.secret,
    };
  });
  const [prefillName, setPrefillName] = useState<string>('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState<boolean>(false);
  const [feedbackState, setFeedbackState] = useState<FeedbackRecord | null>(null);
  const [hapticsOn, setHapticsOn] = useState(() => loadHapticsEnabled());
  const hapticsRef = useRef(hapticsOn);
  hapticsRef.current = hapticsOn;
  const seenPhaseRef = useRef<string | null>(null);

  const {
    view,
    status,
    error,
    serverOffsetMs,
    teamSession,
    connect,
    disconnect,
    sendAnswer,
    sendFocus,
  } = useRoom('team', initialCreds);

  const activeQuestionId = view?.question?.id ?? null;
  const activePhase = view?.phase ?? null;
  const prevQuestionIdRef = useRef<string | null>(activeQuestionId);

  // Clear format feedback when moving to a new question.
  useEffect(() => {
    if (prevQuestionIdRef.current !== activeQuestionId) {
      prevQuestionIdRef.current = activeQuestionId;
      setFeedbackState(null);
    }
  }, [activeQuestionId]);

  // If no `?room=` was in the URL and no saved session exists, pick up the live server room code.
  useEffect(() => {
    if (queryInfo.explicit || initialCreds !== null) return;
    let active = true;
    void fetchServerInfo().then((info) => {
      if (!active || !info.roomCode) return;
      const code = info.roomCode.trim().toUpperCase();
      setDefaultRoomCode(code);
      const found = loadTeamSession(code);
      if (found) {
        setSavedSession(found);
        setInitialCreds({
          code: found.roomCode,
          teamId: found.teamId,
          secret: found.secret,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [queryInfo.explicit, initialCreds]);

  // Keep persisted team session synced with server-confirmed team name and room code.
  useEffect(() => {
    if (!view || !teamSession) return;
    saveTeamSession({
      roomCode: view.roomCode,
      teamId: teamSession.teamId,
      secret: teamSession.secret,
      name: view.team.name,
    });
  }, [view, teamSession]);

  // If auto-resume from localStorage is rejected by the server (e.g. night reset or team removed),
  // clear the stale session and return cleanly to JoinForm with the previous name pre-filled.
  useEffect(() => {
    if ((initialCreds || savedSession) && view === null && status === 'error' &&
        /removed|invalid team session|unknown room code/i.test(error ?? '')) {
      const staleCode = initialCreds?.code ?? savedSession!.roomCode;
      const staleName = savedSession?.name ?? '';
      clearTeamSession(staleCode);
      setSavedSession(null);
      setInitialCreds(null);
      if (staleName) setPrefillName(staleName);
      setJoinError(error ?? 'Your previous session expired. Re-enter your team name to join.');
    }
  }, [initialCreds, view, status, error, savedSession]);

  // Away signal: fires ONLY when tab is hidden during an open question.
  useAwaySignal({
    status,
    phase: activePhase,
    questionId: activeQuestionId,
    sendFocus,
  });

  // Best-effort screen wake lock while seated at a table.
  useWakeLock(view !== null);

  const handleJoin = useCallback(
    async ({ code, name }: { code: string; name: string }) => {
      const normalizedCode = code.trim().toUpperCase();
      const trimmedName = name.trim();
      setJoining(true);
      setJoinError(null);

      try {
        const res = await connect({ code: normalizedCode, name: trimmedName });
        if (!res.ok) {
          setJoinError(res.error);
          return;
        }
        if (res.teamId && res.secret) {
          const nextSession: SavedTeamSession = {
            roomCode: normalizedCode,
            teamId: res.teamId,
            secret: res.secret,
            name: trimmedName,
          };
          saveTeamSession(nextSession);
          setSavedSession(nextSession);
          setDefaultRoomCode(normalizedCode);
          syncRoomQueryParam(normalizedCode);
        }
      } finally {
        setJoining(false);
      }
    },
    [connect],
  );

  const handleLeave = useCallback(() => {
    const codeToClear = view?.roomCode ?? savedSession?.roomCode ?? defaultRoomCode;
    clearTeamSession(codeToClear);
    setSavedSession(null);
    setInitialCreds(null);
    setJoinError(null);
    setFeedbackState(null);
    disconnect();
  }, [view?.roomCode, savedSession?.roomCode, defaultRoomCode, disconnect]);

  const handleRenameInLobby = useCallback(
    async (nextName: string): Promise<{ ok: boolean; error?: string }> => {
      if (!view || !teamSession) {
        return { ok: false, error: 'Not connected to the room.' };
      }
      const res = await connect({
        code: view.roomCode,
        teamId: teamSession.teamId,
        secret: teamSession.secret,
        name: nextName,
      });

      if (res.ok) {
        saveTeamSession({
          roomCode: view.roomCode,
          teamId: teamSession.teamId,
          secret: teamSession.secret,
          name: nextName,
        });
        return { ok: true };
      }

      // If the new name was rejected (e.g. already taken), restore the existing lobby socket
      // so the team stays connected without losing their seat.
      if (!res.error.toLowerCase().includes('invalid team session')) {
        void connect({
          code: view.roomCode,
          teamId: teamSession.teamId,
          secret: teamSession.secret,
        });
      }
      return { ok: false, error: res.error };
    },
    [view, teamSession, connect],
  );

  const handleAnswer = useCallback(
    async (questionId: string, payload: unknown, final: boolean): Promise<TeamAnswerAck> => {
      if (!view || view.phase !== 'question_open') {
        return { ok: false, error: 'Question is no longer open.' };
      }
      if (isTeamAnswerLocked(view.question, view.myAnswer, view.phase)) {
        return { ok: false, error: 'Your answer is already locked in.' };
      }

      const ack = await sendAnswer(questionId, payload, final);
      if (ack.ok && ack.feedback !== undefined) {
        setFeedbackState({ questionId, feedback: ack.feedback });
      }
      return ack;
    },
    [view, sendAnswer],
  );

  const handleDraft = useCallback(
    (questionId: string, payload: unknown) => handleAnswer(questionId, payload, false),
    [handleAnswer],
  );

  const handleLock = useCallback(
    async (questionId: string, payload: unknown): Promise<TeamAnswerAck> => {
      const ack = await handleAnswer(questionId, payload, true);
      if (ack.ok && hapticsRef.current) pulseHaptic(16);
      return ack;
    },
    [handleAnswer],
  );

  useEffect(() => {
    if (!view) return;
    const phaseKey = `${view.phase}:${view.questionMeta?.id ?? 'none'}`;
    if (seenPhaseRef.current === phaseKey) return;
    const previous = seenPhaseRef.current;
    seenPhaseRef.current = phaseKey;
    if (!previous || !hapticsRef.current) return;
    if (view.phase === 'question_revealed' && (view.myMarking?.points ?? 0) > 0) {
      pulseHaptic([12, 36, 18]);
    } else if (view.phase === 'final' && view.myScore.rank === 1) {
      pulseHaptic([14, 40, 14, 40, 22]);
    }
  }, [view]);

  // -------------------------------------------------------------------------
  // State 1: Auto-resuming a saved session or awaiting initial snapshot after join
  // -------------------------------------------------------------------------
  if (view === null && (status === 'live' || (initialCreds !== null && status !== 'error'))) {
    const isResuming = initialCreds !== null;
    return (
      <main className="min-h-[100dvh] w-full stage-grid-bg text-pub-ink px-3 py-5 flex flex-col items-center justify-center">
        <div className="w-full max-w-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <Logo size="sm" />
            <ConnectionBadge status={status} />
          </div>

          <Panel
            title={isResuming ? 'Rejoining your table…' : 'Joining your table…'}
            subtitle={savedSession ? `${savedSession.name} · Room ${savedSession.roomCode}` : undefined}
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm text-pub-muted">
                {isResuming
                  ? 'Restoring your team session and current question state.'
                  : 'Syncing with the room…'}
              </p>
              <Button variant="ghost" size="sm" onClick={handleLeave}>
                Join as a different team
              </Button>
            </div>
          </Panel>
        </div>
      </main>
    );
  }

  // -------------------------------------------------------------------------
  // State 2: Join screen (no active team view yet)
  // -------------------------------------------------------------------------
  if (view === null) {
    return (
      <main className="min-h-[100dvh] w-full stage-sunburst text-pub-ink flex flex-col">
        <div aria-hidden="true" className="pixel-checker-party !h-[6px] w-full shrink-0" />
        <div className="flex-1 w-full px-3 py-5 flex flex-col items-center">
          <div className="w-full max-w-sm flex flex-col gap-4">
            <header className="flex items-center justify-between gap-2">
              <Logo size="sm" />
              <ConnectionBadge status={status} />
            </header>

            <Panel title="Join the game" subtitle="One phone per table" tone="accent" padding="sm">
              <JoinForm
                initialRoomCode={defaultRoomCode}
                initialName={prefillName}
                error={joinError ?? (status === 'error' ? error : null)}
                submitting={joining || (status === 'connecting' && initialCreds === null)}
                onJoin={handleJoin}
              />
            </Panel>

            <p className="text-center text-xs font-medium text-pub-muted">
              {BRAND.tagline} ·{' '}
              <a href="/" className="font-pixel text-[11px] text-brand-gold underline decoration-2 underline-offset-2">
                Home
              </a>
            </p>
          </div>
        </div>
      </main>
    );
  }

  // -------------------------------------------------------------------------
  // State 3: Live seated team controller
  // -------------------------------------------------------------------------
  const currentFeedback =
    activeQuestionId && feedbackState?.questionId === activeQuestionId
      ? feedbackState.feedback
      : undefined;

  return (
    <div className="min-h-[100dvh] w-full stage-grid-bg text-pub-ink flex flex-col">
      <TeamHeader
        teamName={view.team.name}
        score={view.myScore.total}
        status={status}
        hapticsOn={hapticsOn}
        onToggleHaptics={() => {
          const next = !hapticsOn;
          setHapticsOn(next);
          saveHapticsEnabled(next);
        }}
      />

      <main className="mx-auto w-full max-w-md flex-1 px-3 py-3 pb-6 flex flex-col gap-3">
        {status === 'reconnecting' && (
          <div
            role="status"
            aria-live="polite"
            className="pixel-frame-sm bg-[#352208] px-3 py-2 text-xs font-semibold text-brand-gold-bright"
          >
            Reconnecting… Your locked answers stay saved. Keep this page open and controls will reopen when connected.
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 pixel-frame-sm bg-[#3c1121] px-3 py-2 text-xs font-semibold text-[#ff9bb0]"
          >
            <span>{error ?? 'Disconnected from the room.'}</span>
            <Button size="sm" variant="secondary" onClick={handleLeave}>
              Rejoin
            </Button>
          </div>
        )}

        {view.phase === 'lobby' && (
          <LobbyView view={view} onRename={handleRenameInLobby} onLeave={handleLeave} />
        )}

        {view.phase === 'round_intro' && <RoundIntroView view={view} />}

        {view.phase === 'question_ready' && <QuestionReadyView view={view} />}

        {(view.phase === 'question_open' ||
          view.phase === 'question_locked' ||
          view.phase === 'question_revealed') && (
          <div inert={status !== 'live'} aria-disabled={status !== 'live'}>
          <QuestionStageView
            view={view}
            serverOffsetMs={serverOffsetMs}
            lastFeedback={currentFeedback}
            onDraft={handleDraft}
            onLock={handleLock}
          />
          </div>
        )}

        {view.phase === 'round_scores' && <RoundScoresView view={view} />}

        {view.phase === 'final' && <FinalView view={view} onLeave={handleLeave} />}
      </main>
    </div>
  );
}
