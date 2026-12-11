/**
 * Connecting Wall ("The Wall") Team phone controller component (`/play` and `/dev`).
 *
 * Designed for 360px phone portrait widths:
 * - 4x4 grid with >=52px touch-target tiles and no horizontal overflow.
 * - Tap up to 4 unfound tiles and submit as a group.
 * - Found groups colour and lock at the top of the wall.
 * - Lives pips + remaining count shown clearly; brief "Not a group" feedback on misses.
 * - Reveal view shows all 4 groups with connections and the team's own result.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { WallFeedback, WallPublicTile } from '../../../shared/formats/wall/types';
import { Button } from '../../components/Button';
import { PixelHeart } from '../../components/PixelArt';
import type { TeamFormatProps } from '../contract';
import { getWallGroupTheme } from './wallTheme';

interface BannerState {
  tone: 'found' | 'wrong' | 'error';
  message: string;
}

function isWallFeedback(value: unknown): value is WallFeedback {
  return (
    typeof value === 'object' &&
    value !== null &&
    'outcome' in value &&
    ((value as { outcome: unknown }).outcome === 'found' ||
      (value as { outcome: unknown }).outcome === 'wrong')
  );
}

export function WallTeam({
  question,
  answer,
  phase,
  reveal,
  marking,
  locked,
  onLock,
}: TeamFormatProps<'wall'>) {
  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [wrongFlashIds, setWrongFlashIds] = useState<string[]>([]);

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevAnswerRef = useRef(answer);

  const clearTimers = () => {
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    if (flashTimerRef.current !== null) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Reset ephemeral local UI state when switching to a new wall question.
  useEffect(() => {
    clearTimers();
    setSelected([]);
    setSubmitting(false);
    setBanner(null);
    setWrongFlashIds([]);
  }, [question.id]);

  // Reset ephemeral feedback when playground resets answer back to null.
  useEffect(() => {
    if (prevAnswerRef.current !== null && answer === null) {
      clearTimers();
      setSelected([]);
      setBanner(null);
      setWrongFlashIds([]);
    }
    prevAnswerRef.current = answer;
  }, [answer]);

  const foundGroups = answer?.foundGroups ?? [];
  const livesLeft = answer?.livesLeft ?? question.maxLives;
  const groupCount = question.groupCount;
  const groupSize = question.groupSize;
  const isCleared = foundGroups.length >= groupCount;
  const isFrozen = !isCleared && livesLeft <= 0;

  const tileById = useMemo(() => {
    const map = new Map<string, WallPublicTile>();
    for (const t of question.tiles) {
      map.set(t.id, t);
    }
    return map;
  }, [question.tiles]);

  const foundTileIds = useMemo(() => {
    const set = new Set<string>();
    for (const fg of foundGroups) {
      for (const id of fg.tileIds) {
        set.add(id);
      }
    }
    return set;
  }, [foundGroups]);

  const remainingTiles = useMemo(
    () => question.tiles.filter((t) => !foundTileIds.has(t.id)),
    [question.tiles, foundTileIds],
  );

  // Filter out stale selections if state changed (e.g. team switch or reconnect).
  const validSelected = useMemo(
    () => selected.filter((id) => tileById.has(id) && !foundTileIds.has(id)),
    [selected, tileById, foundTileIds],
  );

  const wrongFlashSet = useMemo(() => new Set(wrongFlashIds), [wrongFlashIds]);

  const showBanner = (next: BannerState, durationMs = 2400) => {
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current);
    }
    setBanner(next);
    bannerTimerRef.current = setTimeout(() => {
      setBanner(null);
      bannerTimerRef.current = null;
    }, durationMs);
  };

  const toggleTile = (id: string) => {
    if (locked || submitting || foundTileIds.has(id)) return;
    setSelected((prev) => {
      const clean = prev.filter((x) => tileById.has(x) && !foundTileIds.has(x));
      if (clean.includes(id)) {
        return clean.filter((x) => x !== id);
      }
      if (clean.length >= groupSize) {
        return clean;
      }
      return [...clean, id];
    });
  };

  const handleSubmit = async () => {
    if (locked || submitting || validSelected.length !== groupSize) return;
    const guess = validSelected.slice();
    setSubmitting(true);
    try {
      const ack = await onLock({ tileIds: guess });
      if (!ack.ok) {
        showBanner({ tone: 'error', message: ack.error }, 2600);
        return;
      }

      setSelected([]);

      if (isWallFeedback(ack.feedback)) {
        if (ack.feedback.outcome === 'found') {
          const msg = ack.feedback.solved
            ? ack.feedback.autoCompleted
              ? 'Wall cleared! Final group auto-completed.'
              : 'Wall cleared!'
            : 'Group found!';
          showBanner({ tone: 'found', message: msg }, 2600);
        } else {
          if (flashTimerRef.current !== null) {
            clearTimeout(flashTimerRef.current);
          }
          setWrongFlashIds(guess);
          flashTimerRef.current = setTimeout(() => {
            setWrongFlashIds([]);
            flashTimerRef.current = null;
          }, 850);

          const msg = ack.feedback.frozen
            ? 'Not a group — out of lives! Wall frozen.'
            : `Not a group — ${ack.feedback.livesLeft} ${ack.feedback.livesLeft === 1 ? 'life' : 'lives'} left`;
          showBanner({ tone: 'wrong', message: msg }, 2400);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Reveal view: own result + all 4 solved groups with connections
  if (phase === 'question_revealed' && reveal) {
    const foundByGroupIndex = new Map(foundGroups.map((fg) => [fg.groupIndex, fg]));

    return (
      <div className="flex flex-col gap-3">
        {marking && (
          <div
            className={[
              'flex items-center justify-between gap-2 pixel-frame-sm px-3 py-2.5',
              marking.verdict === 'correct'
                ? 'bg-[#173b29] border-l-[6px] border-l-brand-green'
                : marking.verdict === 'partial'
                  ? 'bg-[#35260e] border-l-[6px] border-l-brand-gold'
                  : 'bg-[#1b1442]',
            ].join(' ')}
          >
            <div className="min-w-0">
              <div className="font-pixel text-[9px] font-bold uppercase tracking-wider text-pub-muted">
                Your result
              </div>
              <div className="text-sm font-bold text-pub-ink truncate">
                {marking.detail ?? `${foundGroups.length}/${groupCount} groups`}
              </div>
            </div>
            <div className="shrink-0 font-display text-2xl tabular-nums text-brand-gold-bright pixel-shadow">
              +{marking.points}
              <span className="text-xs font-pixel text-pub-muted [text-shadow:none]">/{marking.max}</span>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {reveal.groups.map((g) => {
            const theme = getWallGroupTheme(g.groupIndex);
            const solved = foundByGroupIndex.get(g.groupIndex);
            return (
              <div key={g.groupIndex} className={`p-2 ${theme.card}`}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className={`min-w-0 text-xs font-bold leading-snug ${theme.heading}`}>
                    {g.connection}
                  </div>
                  <span
                    className={[
                      'shrink-0 border px-1.5 py-0.5 font-pixel text-[9px] font-bold uppercase leading-none',
                      solved
                        ? theme.badge
                        : 'border-ink-black bg-[#120d2d] text-pub-muted',
                    ].join(' ')}
                  >
                    {solved ? (solved.autoCompleted ? 'Auto' : 'Found') : 'Missed'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {g.tiles.map((tile) => (
                    <div
                      key={tile.id}
                      className={[
                        'min-w-0 px-1 py-1.5 text-center text-[10px] font-bold uppercase leading-tight [overflow-wrap:anywhere] flex items-center justify-center',
                        solved
                          ? theme.tileSolid
                          : 'border-2 border-ink-black bg-[#120d2d] text-pub-ink',
                      ].join(' ')}
                    >
                      {tile.text}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact status bar: groups found + arcade pixel heart lives */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-pixel text-[10px] font-bold uppercase tabular-nums">
          <span
            className={
              isCleared
                ? 'text-brand-green'
                : foundGroups.length > 0
                  ? 'text-brand-gold'
                  : 'text-pub-muted'
            }
          >
            {foundGroups.length}/{groupCount} groups
          </span>
        </div>

        <div
          className="flex items-center gap-1.5"
          aria-label={`${livesLeft} of ${question.maxLives} lives remaining`}
        >
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {Array.from({ length: question.maxLives }, (_, i) => (
              <PixelHeart
                key={i}
                alive={i < livesLeft}
                danger={livesLeft === 1}
                className="w-4 h-3.5"
              />
            ))}
          </div>
          <span
            className={[
              'font-pixel text-[10px] font-bold tabular-nums',
              livesLeft === 0
                ? 'text-brand-red'
                : livesLeft === 1
                  ? 'text-brand-gold'
                  : 'text-pub-muted',
            ].join(' ')}
          >
            {livesLeft}/{question.maxLives} lives
          </span>
        </div>
      </div>

      {question.prompt && (
        <p className="text-xs font-medium text-pub-muted leading-snug">{question.prompt}</p>
      )}

      {/* Brief feedback toast ("Not a group", "Group found!", etc.) */}
      {banner && (
        <div
          role="status"
          aria-live="polite"
          className={[
            'pixel-tag px-3 py-2 text-xs font-bold leading-snug pixel-pop',
            banner.tone === 'wrong'
              ? 'bg-brand-red text-pub-ink'
              : banner.tone === 'found'
                ? 'bg-brand-green text-ink-black'
                : 'bg-brand-amber text-ink-black',
          ].join(' ')}
        >
          {banner.message}
        </div>
      )}

      {/* 4x4 Wall: found groups locked & coloured at the top, unfound chunky tiles below */}
      <div className="flex flex-col gap-1.5" data-testid="wall-grid">
        {foundGroups.map((fg, idx) => {
          const theme = getWallGroupTheme(fg.groupIndex);
          return (
            <div key={`found-${fg.groupIndex}`} className={`p-1 ${theme.card}`}>
              <div className="grid grid-cols-4 gap-1">
                {fg.tileIds.map((id) => {
                  const tile = tileById.get(id);
                  return (
                    <div
                      key={id}
                      className={`min-w-0 min-h-[48px] px-1 py-1.5 flex items-center justify-center text-center text-[11px] font-bold uppercase tracking-tight leading-tight [overflow-wrap:anywhere] ${theme.tileSolid}`}
                    >
                      {tile?.text ?? id}
                    </div>
                  );
                })}
              </div>
              {fg.autoCompleted && (
                <div
                  className={`mt-1 text-center font-pixel text-[9px] font-bold uppercase tracking-wider ${theme.heading}`}
                >
                  Group {idx + 1} · Auto-completed
                </div>
              )}
            </div>
          );
        })}

        {remainingTiles.length > 0 && (
          <div className="grid grid-cols-4 gap-1.5">
            {remainingTiles.map((tile) => {
              const active = validSelected.includes(tile.id);
              const flashingWrong = !active && wrongFlashSet.has(tile.id);
              const atLimit = !active && validSelected.length >= groupSize;

              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={locked || submitting}
                  aria-pressed={active}
                  onClick={() => toggleTile(tile.id)}
                  className={[
                    'min-w-0 min-h-[54px] border-2 border-ink-black px-1 py-1.5 flex items-center justify-center text-center text-[11px] font-bold uppercase tracking-tight leading-tight [overflow-wrap:anywhere] select-none cursor-pointer disabled:cursor-not-allowed transition-transform duration-75',
                    active
                      ? 'bg-brand-gold text-ink-black translate-y-[2px] [box-shadow:inset_0_2px_0_#d97f00,0_0_0_2px_#ff3b9a]'
                      : flashingWrong
                        ? 'bg-brand-red text-pub-ink pixel-shake [box-shadow:2px_2px_0_0_#090617]'
                        : 'bg-[#372882] text-pub-ink [box-shadow:inset_0_2px_0_rgb(255_248_231/0.25),inset_0_-3px_0_#1a1147,2px_2px_0_0_#090617] hover:bg-[#44329e]',
                    locked ? 'opacity-55' : atLimit ? 'opacity-65' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {tile.text}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Controls or terminal status */}
      {phase === 'question_open' && !locked ? (
        <div className="flex items-center gap-2 pt-0.5">
          <Button
            size="md"
            variant="secondary"
            disabled={validSelected.length === 0 || submitting}
            onClick={() => setSelected([])}
            className="shrink-0 px-3 text-xs"
          >
            Clear
          </Button>
          <Button
            size="md"
            variant="primary"
            fullWidth
            disabled={validSelected.length !== groupSize || submitting}
            onClick={() => {
              void handleSubmit();
            }}
            className="text-xs font-bold"
          >
            {submitting
              ? 'Checking…'
              : validSelected.length === groupSize
                ? 'Submit group'
                : `Select ${groupSize} (${validSelected.length}/${groupSize})`}
          </Button>
        </div>
      ) : (
        <div
          className={[
            'pixel-frame-sm px-3 py-2.5 text-center font-pixel text-[10px] font-bold uppercase leading-relaxed',
            isCleared
              ? 'bg-[#173b29] text-brand-green'
              : isFrozen
                ? 'bg-[#3c1121] text-[#ff9bb0]'
                : 'bg-[#1b1442] text-pub-muted',
          ].join(' ')}
        >
          {isCleared
            ? `Wall cleared (${foundGroups.length}/${groupCount}) — waiting for reveal.`
            : isFrozen
              ? `Out of lives — wall frozen (${foundGroups.length}/${groupCount} found).`
              : `Locked — ${foundGroups.length}/${groupCount} groups found.`}
        </div>
      )}
    </div>
  );
}
