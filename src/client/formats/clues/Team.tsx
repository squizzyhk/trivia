/**
 * Progressive Clues ("Slow Reveal") Team controller UI (T08).
 *
 * Phone-first (360px+), eyes-up by default (`showPromptOnPhones` false),
 * displays the 5-3-2-1 value ladder and current lock-in value, enforces
 * a clear one-attempt locked state without leaking right/wrong before reveal.
 */

import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import type { TeamFormatProps } from '../contract';

const DRAFT_DEBOUNCE_MS = 120;

function formatPts(n: number): string {
  return `${n} ${n === 1 ? 'pt' : 'pts'}`;
}

export function CluesTeam({
  question,
  answer,
  phase,
  reveal,
  marking,
  showPromptOnPhones,
  locked,
  onDraft,
  onLock,
}: TeamFormatProps<'clues'>) {
  const incomingText = answer?.text ?? '';
  const [text, setText] = useState(incomingText);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const prevQuestionIdRef = useRef<string>(question.id);
  const prevIncomingRef = useRef<string>(incomingText);
  const inFlightDraftsRef = useRef<number>(0);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<string | null>(null);

  const clearDraftTimer = () => {
    if (draftTimerRef.current !== null) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
  };

  // Sync local input when question changes, active team switches (e.g. in /dev),
  // or authoritative state arrives on reconnect / lock — without clobbering active typing.
  useEffect(() => {
    const questionChanged = prevQuestionIdRef.current !== question.id;

    if (questionChanged) {
      prevQuestionIdRef.current = question.id;
      clearDraftTimer();
      pendingDraftRef.current = null;
      inFlightDraftsRef.current = 0;
      prevIncomingRef.current = incomingText;
      setText(incomingText);
      setSubmitError(null);
      setSubmitting(false);
      return;
    }

    if (locked || answer?.locked) {
      clearDraftTimer();
      pendingDraftRef.current = null;
      prevIncomingRef.current = incomingText;
      setText(incomingText);
      setSubmitError(null);
      return;
    }

    if (incomingText !== prevIncomingRef.current) {
      prevIncomingRef.current = incomingText;
      if (draftTimerRef.current === null && inFlightDraftsRef.current === 0) {
        setText(incomingText);
      }
    }
  }, [incomingText, answer?.locked, locked, question.id]);

  // Clear pending timer on unmount.
  useEffect(() => {
    return () => {
      clearDraftTimer();
    };
  }, []);

  const sendDraft = (draftText: string) => {
    inFlightDraftsRef.current += 1;
    void onDraft({ text: draftText }).finally(() => {
      inFlightDraftsRef.current = Math.max(0, inFlightDraftsRef.current - 1);
    });
  };

  const flushDraft = (draftText: string) => {
    clearDraftTimer();
    pendingDraftRef.current = null;
    if (locked || phase !== 'question_open') return;
    sendDraft(draftText);
  };

  const handleChange = (nextText: string) => {
    setText(nextText);
    setSubmitError(null);
    if (locked || phase !== 'question_open') return;

    pendingDraftRef.current = nextText;
    clearDraftTimer();
    draftTimerRef.current = setTimeout(() => {
      const valueToSend = pendingDraftRef.current;
      pendingDraftRef.current = null;
      draftTimerRef.current = null;
      if (valueToSend !== null) {
        sendDraft(valueToSend);
      }
    }, DRAFT_DEBOUNCE_MS);
  };

  const handleBlur = () => {
    if (pendingDraftRef.current !== null) {
      flushDraft(pendingDraftRef.current);
    }
  };

  const handleLock = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (locked || submitting || phase !== 'question_open') return;
    const trimmed = text.trim();
    if (trimmed === '') {
      setSubmitError('Type an answer before locking in.');
      return;
    }

    clearDraftTimer();
    pendingDraftRef.current = null;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const ack = await onLock({ text: trimmed });
      if (!ack.ok) {
        setSubmitError(ack.error);
      } else {
        prevIncomingRef.current = trimmed;
        setText(trimmed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isAnswerLocked = Boolean(answer?.locked);
  const lockedStage = answer?.lockedStage;
  const lockedStageValue =
    lockedStage !== undefined ? (question.values[lockedStage] ?? 0) : question.currentValue;
  const isPositiveResult =
    marking !== null && (marking.verdict === 'correct' || marking.points > 0);

  return (
    <div className="flex flex-col gap-3">
      {/* Header: category + clue progress */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal truncate">
          {question.category}
        </span>
        <span className="shrink-0 pixel-tag bg-ink-black px-2 py-0.5 font-pixel text-[9px] font-bold uppercase text-brand-gold tabular-nums leading-none">
          Clue {question.stageIndex + 1} of {question.totalClues}
        </span>
      </div>

      {/* 5-3-2-1 Arcade Value Ladder */}
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, question.values.length)}, minmax(0, 1fr))` }}
        aria-label="Clue point values"
      >
        {question.values.map((val, idx) => {
          const isLockedHere = isAnswerLocked && lockedStage === idx;
          const isCurrent = !isAnswerLocked && idx === question.stageIndex && phase === 'question_open';
          const isElapsed = idx < question.stageIndex;

          return (
            <div
              key={idx}
              className={[
                'flex flex-col items-center justify-center border-2 border-ink-black py-1.5 px-1 text-center transition-colors',
                isLockedHere
                  ? 'bg-brand-green text-ink-black shadow-[2px_2px_0_0_#090617]'
                  : isCurrent
                    ? 'bg-brand-gold text-ink-black -translate-y-0.5 shadow-[3px_3px_0_0_#090617]'
                    : isElapsed
                      ? 'bg-[#120d2d] text-pub-muted/40 line-through'
                      : 'bg-pub-elevated text-pub-muted',
              ].join(' ')}
            >
              <span className="font-pixel text-[9px] uppercase leading-none opacity-80">
                C{idx + 1}
              </span>
              <span className="font-display text-xl leading-tight tabular-nums">{val}</span>
            </div>
          );
        })}
      </div>

      {/* Clues on phone ONLY when showPromptOnPhones is enabled */}
      {showPromptOnPhones && question.clues.length > 0 ? (
        <ol className="flex flex-col gap-1.5 text-sm text-pub-ink">
          {question.clues.map((clue, idx) => {
            const isNewest = idx === question.clues.length - 1 && phase === 'question_open';
            return (
              <li
                key={idx}
                className={[
                  'border-2 border-ink-black px-3 py-2 leading-snug',
                  isNewest
                    ? 'bg-pub-elevated text-pub-ink border-l-[4px] border-l-brand-gold font-semibold'
                    : 'bg-[#161036] text-pub-muted',
                ].join(' ')}
              >
                <span className="font-pixel text-[10px] font-bold text-brand-gold mr-2 tabular-nums">
                  {question.values[idx] ?? 0}pt
                </span>
                {clue}
              </li>
            );
          })}
        </ol>
      ) : (
        phase === 'question_open' &&
        !isAnswerLocked && (
          <p className="pixel-well border-l-[4px] border-l-brand-teal px-3 py-2 text-xs text-pub-muted">
            Eyes on the big screen for each clue. You get{' '}
            <span className="font-bold text-brand-gold">one lock-in only</span> — earlier pays
            more.
          </p>
        )
      )}

      {/* Active input form when open and not yet locked */}
      {phase === 'question_open' && !locked && !isAnswerLocked && (
        <form onSubmit={(e) => void handleLock(e)} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`clues-input-${question.id}`} className="sr-only">
              Your answer
            </label>
            <input
              id={`clues-input-${question.id}`}
              type="text"
              value={text}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={200}
              onChange={(e) => handleChange(e.target.value)}
              onBlur={handleBlur}
              placeholder="Type your answer..."
              className="w-full min-h-12 pixel-well px-3.5 py-3 text-base font-bold text-pub-ink placeholder:font-medium placeholder:text-pub-muted/60 focus:outline-none"
            />
            <p className="text-[11px] text-pub-muted">
              Wait for more clues or lock in now. Any draft left at the final buzzer counts for{' '}
              {formatPts(question.values[question.values.length - 1] ?? 1)}.
            </p>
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
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submitting || text.trim() === ''}
          >
            {submitting
              ? 'Locking in...'
              : `Lock in for ${formatPts(question.currentValue)}`}
          </Button>
        </form>
      )}

      {/* Clear locked state WITHOUT right/wrong before reveal */}
      {phase !== 'question_revealed' && (isAnswerLocked || locked) && (
        <div
          className={[
            'pixel-frame-sm p-3.5 flex flex-col gap-2',
            isAnswerLocked
              ? 'bg-[#173b29] border-l-[6px] border-l-brand-green'
              : 'bg-[#1b1442]',
          ].join(' ')}
        >
          {isAnswerLocked ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-pixel text-[10px] font-bold uppercase text-brand-green">
                  <span aria-hidden="true">✓</span> Locked in
                </span>
                <span className="border border-ink-black bg-brand-green text-ink-black px-2 py-0.5 font-pixel text-[9px] font-bold tabular-nums leading-none">
                  Clue {(lockedStage ?? question.stageIndex) + 1} · {formatPts(lockedStageValue)}
                </span>
              </div>
              <div className="pixel-well px-3 py-2.5 text-base font-bold text-pub-ink break-words">
                {answer?.text}
              </div>
              <p className="text-xs text-pub-muted">
                Your single attempt is sealed. Keep watching — results at the reveal.
              </p>
            </>
          ) : (
            <>
              <div className="font-display text-base text-pub-ink">Answers are locked</div>
              <p className="text-xs text-pub-muted">
                No answer was submitted before time ran out. Watch the screen for the reveal.
              </p>
            </>
          )}
        </div>
      )}

      {/* Reveal state: canonical answer + this team's own result */}
      {phase === 'question_revealed' && reveal && (
        <div className="flex flex-col gap-3">
          <div className="pixel-frame-cream p-4">
            <span className="inline-block border border-ink-black bg-brand-pink px-2 py-0.5 font-pixel text-[9px] font-bold uppercase tracking-wider text-pub-ink">
              Answer
            </span>
            <div className="mt-1.5 font-display text-2xl text-ink-black leading-tight">
              {reveal.answer}
            </div>
            {reveal.explanation && (
              <p className="mt-1.5 text-xs font-medium text-ink-black/80 leading-relaxed">
                {reveal.explanation}
              </p>
            )}
          </div>

          {marking && (
            <div
              className={[
                'pixel-frame-sm p-3.5 flex flex-col gap-1.5',
                isPositiveResult
                  ? 'bg-[#173b29] border-l-[6px] border-l-brand-green'
                  : marking.verdict === 'wrong'
                    ? 'bg-[#361529] border-l-[6px] border-l-brand-red'
                    : 'bg-[#1b1442]',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={[
                    'font-display text-xl pixel-shadow',
                    isPositiveResult
                      ? 'text-brand-green'
                      : marking.verdict === 'wrong'
                        ? 'text-brand-red'
                        : 'text-pub-muted',
                  ].join(' ')}
                >
                  {isPositiveResult
                    ? 'Correct!'
                    : marking.verdict === 'wrong'
                      ? 'Not quite'
                      : 'No answer'}
                </span>
                <span
                  className={[
                    'font-pixel text-xs font-bold tabular-nums',
                    isPositiveResult ? 'text-brand-gold-bright' : 'text-pub-muted',
                  ].join(' ')}
                >
                  {marking.points > 0 ? `+${marking.points}` : '0'} / {marking.max} pts
                </span>
              </div>
              {answer?.text && (
                <div className="text-sm text-pub-ink">
                  Your answer: <span className="font-bold">&ldquo;{answer.text}&rdquo;</span>
                </div>
              )}
              {marking.detail && (
                <div className="text-xs text-pub-muted">
                  {marking.detail}
                  {marking.overridden ? ' · Host override' : ''}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
