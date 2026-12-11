/**
 * Map Pinpoint ("Pin Drop") Venue Display UI (`/display` and `/dev`).
 * Shows prompt + unlabelled map during play; at reveal plots the target,
 * geodesic distance bands, every team's pin, and ranked distances.
 * Owned by T11.
 */

import { formatDistanceKm } from '../../../shared/formats/map/logic';
import { greatCircleKm } from '../../../shared/util/geo';
import type { DisplayFormatProps } from '../contract';
import { MapCanvas, TEAM_PIN_COLOURS, type MapPinMarker } from './MapCanvas';

export function MapDisplay({
  question,
  phase,
  reveal,
  teamStatuses,
  teamResults,
}: DisplayFormatProps<'map'>) {
  const isRevealed = phase === 'question_revealed' && reveal !== null;
  const sortedBands = [...question.bands].sort((a, b) => a.maxKm - b.maxKm);

  const rankedResults =
    isRevealed && reveal && teamResults
      ? teamResults
          .map((result, idx) => {
            const pin = result.answer?.pin ?? null;
            const distanceKm = pin ? greatCircleKm(pin, reveal.target) : null;
            const colour = TEAM_PIN_COLOURS[idx % TEAM_PIN_COLOURS.length];
            return { result, pin, distanceKm, colour };
          })
          .sort((a, b) => {
            if (a.distanceKm === null && b.distanceKm === null) return 0;
            if (a.distanceKm === null) return 1;
            if (b.distanceKm === null) return -1;
            return a.distanceKm - b.distanceKm;
          })
      : [];

  const markers: MapPinMarker[] = rankedResults
    .filter((entry) => entry.pin !== null)
    .map((entry) => ({
      id: entry.result.teamId,
      label: entry.result.teamName,
      coords: entry.pin!,
      colour: entry.colour,
      detail:
        entry.distanceKm !== null ? formatDistanceKm(entry.distanceKm) : undefined,
    }));

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="pixel-tag bg-brand-teal text-ink-black px-2.5 py-0.5 font-pixel text-[10px] font-bold uppercase tracking-wider -rotate-1">
          Pin Drop
        </span>
        {sortedBands.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-pub-muted tabular-nums">
            {sortedBands.map((band) => (
              <span
                key={`${band.maxKm}-${band.points}`}
                className="pixel-tag bg-[#120d2d] px-2.5 py-0.5 font-mono text-xs font-bold"
              >
                ≤{formatDistanceKm(band.maxKm)}{' '}
                <strong className="text-brand-gold">{band.points}pt</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="font-display text-xl lg:text-2xl text-pub-ink pixel-shadow leading-tight">
          {question.prompt}
        </p>
        {isRevealed && reveal && (
          <span className="pixel-ribbon bg-brand-green text-ink-black px-3.5 py-1 font-display text-base lg:text-lg rotate-1">
            {reveal.targetLabel}
          </span>
        )}
      </div>

      <MapCanvas
        view={isRevealed && reveal ? reveal.view : question.view}
        target={isRevealed && reveal ? reveal.target : null}
        targetLabel={isRevealed && reveal ? reveal.targetLabel : undefined}
        bands={isRevealed && reveal ? reveal.bands : undefined}
        markers={markers}
      />

      {isRevealed && reveal ? (
        <div className="pixel-well p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-green">
              Target: {reveal.targetLabel}
            </span>
            <span className="font-mono text-xs text-pub-muted tabular-nums">
              {reveal.target.lat.toFixed(2)}°, {reveal.target.lng.toFixed(2)}°
            </span>
          </div>
          {rankedResults.length > 0 ? (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {rankedResults.map(({ result, distanceKm, colour }) => {
                const pointsClass =
                  result.marking.verdict === 'correct'
                    ? 'text-brand-green'
                    : result.marking.verdict === 'partial'
                      ? 'text-brand-gold'
                      : 'text-pub-muted';
                return (
                  <li
                    key={result.teamId}
                    className="flex items-center justify-between gap-2 pixel-frame-sm bg-pub-elevated px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3.5 w-3.5 shrink-0 border-2 border-ink-black"
                        style={{
                          backgroundColor: distanceKm !== null ? colour : '#52497a',
                        }}
                      />
                      <span className="font-bold text-pub-ink truncate">
                        {result.teamName}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="font-mono text-xs font-semibold text-pub-muted">
                        {distanceKm !== null
                          ? `${formatDistanceKm(distanceKm)} away`
                          : 'No pin'}
                      </span>
                      <span className={['font-display text-lg pixel-shadow', pointsClass].join(' ')}>
                        +{result.marking.points}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-pub-muted">No teams in room.</p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {teamStatuses.map((status) => (
            <span
              key={status.teamId}
              className={[
                'pixel-tag px-3 py-1 text-xs font-bold transition-colors',
                status.locked
                  ? 'bg-brand-green text-ink-black'
                  : 'bg-[#17113b] text-pub-muted',
              ].join(' ')}
            >
              {status.teamName} · {status.locked ? 'Pinned' : 'Aiming'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
