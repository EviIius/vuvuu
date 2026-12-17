/**
 * Pure camera framing & globe-bounds math for Keepsake 2026.
 *
 * Fits the complete snow globe (glass dome + walnut pedestal + contact shadow)
 * inside ANY viewport aspect ratio — desktop 1280×720, 1440×900, portrait
 * phone 390×844 / 320×568, and short landscape — using BOTH width and height
 * so the dome never clips past screen edges and maintains >= 16 CSS px clearance.
 */

export interface GlobeCameraFit {
  /** Camera distance from the look-at target along the viewing ray. */
  distance: number;
  /** Vertical world Y coordinate of the look-at center. */
  targetY: number;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Default starting yaw (radians) showing a quiet three-quarter chalet angle. */
  defaultYaw: number;
  /** Default starting elevation pitch above horizontal (radians). */
  defaultPitch: number;
  /** Approximate projected height fraction of the globe inside the canvas. */
  projectedHeightFraction: number;
  /** Approximate projected width fraction of the globe inside the canvas. */
  projectedWidthFraction: number;
}

/** World-space geometry bounds of the assembled SnowGlobe collectible. */
export const GLOBE_WORLD_BOUNDS = {
  /** Top of the outer glass dome (centerY 0.62 + radius 1.74). */
  topY: 2.36,
  /** Bottom of the walnut pedestal foot + windowsill contact shadow plane. */
  bottomY: -1.26,
  /** Vertical midpoint of the full collectible (dome + pedestal). */
  midY: 0.55,
  /** Half-height from midY to top/bottom including subtle vertical padding. */
  halfHeight: 1.84,
  /** Max horizontal radius (outer glass sphere 1.75 + slight rim cushion). */
  radiusX: 1.79,
  /** Front-most depth offset of the sphere/pedestal toward the camera. */
  frontDepthAllowance: 0.32,
} as const;

/** Slight three-quarter starting orientation (~21°) revealing porch + firewood side wall. */
export const DEFAULT_GLOBE_YAW = 0.36;
export const DEFAULT_GLOBE_PITCH = 0.14;
export const MIN_GLOBE_PITCH = 0.04;
export const MAX_GLOBE_PITCH = 0.44;
export const ROTATE_BUTTON_STEP_RAD = Math.PI / 5; // 36° per step

/**
 * Computes an exact perspective camera fit that guarantees the entire snow globe
 * and pedestal fit cleanly inside the canvas with at least `minMarginPx` clearance
 * on all four sides across portrait phones, narrow desktops, and short viewports.
 */
export function computeGlobeCameraFit(
  canvasWidth: number,
  canvasHeight: number,
  options?: {
    minMarginPx?: number;
    fov?: number;
  }
): GlobeCameraFit {
  const safeW = Math.max(160, canvasWidth);
  const safeH = Math.max(160, canvasHeight);
  const minMarginPx = options?.minMarginPx ?? 18;
  const fov = options?.fov ?? 34;

  const aspect = safeW / safeH;
  const vFovRad = (fov * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad / 2);
  const hFovRad = 2 * Math.atan(tanHalfV * aspect);
  const sinHalfV = Math.sin(vFovRad / 2);
  const sinHalfH = Math.sin(hFovRad / 2);

  // Reserve guaranteed CSS pixel margins on top/bottom and left/right
  const usableHeightFrac = Math.min(
    0.92,
    Math.max(0.68, (safeH - minMarginPx * 2) / safeH)
  );
  const usableWidthFrac = Math.min(
    0.9,
    Math.max(0.68, (safeW - minMarginPx * 2) / safeW)
  );

  // Exact tangent distance for vertical span and horizontal sphere silhouette
  const distForHeight =
    GLOBE_WORLD_BOUNDS.halfHeight / (sinHalfV * usableHeightFrac) +
    GLOBE_WORLD_BOUNDS.frontDepthAllowance;
  const distForWidth =
    GLOBE_WORLD_BOUNDS.radiusX / (sinHalfH * usableWidthFrac) +
    GLOBE_WORLD_BOUNDS.frontDepthAllowance * 0.6;

  const distance = Math.max(distForHeight, distForWidth);

  const effectiveDepth = Math.max(1, distance - GLOBE_WORLD_BOUNDS.frontDepthAllowance);
  const projectedHeightFraction = Math.min(
    1,
    GLOBE_WORLD_BOUNDS.halfHeight / (effectiveDepth * tanHalfV)
  );
  const projectedWidthFraction = Math.min(
    1,
    GLOBE_WORLD_BOUNDS.radiusX / (effectiveDepth * tanHalfV * aspect)
  );

  return {
    distance,
    targetY: GLOBE_WORLD_BOUNDS.midY,
    fov,
    defaultYaw: DEFAULT_GLOBE_YAW,
    defaultPitch: DEFAULT_GLOBE_PITCH,
    projectedHeightFraction,
    projectedWidthFraction,
  };
}

/**
 * Determines whether a touch pointer gesture should claim horizontal globe rotation
 * or yield to native browser vertical scrolling.
 */
export function classifyPointerGesture(
  dx: number,
  dy: number,
  pointerType: string,
  thresholdPx = 8
): 'undecided' | 'rotate' | 'scroll' {
  const dist = Math.hypot(dx, dy);
  if (dist < thresholdPx) {
    return 'undecided';
  }
  if (pointerType === 'touch') {
    // Only capture touch rotation when clearly biased horizontal over vertical
    return Math.abs(dx) >= Math.abs(dy) * 1.15 ? 'rotate' : 'scroll';
  }
  return 'rotate';
}
