/**
 * Unlabelled offline SVG map canvas powered by d3-geo, topojson-client, and world-atlas.
 * Supports tap-to-place and drag-to-adjust with finger-offset elevation on touch devices,
 * plus geodesic distance band rings and multi-team pins at reveal.
 * Owned by T11.
 */

import type React from 'react';
import { useId, useMemo, useRef, useState } from 'react';
import type {
  DistanceBand,
  LatLng,
  MapViewSpec,
} from '../../../shared/formats/map/types';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  buildBandRingPaths,
  buildGeodesicLinePath,
  createMapProjection,
  getCachedViewPaths,
  invertSvgPoint,
  projectLatLng,
} from './projection';

export {
  MAP_HEIGHT,
  MAP_WIDTH,
  createMapProjection,
  invertSvgPoint,
  projectLatLng,
};

/** High-contrast arcade team pin palette (lime #3ce856 is reserved for the true target). */
export const TEAM_PIN_COLOURS = [
  '#ffd426', // marquee gold
  '#36d9ff', // electric cyan
  '#ff3b9a', // hot magenta
  '#ff9214', // arcade tangerine
  '#a87dff', // pixel violet
  '#fff4d6', // cream
  '#18e6d5', // spotlight teal
  '#ff6fd8', // bubblegum pink
] as const;

/** Upward CSS pixel offset applied for touch dragging so the pin sits cleanly above the fingertip. */
const TOUCH_FINGER_OFFSET_CSS_PX = 32;

export interface MapPinMarker {
  id: string;
  label: string;
  coords: LatLng;
  colour?: string;
  /** Optional short distance/score badge shown beside the label at reveal. */
  detail?: string;
}

export interface MapCanvasProps {
  view: MapViewSpec;
  /** Interactive pin currently being placed by a team. */
  pin?: LatLng | null;
  /** True target location (only supplied at reveal or in Host view). */
  target?: LatLng | null;
  /** Human-readable place name rendered beside `target` at reveal or in Host view. */
  targetLabel?: string;
  /** Scoring distance bands rendered as geodesic rings around `target`. */
  bands?: readonly DistanceBand[];
  /** Additional labelled markers (e.g. every team's pin at reveal). */
  markers?: MapPinMarker[];
  /** Draw great-circle connecting lines from pins to `target` (default true when `target` is shown). */
  showConnectingLines?: boolean;
  /** When provided, tapping/dragging updates coordinates. */
  onPick?: (coords: LatLng) => void;
  /** Optional callback fired when the user releases the pointer after tapping or dragging. */
  onDragEnd?: (coords: LatLng) => void;
  disabled?: boolean;
  className?: string;
}

interface DragOverlayState {
  pointerId: number;
  pointerType: string;
  /** Raw touch point in SVG coordinates (shown as a subtle anchor halo on touch drag). */
  rawSvgPoint: [number, number];
  /** Actual lifted drop point in SVG coordinates. */
  dropSvgPoint: [number, number];
  /** True once the pointer has moved beyond a tiny tap threshold or is a touch pointer. */
  lifted: boolean;
}

function clientToSvgPoint(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): [number, number] | null {
  const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
  if (ctm && ctm.a !== 0 && ctm.d !== 0) {
    const inv = ctm.inverse();
    return [
      clientX * inv.a + clientY * inv.c + inv.e,
      clientX * inv.b + clientY * inv.d + inv.f,
    ];
  }
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return [
    ((clientX - rect.left) / rect.width) * MAP_WIDTH,
    ((clientY - rect.top) / rect.height) * MAP_HEIGHT,
  ];
}

function clampToCanvas(x: number, y: number): [number, number] {
  return [
    Math.max(2, Math.min(MAP_WIDTH - 2, x)),
    Math.max(2, Math.min(MAP_HEIGHT - 2, y)),
  ];
}

interface PositionedMarker {
  marker: MapPinMarker;
  x: number;
  y: number;
  colour: string;
  text: string;
  pillWidth: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'end';
}

function layoutMarkers(
  markers: readonly MapPinMarker[],
  view: MapViewSpec,
  targetPoint: readonly [number, number] | null,
): PositionedMarker[] {
  const projected: PositionedMarker[] = [];
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    const pt = projectLatLng(view, marker.coords);
    if (!pt) continue;
    const [x, y] = pt;
    const text = marker.detail ? `${marker.label} · ${marker.detail}` : marker.label;
    const pillWidth = Math.min(260, Math.max(60, Math.ceil(text.length * 7.6 + 18)));
    const flipLeft = x + 12 + pillWidth > MAP_WIDTH - 8;
    const labelX = flipLeft ? x - 12 : x + 12;
    const labelY = Math.max(22, Math.min(MAP_HEIGHT - 14, y - 4));
    projected.push({
      marker,
      x,
      y,
      colour: marker.colour ?? TEAM_PIN_COLOURS[i % TEAM_PIN_COLOURS.length],
      text,
      pillWidth,
      labelX,
      labelY,
      anchor: flipLeft ? 'end' : 'start',
    });
  }

  // Reserve space around the target label pill so team labels don't collide with it.
  const placed: Array<{ left: number; right: number; y: number }> = [];
  if (targetPoint) {
    placed.push({
      left: targetPoint[0] - 110,
      right: targetPoint[0] + 150,
      y: targetPoint[1] < 44 ? targetPoint[1] + 28 : targetPoint[1] - 16,
    });
  }

  // Light vertical nudge so labels near the same spot stay legible.
  for (const item of projected) {
    const itemLeft = item.anchor === 'end' ? item.labelX - item.pillWidth : item.labelX;
    const itemRight = itemLeft + item.pillWidth;
    let candidateY = item.labelY;
    for (let attempt = 0; attempt < 8; attempt++) {
      const collides = placed.some(
        (p) =>
          itemLeft < p.right + 6 &&
          itemRight > p.left - 6 &&
          Math.abs(p.y - candidateY) < 24,
      );
      if (!collides) break;
      const offset = (attempt % 2 === 0 ? 1 : -1) * Math.ceil((attempt + 1) / 2) * 24;
      candidateY = Math.max(20, Math.min(MAP_HEIGHT - 12, item.labelY + offset));
    }
    item.labelY = candidateY;
    placed.push({ left: itemLeft, right: itemRight, y: candidateY });
  }

  return projected;
}

export function MapCanvas({
  view,
  pin,
  target,
  targetLabel,
  bands,
  markers = [],
  showConnectingLines = true,
  onPick,
  onDragEnd,
  disabled = false,
  className = '',
}: MapCanvasProps) {
  const clipId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastPickedRef = useRef<LatLng | null>(null);
  const [dragState, setDragState] = useState<DragOverlayState | null>(null);

  const interactive = Boolean(onPick) && !disabled;
  const viewLabel = typeof view === 'string' ? view : 'regional';

  const { landPath, bordersPath, graticulePath, spherePath } = useMemo(
    () => getCachedViewPaths(view),
    [view],
  );

  const pinPoint = useMemo(
    () => (pin ? projectLatLng(view, pin) : null),
    [view, pin],
  );

  const targetPoint = useMemo(
    () => (target ? projectLatLng(view, target) : null),
    [view, target],
  );

  const bandRings = useMemo(() => {
    if (!target || !bands || bands.length === 0) return [];
    return buildBandRingPaths(view, target, bands);
  }, [view, target, bands]);

  const positionedMarkers = useMemo(
    () => layoutMarkers(markers, view, targetPoint),
    [markers, view, targetPoint],
  );

  const connectingLines = useMemo(() => {
    if (!target || !showConnectingLines) return [];
    const lines: Array<{ id: string; d: string; colour: string }> = [];
    if (pin && markers.length === 0) {
      const d = buildGeodesicLinePath(view, pin, target);
      if (d) lines.push({ id: 'self-pin', d, colour: '#ffd426' });
    }
    for (const pm of positionedMarkers) {
      const d = buildGeodesicLinePath(view, pm.marker.coords, target);
      if (d) lines.push({ id: pm.marker.id, d, colour: pm.colour });
    }
    return lines;
  }, [view, target, showConnectingLines, pin, markers.length, positionedMarkers]);

  const pickAtEvent = (
    e: React.PointerEvent<SVGSVGElement>,
    isInitialDown: boolean,
  ): { coords: LatLng; rawSvg: [number, number]; dropSvg: [number, number]; lifted: boolean } | null => {
    const svg = svgRef.current ?? e.currentTarget;
    const raw = clientToSvgPoint(svg, e.clientX, e.clientY);
    if (!raw) return null;

    const isTouch = e.pointerType === 'touch';
    let lifted = dragState?.lifted ?? false;
    if (!isInitialDown && dragStartRef.current) {
      const moved = Math.hypot(
        e.clientX - dragStartRef.current.x,
        e.clientY - dragStartRef.current.y,
      );
      if (moved >= 3) lifted = true;
    }

    // Offset touch picks upward so the pin tip and target crosshair sit cleanly above the finger.
    let dropClientY = e.clientY;
    if (isTouch && lifted) {
      const rect = svg.getBoundingClientRect();
      const offsetCss = Math.min(
        TOUCH_FINGER_OFFSET_CSS_PX,
        Math.max(16, rect.height * 0.2),
      );
      dropClientY = e.clientY - offsetCss;
    }

    const dropRaw = isTouch
      ? clientToSvgPoint(svg, e.clientX, dropClientY) ?? raw
      : raw;
    const dropSvg = clampToCanvas(dropRaw[0], dropRaw[1]);
    const coords = invertSvgPoint(view, dropSvg);
    if (!coords) return null;

    return { coords, rawSvg: raw, dropSvg, lifted };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !onPick) return;
    if (activePointerIdRef.current !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();

    activePointerIdRef.current = e.pointerId;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    const svg = svgRef.current ?? e.currentTarget;
    if (typeof svg.setPointerCapture === 'function') {
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported for synthetic events.
      }
    }

    const picked = pickAtEvent(e, true);
    if (picked) {
      lastPickedRef.current = picked.coords;
      setDragState({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        rawSvgPoint: picked.rawSvg,
        dropSvgPoint: picked.dropSvg,
        lifted: picked.lifted,
      });
      onPick(picked.coords);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !onPick || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    e.preventDefault();
    const picked = pickAtEvent(e, false);
    if (picked) {
      lastPickedRef.current = picked.coords;
      setDragState({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        rawSvgPoint: picked.rawSvg,
        dropSvgPoint: picked.dropSvg,
        lifted: picked.lifted,
      });
      onPick(picked.coords);
    }
  };

  const finishDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const svg = svgRef.current ?? e.currentTarget;
    if (typeof svg.releasePointerCapture === 'function') {
      try {
        if (svg.hasPointerCapture?.(e.pointerId)) {
          svg.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors.
      }
    }
    const finalCoords = lastPickedRef.current;
    activePointerIdRef.current = null;
    dragStartRef.current = null;
    lastPickedRef.current = null;
    setDragState(null);
    if (finalCoords && onDragEnd) {
      onDragEnd(finalCoords);
    }
  };

  const isDragging = dragState !== null;
  const activePinSvg = dragState?.dropSvgPoint ?? pinPoint;
  // While actively dragging, lift the teardrop pin head above the exact ground crosshair
  // so the user has an unobstructed view of the exact landing spot.
  const pinLiftY = dragState?.lifted ? 14 : 0;

  return (
    <div
      className={[
        'border-[3px] border-ink-black bg-[#0c0824] shadow-[4px_4px_0_0_#090617] overflow-hidden relative',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className={[
          'w-full h-auto block select-none',
          interactive ? 'cursor-crosshair touch-none' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        role="img"
        aria-label={`Unlabelled ${viewLabel} map`}
        data-map-view={viewLabel}
        data-dragging={isDragging ? 'true' : 'false'}
      >
        <defs>
          <clipPath id={clipId}>
            {spherePath ? (
              <path d={spherePath} />
            ) : (
              <rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} />
            )}
          </clipPath>
          <pattern
            id={`${clipId}-ocean`}
            width="12"
            height="12"
            patternUnits="userSpaceOnUse"
          >
            <rect width="12" height="12" fill="#142254" />
            <rect x="0" y="0" width="2" height="2" fill="#1d3073" />
            <rect x="6" y="6" width="2" height="2" fill="#1d3073" />
          </pattern>
        </defs>

        {/* Backdrop & retro 16-bit dithered ocean */}
        <rect
          x="0"
          y="0"
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          fill={spherePath ? '#0d0924' : `url(#${clipId}-ocean)`}
        />
        {spherePath && <path d={spherePath} fill={`url(#${clipId}-ocean)`} />}

        {/* Clipped map layers */}
        <g clipPath={`url(#${clipId})`}>
          {/* Crisp retro graticule */}
          <path
            d={graticulePath}
            fill="none"
            stroke="#2b458f"
            strokeWidth="0.75"
            strokeOpacity="0.6"
          />

          {/* Land mass (from bundled world-atlas countries-50m.json) */}
          <path
            d={landPath}
            fill="#2b6b6e"
            stroke="#5ef2d6"
            strokeWidth={view === 'world' ? '0.95' : '1.35'}
            strokeLinejoin="miter"
          />

          {/* International country borders only — no state borders, no place labels */}
          {bordersPath && (
            <path
              d={bordersPath}
              fill="none"
              stroke="#174447"
              strokeWidth={view === 'world' ? '0.65' : '0.95'}
              strokeLinejoin="miter"
            />
          )}

          {/* Geodesic distance-band rings (only rendered when target + bands are provided) */}
          {bandRings.map(({ band, path }, idx) => {
            const isInnermost = idx === bandRings.length - 1;
            const stroke = isInnermost ? '#3ce856' : '#ffd426';
            const fillOpacity = isInnermost ? 0.2 : 0.06 + idx * 0.03;
            const strokeOpacity = isInnermost ? 0.92 : 0.45 + idx * 0.14;
            return (
              <path
                key={`${band.maxKm}-${band.points}`}
                d={path}
                fill={stroke}
                fillOpacity={fillOpacity}
                stroke={stroke}
                strokeWidth={isInnermost ? '2' : '1.3'}
                strokeOpacity={strokeOpacity}
                strokeDasharray={isInnermost ? undefined : '6 4'}
                data-band-km={band.maxKm}
              />
            );
          })}

          {/* Great-circle connecting lines from pins to revealed target */}
          {connectingLines.map((line) => (
            <path
              key={line.id}
              d={line.d}
              fill="none"
              stroke={line.colour}
              strokeWidth="2"
              strokeOpacity="0.85"
              strokeDasharray="5 4"
            />
          ))}
        </g>

        {/* Globe rim on world projection */}
        {spherePath && (
          <path
            d={spherePath}
            fill="none"
            stroke="#5d4ac2"
            strokeWidth="2"
          />
        )}

        {/* Team reveal markers (crisp square pins + hard-shadow tag plates) */}
        {positionedMarkers.map((pm) => {
          const rectX = pm.anchor === 'end' ? pm.labelX - pm.pillWidth : pm.labelX;
          return (
            <g key={pm.marker.id} data-team-marker={pm.marker.id}>
              <rect
                x={pm.x - 6}
                y={pm.y - 6}
                width="12"
                height="12"
                fill={pm.colour}
                stroke="#090617"
                strokeWidth="2.4"
              />
              <rect x={pm.x - 2} y={pm.y - 2} width="4" height="4" fill="#090617" />
              <g pointerEvents="none">
                <rect
                  x={rectX + 3}
                  y={pm.labelY - 10}
                  width={pm.pillWidth}
                  height="21"
                  fill="#090617"
                />
                <rect
                  x={rectX}
                  y={pm.labelY - 13}
                  width={pm.pillWidth}
                  height="21"
                  fill="#161036"
                  stroke={pm.colour}
                  strokeWidth="2"
                />
                <text
                  x={pm.anchor === 'end' ? pm.labelX - 8 : pm.labelX + 8}
                  y={pm.labelY + 2}
                  textAnchor={pm.anchor}
                  fill="#fff8e7"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="Chakra Petch, ui-sans-serif, system-ui, sans-serif"
                >
                  {pm.text}
                </text>
              </g>
            </g>
          );
        })}

        {/* True target square radar reticle (reveal / host only) */}
        {targetPoint && (
          <g data-target-marker="true" pointerEvents="none">
            <rect
              x={targetPoint[0] - 13}
              y={targetPoint[1] - 13}
              width="26"
              height="26"
              fill="#3ce856"
              fillOpacity="0.22"
              stroke="#3ce856"
              strokeWidth="1.5"
            />
            <rect
              x={targetPoint[0] - 7}
              y={targetPoint[1] - 7}
              width="14"
              height="14"
              fill="#3ce856"
              stroke="#090617"
              strokeWidth="2.4"
            />
            <rect x={targetPoint[0] - 2.5} y={targetPoint[1] - 2.5} width="5" height="5" fill="#fff8e7" />
            <line
              x1={targetPoint[0] - 18}
              y1={targetPoint[1]}
              x2={targetPoint[0] - 9}
              y2={targetPoint[1]}
              stroke="#3ce856"
              strokeWidth="2.2"
            />
            <line
              x1={targetPoint[0] + 9}
              y1={targetPoint[1]}
              x2={targetPoint[0] + 18}
              y2={targetPoint[1]}
              stroke="#3ce856"
              strokeWidth="2.2"
            />
            <line
              x1={targetPoint[0]}
              y1={targetPoint[1] - 18}
              x2={targetPoint[0]}
              y2={targetPoint[1] - 9}
              stroke="#3ce856"
              strokeWidth="2.2"
            />
            <line
              x1={targetPoint[0]}
              y1={targetPoint[1] + 9}
              x2={targetPoint[0]}
              y2={targetPoint[1] + 18}
              stroke="#3ce856"
              strokeWidth="2.2"
            />
            {targetLabel && (() => {
              const flipLeft = targetPoint[0] > MAP_WIDTH - 170;
              const flipBelow = targetPoint[1] < 44;
              const textW = Math.min(200, Math.max(64, targetLabel.length * 8.4 + 22));
              const lx = flipLeft ? targetPoint[0] - 16 - textW : targetPoint[0] + 16;
              const ly = flipBelow ? targetPoint[1] + 18 : targetPoint[1] - 28;
              return (
                <g>
                  <rect x={lx + 3} y={ly + 3} width={textW} height="25" fill="#090617" />
                  <rect
                    x={lx}
                    y={ly}
                    width={textW}
                    height="25"
                    fill="#3ce856"
                    stroke="#090617"
                    strokeWidth="2.4"
                  />
                  <text
                    x={lx + textW / 2}
                    y={ly + 17}
                    textAnchor="middle"
                    fill="#090617"
                    fontSize="13"
                    fontWeight="700"
                    fontFamily="Chakra Petch, ui-sans-serif, system-ui, sans-serif"
                  >
                    {targetLabel}
                  </text>
                </g>
              );
            })()}
          </g>
        )}

        {/* Touch finger anchor square guide while touch-dragging */}
        {dragState && dragState.pointerType === 'touch' && (
          <g pointerEvents="none" data-touch-offset-guide="true">
            <line
              x1={dragState.rawSvgPoint[0]}
              y1={dragState.rawSvgPoint[1]}
              x2={dragState.dropSvgPoint[0]}
              y2={dragState.dropSvgPoint[1]}
              stroke="#ffd426"
              strokeOpacity="0.7"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <rect
              x={dragState.rawSvgPoint[0] - 16}
              y={dragState.rawSvgPoint[1] - 16}
              width="32"
              height="32"
              fill="#ffd426"
              fillOpacity="0.16"
              stroke="#ffd426"
              strokeOpacity="0.65"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Interactive pixel-art marker pin whose tip marks the exact picked coordinate */}
        {activePinSvg && (
          <g pointerEvents="none" data-active-pin="true">
            {/* Exact ground reticle crosshair */}
            <rect
              x={activePinSvg[0] - (dragState?.lifted ? 6 : 4)}
              y={activePinSvg[1] - (dragState?.lifted ? 6 : 4)}
              width={dragState?.lifted ? 12 : 8}
              height={dragState?.lifted ? 12 : 8}
              fill="#ffd426"
              fillOpacity="0.35"
              stroke="#ffec7a"
              strokeWidth="1.8"
            />
            {dragState?.lifted && (
              <>
                <line
                  x1={activePinSvg[0] - 13}
                  y1={activePinSvg[1]}
                  x2={activePinSvg[0] + 13}
                  y2={activePinSvg[1]}
                  stroke="#ffec7a"
                  strokeWidth="1.8"
                />
                <line
                  x1={activePinSvg[0]}
                  y1={activePinSvg[1] - 13}
                  x2={activePinSvg[0]}
                  y2={activePinSvg[1] + 13}
                  stroke="#ffec7a"
                  strokeWidth="1.8"
                />
                <line
                  x1={activePinSvg[0]}
                  y1={activePinSvg[1]}
                  x2={activePinSvg[0]}
                  y2={activePinSvg[1] - pinLiftY}
                  stroke="#ffd426"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              </>
            )}

            {/* Stepped pixel-art drop pin rising from (0, 0) */}
            <g transform={`translate(${activePinSvg[0]}, ${activePinSvg[1] - pinLiftY})`}>
              <polygon
                points="0,0 -3,-6 -7,-12 -11,-17 -11,-30 -7,-34 7,-34 11,-30 11,-17 7,-12 3,-6"
                fill={disabled ? '#18e6d5' : '#ffd426'}
                stroke="#090617"
                strokeWidth="2.8"
                strokeLinejoin="miter"
              />
              <rect x="-5" y="-28" width="10" height="10" fill="#090617" />
              <rect
                x="-2.5"
                y="-25.5"
                width="5"
                height="5"
                fill={disabled ? '#fff8e7' : '#ff3b9a'}
              />
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
