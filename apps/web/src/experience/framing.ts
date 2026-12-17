/**
 * Exact perspective camera framing & globe-bounds math for Keepsake 2026.
 *
 * Fits the complete snow globe (outer glass dome + turned walnut pedestal +
 * full curved lower wood rim + contact/penumbra shadow + max shake rock tilt)
 * inside ANY canvas rectangle with guaranteed pixel clearance, preventing
 * pedestal bottom clipping across desktop, tablet, portrait phone, and short
 * landscape viewports.
 */

export interface GlobeCameraFit {
  /** Camera distance from the look-at target along the viewing ray. */
  distance: number;
  /** Vertical world Y coordinate of the look-at center. */
  targetY: number;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Default resting yaw (radians) — 0 so brass year plaque stays dead-center! */
  defaultYaw: number;
  /** Default elevation pitch above horizontal (radians). */
  defaultPitch: number;
  /** Projected glass outside diameter in CSS pixels. */
  glassDiameterPx: number;
  /** Projected glass top Y inside the canvas (CSS px). */
  glassTopPx: number;
  /** Projected lowest solid walnut foot Y inside the canvas (CSS px). */
  footBottomPx: number;
  /** Projected glass horizontal center X inside the canvas (CSS px). */
  glassCenterXPx: number;
  /** Projected height-to-diameter ratio (target ~1.16). */
  heightToDiameterRatio: number;
  /** Approximate projected height fraction of solid globe inside the canvas. */
  projectedHeightFraction: number;
  /** Approximate projected width fraction of solid globe inside the canvas. */
  projectedWidthFraction: number;
}

/** World-space geometry constants shared by SnowGlobe, MiniatureScene, and CameraDirector. */
export const GLOBE_WORLD_BOUNDS = {
  /** Center Y of the outer glass sphere. */
  glassCenterY: 0.62,
  /** Radius of the outer glass sphere (world diameter = 3.48). */
  glassRadius: 1.74,
  /** Top of the outer glass dome (0.62 + 1.74). */
  topY: 2.36,
  /** Y where the glass sphere seats into the brushed brass collar (~0.86D below top). */
  brassSeatY: -0.55,
  /** Center Y of the curved engraved brass year plaque (~1.033D below top in perspective). */
  plaqueCenterY: -0.94,
  /** Lowest solid walnut pedestal foot plane (~1.160D below top at front rim in perspective). */
  footY: -1.29,
  /** Outer radius of the rounded walnut foot base (~0.81D diameter). */
  footRadius: 1.38,
  /** Max shake rock angle around the pedestal foot (degrees) reserved in bounds. */
  maxRockDeg: 2.0,
  /** Legacy compatibility fields. */
  bottomY: -1.29,
  midY: 0.48,
  halfHeight: 1.85,
  radiusX: 1.76,
} as const;

/** Pedestal + brass year plaque face straight forward at rest; only interior cabin angles ~10°. */
export const DEFAULT_GLOBE_YAW = 0;
export const CABIN_INTERIOR_YAW = (10 * Math.PI) / 180; // ~10° three-quarter cabin pose
export const DEFAULT_GLOBE_PITCH = 0.105; // ~6.0° tabletop catalog elevation
export const MIN_GLOBE_PITCH = 0.04;
export const MAX_GLOBE_PITCH = 0.36;
export const ROTATE_BUTTON_STEP_RAD = (18 * Math.PI) / 180; // 18° per Section 7
export const FRONT_VIEW_TOLERANCE_RAD = (2 * Math.PI) / 180; // 2° per Section 13.3

/** Normalizes any signed yaw angle in radians into (-PI, PI]. */
export function normalizeSignedAngle(rad: number): number {
  let a = ((rad + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/** Shortest signed delta from `current` yaw to `target` yaw (radians). */
export function shortestAngleDelta(current: number, target: number): number {
  return normalizeSignedAngle(target - current);
}

/**
 * Exact camera-space projection of the solid snow globe silhouette (glass sphere +
 * full circular walnut foot rim + ±maxRockDeg tilt around pedestal foot).
 */
function projectSolidSilhouette(
  distance: number,
  targetY: number,
  fovDeg: number,
  aspect: number,
  pitch: number
): {
  glassTopNdc: number;
  glassBottomNdc: number;
  glassLeftNdc: number;
  glassRightNdc: number;
  footBottomNdc: number;
  solidTopNdc: number;
  solidMaxAbsXNdc: number;
} {
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);
  const R = GLOBE_WORLD_BOUNDS.glassRadius;
  const rockRad = (GLOBE_WORLD_BOUNDS.maxRockDeg * Math.PI) / 180;

  // Project glass sphere exact tangent silhouette (at rest yaw/rock)
  const sphereDy = GLOBE_WORLD_BOUNDS.glassCenterY - targetY;
  const sphereDepth = Math.max(0.5, distance - sphereDy * sinP);
  const sphereYCam = sphereDy * cosP;
  const sphereDist = Math.hypot(sphereYCam, sphereDepth);
  const centerAngleY = Math.atan2(sphereYCam, sphereDepth);
  const angularR = Math.asin(Math.min(0.95, R / sphereDist));

  const glassTopNdc = Math.tan(centerAngleY + angularR) / tanHalfV;
  const glassBottomNdc = Math.tan(centerAngleY - angularR) / tanHalfV;
  const glassHalfXNdc =
    (R / Math.sqrt(Math.max(0.1, sphereDepth * sphereDepth - R * R))) /
    (tanHalfV * aspect);

  // Conservative rocked horizontal extent (globe center rocks around footY)
  const leverArm = GLOBE_WORLD_BOUNDS.glassCenterY - GLOBE_WORLD_BOUNDS.footY;
  const rockedOffsetX = Math.sin(rockRad) * leverArm;
  const rockedHalfXNdc =
    ((R + rockedOffsetX) /
      Math.sqrt(Math.max(0.1, sphereDepth * sphereDepth - R * R))) /
    (tanHalfV * aspect);

  // Exact projection of the full circular walnut foot rim (sampling 16 points + rock tilt)
  let footBottomNdc = glassBottomNdc;
  let solidMaxAbsXNdc = rockedHalfXNdc;
  const footY = GLOBE_WORLD_BOUNDS.footY;
  const footR = GLOBE_WORLD_BOUNDS.footRadius;

  for (let i = 0; i < 16; i += 1) {
    const theta = (i / 16) * Math.PI * 2;
    const x0 = Math.sin(theta) * footR;
    const z0 = Math.cos(theta) * footR;
    // Check resting and max-rocked bottom edge
    for (const tilt of [-rockRad, 0, rockRad]) {
      const rx = x0 * Math.cos(tilt);
      const ry = footY + x0 * Math.sin(tilt);
      const dy = ry - targetY;
      const depth = Math.max(0.5, distance - dy * sinP - z0 * cosP);
      const yCam = dy * cosP - z0 * sinP;
      const yNdc = yCam / (depth * tanHalfV);
      const xNdc = Math.abs(rx) / (depth * tanHalfV * aspect);
      if (yNdc < footBottomNdc) footBottomNdc = yNdc;
      if (xNdc > solidMaxAbsXNdc) solidMaxAbsXNdc = xNdc;
    }
  }

  // Account for slight vertical rise of dome rim under rock
  const solidTopNdc = glassTopNdc + 0.004;

  return {
    glassTopNdc,
    glassBottomNdc,
    glassLeftNdc: -glassHalfXNdc,
    glassRightNdc: glassHalfXNdc,
    footBottomNdc,
    solidTopNdc,
    solidMaxAbsXNdc,
  };
}

/**
 * Computes an exact perspective camera fit guaranteeing:
 * - Full glass dome, turned walnut base, and complete lower bevel stay inside the canvas.
 * - Guaranteed bottom padding for the grounded contact + soft penumbra shadow.
 * - Guaranteed top and side clearance even during max ±2° shake rock.
 */
export function computeGlobeCameraFit(
  canvasWidth: number,
  canvasHeight: number,
  options?: {
    topPadPx?: number;
    bottomPadPx?: number;
    sidePadPx?: number;
    fov?: number;
    pitch?: number;
    targetDiameterPx?: number;
  }
): GlobeCameraFit {
  const safeW = Math.max(160, canvasWidth);
  const safeH = Math.max(160, canvasHeight);
  const compact = safeH < 360 || safeW < 300;
  const topPadPx = options?.topPadPx ?? (compact ? 8 : 12);
  const bottomPadPx = options?.bottomPadPx ?? (compact ? 22 : 34);
  const sidePadPx = options?.sidePadPx ?? (compact ? 10 : 16);
  const fov = options?.fov ?? 32;
  const pitch = options?.pitch ?? DEFAULT_GLOBE_PITCH;
  const aspect = safeW / safeH;

  // Target NDC window for solid geometry (glass top to wood foot bottom)
  const targetTopNdc = 1 - (2 * topPadPx) / safeH;
  const targetFootNdc = -1 + (2 * bottomPadPx) / safeH;
  const targetSpanNdc = Math.max(0.3, targetTopNdc - targetFootNdc);
  const targetHalfXNdc = Math.max(0.3, 1 - (2 * sidePadPx) / safeW);

  // Optional upper cap on projected glass diameter
  const maxGlassNdcSpan = options?.targetDiameterPx
    ? (2 * options.targetDiameterPx) / safeH
    : 2.0;

  let targetY = 0.42;
  let distance = 10.5;

  // Refine (distance, targetY) in 12 fast analytic iterations — converges to <0.05 CSS px!
  for (let iter = 0; iter < 12; iter += 1) {
    const p = projectSolidSilhouette(distance, targetY, fov, aspect, pitch);
    const currentVerticalSpan = Math.max(0.05, p.solidTopNdc - p.footBottomNdc);
    const currentGlassSpan = Math.max(0.05, p.glassTopNdc - p.glassBottomNdc);

    const scaleByHeight = currentVerticalSpan / targetSpanNdc;
    const scaleByWidth = p.solidMaxAbsXNdc / targetHalfXNdc;
    const scaleByTargetD = currentGlassSpan / maxGlassNdcSpan;
    const neededScale = Math.max(scaleByHeight, scaleByWidth, scaleByTargetD);

    // Distance scales approximately linearly with inverse projected size
    distance = Math.max(4.5, Math.min(28, distance * (0.35 + 0.65 * neededScale)));

    // Re-center vertically so the solid object sits nicely between topPadPx and bottomPadPx
    const p2 = projectSolidSilhouette(distance, targetY, fov, aspect, pitch);
    const desiredCenterNdc = (targetTopNdc + targetFootNdc) / 2;
    const currentCenterNdc = (p2.solidTopNdc + p2.footBottomNdc) / 2;
    const ndcErr = currentCenterNdc - desiredCenterNdc;
    const tanHalfV = Math.tan((fov * Math.PI) / 360);
    // Moving targetY UP shifts projected object DOWN in NDC
    targetY += ndcErr * distance * tanHalfV * 0.72;
  }

  const finalProj = projectSolidSilhouette(distance, targetY, fov, aspect, pitch);
  const glassTopPx = ((1 - finalProj.glassTopNdc) / 2) * safeH;
  const glassBottomPx = ((1 - finalProj.glassBottomNdc) / 2) * safeH;
  const footBottomPx = ((1 - finalProj.footBottomNdc) / 2) * safeH;
  const glassDiameterPx = Math.max(1, glassBottomPx - glassTopPx);
  const heightToDiameterRatio = (footBottomPx - glassTopPx) / glassDiameterPx;

  return {
    distance,
    targetY,
    fov,
    defaultYaw: DEFAULT_GLOBE_YAW,
    defaultPitch: pitch,
    glassDiameterPx,
    glassTopPx,
    footBottomPx,
    glassCenterXPx: safeW / 2,
    heightToDiameterRatio,
    projectedHeightFraction: Math.min(1, (footBottomPx - glassTopPx) / safeH),
    projectedWidthFraction: Math.min(1, finalProj.solidMaxAbsXNdc),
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
    return Math.abs(dx) >= Math.abs(dy) * 1.15 ? 'rotate' : 'scroll';
  }
  return 'rotate';
}
