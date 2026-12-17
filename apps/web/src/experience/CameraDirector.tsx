import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { DemoPropAnchorId } from '../demo/sampleMemories';
import type { ExperienceState } from '../states/machine';
import {
  classifyPointerGesture,
  computeGlobeCameraFit,
  DEFAULT_GLOBE_PITCH,
  DEFAULT_GLOBE_YAW,
  FRONT_VIEW_TOLERANCE_RAD,
  MAX_GLOBE_PITCH,
  MIN_GLOBE_PITCH,
  normalizeSignedAngle,
  shortestAngleDelta,
} from './framing';
import {
  pickVisibleDemoProp,
  projectSceneAnchor,
  type AnchorRegistry,
  type PropHitResult,
  type SceneAnchorId,
} from './propDiscovery';

export type GlobeTurnCommand =
  | { seq: number; kind: 'step'; deltaYaw: number }
  | { seq: number; kind: 'reset' };

export type OriginProjector = (
  anchorId: SceneAnchorId
) => { x: number; y: number; visible: boolean } | null;

interface CameraDirectorProps {
  experienceState: ExperienceState;
  reducedMotion: boolean;
  /** True when a modal/viewer/album is open — freezes drag & preserves exact yaw/framing. */
  controlsPaused: boolean;
  turnCommand: GlobeTurnCommand | null;
  isPublicSampleDemo: boolean;
  eligibleDemoMemoryIds: readonly string[];
  anchorRegistryRef: React.MutableRefObject<AnchorRegistry>;
  cameraYawRef: React.MutableRefObject<number>;
  originProjectorRef: React.MutableRefObject<OriginProjector | null>;
  onDragStateChange: (dragging: boolean) => void;
  onPointerOverPropChange: (overProp: boolean) => void;
  onHoverPropChange: (prop: DemoPropAnchorId | null) => void;
  onDirectPropSelect: (hit: PropHitResult) => void;
  onTurnedAwayChange: (turnedAway: boolean) => void;
  onUserInteracted: () => void;
  onBriskRelease: () => void;
}

const TARGET_VEC = new THREE.Vector3();
const DESIRED_POS = new THREE.Vector3();

interface MoveSample {
  time: number;
  deltaYaw: number;
}

/**
 * Tactile Warm Daylight camera, drag rotation, Front View reset, and direct prop discovery controller.
 *
 * - Keeps the globe mounted & unshrunk across all overlays (no camera jump on album/viewer open).
 * - Starts with brass year plaque centered (`yaw = 0`).
 * - Pointer-capture drag with 8px intent threshold, touch horizontal bias, 180ms glide capped at <=10°.
 * - Shortest-arc Front View reset (180–540ms), immediately interruptible by user input.
 * - Occlusion-aware direct prop hover (140ms dwell) and tap activation on demo globes.
 */
export function CameraDirector({
  experienceState,
  reducedMotion,
  controlsPaused,
  turnCommand,
  isPublicSampleDemo,
  eligibleDemoMemoryIds,
  anchorRegistryRef,
  cameraYawRef,
  originProjectorRef,
  onDragStateChange,
  onPointerOverPropChange,
  onHoverPropChange,
  onDirectPropSelect,
  onTurnedAwayChange,
  onUserInteracted,
  onBriskRelease,
}: CameraDirectorProps) {
  const { camera, gl, size, invalidate } = useThree();

  const yawRef = useRef(DEFAULT_GLOBE_YAW);
  const pitchRef = useRef(DEFAULT_GLOBE_PITCH);
  const isDraggingRef = useRef(false);

  // Smooth step or Front View reset animation state
  const animRef = useRef<{
    startYaw: number;
    targetYaw: number;
    startPitch: number;
    targetPitch: number;
    startTime: number;
    durationSec: number;
  } | null>(null);

  // Bounded 180ms release glide (max extra 10 deg = 0.1745 rad)
  const glideRef = useRef<{
    remainingYaw: number;
    elapsed: number;
    duration: number;
  } | null>(null);

  const lastCommandSeqRef = useRef(0);
  const lastReportedTurnedRef = useRef(false);
  const lastBriskReleaseMsRef = useRef(-10_000);
  const hoverTimerRef = useRef<number | null>(null);
  const pendingHoverPropRef = useRef<DemoPropAnchorId | null>(null);
  const activeHoverPropRef = useRef<DemoPropAnchorId | null>(null);

  const eligibleSet = useMemo(
    () => new Set(eligibleDemoMemoryIds),
    [eligibleDemoMemoryIds]
  );

  const interactive =
    !controlsPaused &&
    (experienceState === 'globe-idle' ||
      experienceState === 'memory-arrival' ||
      experienceState === 'shuffling');

  const canDiscoverProps =
    !controlsPaused && isPublicSampleDemo && experienceState === 'globe-idle';

  const reportTurnedStatus = (forceNow = false) => {
    if (isDraggingRef.current && !forceNow) return;
    const distFromFront = Math.abs(
      normalizeSignedAngle(yawRef.current - DEFAULT_GLOBE_YAW)
    );
    const turned = distFromFront > FRONT_VIEW_TOLERANCE_RAD;
    if (turned !== lastReportedTurnedRef.current) {
      lastReportedTurnedRef.current = turned;
      onTurnedAwayChange(turned);
    }
  };

  // Expose live 3D -> CSS pixel origin projector for Signature Shake & prop print handoff
  useEffect(() => {
    originProjectorRef.current = (anchorId: SceneAnchorId) => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return null;
      const proj = projectSceneAnchor(
        anchorRegistryRef.current,
        anchorId,
        camera,
        rect
      );
      if (!proj) return null;
      return { x: proj.x, y: proj.y, visible: proj.visible };
    };
    return () => {
      originProjectorRef.current = null;
    };
  }, [originProjectorRef, anchorRegistryRef, camera, gl.domElement]);

  // Apply accessible 18° Rotate Left / Right or shortest-arc Front View reset
  useEffect(() => {
    if (!turnCommand || turnCommand.seq === lastCommandSeqRef.current) return;
    lastCommandSeqRef.current = turnCommand.seq;
    glideRef.current = null;
    onUserInteracted();

    const nowSec = performance.now() / 1000;
    const baseYaw = animRef.current ? animRef.current.targetYaw : yawRef.current;

    if (turnCommand.kind === 'step') {
      const nextYaw = baseYaw + turnCommand.deltaYaw;
      if (reducedMotion) {
        yawRef.current = nextYaw;
        cameraYawRef.current = nextYaw;
        animRef.current = null;
        reportTurnedStatus(true);
      } else {
        animRef.current = {
          startYaw: yawRef.current,
          targetYaw: nextYaw,
          startPitch: pitchRef.current,
          targetPitch: pitchRef.current,
          startTime: nowSec,
          durationSec: 0.22,
        };
      }
    } else {
      // Front view: shortest signed arc back to DEFAULT_GLOBE_YAW (180ms..540ms)
      const delta = shortestAngleDelta(yawRef.current, DEFAULT_GLOBE_YAW);
      const targetYaw = yawRef.current + delta;
      if (reducedMotion) {
        yawRef.current = DEFAULT_GLOBE_YAW;
        pitchRef.current = DEFAULT_GLOBE_PITCH;
        cameraYawRef.current = DEFAULT_GLOBE_YAW;
        animRef.current = null;
        reportTurnedStatus(true);
      } else {
        const frac = Math.min(1, Math.abs(delta) / Math.PI);
        const dur = THREE.MathUtils.lerp(0.18, 0.54, frac);
        animRef.current = {
          startYaw: yawRef.current,
          targetYaw,
          startPitch: pitchRef.current,
          targetPitch: DEFAULT_GLOBE_PITCH,
          startTime: nowSec,
          durationSec: dur,
        };
      }
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnCommand, reducedMotion, invalidate]);

  // Clear hover immediately whenever controls pause or leave idle
  useEffect(() => {
    if (!canDiscoverProps) {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      pendingHoverPropRef.current = null;
      if (activeHoverPropRef.current !== null) {
        activeHoverPropRef.current = null;
        onHoverPropChange(null);
      }
      onPointerOverPropChange(false);
    }
  }, [canDiscoverProps, onHoverPropChange, onPointerOverPropChange]);

  // Exact perspective camera fit whenever real non-zero canvas size updates (preserving current yaw!)
  useEffect(() => {
    if (size.width < 10 || size.height < 10) return;
    const fit = computeGlobeCameraFit(size.width, size.height);
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== fit.fov) {
      camera.fov = fit.fov;
      camera.updateProjectionMatrix();
    }
    const horiz = Math.cos(pitchRef.current) * fit.distance;
    camera.position.set(
      Math.sin(yawRef.current) * horiz,
      fit.targetY + Math.sin(pitchRef.current) * fit.distance,
      Math.cos(yawRef.current) * horiz
    );
    camera.lookAt(0, fit.targetY, 0);
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  // Pointer-capture drag + direct prop hover/tap detection
  useEffect(() => {
    const dom = gl.domElement;

    let pointerId: number | null = null;
    let pointerType = 'mouse';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let gestureMode: 'undecided' | 'rotate' | 'scroll' = 'undecided';
    let downCandidate: PropHitResult | null = null;
    let recentMoves: MoveSample[] = [];

    const clearHover = () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      pendingHoverPropRef.current = null;
      if (activeHoverPropRef.current !== null) {
        activeHoverPropRef.current = null;
        onHoverPropChange(null);
      }
      onPointerOverPropChange(false);
    };

    const finishDrag = (allowGlide: boolean, releaseEvent?: PointerEvent) => {
      if (pointerId !== null) {
        try {
          if (dom.hasPointerCapture(pointerId)) {
            dom.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore
        }
      }

      const wasRotating = gestureMode === 'rotate';
      const candidate = downCandidate;
      pointerId = null;
      gestureMode = 'undecided';
      downCandidate = null;

      if (wasRotating) {
        isDraggingRef.current = false;
        onDragStateChange(false);

        if (allowGlide && !reducedMotion && recentMoves.length > 0) {
          const nowMs = performance.now();
          const windowSamples = recentMoves.filter((s) => nowMs - s.time <= 95);
          if (windowSamples.length > 0) {
            const sumDelta = windowSamples.reduce((acc, s) => acc + s.deltaYaw, 0);
            const spanSec = Math.max(
              0.02,
              (nowMs - windowSamples[0]!.time) / 1000
            );
            const velYaw = sumDelta / spanSec;
            // Cap release glide strictly to <= 10° (0.1745 rad) over up to 180ms
            const maxExtra = (10 * Math.PI) / 180;
            const extraYaw = THREE.MathUtils.clamp(velYaw * 0.085, -maxExtra, maxExtra);
            if (Math.abs(extraYaw) > 0.006) {
              glideRef.current = {
                remainingYaw: extraYaw,
                elapsed: 0,
                duration: 0.175,
              };
            }
            // Quiet fir settle specks on brisk drag release (3s cooldown)
            if (
              Math.abs(velYaw) > 1.35 &&
              nowMs - lastBriskReleaseMsRef.current >= 3000
            ) {
              lastBriskReleaseMsRef.current = nowMs;
              onBriskRelease();
            }
          }
        }
        recentMoves = [];
        reportTurnedStatus(true);
        invalidate();
        return;
      }

      // Not rotated: check for valid direct prop tap on release (Section 13.2)
      if (candidate && releaseEvent && canDiscoverProps) {
        const rect = dom.getBoundingClientRect();
        const releaseHit = pickVisibleDemoProp(
          anchorRegistryRef.current,
          camera,
          rect,
          releaseEvent.clientX,
          releaseEvent.clientY,
          eligibleSet,
          pointerType === 'touch' ? 30 : 26
        );
        if (releaseHit && releaseHit.anchorId === candidate.anchorId) {
          onUserInteracted();
          clearHover();
          onDirectPropSelect(releaseHit);
        }
      }
      recentMoves = [];
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      if (!e.isPrimary) {
        // Multitouch cancels pending single-finger drag/tap cleanly
        finishDrag(false);
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Interrupt any running Front View animation or release glide immediately
      animRef.current = null;
      glideRef.current = null;

      pointerId = e.pointerId;
      pointerType = e.pointerType;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      gestureMode = 'undecided';
      recentMoves = [];

      if (canDiscoverProps) {
        const rect = dom.getBoundingClientRect();
        downCandidate = pickVisibleDemoProp(
          anchorRegistryRef.current,
          camera,
          rect,
          e.clientX,
          e.clientY,
          eligibleSet,
          e.pointerType === 'touch' ? 30 : 26
        );
      } else {
        downCandidate = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      // Fine-pointer hover prop discovery (when not actively dragging)
      if (pointerId === null) {
        if (e.pointerType !== 'mouse' || !canDiscoverProps) return;
        const rect = dom.getBoundingClientRect();
        const hit = pickVisibleDemoProp(
          anchorRegistryRef.current,
          camera,
          rect,
          e.clientX,
          e.clientY,
          eligibleSet,
          26
        );
        const nextProp = hit?.anchorId ?? null;
        onPointerOverPropChange(nextProp !== null);

        if (nextProp !== pendingHoverPropRef.current) {
          pendingHoverPropRef.current = nextProp;
          if (hoverTimerRef.current !== null) {
            window.clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
          }
          if (nextProp === null) {
            if (activeHoverPropRef.current !== null) {
              activeHoverPropRef.current = null;
              onHoverPropChange(null);
              invalidate();
            }
          } else {
            // 140ms stable hover delay before subtle prop highlight (Section 13.1)
            hoverTimerRef.current = window.setTimeout(() => {
              hoverTimerRef.current = null;
              if (pendingHoverPropRef.current === nextProp && !isDraggingRef.current) {
                activeHoverPropRef.current = nextProp;
                onHoverPropChange(nextProp);
                invalidate();
              }
            }, 140);
          }
        }
        return;
      }

      if (e.pointerId !== pointerId || !interactive) return;
      if (gestureMode === 'scroll') return;

      const totalDx = e.clientX - startX;
      const totalDy = e.clientY - startY;

      if (gestureMode === 'undecided') {
        const nextMode = classifyPointerGesture(totalDx, totalDy, pointerType, 8);
        if (nextMode === 'undecided') return;
        gestureMode = nextMode;
        downCandidate = null; // Movement exceeded 8px: cancel any pending prop tap!
        clearHover();

        if (nextMode === 'scroll') {
          pointerId = null;
          return;
        }
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        isDraggingRef.current = true;
        onDragStateChange(true);
        onUserInteracted();
        lastX = e.clientX;
        lastY = e.clientY;
        return;
      }

      // Active horizontal rotation: drag of 0.5*D turns ~52° (Section 7)
      const stepX = e.clientX - lastX;
      const stepY = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const fit = computeGlobeCameraFit(size.width, size.height);
      const halfDiameterPx = Math.max(110, fit.glassDiameterPx * 0.5);
      const yawSensitivity = ((54 * Math.PI) / 180) / halfDiameterPx;
      const pitchSensitivity = 0.0028;

      const deltaYaw = -stepX * yawSensitivity;
      const deltaPitch = stepY * pitchSensitivity;

      yawRef.current += deltaYaw;
      cameraYawRef.current = yawRef.current;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + deltaPitch,
        MIN_GLOBE_PITCH,
        MAX_GLOBE_PITCH
      );

      const nowMs = performance.now();
      recentMoves.push({ time: nowMs, deltaYaw });
      if (recentMoves.length > 14) recentMoves.shift();

      invalidate();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pointerId !== null && e.pointerId === pointerId) {
        finishDrag(true, e);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (pointerId !== null && e.pointerId === pointerId) {
        finishDrag(false);
      }
    };

    const onPointerLeave = () => {
      if (pointerId === null) {
        clearHover();
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerCancel);
    dom.addEventListener('pointerleave', onPointerLeave);

    return () => {
      clearHover();
      finishDrag(false);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerCancel);
      dom.removeEventListener('pointerleave', onPointerLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gl.domElement,
    interactive,
    canDiscoverProps,
    reducedMotion,
    size.width,
    size.height,
    eligibleSet,
    camera,
    invalidate,
  ]);

  useFrame((_, rawDelta) => {
    if (size.width < 10 || size.height < 10) return;
    const delta = Math.min(rawDelta, 0.05);

    // 1. Stepped turn or Front View reset animation
    if (animRef.current) {
      const a = animRef.current;
      const nowSec = performance.now() / 1000;
      const p = Math.min(1, (nowSec - a.startTime) / Math.max(0.01, a.durationSec));
      // Smooth cubic-out ease
      const eased = 1 - (1 - p) ** 3;
      yawRef.current = THREE.MathUtils.lerp(a.startYaw, a.targetYaw, eased);
      pitchRef.current = THREE.MathUtils.lerp(a.startPitch, a.targetPitch, eased);
      cameraYawRef.current = yawRef.current;
      if (p >= 1) {
        yawRef.current = a.targetYaw;
        pitchRef.current = a.targetPitch;
        cameraYawRef.current = yawRef.current;
        animRef.current = null;
        reportTurnedStatus(true);
      } else {
        invalidate();
      }
    }

    // 2. Capped <=10° release glide over <=180ms
    if (glideRef.current && !isDraggingRef.current) {
      const g = glideRef.current;
      const prevFrac = g.elapsed / g.duration;
      g.elapsed = Math.min(g.duration, g.elapsed + delta);
      const nextFrac = g.elapsed / g.duration;
      // Ease-out derivative integrated cleanly so exact sum === remainingYaw
      const prevEase = 1 - (1 - prevFrac) ** 2;
      const nextEase = 1 - (1 - nextFrac) ** 2;
      yawRef.current += g.remainingYaw * (nextEase - prevEase);
      cameraYawRef.current = yawRef.current;
      if (nextFrac >= 1) {
        glideRef.current = null;
        reportTurnedStatus(true);
      } else {
        invalidate();
      }
    }

    // Always lock camera cleanly to the exact unshrunk resting fit (never shifts when overlays open!)
    const fit = computeGlobeCameraFit(size.width, size.height);
    const horiz = Math.cos(pitchRef.current) * fit.distance;
    DESIRED_POS.set(
      Math.sin(yawRef.current) * horiz,
      fit.targetY + Math.sin(pitchRef.current) * fit.distance,
      Math.cos(yawRef.current) * horiz
    );
    TARGET_VEC.set(0, fit.targetY, 0);

    camera.position.copy(DESIRED_POS);
    camera.lookAt(TARGET_VEC);
  });

  return null;
}
