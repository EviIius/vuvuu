import { useEffect, useLayoutEffect, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';

export interface EmergingPrintSpec {
  memory: MemoryRecord;
  /** Starting viewport CSS pixel coordinates projected from the 3D prop (or front snow). */
  originX: number;
  originY: number;
  /** Delay before the paper lifts from the origin (580ms for Shake, 120ms for direct prop tap). */
  liftDelayMs: number;
  /** Travel duration from origin to the measured viewer print frame (660ms Shake, 320ms direct tap). */
  travelDurationMs: number;
}

/**
 * Computes the exact paper print target rectangle matching `MemoryRevealModal`
 * so the emerging print hands off cleanly with zero jump, zero black bars, and
 * identical natural photo aspect ratio (Section 8 & Section 9).
 */
export function computeTargetViewerPrintRect(
  naturalWidth: number,
  naturalHeight: number,
  viewportW: number,
  viewportH: number
): { left: number; top: number; width: number; height: number; imgW: number; imgH: number } {
  const isPhone = viewportW < 700;
  const sideGutter = isPhone ? 16 : 64;
  const matPadX = isPhone ? 12 : 16;
  const matPadTop = isPhone ? 12 : 16;
  const matPadBottom = isPhone ? 78 : 84; // space for caption + date + note link inside paper mat
  const headerAndNavReserve = isPhone ? 148 : 136;

  const maxImgW = isPhone
    ? Math.max(160, viewportW - sideGutter * 2 - matPadX * 2)
    : Math.min(760, Math.max(240, viewportW - sideGutter * 2 - 112 - matPadX * 2));
  const maxImgH = isPhone
    ? Math.max(160, viewportH - headerAndNavReserve - matPadTop - matPadBottom)
    : Math.min(
        Math.round(viewportH * 0.64),
        Math.max(200, viewportH - headerAndNavReserve - matPadTop - matPadBottom)
      );

  const safeW = Math.max(1, naturalWidth || 4);
  const safeH = Math.max(1, naturalHeight || 3);
  const scale = Math.min(maxImgW / safeW, maxImgH / safeH);
  const imgW = Math.round(safeW * scale);
  const imgH = Math.round(safeH * scale);
  const width = imgW + matPadX * 2;
  const height = imgH + matPadTop + matPadBottom;
  const left = Math.round((viewportW - width) / 2);
  // Vertically centered slightly below header row
  const top = Math.max(56, Math.round((viewportH - height) / 2 + 4));

  return { left, top, width, height, imgW, imgH };
}

/**
 * Single ivory-edged paper print rising smoothly out of the snow globe from its
 * projected 3D prop anchor straight into the exact measured viewer print frame (Section 8).
 */
export function EmergingPrintOverlay({
  spec,
  activeToken,
}: {
  spec: EmergingPrintSpec | null;
  activeToken: string | null;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<'waiting' | 'emerged' | 'landing'>('waiting');

  useEffect(() => {
    if (!spec) {
      setImgUrl(null);
      setPhase('waiting');
      return;
    }

    let alive = true;
    const mem = spec.memory;
    if (isSampleMemory(mem)) {
      setImgUrl(resolvePublicAssetUrl(mem.thumbPath));
    } else if (activeToken) {
      getDataClient()
        .resolveMediaUrl(mem, 'thumb', activeToken)
        .then((u) => {
          if (alive) setImgUrl(u);
        })
        .catch(() => {
          if (alive) setImgUrl(null);
        });
    }

    setPhase('waiting');
    const liftTimer = window.setTimeout(() => {
      if (!alive) return;
      setPhase('emerged');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (alive) setPhase('landing');
        });
      });
    }, spec.liftDelayMs);

    return () => {
      alive = false;
      window.clearTimeout(liftTimer);
    };
  }, [spec, activeToken]);

  const [targetRect, setTargetRect] = useState(() =>
    spec
      ? computeTargetViewerPrintRect(
          spec.memory.width,
          spec.memory.height,
          typeof window !== 'undefined' ? window.innerWidth : 1280,
          typeof window !== 'undefined' ? window.innerHeight : 720
        )
      : null
  );

  useLayoutEffect(() => {
    if (!spec) {
      setTargetRect(null);
      return;
    }
    setTargetRect(
      computeTargetViewerPrintRect(
        spec.memory.width,
        spec.memory.height,
        window.innerWidth,
        window.innerHeight
      )
    );
  }, [spec]);

  if (!spec || !targetRect || phase === 'waiting') return null;

  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;
  const startDx = spec.originX - targetCenterX;
  const startDy = spec.originY - targetCenterY;
  const startScale = Math.min(0.22, 68 / Math.max(1, targetRect.width));

  const isLanding = phase === 'landing';

  return (
    <div
      className={`emerging-print-layer ${isLanding ? 'is-landing' : 'is-emerged'}`}
      aria-hidden="true"
      style={
        {
          '--travel-ms': `${spec.travelDurationMs}ms`,
        } as React.CSSProperties
      }
    >
      <div className={`emerging-print-backdrop ${isLanding ? 'is-dimming' : ''}`} />
      <div
        className="emerging-print-card"
        style={{
          left: `${targetRect.left}px`,
          top: `${targetRect.top}px`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
          transform: isLanding
            ? 'translate3d(0px, 0px, 0px) scale(1) rotate(0deg)'
            : `translate3d(${startDx}px, ${startDy}px, 0px) scale(${startScale}) rotate(-4.5deg)`,
          opacity: isLanding ? 1 : 0.94,
          transition: isLanding
            ? `transform ${spec.travelDurationMs}ms cubic-bezier(.2,.75,.22,1), opacity 180ms ease`
            : 'none',
        }}
      >
        <div
          className="emerging-print-photo-well"
          style={{ width: `${targetRect.imgW}px`, height: `${targetRect.imgH}px` }}
        >
          {imgUrl && (
            <img
              src={imgUrl}
              alt=""
              className="emerging-print-img"
              width={targetRect.imgW}
              height={targetRect.imgH}
            />
          )}
        </div>
      </div>
    </div>
  );
}
