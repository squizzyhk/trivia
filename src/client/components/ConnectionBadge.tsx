/**
 * Shared ConnectionBadge component — preserves frozen T01 prop contract.
 * Sharp retro LED signal block replacing generic rounded-full status pills.
 */

import type { ConnectionStatus } from '../lib/useRoom';

export interface ConnectionBadgeProps {
  status: ConnectionStatus;
  /** When true, renders the status lamp only (useful in tight phone headers). */
  compact?: boolean;
  className?: string;
}

const STATUS_META: Record<
  ConnectionStatus,
  { dot: string; bg: string; text: string; label: string }
> = {
  idle: {
    dot: 'bg-pub-muted',
    bg: 'bg-pub-surface',
    text: 'text-pub-muted',
    label: 'Offline',
  },
  connecting: {
    dot: 'bg-brand-gold pixel-lamp-blink',
    bg: 'bg-[#35260e]',
    text: 'text-brand-gold-bright',
    label: 'Connecting',
  },
  live: {
    dot: 'bg-brand-green',
    bg: 'bg-[#132f23]',
    text: 'text-brand-green',
    label: 'Live',
  },
  reconnecting: {
    dot: 'bg-brand-amber pixel-lamp-blink',
    bg: 'bg-[#3b2109]',
    text: 'text-brand-gold-bright',
    label: 'Reconnecting',
  },
  error: {
    dot: 'bg-brand-red',
    bg: 'bg-[#3c1121]',
    text: 'text-brand-red',
    label: 'Disconnected',
  },
};

export function ConnectionBadge({
  status,
  compact = false,
  className = '',
}: ConnectionBadgeProps) {
  const meta = STATUS_META[status];
  return (
    <span
      role="status"
      aria-label={`Connection status: ${meta.label}`}
      title={meta.label}
      data-status={status}
      className={[
        'inline-flex items-center pixel-tag font-pixel uppercase tracking-wider select-none leading-none',
        compact ? 'p-1.5' : 'gap-2 px-2.5 py-1.5 text-[10px]',
        meta.bg,
        meta.text,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        className={['h-2.5 w-2.5 border border-ink-black shrink-0', meta.dot].join(' ')}
        aria-hidden="true"
      />
      {!compact && <span>{meta.label}</span>}
    </span>
  );
}
