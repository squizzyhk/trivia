/**
 * Classic ("Quick Squiz") Team controller UI (`/play` and `/dev`).
 *
 * Phone-proofing & mobile ergonomics:
 * - Question prompt is hidden on phones unless `showPromptOnPhones` is enabled.
 * - Input font size is >= 16px (`text-lg` / 18px) to prevent iOS Safari auto-zoom.
 * - Debounced live draft sync ensures whatever is on screen counts if the clock expires.
 * - Compact vertical layout keeps the Lock in button reachable at 360x640 with a keyboard open.
 */

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MAX_CLASSIC_ANSWER_LENGTH } from '../../../shared/formats/classic/logic';
import { Button } from '../../components/Button';
import type { TeamFormatProps } from '../contract';

const DRAFT_DEBOUNCE_MS = 180;

export function ClassicTeam({
  question,
  answer,
  phase,
  reveal,
  marking,
  showPromptOnPhones,
  locked,
  onDraft,
  onLock,
}: TeamFormatProps<'classic'>) {
  const [text, setText] = useState<string>(answer?.text ?? '');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightDraftsRef = useRef<number>(0);
  const prevIncomingRef = useRef<string>(answer?.text ?? '');
  const prevQuestionIdRef = useRef<string>(question.id);

  // Clean up any pending draft timer on unmount.
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  // Sync local input when switching questions, locking, or switching teams/resetting in /dev,
  // without clobbering actively typed or in-flight drafts when an earlier server echo arrives.
  useEffect(() => {
    const incoming = answer?.text ?? '';
    const questionChanged = prevQuestionIdRef.current !== question.id;

    if (questionChanged) {
      prevQuestionIdRef.current = question.id;
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      inFlightDraftsRef.current = 0;
      prevIncomingRef.current = incoming;
      setText(incoming);
      setError(null);
      setSubmitting(false);
      return;
    }

    if (locked) {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      prevIncomingRef.current = incoming;
      setText(incoming);
      setError(null);
      return;
    }

    if (incoming !== prevIncomingRef.current) {
      prevIncomingRef.current = incoming;
      if (debounceRef.current === null && inFlightDraftsRef.current === 0) {
        setText(incoming);
      }
    }
  }, [answer?.text, locked, question.id]);

  const handleChange = (next: string) => {
    if (locked) return;
    setText(next);
    setError(null);

    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      inFlightDraftsRef.current += 1;
      void onDraft({ text: next }).finally(() => {
        inFlightDraftsRef.current = Math.max(0, inFlightDraftsRef.current - 1);
      });
    }, DRAFT_DEBOUNCE_MS);
  };

  const handleLockIn = async (e?: FormEvent) => {
    e?.preventDefault();
    if (locked || submitting) return;

    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    setSubmitting(true);
    setError(null);
    try {
      const ack = await onLock({ text });
      if (!ack.ok) {
        setError(ack.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isRevealed = phase === 'question_revealed' && reveal !== null;
  const submittedText = (answer?.text ?? text).trim();
  const teamLockedEarly = phase === 'question_open' && Boolean(answer?.locked);

  return (
    <div className="flex flex-col gap-3">
      {/* Header stamp */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-pink">
          Quick Squiz{question.category ? ` · ${question.category}` : ''}
        </span>
        <span className="pixel-tag bg-brand-gold text-ink-black px-2 py-0.5 font-pixel text-[10px] font-bold uppercase tabular-nums leading-none">
          {question.points} {question.points === 1 ? 'pt' : 'pts'}
        </span>
      </div>

      {/* Prompt (eyes-up by default) */}
      {showPromptOnPhones ? (
        <p className="pixel-well border-l-[4px] border-l-brand-gold px-3.5 py-3 text-base font-bold leading-snug text-pub-ink">
          {question.prompt}
        </p>
      ) : (
        <div className="pixel-well border-l-[4px] border-l-brand-teal px-3.5 py-2.5">
          <p className="font-display text-base text-brand-teal">Eyes on the big screen</p>
          <p className="mt-0.5 text-xs text-pub-muted">
            {locked
              ? 'Answers are locked in.'
              : 'Type your short answer and lock it in before time runs out.'}
          </p>
        </div>
      )}

      {/* Answer input form (open & locked states) */}
      {!isRevealed && (
        <form onSubmit={(e) => void handleLockIn(e)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-gold">
              Your answer
            </span>
            <input
              type="text"
              value={text}
              disabled={locked || submitting}
              maxLength={MAX_CLASSIC_ANSWER_LENGTH}
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="done"
              onChange={(e) => handleChange(e.target.value)}
              placeholder="Type your answer…"
              className="w-full min-h-12 pixel-well px-3.5 py-3 text-lg font-bold leading-snug text-pub-ink placeholder:font-medium placeholder:text-pub-muted/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3 py-2 text-xs font-semibold text-[#ff9bb0]"
            >
              {error}
            </div>
          )}

          {locked ? (
            <div className="pixel-frame-sm bg-[#173b29] border-l-[6px] border-l-brand-green px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-green">
                  {teamLockedEarly ? 'Locked in' : 'Answers locked'}
                </span>
                <span className="text-xs font-medium text-pub-muted">Waiting for reveal…</span>
              </div>
              <div className="mt-1.5 font-display text-xl text-pub-ink pixel-shadow break-words">
                {submittedText || (
                  <span className="italic font-sans text-sm text-pub-muted [text-shadow:none]">
                    No answer submitted
                  </span>
                )}
              </div>
            </div>
          ) : (
            <>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting}
              >
                {submitting ? 'Locking in…' : 'Lock in'}
              </Button>
              <p className="text-center text-xs text-pub-muted">
                Drafts auto-save — whatever is on screen counts at time up.
              </p>
            </>
          )}
        </form>
      )}

      {/* Reveal result */}
      {isRevealed && (
        <div className="flex flex-col gap-3">
          {marking && (
            <div
              className={[
                'pixel-frame-sm px-4 py-3',
                marking.verdict === 'correct'
                  ? 'bg-[#173b29] border-l-[6px] border-l-brand-green'
                  : marking.verdict === 'wrong'
                    ? 'bg-[#361529] border-l-[6px] border-l-brand-red'
                    : 'bg-[#1b1442]',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={[
                    'font-display text-xl uppercase tracking-wide pixel-shadow',
                    marking.verdict === 'correct'
                      ? 'text-brand-green'
                      : marking.verdict === 'wrong'
                        ? 'text-brand-red'
                        : 'text-pub-muted',
                  ].join(' ')}
                >
                  {marking.verdict === 'correct'
                    ? 'Correct!'
                    : marking.verdict === 'wrong'
                      ? 'Not quite'
                      : 'No answer'}
                </span>
                <span className="font-pixel text-sm font-bold tabular-nums text-brand-gold-bright">
                  +{marking.points} / {marking.max}
                </span>
              </div>
              {marking.overridden && (
                <p className="mt-1 font-pixel text-[9px] uppercase text-brand-gold">
                  Updated by host
                </p>
              )}
              <div className="mt-2 border-t-2 border-ink-black pt-2 text-xs text-pub-muted">
                <span>Your answer: </span>
                <span className="font-bold text-pub-ink">{submittedText || '—'}</span>
              </div>
            </div>
          )}

          <div className="pixel-frame-cream px-4 py-3">
            <span className="inline-block border border-ink-black bg-brand-gold px-2 py-0.5 font-pixel text-[9px] font-bold uppercase tracking-wider text-ink-black">
              Answer
            </span>
            <div className="mt-1.5 font-display text-2xl text-ink-black break-words">
              {reveal.answer}
            </div>
            {reveal.explanation && (
              <p className="mt-1.5 text-sm font-medium leading-snug text-ink-black/80">
                {reveal.explanation}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
