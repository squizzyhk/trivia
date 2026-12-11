/**
 * Pure presentational TV stage renderer for the Venue Display (`/display`).
 *
 * Implements full-viewport 16:9 Quiplash-inspired retro arcade broadcast layouts
 * for every phase in the night phase machine with zero scrollbars, zero interactive
 * controls, TV-grade typography (>= 40px body at 1080p, crisp at 1280x720),
 * reconnect banner, and strict client-side no-leak enforcement before `question_revealed`.
 */

import type React from 'react';
import { BRAND } from '../../../shared/brand';
import type { DisplayView, PublicTeam } from '../../../shared/types';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { Countdown } from '../../components/Countdown';
import { JoinQR } from '../../components/JoinQR';
import { KnowledgeCallouts } from '../../components/KnowledgeCallouts';
import { Leaderboard } from '../../components/Leaderboard';
import { Logo } from '../../components/Logo';
import { PixelAvatar, PixelMascot, PixelSpark } from '../../components/PixelArt';
import { getAnyFormatUI } from '../../formats/registry';
import type { ConnectionStatus } from '../../lib/useRoom';
import { FitStage } from './FitStage';

export interface DisplayStageProps {
  view: DisplayView | null;
  status: ConnectionStatus;
  error: string | null;
  serverOffsetMs: number;
  joinUrl: string;
  roomCode: string;
}

const MAX_VISIBLE_LOBBY_TEAMS = 30;

/**
 * Construct a team join URL pointing to `/play?room=<CODE>` while preserving
 * the LAN host/origin returned by `/api/info` (or current window origin).
 */
export function buildJoinUrl(baseJoinUrl: string | null, roomCode: string): string {
  const code = (roomCode.trim() || BRAND.defaultRoomCode).toUpperCase();
  const queryPath = `/play?room=${encodeURIComponent(code)}`;

  if (baseJoinUrl && baseJoinUrl.trim().length > 0) {
    try {
      const parsed = new URL(baseJoinUrl.trim());
      return `${parsed.origin}${queryPath}`;
    } catch {
      const stripped = baseJoinUrl.trim().replace(/\/play(\?.*)?$/i, '').replace(/\/+$/, '');
      if (stripped) return `${stripped}${queryPath}`;
    }
  }

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173';
  return `${origin}${queryPath}`;
}

function ReconnectOverlay({
  status,
  error,
}: {
  status: ConnectionStatus;
  error: string | null;
}) {
  if (status !== 'reconnecting' && status !== 'error') {
    return null;
  }

  const isError = status === 'error';
  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid="reconnect-banner"
      className={[
        'pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 pixel-frame px-6 py-3 -rotate-1',
        isError
          ? 'bg-[#3c1121] text-pub-ink ![box-shadow:inset_0_0_0_3px_#ff385c,6px_6px_0_0_#090617]'
          : 'bg-[#352208] text-brand-gold-bright ![box-shadow:inset_0_0_0_3px_#ff9214,6px_6px_0_0_#090617]',
      ].join(' ')}
    >
      <ConnectionBadge status={status} className="text-xs px-3 py-1.5" />
      <span className="font-display text-xl lg:text-2xl tracking-tight pixel-shadow">
        {isError
          ? (error ?? 'Connection lost — waiting to reconnect')
          : 'Reconnecting to room… The board catches up on its own.'}
      </span>
    </div>
  );
}

function ConnectingScreen({
  roomCode,
  status,
  error,
}: {
  roomCode: string;
  status: ConnectionStatus;
  error: string | null;
}) {
  const displayCode = (roomCode.trim() || BRAND.defaultRoomCode).toUpperCase();
  return (
    <div
      data-phase="connecting"
      className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-[6vw] gap-7"
    >
      <PixelMascot mood="think" className="w-24 h-24 pixel-bob drop-shadow-[5px_5px_0_#090617]" />
      <Logo size="tv" showTagline className="items-center" />
      <div className="pixel-frame bg-pub-surface px-8 py-5 flex flex-col items-center gap-3">
        <ConnectionBadge status={status} className="text-sm px-4 py-1.5" />
        <p className="tv-body text-pub-ink font-semibold max-w-[36ch]">
          {status === 'error'
            ? (error ?? `Unable to connect to room ${displayCode}.`)
            : `Connecting to room ${displayCode}…`}
        </p>
      </div>
    </div>
  );
}

function TopBar({
  leftMeta,
  centerBadge,
  rightContent,
  status,
}: {
  leftMeta?: string;
  centerBadge?: React.ReactNode;
  rightContent?: React.ReactNode;
  status: ConnectionStatus;
}) {
  return (
    <header className="relative z-10 shrink-0 flex flex-col bg-[#1b1245]">
      <div className="flex items-center justify-between gap-4 px-[2.8vw] py-[1.1vh]">
        <div className="flex items-center gap-3.5 min-w-0">
          <Logo size="sm" />
          {leftMeta && (
            <>
              <span aria-hidden="true" className="font-pixel text-brand-pink text-base shrink-0">
                //
              </span>
              <span className="tv-meta font-pixel uppercase tracking-wider text-pub-muted truncate">
                {leftMeta}
              </span>
            </>
          )}
        </div>

        {centerBadge && <div className="shrink-0">{centerBadge}</div>}

        <div className="flex items-center gap-3.5 shrink-0">
          {rightContent}
          <ConnectionBadge status={status} />
        </div>
      </div>
      <div aria-hidden="true" className="pixel-checker-party !h-[6px] w-full" />
    </header>
  );
}

function LobbyTeamGrid({ teams }: { teams: PublicTeam[] }) {
  if (teams.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center border-[3px] border-dashed border-pub-border bg-[#140e35] px-8 py-6 text-center gap-4">
        <PixelMascot mood="happy" className="w-20 h-20 pixel-bob drop-shadow-[4px_4px_0_#090617]" />
        <p className="tv-body font-display text-pub-ink pixel-shadow max-w-[24ch]">
          Scan the QR code to join from your table phone.
        </p>
        <p className="pixel-tag bg-pub-elevated px-4 py-1.5 tv-meta font-pixel uppercase tracking-wider text-brand-teal">
          One phone per table · No app download needed
        </p>
      </div>
    );
  }

  const visibleTeams = teams.slice(0, MAX_VISIBLE_LOBBY_TEAMS);
  const overflowCount = Math.max(0, teams.length - visibleTeams.length);

  const gridCols =
    visibleTeams.length <= 4
      ? 'grid-cols-1'
      : visibleTeams.length <= 12
        ? 'grid-cols-2'
        : 'grid-cols-3';

  const cardTextClass =
    visibleTeams.length <= 6
      ? 'tv-body px-5 py-3.5'
      : visibleTeams.length <= 14
        ? 'tv-kicker px-3.5 py-2.5'
        : 'tv-meta px-3 py-2';

  const avatarClass =
    visibleTeams.length <= 6
      ? 'w-11 h-11'
      : visibleTeams.length <= 14
        ? 'w-8 h-8'
        : 'w-6 h-6';

  return (
    <FitStage align="center">
      <ul className={['grid gap-3', gridCols].join(' ')}>
        {visibleTeams.map((team) => (
          <li
            key={team.id}
            className={[
              'flex items-center justify-between gap-3 pixel-frame-sm min-w-0 pixel-pop',
              team.connected
                ? 'bg-pub-elevated text-pub-ink'
                : 'bg-[#1a133f] text-pub-muted opacity-70',
              cardTextClass,
            ].join(' ')}
          >
            <div className="flex items-center gap-3 min-w-0">
              <PixelAvatar seed={team.name} dimmed={!team.connected} className={avatarClass} />
              <span className="font-bold truncate">{team.name}</span>
            </div>
            <span
              aria-label={team.connected ? 'Connected' : 'Disconnected'}
              className={[
                'h-3.5 w-3.5 border-2 border-ink-black shrink-0',
                team.connected ? 'bg-brand-green' : 'bg-pub-muted/40',
              ].join(' ')}
            />
          </li>
        ))}
        {overflowCount > 0 && (
          <li
            className={[
              'flex items-center justify-center pixel-frame-sm bg-brand-gold text-ink-black font-pixel font-bold uppercase',
              cardTextClass,
            ].join(' ')}
          >
            +{overflowCount} more
          </li>
        )}
      </ul>
    </FitStage>
  );
}

function LobbyPhase({
  view,
  joinUrl,
  status,
}: {
  view: DisplayView;
  joinUrl: string;
  status: ConnectionStatus;
}) {
  const connectedCount = view.teams.filter((t) => t.connected).length;

  return (
    <div data-phase="lobby" className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      <TopBar leftMeta={`${view.venue} · ${view.nightTitle}`} status={status} />

      <div className="flex-1 min-h-0 grid grid-cols-12 gap-[3vw] px-[3.5vw] py-[2.8vh] items-center overflow-hidden">
        {/* Left: Brand hero + tilted cream QR show ticket */}
        <section className="col-span-5 h-full min-h-0 flex flex-col items-center justify-center gap-[2.4vh] text-center">
          <Logo size="tv" showTagline className="items-center" />
          <div className="-rotate-1">
            <JoinQR
              url={joinUrl}
              roomCode={view.roomCode}
              size={232}
              showUrl
              className="tv-lobby-qr"
            />
          </div>
        </section>

        {/* Right: Contestant roster broadcast cabinet */}
        <section className="col-span-7 h-full min-h-0 flex flex-col pixel-frame-lg bg-pub-surface overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-4 bg-[#2d206b] border-b-[4px] border-ink-black px-[2.4vw] py-[1.8vh]">
            <div>
              <span className="inline-block pixel-tag bg-brand-green text-ink-black font-pixel tv-meta font-bold uppercase tracking-wider px-2.5 py-0.5 -rotate-1">
                Lobby Open
              </span>
              <h1 className="font-display tv-title text-pub-ink pixel-shadow-md mt-1.5">
                Teams Joined
              </h1>
            </div>
            <div className="shrink-0 pixel-frame-sm bg-ink-black px-5 py-2.5 text-center tabular-nums ![box-shadow:inset_0_0_0_2px_#ffd426,4px_4px_0_0_#ff3b9a]">
              <div className="font-display tv-lead text-brand-gold-bright leading-none">
                {view.teams.length}
              </div>
              <div className="font-pixel text-[11px] lg:text-xs font-bold uppercase tracking-wider text-brand-teal mt-1">
                {connectedCount === view.teams.length
                  ? view.teams.length === 1
                    ? 'team'
                    : 'teams'
                  : `${connectedCount} online`}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col p-[2.2vh] overflow-hidden">
            <LobbyTeamGrid teams={view.teams} />
          </div>

          <div className="shrink-0 flex items-center justify-between gap-4 bg-[#191140] border-t-[3px] border-ink-black px-[2.2vw] py-[1.1vh] text-pub-muted tv-meta">
            <span className="font-semibold">Eyes up when the host starts the night.</span>
            <span className="font-pixel font-bold tracking-[0.2em] text-brand-gold bg-ink-black border-2 border-brand-gold px-3 py-0.5">
              {view.roomCode}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}

function RoundIntroPhase({
  view,
  status,
}: {
  view: DisplayView;
  status: ConnectionStatus;
}) {
  const round = view.currentRound;
  const roundNumber = (round?.index ?? view.roundIndex) + 1;
  const roundName = round?.name ?? `Round ${roundNumber}`;
  const roundRule = round?.rule ?? '';
  const questionCount = round?.questionCount ?? 0;

  return (
    <div data-phase="round_intro" className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      <TopBar
        leftMeta={`${view.venue} · ${view.nightTitle}`}
        rightContent={
          <span className="pixel-tag bg-ink-black px-3.5 py-1 tv-meta font-pixel uppercase text-pub-muted">
            Room <strong className="text-brand-gold tracking-widest">{view.roomCode}</strong>
          </span>
        }
        status={status}
      />

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-[7vw] gap-[3vh] overflow-hidden">
        <div className="relative inline-flex items-center">
          <PixelSpark color="#18e6d5" className="absolute -left-10 -top-2 w-7 h-7 pixel-twinkle" />
          <span className="inline-flex items-center pixel-ribbon bg-brand-pink px-8 py-2 font-pixel tv-kicker font-bold uppercase tracking-[0.2em] text-pub-ink pixel-shadow -rotate-2 pixel-pop">
            Round {roundNumber} of {view.roundCount}
          </span>
          <PixelSpark color="#ffd426" className="absolute -right-10 -bottom-2 w-7 h-7 pixel-twinkle" />
        </div>

        <h1 className="font-display tv-hero text-brand-gold pixel-shadow-hero tracking-tight max-w-[18ch] -rotate-1">
          {roundName}
        </h1>

        <div aria-hidden="true" className="pixel-checker-gold w-56 border-2 border-ink-black shadow-[4px_4px_0_0_#090617]" />

        {roundRule && (
          <div className="pixel-frame-cream pixel-bubble px-[3.2vw] py-[2.2vh] max-w-[42ch] mb-4">
            <p className="tv-body text-ink-black font-bold">{roundRule}</p>
          </div>
        )}

        {questionCount > 0 && (
          <span className="pixel-tag bg-brand-teal text-ink-black px-6 py-2 font-pixel tv-meta font-bold uppercase tracking-wider rotate-1 shadow-[4px_4px_0_0_#090617]">
            {questionCount} {questionCount === 1 ? 'question' : 'questions'} in this round
          </span>
        )}
      </div>
    </div>
  );
}

function QuestionReadyPhase({
  view,
  status,
}: {
  view: DisplayView;
  status: ConnectionStatus;
}) {
  const meta = view.questionMeta;
  const roundNum = (meta?.roundIndex ?? view.roundIndex) + 1;
  const roundName = meta?.roundName ?? view.currentRound?.name ?? `Round ${roundNum}`;
  const qNum = (meta?.indexInRound ?? view.questionIndex) + 1;
  const qTotal = meta?.totalInRound ?? view.currentRound?.questionCount ?? 1;
  const connectedCount = view.teams.filter((t) => t.connected).length;

  return (
    <div data-phase="question_ready" className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      <TopBar leftMeta={`Round ${roundNum} · ${roundName}`} status={status} />

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-[7vw] gap-[2.8vh] overflow-hidden">
        <PixelMascot mood="think" className="w-24 h-24 pixel-bob drop-shadow-[5px_5px_0_#090617]" />

        <span className="inline-flex items-center pixel-ribbon bg-brand-teal px-7 py-2 font-pixel tv-kicker font-bold uppercase tracking-[0.18em] text-ink-black rotate-1 pixel-pop">
          Round {roundNum} · {roundName}
        </span>

        <h1 className="font-display tv-hero text-pub-ink pixel-shadow-hero tracking-tight -rotate-1">
          Question {qNum} of {qTotal}
        </h1>

        <p className="pixel-frame bg-pub-surface px-8 py-3.5 tv-body text-brand-gold-bright font-bold max-w-[36ch]">
          Eyes up on the screen — waiting for the clock.
        </p>

        {view.teams.length > 0 && (
          <span className="pixel-tag bg-ink-black text-brand-green px-6 py-2 font-pixel tv-meta font-bold uppercase tracking-wider tabular-nums shadow-[4px_4px_0_0_#090617]">
            {connectedCount} {connectedCount === 1 ? 'team' : 'teams'} ready
          </span>
        )}
      </div>
    </div>
  );
}

function QuestionActivePhase({
  view,
  serverOffsetMs,
  status,
}: {
  view: DisplayView;
  serverOffsetMs: number;
  status: ConnectionStatus;
}) {
  const phase = view.phase;
  const isOpen = phase === 'question_open';
  const isLocked = phase === 'question_locked';
  const isRevealed = phase === 'question_revealed';

  const meta = view.questionMeta;
  const roundNum = (meta?.roundIndex ?? view.roundIndex) + 1;
  const roundName = meta?.roundName ?? view.currentRound?.name ?? `Round ${roundNum}`;
  const qNum = (meta?.indexInRound ?? view.questionIndex) + 1;
  const qTotal = meta?.totalInRound ?? view.currentRound?.questionCount ?? 1;

  const lockedCount = view.teamStatuses.filter((t) => t.locked).length;
  const totalTeams = view.teamStatuses.length;

  const question = view.question;
  const FormatDisplay = question ? getAnyFormatUI(question.kind).Display : null;

  return (
    <div data-phase={phase} className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      <TopBar
        leftMeta={`Round ${roundNum} · ${roundName} · Question ${qNum} of ${qTotal}`}
        centerBadge={
          isLocked ? (
            <div
              data-testid="locked-banner"
              className="pixel-ribbon bg-brand-amber text-ink-black px-6 py-1.5 font-pixel tv-meta font-bold uppercase tracking-wider -rotate-1 pixel-pop"
            >
              Locked. Answers are in.
            </div>
          ) : isRevealed ? (
            <div className="pixel-ribbon bg-brand-green text-ink-black px-6 py-1.5 font-pixel tv-meta font-bold uppercase tracking-wider rotate-1 pixel-pop">
              Answer Reveal
            </div>
          ) : undefined
        }
        rightContent={
          <div className="flex items-center gap-3.5">
            {!isRevealed && totalTeams > 0 && (
              <span className="pixel-tag bg-ink-black px-4 py-1.5 tv-meta font-pixel font-bold uppercase text-brand-teal tabular-nums">
                {lockedCount} / {totalTeams} locked
              </span>
            )}
            {isOpen && (
              <div className="tv-countdown-wrap">
                <Countdown clock={view.clock} serverOffsetMs={serverOffsetMs} size="tv" />
              </div>
            )}
          </div>
        }
        status={status}
      />

      <div className="flex-1 min-h-0 flex flex-col px-[3.2vw] py-[2vh] overflow-hidden gap-[1.2vh]">
        {isRevealed && view.callouts.length > 0 && (
          <KnowledgeCallouts callouts={view.callouts} variant="tv" />
        )}
        {question && FormatDisplay ? (
          <FitStage align="center">
            <div
              className="tv-format-stage pixel-frame-lg bg-pub-surface px-[2.8vw] py-[2.5vh]"
              data-format-kind={question.kind}
              data-phase={phase}
            >
              {/* Defense-in-depth no-leak guard: never pass reveal or teamResults before question_revealed */}
              <FormatDisplay
                question={question}
                clock={isOpen ? view.clock : null}
                serverOffsetMs={serverOffsetMs}
                phase={phase}
                reveal={isRevealed ? view.reveal : null}
                teamStatuses={view.teamStatuses}
                teamResults={isRevealed ? view.teamResults : null}
              />
            </div>
          </FitStage>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-6">
            <h1 className="font-display tv-hero text-brand-gold pixel-shadow-hero">
              {isLocked ? 'Locked. Answers are in.' : `Question ${qNum} of ${qTotal}`}
            </h1>
            <p className="tv-body text-pub-muted font-semibold">
              {isLocked ? 'Stand by for the answer reveal.' : 'Waiting for question content…'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ScoresPhase({
  view,
  status,
  isFinal,
}: {
  view: DisplayView;
  status: ConnectionStatus;
  isFinal: boolean;
}) {
  const scores = view.leaderboard ?? [];
  const round = view.currentRound;
  const roundNumber = (round?.index ?? view.roundIndex) + 1;

  return (
    <div
      data-phase={isFinal ? 'final' : 'round_scores'}
      className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <TopBar
        leftMeta={
          isFinal
            ? `${view.venue} · Final Results`
            : `${view.venue} · Round ${roundNumber} of ${view.roundCount}`
        }
        status={status}
      />

      <div className="flex-1 min-h-0 flex flex-col px-[5vw] py-[2.2vh] gap-[1.8vh] overflow-hidden">
        <header className="shrink-0 text-center flex flex-col items-center gap-1.5">
          <span
            className={[
              'pixel-ribbon px-5 py-1 font-pixel tv-meta font-bold uppercase tracking-[0.18em] -rotate-1',
              isFinal
                ? 'bg-brand-gold text-ink-black'
                : 'bg-brand-pink text-pub-ink pixel-shadow',
            ].join(' ')}
          >
            {isFinal
              ? 'Final Standings'
              : `After Round ${roundNumber} · ${round?.name ?? 'Scores'}`}
          </span>
          <h1 className="font-display tv-title text-pub-ink pixel-shadow-hero tracking-tight mt-1">
            {isFinal ? `Thanks for playing ${BRAND.name}` : 'Leaderboard'}
          </h1>
          <p className="tv-kicker text-pub-muted font-semibold">
            {isFinal ? BRAND.tagline : `Standings after ${round?.name ?? `Round ${roundNumber}`}`}
          </p>
          {view.callouts.length > 0 && (
            <div className="mt-1.5">
              <KnowledgeCallouts callouts={view.callouts} variant="tv" />
            </div>
          )}
        </header>

        <FitStage align="start">
          <div className="tv-leaderboard-stage max-w-[1440px] mx-auto w-full pb-2">
            <Leaderboard
              scores={scores}
              variant="tv"
              podium={isFinal}
              showRoundPoints={!isFinal}
            />
          </div>
        </FitStage>
      </div>
    </div>
  );
}

export function DisplayStage({
  view,
  status,
  error,
  serverOffsetMs,
  joinUrl,
  roomCode,
}: DisplayStageProps) {
  const renderBody = () => {
    if (!view) {
      return <ConnectingScreen roomCode={roomCode} status={status} error={error} />;
    }

    switch (view.phase) {
      case 'lobby':
        return <LobbyPhase view={view} joinUrl={joinUrl} status={status} />;
      case 'round_intro':
        return <RoundIntroPhase view={view} status={status} />;
      case 'question_ready':
        return <QuestionReadyPhase view={view} status={status} />;
      case 'question_open':
      case 'question_locked':
      case 'question_revealed':
        return (
          <QuestionActivePhase
            view={view}
            serverOffsetMs={serverOffsetMs}
            status={status}
          />
        );
      case 'round_scores':
        return <ScoresPhase view={view} status={status} isFinal={false} />;
      case 'final':
        return <ScoresPhase view={view} status={status} isFinal={true} />;
    }
  };

  return (
    <main className="tv-display-root relative h-dvh w-screen overflow-hidden flex flex-col bg-pub-bg text-pub-ink stage-sunburst select-none">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 pixel-scanlines opacity-30" />
      <ReconnectOverlay status={status} error={error} />
      {renderBody()}
    </main>
  );
}
