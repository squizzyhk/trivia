/**
 * Auto-fitting stage container for the 16:9 Venue Display.
 *
 * Renders children at native scale (`1`) whenever they fit within the stage,
 * and proportionally scales down if dynamic content (e.g. many teams or a tall
 * reveal view on 720p) would otherwise exceed the available height — ensuring
 * zero scrollbars and zero clipped content.
 */

import type React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface FitStageProps {
  children: React.ReactNode;
  className?: string;
  /** Optional minimum scale. By default all content fits, including long result lists. */
  minScale?: number;
  /** Vertical alignment when content fits naturally. */
  align?: 'center' | 'start';
}

export function FitStage({
  children,
  className = '',
  minScale = 0,
  align = 'center',
}: FitStageProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useIsomorphicLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recompute = () => {
      const availH = outer.clientHeight;
      const availW = outer.clientWidth;
      const contentH = inner.scrollHeight;
      const contentW = inner.scrollWidth;

      if (availH <= 0 || availW <= 0 || contentH <= 0 || contentW <= 0) {
        setScale(1);
        return;
      }

      const ratioH = availH / contentH;
      const ratioW = availW / contentW;
      const next = Math.min(1, ratioH, ratioW);
      const clamped = Math.max(minScale, Math.floor(next * 1000) / 1000);
      setScale((prev) => (Math.abs(prev - clamped) > 0.005 ? clamped : prev));
    };

    recompute();

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(recompute);
    observer.observe(outer);
    observer.observe(inner);

    return () => {
      observer.disconnect();
    };
  }, [minScale, children]);

  const isScaled = scale < 0.995;

  return (
    <div
      ref={outerRef}
      className={[
        'relative flex-1 min-h-0 w-full overflow-hidden flex justify-center',
        align === 'center' && !isScaled ? 'items-center' : 'items-start',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        ref={innerRef}
        style={
          isScaled
            ? {
                transform: `scale(${scale})`,
                transformOrigin: 'top center',
              }
            : undefined
        }
        className="w-full"
      >
        {children}
      </div>
    </div>
  );
}
