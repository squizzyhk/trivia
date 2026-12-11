/**
 * Map Pinpoint ("Pin Drop") Team controller UI (`/play` and `/dev`).
 * Tap to place a pin, drag to fine-tune (with pin lifted above finger on touch),
 * then lock in. Owned by T11.
 */

import { useEffect, useRef, useState } from 'react';
import { formatDistanceKm } from '../../../shared/formats/map/logic';
import type { LatLng } from '../../../shared/formats/map/types';
import { Button } from '../../components/Button';
import type { TeamFormatProps } from '../contract';
import { MapCanvas } from './MapCanvas';

const DRAFT_DEBOUNCE_MS = 120;

export function MapTeam({
  question,
  answer,
  phase,
  reveal,
  marking,
  locked,
  onDraft,
  onLock,
}: TeamFormatProps<'map'>) {
  const [pin, setPin] = useState<LatLng | null>(answer?.pin ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactingRef = useRef(false);
  const inFlightDraftsRef = useRef(0);
  const lastQuestionIdRef = useRef(question.id);

  const clearDraftTimer = () => {
    if (draftTimerRef.current !== null) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearDraftTimer();
  }, []);

  // Sync local pin when question changes, team switches in /dev, server resets, or lock/reveal arrives.
  useEffect(() => {
    const questionChanged = lastQuestionIdRef.current !== question.id;
    lastQuestionIdRef.current = question.id;

    if (questionChanged) {
      clearDraftTimer();
      interactingRef.current = false;
      inFlightDraftsRef.current = 0;
      setPin(answer?.pin ?? null);
      setSubmitError(null);
      setSubmitting(false);
      return;
    }

    if (locked || phase !== 'question_open') {
      clearDraftTimer();
      interactingRef.current = false;
      setPin(answer?.pin ?? null);
      setSubmitError(null);
      return;
    }

    if (!interactingRef.current && draftTimerRef.current === null && inFlightDraftsRef.current === 0) {
      setPin(answer?.pin ?? null);
    }
  }, [answer, locked, phase, question.id]);

  const isInputDisabled = locked || phase !== 'question_open' || submitting;
  const isRevealed = phase === 'question_revealed' && reveal !== null;

  const sortedBands = [...question.bands].sort((a, b) => a.maxKm - b.maxKm);
  const topBand = sortedBands[0];

  const sendDraftPin = (coords: LatLng) => {
    inFlightDraftsRef.current += 1;
    void onDraft(coords).finally(() => {
      inFlightDraftsRef.current = Math.max(0, inFlightDraftsRef.current - 1);
    });
  };

  const handlePick = (coords: LatLng) => {
    if (isInputDisabled) return;
    interactingRef.current = true;
    setPin(coords);
    setSubmitError(null);
    clearDraftTimer();
    draftTimerRef.current = setTimeout(() => {
      draftTimerRef.current = null;
      sendDraftPin(coords);
    }, DRAFT_DEBOUNCE_MS);
  };

  const handleDragEnd = (coords: LatLng) => {
    interactingRef.current = false;
    if (isInputDisabled) return;
    clearDraftTimer();
    setPin(coords);
    setSubmitError(null);
    sendDraftPin(coords);
  };

  const handleLock = async () => {
    if (!pin || isInputDisabled) return;
    clearDraftTimer();
    interactingRef.current = false;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const ack = await onLock(pin);
      if (!ack.ok) {
        setSubmitError(ack.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const verdictStyle =
    marking?.verdict === 'correct'
      ? 'bg-[#173b29] border-l-[6px] border-l-brand-green text-brand-green'
      : marking?.verdict === 'partial'
        ? 'bg-[#35260e] border-l-[6px] border-l-brand-gold text-brand-gold-bright'
        : 'bg-[#1b1442] text-pub-muted';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
          Pin Drop
        </span>
        {topBand && (
          <span className="pixel-tag bg-ink-black px-2 py-0.5 font-mono text-[11px] font-bold text-brand-gold tabular-nums">
            ≤{formatDistanceKm(topBand.maxKm)} = {topBand.points} pts
          </span>
        )}
      </div>

      <p className="text-sm sm:text-base font-bold text-pub-ink leading-snug">
        {question.prompt}
      </p>

      <MapCanvas
        view={question.view}
        pin={pin}
        target={isRevealed ? reveal.target : null}
        targetLabel={isRevealed ? reveal.targetLabel : undefined}
        bands={isRevealed ? reveal.bands : undefined}
        disabled={isInputDisabled}
        onPick={handlePick}
        onDragEnd={handleDragEnd}
      />

      {!isRevealed && (
        <>
          <div className="text-xs font-semibold text-pub-muted text-center">
            {phase === 'question_locked'
              ? pin
                ? 'Locked — waiting for the reveal.'
                : 'Time is up — no pin was placed.'
              : locked
                ? 'Pin locked in — eyes on the big screen.'
                : pin
                  ? 'Drag on the map to fine-tune your pin, then lock in.'
                  : 'Tap anywhere on the map to drop your pin.'}
          </div>

          {submitError && (
            <div
              role="alert"
              className="pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3 py-2 text-xs font-semibold text-[#ff9bb0]"
            >
              {submitError}
            </div>
          )}

          <Button
            variant={locked ? 'secondary' : 'primary'}
            size="lg"
            fullWidth
            disabled={isInputDisabled || !pin}
            onClick={() => void handleLock()}
          >
            {locked ? 'Pin locked in' : submitting ? 'Locking…' : 'Lock in pin'}
          </Button>
        </>
      )}

      {isRevealed && reveal && (
        <div className={['pixel-frame-sm p-3.5 text-sm', verdictStyle].join(' ')}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-lg text-pub-ink pixel-shadow">
              {reveal.targetLabel}
            </span>
            {marking && (
              <span className="font-pixel text-xs font-bold tabular-nums">
                +{marking.points} / {marking.max} pts
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-medium text-pub-ink/85">
            {marking?.detail ?? 'No pin dropped'}
          </div>
        </div>
      )}
    </div>
  );
}
