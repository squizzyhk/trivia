/**
 * Chronology ("Timeline") Team controller UI (`/play` and `/dev`).
 *
 * Supports touch/pointer drag-and-drop via `@dnd-kit/core` + `@dnd-kit/sortable`
 * as well as accessible Up/Down reorder buttons on every item.
 */

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getInSequenceIds } from '../../../shared/formats/chrono/logic';
import type { Verdict } from '../../../shared/formats/contract';
import { Button } from '../../components/Button';
import type { TeamFormatProps } from '../contract';

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isPermutationOf(order: readonly string[], validIds: ReadonlySet<string>): boolean {
  if (order.length !== validIds.size) return false;
  const seen = new Set<string>();
  for (const id of order) {
    if (!validIds.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === validIds.size;
}

function verdictStyle(verdict: Verdict): {
  border: string;
  bg: string;
  text: string;
  label: string;
} {
  switch (verdict) {
    case 'correct':
      return {
        border: 'border-l-[6px] border-l-brand-green',
        bg: 'bg-[#173b29]',
        text: 'text-brand-green',
        label: 'Spot on!',
      };
    case 'partial':
      return {
        border: 'border-l-[6px] border-l-brand-gold',
        bg: 'bg-[#35260e]',
        text: 'text-brand-gold-bright',
        label: 'Close!',
      };
    case 'wrong':
      return {
        border: 'border-l-[6px] border-l-brand-red',
        bg: 'bg-[#361529]',
        text: 'text-brand-red',
        label: 'Out of order',
      };
    case 'none':
      return {
        border: '',
        bg: 'bg-[#1b1442]',
        text: 'text-pub-muted',
        label: 'No order submitted',
      };
  }
}

interface SortableItemRowProps {
  id: string;
  index: number;
  total: number;
  label: string;
  locked: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

function SortableItemRow({
  id,
  index,
  total,
  label,
  locked,
  onMoveUp,
  onMoveDown,
}: SortableItemRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: locked });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-chrono-item-id={id}
      className={[
        'relative flex items-center gap-2 pixel-frame-sm px-2.5 py-2 transition-colors',
        isDragging
          ? 'z-20 bg-[#3d2d94] ![box-shadow:inset_0_0_0_2px_#ffd426,5px_5px_0_0_#090617]'
          : locked
            ? 'bg-[#1d154a] opacity-85'
            : 'bg-pub-elevated hover:bg-[#382985]',
      ].join(' ')}
    >
      {/* Draggable grip + rank + label region (touch-none for smooth mobile drag) */}
      <div
        {...attributes}
        {...listeners}
        aria-label={locked ? `${index + 1}. ${label}` : `Drag to reorder: ${label}`}
        className={[
          'flex min-w-0 flex-1 items-center gap-2 py-1 pr-1 select-none',
          locked ? 'cursor-default' : 'touch-none cursor-grab active:cursor-grabbing',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'flex shrink-0 items-center justify-center',
            locked ? 'text-pub-muted/40' : 'text-brand-gold/80',
          ].join(' ')}
        >
          <svg
            width="10"
            height="16"
            viewBox="0 0 10 16"
            fill="currentColor"
            data-pixel-art="true"
            className="block"
          >
            <rect x="1" y="1" width="3" height="3" />
            <rect x="6" y="1" width="3" height="3" />
            <rect x="1" y="6" width="3" height="3" />
            <rect x="6" y="6" width="3" height="3" />
            <rect x="1" y="11" width="3" height="3" />
            <rect x="6" y="11" width="3" height="3" />
          </svg>
        </span>

        <span className="flex h-6 w-6 shrink-0 items-center justify-center border-2 border-ink-black bg-ink-black font-pixel text-[10px] font-bold tabular-nums text-brand-gold">
          {index + 1}
        </span>

        <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-pub-ink">
          {label}
        </span>
      </div>

      {/* Explicit Up / Down D-pad reorder buttons */}
      <div className="flex shrink-0 flex-col items-center gap-1">
        <button
          type="button"
          disabled={locked || index === 0}
          aria-label={`Move ${label} up`}
          title="Move earlier"
          onClick={onMoveUp}
          className="pixel-btn-sm flex h-7 w-9 items-center justify-center bg-[#231954] text-sm font-bold leading-none text-brand-gold cursor-pointer hover:bg-brand-gold hover:text-ink-black disabled:opacity-30 disabled:cursor-not-allowed select-none"
        >
          ↑
        </button>
        <button
          type="button"
          disabled={locked || index === total - 1}
          aria-label={`Move ${label} down`}
          title="Move later"
          onClick={onMoveDown}
          className="pixel-btn-sm flex h-7 w-9 items-center justify-center bg-[#231954] text-sm font-bold leading-none text-brand-gold cursor-pointer hover:bg-brand-gold hover:text-ink-black disabled:opacity-30 disabled:cursor-not-allowed select-none"
        >
          ↓
        </button>
      </div>
    </li>
  );
}

export function ChronoTeam({
  question,
  answer,
  phase,
  reveal,
  marking,
  locked,
  onDraft,
  onLock,
}: TeamFormatProps<'chrono'>) {
  const dndId = useId();

  const defaultOrder = useMemo(
    () => question.items.map((item) => item.id),
    [question.items],
  );
  const validIds = useMemo(() => new Set(defaultOrder), [defaultOrder]);
  const byId = useMemo(
    () => new Map(question.items.map((item) => [item.id, item])),
    [question.items],
  );

  const initialOrder =
    answer?.order && isPermutationOf(answer.order, validIds)
      ? answer.order
      : defaultOrder;

  const [order, setOrder] = useState<string[]>(initialOrder);
  const [submittingLock, setSubmittingLock] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const prevQuestionIdRef = useRef(question.id);
  const inFlightDraftsRef = useRef(0);

  // Sync local order when question changes, team switches (/dev), reconnect restores state, or reset occurs.
  const answerOrderKey = answer?.order ? answer.order.join('\u0000') : '';
  useEffect(() => {
    const questionChanged = prevQuestionIdRef.current !== question.id;
    prevQuestionIdRef.current = question.id;

    if (questionChanged) {
      inFlightDraftsRef.current = 0;
      setSubmittingLock(false);
      setSubmitError(null);
    }

    if (!questionChanged && inFlightDraftsRef.current > 0) {
      return;
    }

    const next =
      answer?.order && isPermutationOf(answer.order, validIds)
        ? answer.order
        : defaultOrder;

    setOrder((prev) => (sameOrder(prev, next) ? prev : [...next]));
    if (locked) {
      setSubmitError(null);
    }
  }, [question.id, answerOrderKey, answer?.order, validIds, defaultOrder, locked]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const applyNewOrder = (next: string[]) => {
    if (locked) return;
    setOrder(next);
    setSubmitError(null);
    inFlightDraftsRef.current += 1;
    void onDraft({ order: next }).finally(() => {
      inFlightDraftsRef.current = Math.max(0, inFlightDraftsRef.current - 1);
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (locked) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = order.indexOf(String(active.id));
    const newIndex = order.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    applyNewOrder(arrayMove(order, oldIndex, newIndex));
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (locked) return;
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    applyNewOrder(arrayMove(order, index, target));
  };

  const handleLock = async () => {
    if (locked || submittingLock) return;
    setSubmittingLock(true);
    setSubmitError(null);
    try {
      const ack = await onLock({ order });
      if (!ack.ok) {
        setSubmitError(ack.error);
      }
    } finally {
      setSubmittingLock(false);
    }
  };

  // Reveal view
  if (phase === 'question_revealed' && reveal) {
    const revealById = new Map(reveal.correctOrder.map((item) => [item.id, item]));
    const sortById = new Map(reveal.correctOrder.map((item) => [item.id, item.sortValue]));
    const submittedOrder =
      answer?.order && answer.order.length === reveal.correctOrder.length
        ? answer.order
        : null;
    const inSeqIds = submittedOrder
      ? getInSequenceIds(submittedOrder, sortById)
      : new Set<string>();
    const badge = marking ? verdictStyle(marking.verdict) : null;

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 font-pixel text-[10px] uppercase text-brand-gold">
          <span>Timeline · Reveal</span>
          <span className="text-brand-teal">Max {question.maxPoints} pts</span>
        </div>

        <p className="text-sm font-bold leading-snug text-pub-ink">{question.prompt}</p>

        {marking && badge && (
          <div
            className={[
              'flex items-center justify-between gap-3 pixel-frame-sm px-3.5 py-2.5',
              badge.border,
              badge.bg,
            ].join(' ')}
          >
            <div className="min-w-0">
              <div className={['font-display text-xl leading-tight pixel-shadow', badge.text].join(' ')}>
                {badge.label}
              </div>
              {marking.detail && (
                <div className="mt-0.5 text-xs text-pub-ink/85">{marking.detail}</div>
              )}
            </div>
            <div className="shrink-0 font-display text-2xl tabular-nums text-brand-gold-bright pixel-shadow">
              {marking.points}
              <span className="text-xs font-pixel text-pub-muted [text-shadow:none]">/{marking.max}</span>
            </div>
          </div>
        )}

        {/* Correct timeline */}
        <div className="pixel-well border-l-[4px] border-l-brand-gold p-3">
          <div className="mb-2 flex items-center justify-between font-pixel text-[9px] font-bold uppercase tracking-wider text-brand-gold">
            <span>Correct order</span>
            <span>Earliest → Latest</span>
          </div>
          <ol className="flex flex-col gap-1.5">
            {reveal.correctOrder.map((item, idx) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2.5 border border-ink-black bg-pub-surface px-2.5 py-1.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-4 shrink-0 font-pixel text-[10px] text-pub-muted">
                    {idx + 1}.
                  </span>
                  <span className="font-semibold leading-snug text-pub-ink break-words">{item.label}</span>
                </span>
                <span className="shrink-0 border border-ink-black bg-stage-cream text-ink-black px-2 py-0.5 font-pixel text-[10px] font-bold tabular-nums">
                  {item.displayDate}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* Team's submitted order with LIS in-sequence indicators */}
        {submittedOrder && (
          <div className="pixel-well p-3">
            <div className="mb-2 flex items-center justify-between font-pixel text-[9px] uppercase tracking-wider text-pub-muted">
              <span>Your order</span>
              <span>In-order run highlighted</span>
            </div>
            <ol className="flex flex-col gap-1">
              {submittedOrder.map((id, idx) => {
                const item = revealById.get(id);
                const inSeq = inSeqIds.has(id);
                return (
                  <li
                    key={id}
                    className={[
                      'flex items-center justify-between gap-2 border border-ink-black px-2.5 py-1.5 text-xs',
                      inSeq
                        ? 'bg-[#173b29] text-pub-ink border-l-[3px] border-l-brand-green'
                        : 'bg-[#361529] text-pub-ink/90 border-l-[3px] border-l-brand-red',
                    ].join(' ')}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={[
                          'shrink-0 font-pixel text-[10px] font-bold',
                          inSeq ? 'text-brand-green' : 'text-brand-red',
                        ].join(' ')}
                      >
                        {idx + 1}.
                      </span>
                      <span className="truncate font-semibold">{item?.label ?? id}</span>
                    </span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-pub-muted">
                      {item?.displayDate ?? ''}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    );
  }

  // Open & Locked play view
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 font-pixel text-[10px] uppercase">
        <span className="font-bold text-brand-gold">Timeline</span>
        <span className="text-brand-teal">Up to {question.maxPoints} pts</span>
      </div>

      <p className="text-base font-bold leading-snug text-pub-ink">{question.prompt}</p>

      <p className="text-xs text-pub-muted">
        {locked
          ? phase === 'question_locked'
            ? 'Time is up — waiting for the reveal.'
            : 'Order locked in — waiting for other tables.'
          : 'Drag items or use ↑ ↓ buttons. Earliest at the top.'}
      </p>

      {/* Earliest marker */}
      <div className="flex items-center gap-2 font-pixel text-[10px] font-bold uppercase tracking-wider">
        <span className="inline-flex h-6 items-center pixel-tag bg-brand-teal text-ink-black px-2.5">
          ▲ Earliest
        </span>
        <span className="h-[3px] flex-1 bg-brand-teal/40" />
      </div>

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2" aria-label="Chronological order from earliest to latest">
            {order.map((id, idx) => (
              <SortableItemRow
                key={id}
                id={id}
                index={idx}
                total={order.length}
                label={byId.get(id)?.label ?? id}
                locked={locked}
                onMoveUp={() => handleMove(idx, -1)}
                onMoveDown={() => handleMove(idx, 1)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      {/* Latest marker */}
      <div className="flex items-center gap-2 font-pixel text-[10px] font-bold uppercase tracking-wider">
        <span className="inline-flex h-6 items-center pixel-tag bg-brand-pink text-pub-ink px-2.5">
          ▼ Latest
        </span>
        <span className="h-[3px] flex-1 bg-brand-pink/40" />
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
        disabled={locked || submittingLock}
        onClick={() => void handleLock()}
      >
        {locked ? 'Order locked in ✓' : submittingLock ? 'Locking in…' : 'Lock in order'}
      </Button>
    </div>
  );
}
