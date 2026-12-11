/**
 * Host scorecard download. Points and standings only — not the answer key.
 */

import { BRAND } from '../../shared/brand';
import type { HostView } from '../../shared/types';

export interface NightExport {
  product: string;
  tagline: string;
  roomCode: string;
  nightId: string;
  nightTitle: string;
  venue: string;
  phase: string;
  revision: number;
  exportedAt: string;
  leaderboard: HostView['leaderboard'];
  adjustments: HostView['adjustments'];
  scorecard: HostView['scorecard'];
  teams: { id: string; name: string; connected: boolean }[];
}

export function buildNightExport(view: HostView, exportedAt: string): NightExport {
  return {
    product: BRAND.name,
    tagline: BRAND.tagline,
    roomCode: view.roomCode,
    nightId: view.nightId,
    nightTitle: view.nightTitle,
    venue: view.venue,
    phase: view.phase,
    revision: view.revision,
    exportedAt,
    leaderboard: view.leaderboard,
    adjustments: view.adjustments,
    scorecard: view.scorecard,
    teams: view.teams.map((team) => ({
      id: team.id,
      name: team.name,
      connected: team.connected,
    })),
  };
}

function fileStamp(iso: string): string {
  return iso.slice(0, 16).replace(/[:T]/g, '');
}

/** Trigger a JSON download in the browser. No-op outside a document. */
export function downloadNightExport(view: HostView, now = new Date()): void {
  if (typeof document === 'undefined') return;
  try {
    const exportedAt = now.toISOString();
    const payload = buildNightExport(view, exportedAt);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${BRAND.name.toLowerCase()}-${view.roomCode.toLowerCase()}-${fileStamp(exportedAt)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch {
    // Download APIs unavailable.
  }
}
