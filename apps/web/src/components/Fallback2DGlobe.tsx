import { useState } from 'react';
import { resolvePublicAssetUrl } from '../demo/sampleMemories';
import type { ExperienceState } from '../states/machine';

interface Fallback2DGlobeProps {
  year: number;
  experienceState: ExperienceState;
  reducedMotion: boolean;
  /** True when acting as first-paint registered poster underneath an initializing WebGL canvas. */
  isPosterOverlay: boolean;
  /** True once WebGL paints its first complete frame -> crisp clean handoff. */
  webglReady: boolean;
}

/**
 * Registered Warm Daylight first-frame poster AND clean static fallback snow globe (Section 6 & 11).
 *
 * - Uses the exact final rendered 3D still (`posters/poster-desktop.webp` / `posters/poster-mobile.webp`)
 *   registered cleanly to the stage box so zero "double globe" overlap ever occurs during startup.
 * - In standalone static mode (`?fallback2d=1` or WebGL failure/context loss), shows the crisp still
 *   globe with ZERO cluttered idle Polaroids, keeping Create, Shake (direct reveal), and Album live!
 */
export function Fallback2DGlobe({
  year,
  experienceState,
  reducedMotion,
  isPosterOverlay,
  webglReady,
}: Fallback2DGlobeProps) {
  const [posterFailed, setPosterFailed] = useState(false);

  const desktopPosterUrl = resolvePublicAssetUrl('posters/poster-desktop.webp');
  const mobilePosterUrl = resolvePublicAssetUrl('posters/poster-mobile.webp');

  if (isPosterOverlay) {
    // Clean cut once WebGL frame 1 is ready so silhouettes never double-expose (Section 6)
    if (webglReady) return null;
    return (
      <div
        className="poster-stage-layer is-visible"
        aria-hidden="true"
        data-testid="static-globe-poster"
      >
        {!posterFailed && (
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
        )}
      </div>
    );
  }

  return (
    <div
      className={`fallback-static-stage ${
        experienceState === 'shuffling' && !reducedMotion ? 'is-shaking' : ''
      }`}
      data-testid="fallback-2d-globe"
      role="img"
      aria-label={`Keepsake ${year} snow globe miniature winter cabin`}
    >
      {!posterFailed ? (
        <picture className="poster-picture">
          <source media="(max-width: 640px)" srcSet={mobilePosterUrl} />
          <img
            src={desktopPosterUrl}
            alt={`Keepsake ${year} snow globe`}
            className="poster-still-img"
            decoding="async"
            onError={() => setPosterFailed(true)}
          />
        </picture>
      ) : (
        /* Clean warm daylight vector fallback if raster poster is unavailable */
        <svg viewBox="0 0 400 464" className="fallback-svg-globe" aria-hidden="true">
          <ellipse cx="206" cy="436" rx="134" ry="18" fill="rgba(66,52,36,0.18)" />
          <ellipse cx="200" cy="432" rx="108" ry="10" fill="rgba(34,22,14,0.42)" />
          <circle
            cx="200"
            cy="192"
            r="168"
            fill="#F9F6EF"
            stroke="#9CB0AB"
            strokeWidth="3"
          />
          <polygon points="100,266 130,156 160,266" fill="#1F4639" />
          <polygon points="246,266 274,174 302,266" fill="#2E5B4B" />
          <rect x="148" y="198" width="102" height="72" fill="#F2E9D9" stroke="#563222" strokeWidth="3" />
          <polygon points="134,202 200,144 266,202" fill="#6A442C" />
          <path d="M132,199 L200,140 L268,199" fill="none" stroke="#F7F3EA" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="188" y="228" width="24" height="42" fill="#822F37" />
          <rect x="218" y="216" width="18" height="20" fill="#FFC77D" stroke="#361E14" strokeWidth="2" />
          <ellipse cx="200" cy="284" rx="134" ry="44" fill="#F7F3EA" />
          <path d="M98,328 C98,320 302,320 302,328 L314,418 C314,432 86,432 86,418 Z" fill="#563222" />
          <rect x="144" y="366" width="112" height="30" rx="4" fill="#B5935A" stroke="#7A5D30" strokeWidth="1.5" />
          <text
            x="200"
            y="387"
            textAnchor="middle"
            fontFamily="Cormorant Garamond, Georgia, serif"
            fontWeight="600"
            fontSize="20"
            fill="#231408"
          >
            {year}
          </text>
        </svg>
      )}
    </div>
  );
}
