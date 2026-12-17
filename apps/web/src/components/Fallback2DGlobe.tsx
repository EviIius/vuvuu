import { useEffect, useRef, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { formatMemoryAltText } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';
import type { ExperienceState } from '../states/machine';

interface Fallback2DGlobeProps {
  year: number;
  memories: MemoryRecord[];
  activeToken: string | null;
  experienceState: ExperienceState;
  shakePulse: number;
  reducedMotion: boolean;
  /** True when acting as first-paint poster underneath an initializing WebGL canvas. */
  isPosterOverlay: boolean;
  /** True once WebGL has painted its first frame, triggering a 220ms poster crossfade out. */
  webglReady: boolean;
  onSelectMemory: (memoryId: string) => void;
}

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
}

/**
 * Static Blue Hour first-frame poster AND non-WebGL interactive fallback snow globe.
 *
 * - On WebGL-capable devices, displays a matching static 3D still (`posters/poster-desktop.webp`
 *   or `posters/poster-mobile.webp`) at identical stage dimensions and crossfades cleanly out
 *   over ~220ms once WebGL finishes its first complete frame (instant in reduced motion).
 * - When WebGL is unavailable (`?fallback2d=1`) or lost, keeps the Blue Hour composition with
 *   subtle Canvas 2D snow and clickable DOM Polaroids while DOM controls & Browse tray stay live.
 */
export function Fallback2DGlobe({
  year,
  memories,
  activeToken,
  experienceState,
  shakePulse,
  reducedMotion,
  isPosterOverlay,
  webglReady,
  onSelectMemory,
}: Fallback2DGlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyRef = useRef(0);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [posterFailed, setPosterFailed] = useState(false);

  // Showcase up to 3 floating DOM cards matching the 3D showcase cap
  const visibleMemories = memories.filter((m) => !m.hidden).slice(0, 3);

  useEffect(() => {
    if (shakePulse > 0 && !reducedMotion) {
      energyRef.current = 1.0;
    }
  }, [shakePulse, reducedMotion]);

  // Load up to 3 thumbnail URLs only when operating in standalone static/2D fallback mode
  useEffect(() => {
    if (isPosterOverlay) return;
    let active = true;
    const client = getDataClient();

    visibleMemories.forEach((m) => {
      const promise = isSampleMemory(m)
        ? Promise.resolve(resolvePublicAssetUrl(m.thumbPath))
        : activeToken
          ? client.resolveMediaUrl(m, 'thumb', activeToken)
          : Promise.reject(new Error('No token'));

      promise
        .then((url) => {
          if (active) {
            setThumbUrls((prev) =>
              prev[m.id] === url ? prev : { ...prev, [m.id]: url }
            );
          }
        })
        .catch(() => undefined);
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeToken, memories, isPosterOverlay]);

  // Gentle Canvas 2D snowfall only when standalone 2D fallback is active (not during fast poster paint)
  useEffect(() => {
    if (isPosterOverlay) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 360;
    const h = 360;
    canvas.width = w;
    canvas.height = h;
    const cx = w / 2;
    const cy = h / 2;
    const radius = 166;

    const flakes: Flake[] = Array.from({ length: 34 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (radius - 12);
      return {
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        vx: (Math.random() - 0.5) * 0.28,
        vy: 0.25 + Math.random() * 0.42,
        r: 1.5 + Math.random() * 2.1,
        a: 0.5 + Math.random() * 0.45,
      };
    });

    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      if (energyRef.current > 0.01) {
        energyRef.current *= 0.96;
      }

      for (const f of flakes) {
        if (!reducedMotion) {
          const swirl = energyRef.current * 4.5;
          f.x += f.vx + Math.sin(f.y * 0.03) * 0.2 + (Math.random() - 0.5) * swirl;
          f.y += f.vy + (Math.random() - 0.65) * swirl;

          const dx = f.x - cx;
          const dy = f.y - cy;
          if (dx * dx + dy * dy > radius * radius || f.y > cy + radius - 18) {
            f.x = cx + (Math.random() - 0.5) * radius * 1.25;
            f.y = cy - radius + 16 + Math.random() * 22;
          }
        }
        ctx.fillStyle = `rgba(246, 244, 238, ${f.a})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!reducedMotion) {
        raf = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => window.cancelAnimationFrame(raf);
  }, [reducedMotion, isPosterOverlay]);

  const isShare =
    experienceState === 'share' || experienceState === 'share-transition';
  const isGallery =
    experienceState === 'gallery' || experienceState === 'gallery-transition';

  const desktopPosterUrl = resolvePublicAssetUrl('posters/poster-desktop.webp');
  const mobilePosterUrl = resolvePublicAssetUrl('posters/poster-mobile.webp');

  const cardAnchors: ReadonlyArray<{ left: number; top: number; rot: number }> = [
    { left: 26, top: 34, rot: -5 },
    { left: 74, top: 35, rot: 5 },
    { left: 50, top: 20, rot: -2 },
  ];

  // When used strictly as a first-paint poster overlay that fades away once WebGL draws frame 1
  if (isPosterOverlay) {
    return (
      <div
        className={`poster-stage-layer ${webglReady ? 'is-hidden' : 'is-visible'} ${
          reducedMotion ? 'is-reduced' : ''
        }`}
        aria-hidden="true"
        data-testid="static-globe-poster"
      >
        {!posterFailed ? (
          <picture className="poster-picture">
            <source media="(max-width: 640px)" srcSet={mobilePosterUrl} />
            <img
              src={desktopPosterUrl}
              alt=""
              className="poster-still-img"
              decoding="async"
              onError={() => setPosterFailed(true)}
            />
          </picture>
        ) : (
          <div className="poster-svg-placeholder" />
        )}
      </div>
    );
  }

  return (
    <div
      className={`fallback-globe-stage ${isShare ? 'is-share' : ''} ${
        isGallery ? 'is-gallery' : ''
      }`}
      data-testid="fallback-2d-globe"
    >
      <div
        className={`fallback-globe-object ${
          experienceState === 'shuffling' && !reducedMotion ? 'is-shaking' : ''
        }`}
      >
        <div className="fallback-dome">
          {/* Blue Hour illustrated miniature alpine chalet fallback */}
          <svg
            className="fallback-diorama"
            viewBox="0 0 360 360"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="blueDomeBg" cx="38%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#3B5972" stopOpacity="0.62" />
                <stop offset="58%" stopColor="#1B3044" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#0E1B2A" stopOpacity="0.88" />
              </radialGradient>
              <radialGradient id="blueHearthGlow" cx="50%" cy="56%" r="44%">
                <stop offset="0%" stopColor="rgba(242,182,106,0.52)" />
                <stop offset="100%" stopColor="rgba(242,182,106,0)" />
              </radialGradient>
            </defs>
            <circle cx="180" cy="180" r="172" fill="url(#blueDomeBg)" />
            <circle cx="180" cy="215" r="102" fill="url(#blueHearthGlow)" />

            {/* Lower-contrast rear evergreens */}
            <g fill="#19302D">
              <polygon points="104,254 134,174 164,254" />
              <polygon points="204,254 236,178 268,254" />
            </g>

            {/* Foreground evergreens */}
            <g fill="#203B31">
              <polygon points="84,258 114,186 144,258" />
              <polygon points="216,258 246,188 276,258" />
            </g>
            <g fill="#EAE6DC">
              <polygon points="103,196 114,172 125,196" />
              <polygon points="235,198 246,174 257,198" />
            </g>

            {/* Alpine chalet */}
            <rect
              x="142"
              y="198"
              width="76"
              height="58"
              rx="2"
              fill="#EFE3CF"
              stroke="#2D1B16"
              strokeWidth="2.5"
            />
            <rect x="200" y="156" width="14" height="32" fill="#6F665D" />
            <polygon points="130,202 180,152 230,202" fill="#4B2F21" />
            <path
              d="M128,200 L180,148 L232,200"
              fill="none"
              stroke="#F6F0E5"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Glowing amber windows & burgundy door */}
            <rect x="171" y="220" width="18" height="34" rx="2" fill="#7A2432" />
            <circle
              cx="180"
              cy="233"
              r="5"
              fill="none"
              stroke="#203B31"
              strokeWidth="2.5"
            />
            <rect
              x="150"
              y="212"
              width="14"
              height="16"
              rx="1"
              fill="#F2B66A"
              stroke="#2D1B16"
              strokeWidth="1.5"
            />
            <rect
              x="196"
              y="212"
              width="14"
              height="16"
              rx="1"
              fill="#F2B66A"
              stroke="#2D1B16"
              strokeWidth="1.5"
            />
            <circle
              cx="180"
              cy="184"
              r="7"
              fill="#F2B66A"
              stroke="#2D1B16"
              strokeWidth="1.5"
            />

            {/* Vintage lamp */}
            <line
              x1="226"
              y1="255"
              x2="226"
              y2="210"
              stroke="#232224"
              strokeWidth="3"
            />
            <circle cx="226" cy="206" r="6" fill="#FFD17C" />

            {/* Snow mound */}
            <ellipse cx="180" cy="272" rx="138" ry="42" fill="#F3EFE7" />
            <path
              d="M180,256 Q184,274 176,294"
              stroke="#9D958B"
              strokeWidth="7"
              strokeDasharray="6 6"
              fill="none"
              strokeLinecap="round"
            />

            {/* Soft muted upper-left winter window reflection */}
            <ellipse
              cx="116"
              cy="104"
              rx="28"
              ry="58"
              transform="rotate(-32 116 104)"
              fill="rgba(212,232,250,0.22)"
            />
          </svg>

          <canvas
            ref={canvasRef}
            className="fallback-snow-canvas"
            aria-hidden="true"
          />

          {/* Up to 3 anchored clickable DOM Polaroids */}
          {visibleMemories.map((mem, idx) => {
            const slot = cardAnchors[idx % cardAnchors.length]!;
            return (
              <button
                key={mem.id}
                type="button"
                className="fallback-polaroid-token"
                disabled={
                  experienceState === 'memory-arrival' ||
                  experienceState === 'shuffling'
                }
                style={{
                  left: `${slot.left}%`,
                  top: `${slot.top}%`,
                  transform: `translate(-50%, -50%) rotate(${slot.rot}deg)`,
                }}
                onClick={() => onSelectMemory(mem.id)}
                aria-label={formatMemoryAltText(mem)}
              >
                {thumbUrls[mem.id] ? (
                  <img
                    src={thumbUrls[mem.id]}
                    alt={formatMemoryAltText(mem)}
                    loading="lazy"
                  />
                ) : (
                  <span className="fallback-polaroid-placeholder" />
                )}
              </button>
            );
          })}
        </div>

        {/* Satin walnut pedestal + brushed brass engraved 2026 plaque */}
        <div className="fallback-pedestal">
          <div className="fallback-brass-ring" />
          <div className="fallback-plaque">{year}</div>
        </div>
        <div className="fallback-contact-shadow" aria-hidden="true" />
      </div>
    </div>
  );
}
