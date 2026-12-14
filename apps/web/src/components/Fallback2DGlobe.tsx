import { useEffect, useRef, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { formatMemoryAltText } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import type { ExperienceState } from '../states/machine';

interface Fallback2DGlobeProps {
  year: number;
  memories: MemoryRecord[];
  activeToken: string | null;
  experienceState: ExperienceState;
  shakePulse: number;
  reducedMotion: boolean;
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
 * Illustrated non-WebGL 2D fallback snow globe with Canvas 2D snowfall and clickable DOM Polaroids.
 * Guarantees full core functionality on devices without WebGL.
 */
export function Fallback2DGlobe({
  year,
  memories,
  activeToken,
  experienceState,
  shakePulse,
  reducedMotion,
  onSelectMemory,
}: Fallback2DGlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const energyRef = useRef(0);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  const visibleMemories = memories.filter((m) => !m.hidden).slice(0, 8);

  useEffect(() => {
    if (shakePulse > 0 && !reducedMotion) {
      energyRef.current = 1.0;
    }
  }, [shakePulse, reducedMotion]);

  // Load up to 8 thumbnail URLs via authenticated client
  useEffect(() => {
    if (!activeToken) return;
    let active = true;
    const client = getDataClient();

    visibleMemories.forEach((m) => {
      client
        .resolveMediaUrl(m, 'thumb', activeToken)
        .then((url) => {
          if (active) {
            setThumbUrls((prev) => (prev[m.id] === url ? prev : { ...prev, [m.id]: url }));
          }
        })
        .catch(() => undefined);
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeToken, memories]);

  // Canvas 2D gentle interior snowfall
  useEffect(() => {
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

    const flakes: Flake[] = Array.from({ length: 85 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (radius - 10);
      return {
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 0.4 + Math.random() * 0.7,
        r: 1.4 + Math.random() * 2.2,
        a: 0.55 + Math.random() * 0.45,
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
        energyRef.current *= 0.965;
      }

      for (const f of flakes) {
        if (!reducedMotion) {
          const swirl = energyRef.current * 5.2;
          f.x += f.vx + Math.sin(f.y * 0.03) * 0.25 + (Math.random() - 0.5) * swirl;
          f.y += f.vy + (Math.random() - 0.65) * swirl;

          const dx = f.x - cx;
          const dy = f.y - cy;
          if (dx * dx + dy * dy > radius * radius || f.y > cy + radius - 18) {
            f.x = cx + (Math.random() - 0.5) * radius * 1.3;
            f.y = cy - radius + 14 + Math.random() * 24;
          }
        }
        ctx.fillStyle = `rgba(255, 253, 248, ${f.a})`;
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
  }, [reducedMotion]);

  const isShare = experienceState === 'share' || experienceState === 'share-transition';
  const isGallery =
    experienceState === 'gallery' || experienceState === 'gallery-transition';

  return (
    <div
      className={`fallback-globe-stage ${isShare ? 'is-share' : ''} ${isGallery ? 'is-gallery' : ''}`}
      data-testid="fallback-2d-globe"
    >
      <div className={`fallback-globe-object ${experienceState === 'shuffling' && !reducedMotion ? 'is-shaking' : ''}`}>
        <div className="fallback-dome">
          {/* Illustrated miniature alpine winter cottage */}
          <svg
            className="fallback-diorama"
            viewBox="0 0 360 360"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="domeBg" cx="42%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#FDFBF7" />
                <stop offset="72%" stopColor="#ECE6DA" />
                <stop offset="100%" stopColor="#DDD5C7" />
              </radialGradient>
              <radialGradient id="hearthGlow" cx="50%" cy="55%" r="45%">
                <stop offset="0%" stopColor="rgba(232,165,75,0.42)" />
                <stop offset="100%" stopColor="rgba(232,165,75,0)" />
              </radialGradient>
            </defs>
            <circle cx="180" cy="180" r="172" fill="url(#domeBg)" />
            <circle cx="180" cy="215" r="95" fill="url(#hearthGlow)" />

            {/* Back evergreens */}
            <g fill="#1F3D31">
              <polygon points="94,255 124,180 154,255" />
              <polygon points="100,224 124,162 148,224" />
              <polygon points="212,255 242,184 272,255" />
              <polygon points="218,224 242,168 266,224" />
            </g>
            {/* Snow caps on trees */}
            <g fill="#FBF8F1">
              <polygon points="112,186 124,162 136,186" />
              <polygon points="231,190 242,168 253,190" />
            </g>

            {/* Alpine lodge */}
            <rect x="142" y="198" width="76" height="58" rx="2" fill="#F4EDE0" stroke="#4B3325" strokeWidth="2.5" />
            <rect x="200" y="156" width="14" height="32" fill="#776E64" />
            <polygon points="130,202 180,152 230,202" fill="#5A3A28" />
            <path d="M128,200 L180,148 L232,200" fill="none" stroke="#FBF8F1" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />

            {/* Warm glowing windows & burgundy door */}
            <rect x="171" y="220" width="18" height="34" rx="2" fill="#7A2432" />
            <circle cx="180" cy="233" r="5" fill="none" stroke="#1F3D31" strokeWidth="2.5" />
            <rect x="150" y="212" width="14" height="16" rx="1" fill="#F2B45C" stroke="#4B3325" strokeWidth="1.5" />
            <rect x="196" y="212" width="14" height="16" rx="1" fill="#F2B45C" stroke="#4B3325" strokeWidth="1.5" />
            <circle cx="180" cy="184" r="7" fill="#F2B45C" stroke="#4B3325" strokeWidth="1.5" />

            {/* Vintage lamp */}
            <line x1="226" y1="255" x2="226" y2="210" stroke="#2D2A28" strokeWidth="3" />
            <circle cx="226" cy="206" r="6" fill="#FFD17C" />

            {/* Creamy snow mound */}
            <ellipse cx="180" cy="272" rx="138" ry="42" fill="#FBF8F1" />
            <path d="M180,256 Q184,274 176,294" stroke="#B6ACA0" strokeWidth="8" strokeDasharray="6 6" fill="none" strokeLinecap="round" />

            {/* Subtle glass rim highlight */}
            <ellipse cx="122" cy="108" rx="26" ry="52" transform="rotate(-32 122 108)" fill="rgba(255,255,255,0.42)" />
          </svg>

          <canvas ref={canvasRef} className="fallback-snow-canvas" aria-hidden="true" />

          {/* Clickable DOM Polaroid memory tokens orbiting inside the 2D globe */}
          {visibleMemories.map((mem, idx) => {
            const angle = (idx / Math.max(1, visibleMemories.length)) * Math.PI * 2 - Math.PI / 2;
            const left = 50 + Math.cos(angle) * 33;
            const top = 46 + Math.sin(angle) * 26;
            const rot = ((idx % 5) - 2) * 5;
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
                  left: `${left}%`,
                  top: `${top}%`,
                  transform: `translate(-50%, -50%) rotate(${rot}deg)`,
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

        {/* Hand-turned walnut pedestal + brass year plaque */}
        <div className="fallback-pedestal">
          <div className="fallback-brass-ring" />
          <div className="fallback-plaque">{year}</div>
        </div>
      </div>
    </div>
  );
}
