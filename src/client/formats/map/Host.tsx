/**
 * Map Pinpoint ("Pin Drop") Host Console UI (`/host` and `/dev`).
 * Shows the authoritative target, live map preview with distance bands,
 * and a sorted table of team distances, points, and one-tap overrides.
 * Owned by T11.
 */

import { formatDistanceKm, scoreDistance } from '../../../shared/formats/map/logic';
import { greatCircleKm } from '../../../shared/util/geo';
import type { HostFormatProps } from '../contract';
import { MapCanvas, TEAM_PIN_COLOURS, type MapPinMarker } from './MapCanvas';

export function MapHost({
  question,
  teams,
  answers,
  markings,
  phase,
  onOverride,
}: HostFormatProps<'map'>) {
  const canOverride = phase === 'question_locked' || phase === 'question_revealed';
  const sortedBands = [...question.bands].sort((a, b) => a.maxKm - b.maxKm);
  const maxPoints =
    sortedBands.length > 0 ? Math.max(...sortedBands.map((b) => b.points)) : 0;

  const overrideChoices = Array.from(
    new Set([...sortedBands.map((b) => b.points), 0]),
  ).sort((a, b) => b - a);

  const rows = teams
    .map((team, idx) => {
      const answer = answers[team.id];
      const marking = markings[team.id];
      const pin = answer?.pin ?? null;
      const distanceKm = pin ? greatCircleKm(pin, question.target) : null;
      const projectedPoints =
        distanceKm !== null ? scoreDistance(distanceKm, question.bands) : 0;
      const colour = TEAM_PIN_COLOURS[idx % TEAM_PIN_COLOURS.length];
      return { team, answer, marking, pin, distanceKm, projectedPoints, colour };
    })
    .sort((a, b) => {
      if (a.distanceKm === null && b.distanceKm === null) return 0;
      if (a.distanceKm === null) return 1;
      if (b.distanceKm === null) return -1;
      return a.distanceKm - b.distanceKm;
    });

  const markers: MapPinMarker[] = rows
    .filter((row) => row.pin !== null)
    .map((row) => ({
      id: row.team.id,
      label: row.team.name,
      coords: row.pin!,
      colour: row.colour,
      detail: row.distanceKm !== null ? formatDistanceKm(row.distanceKm) : undefined,
    }));

  const viewSummary =
    typeof question.view === 'string'
      ? question.view === 'australia'
        ? 'Australia'
        : 'World'
      : 'Custom bounds';

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="pixel-well border-l-[4px] border-l-brand-green p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-pixel text-[9px] uppercase tracking-wider text-brand-green font-bold">
              Target ({viewSummary})
            </span>
            <div className="font-display text-xl text-pub-ink pixel-shadow">
              {question.targetLabel}
            </div>
          </div>
          <span className="text-xs font-mono text-pub-muted tabular-nums">
            {question.target.lat.toFixed(4)}, {question.target.lng.toFixed(4)}
          </span>
        </div>

        {sortedBands.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-pub-muted tabular-nums">
            {sortedBands.map((band) => (
              <span
                key={`${band.maxKm}-${band.points}`}
                className="border border-ink-black bg-pub-surface px-2 py-0.5 font-mono font-semibold"
              >
                ≤{formatDistanceKm(band.maxKm)} →{' '}
                <strong className="text-brand-gold">{band.points}</strong>
              </span>
            ))}
          </div>
        )}

        {question.hostNote && (
          <p className="mt-2 text-xs text-pub-muted border-t-2 border-ink-black pt-2">
            {question.hostNote}
          </p>
        )}
      </div>

      <MapCanvas
        view={question.view}
        target={question.target}
        targetLabel={question.targetLabel}
        bands={question.bands}
        markers={markers}
      />

      <div className="overflow-x-auto border-2 border-ink-black bg-[#110c2b]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b-2 border-ink-black bg-pub-surface font-pixel text-[9px] uppercase tracking-wider text-pub-muted">
              <th className="px-2.5 py-2 font-bold">Team</th>
              <th className="px-2 py-2 font-bold text-right">Dist</th>
              <th className="px-2 py-2 font-bold text-right">Pts</th>
              <th className="px-2.5 py-2 font-bold text-right">Override</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-ink-black">
            {rows.map(({ team, answer, marking, distanceKm, projectedPoints, colour }) => {
              const shownPoints = marking ? marking.points : projectedPoints;
              const shownMax = marking ? marking.max : maxPoints;
              const statusLabel = answer?.locked
                ? 'Locked'
                : answer?.pin
                  ? 'Draft'
                  : 'No pin';

              return (
                <tr key={team.id} className="hover:bg-pub-elevated/60">
                  <td className="px-2.5 py-2 max-w-[140px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-3 w-3 border border-ink-black shrink-0"
                        style={{
                          backgroundColor: distanceKm !== null ? colour : '#52497a',
                        }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-pub-ink truncate">
                          {team.name}
                        </div>
                        <div className="text-[10px] text-pub-muted">
                          {statusLabel}
                          {team.awayCount > 0 ? ` · left ×${team.awayCount}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-pub-ink whitespace-nowrap">
                    {distanceKm !== null ? formatDistanceKm(distanceKm) : '—'}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                    <span
                      className={
                        shownPoints >= shownMax && shownMax > 0
                          ? 'font-semibold text-brand-green'
                          : shownPoints > 0
                            ? 'font-semibold text-brand-gold'
                            : 'text-pub-muted'
                      }
                    >
                      {marking || phase !== 'question_open'
                        ? `${shownPoints}/${shownMax}`
                        : `~${shownPoints}/${shownMax}`}
                    </span>
                    {marking?.overridden && (
                      <span className="ml-1 text-[10px] uppercase text-brand-teal">
                        ovr
                      </span>
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {overrideChoices.map((pts) => {
                        const isOverriddenActive =
                          marking?.overridden && marking.points === pts;
                        return (
                          <button
                            key={pts}
                            type="button"
                            disabled={!canOverride}
                            title={
                              canOverride
                                ? `Override ${team.name} to ${pts} points`
                                : 'Lock answers before overriding markings'
                            }
                            onClick={() => onOverride(team.id, pts)}
                            className={[
                              'h-6 min-w-6 px-1.5 border border-ink-black font-pixel text-[10px] font-bold tabular-nums cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                              isOverriddenActive
                                ? 'bg-brand-green text-ink-black'
                                : 'bg-pub-surface text-pub-muted hover:text-pub-ink hover:bg-pub-elevated',
                            ].join(' ')}
                            aria-label={`Override ${team.name} to ${pts} points`}
                          >
                            {pts}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
