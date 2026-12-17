import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ExperienceState } from '../states/machine';
import {
  classifyPointerGesture,
  computeGlobeCameraFit,
  DEFAULT_GLOBE_PITCH,
  DEFAULT_GLOBE_YAW,
  MAX_GLOBE_PITCH,
  MIN_GLOBE_PITCH,
} from './framing';

export interface RotateCommand {
  seq: number;
  deltaYaw: number;
}

interface CameraDirectorProps {
  experienceState: ExperienceState;
  reducedMotion: boolean;
  /** True when a modal/viewer/dialog is open and scene pointer drag should pause (remembering orientation). */
  controlsPaused: boolean;
  rotateCommand: RotateCommand | null;
  isDraggingRef: React.MutableRefObject<boolean>;
  onDragStateChange: (dragging: boolean) => void;
  onUserRotated: () => void;
  glassFadeProgress: React.MutableRefObject<number>;
  shareProgress: React.MutableRefObject<number>;
}

const TARGET_VEC = new THREE.Vector3();
const DESIRED_POS = new THREE.Vector3();

/**
 * Tailored Blue Hour camera & pointer-capture rotation controller.
 *
 * - Fits the entire globe + walnut pedestal + contact shadow using BOTH width & height.
 * - Starts fixed at a subtle three-quarter angle (~21°) showing roof, porch & firewood side.
 * - Pointer-capture drag with 8 CSS px tap-vs-drag threshold, touch horizontal bias
 *   (so vertical swipes scroll the page and pinch-to-zoom remains native), limited pitch,
 *   and a short capped release glide (160–200ms) that stops on the next tap/drag.
 * - Responds to accessible Rotate Left / Rotate Right button commands.
 * - Preserves exact yaw/pitch orientation while photo viewer or dialogs are open.
 */
export function CameraDirector({
  experienceState,
  reducedMotion,
  controlsPaused,
  rotateCommand,
  isDraggingRef,
  onDragStateChange,
  onUserRotated,
  glassFadeProgress,
  shareProgress,
}: CameraDirectorProps) {
  const { camera, gl, size, invalidate } = useThree();

  const yawRef = useRef(DEFAULT_GLOBE_YAW);
  const pitchRef = useRef(DEFAULT_GLOBE_PITCH);
  const targetYawRef = useRef<number | null>(null);
  const velocityYawRef = useRef(0);
  const velocityPitchRef = useRef(0);
  const glideRemainingRef = useRef(0);
  const lastCommandSeqRef = useRef(0);
  const reportedRotateRef = useRef(false);

  const isGalleryLike =
    experienceState === 'gallery' || experienceState === 'gallery-transition';
  const isShareLike =
    experienceState === 'share' || experienceState === 'share-transition';
  const isArchiveLike =
    experienceState === 'archive' || experienceState === 'archive-transition';

  const interactive =
    !controlsPaused &&
    (experienceState === 'globe-idle' ||
      experienceState === 'memory-arrival' ||
      experienceState === 'shuffling');

  // Apply accessible Rotate Left / Rotate Right commands cleanly
  useEffect(() => {
    if (!rotateCommand || rotateCommand.seq === lastCommandSeqRef.current) return;
    lastCommandSeqRef.current = rotateCommand.seq;
    velocityYawRef.current = 0;
    velocityPitchRef.current = 0;
    glideRemainingRef.current = 0;

    const base = targetYawRef.current ?? yawRef.current;
    const nextYaw = base + rotateCommand.deltaYaw;
    if (reducedMotion) {
      yawRef.current = nextYaw;
      targetYawRef.current = null;
    } else {
      targetYawRef.current = nextYaw;
    }
    if (!reportedRotateRef.current) {
      reportedRotateRef.current = true;
      onUserRotated();
    }
    invalidate();
  }, [rotateCommand, reducedMotion, onUserRotated, invalidate]);

  // Update PerspectiveCamera FOV & initial position cleanly whenever canvas dimensions change
  useEffect(() => {
    const fit = computeGlobeCameraFit(size.width, size.height);
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== fit.fov) {
      camera.fov = fit.fov;
      camera.updateProjectionMatrix();
    }
    // Snap immediately on initial layout / resize so poster-to-canvas alignment is exact
    const horiz = Math.cos(pitchRef.current) * fit.distance;
    camera.position.set(
      Math.sin(yawRef.current) * horiz,
      fit.targetY + Math.sin(pitchRef.current) * fit.distance,
      Math.cos(yawRef.current) * horiz
    );
    camera.lookAt(0, fit.targetY, 0);
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  // Pointer-capture drag with 8px tap-vs-drag threshold, touch horizontal bias, and 180ms capped glide
  useEffect(() => {
    const dom = gl.domElement;

    let pointerId: number | null = null;
    let pointerType = 'mouse';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveTime = 0;
    let gestureMode: 'undecided' | 'rotate' | 'scroll' = 'undecided';

    const finishDrag = (withGlide: boolean) => {
      if (pointerId !== null) {
        try {
          if (dom.hasPointerCapture(pointerId)) {
            dom.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore if capture already released
        }
      }
      const wasRotating = gestureMode === 'rotate';
      pointerId = null;
      gestureMode = 'undecided';

      if (wasRotating) {
        if (withGlide && !reducedMotion) {
          // Cap release glide strictly to ~180ms (within 120–220ms budget)
          glideRemainingRef.current = 0.18;
        } else {
          velocityYawRef.current = 0;
          velocityPitchRef.current = 0;
          glideRemainingRef.current = 0;
        }
        // Keep isDraggingRef true until next macrotask so pointerup -> click doesn't open a Polaroid!
        window.setTimeout(() => {
          isDraggingRef.current = false;
          onDragStateChange(false);
        }, 0);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Immediately stop any lingering release glide or stepped button turn
      velocityYawRef.current = 0;
      velocityPitchRef.current = 0;
      glideRemainingRef.current = 0;
      targetYawRef.current = null;

      pointerId = e.pointerId;
      pointerType = e.pointerType;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMoveTime = performance.now();
      gestureMode = 'undecided';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointerId === null || e.pointerId !== pointerId || !interactive) return;

      if (gestureMode === 'scroll') return;

      const totalDx = e.clientX - startX;
      const totalDy = e.clientY - startY;

      if (gestureMode === 'undecided') {
        const nextMode = classifyPointerGesture(totalDx, totalDy, pointerType, 8);
        if (nextMode === 'undecided') return;
        gestureMode = nextMode;
        if (nextMode === 'scroll') {
          pointerId = null;
          return;
        }
        // Confirmed horizontal rotation: capture pointer cleanly
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic pointer events without active capture
        }
        isDraggingRef.current = true;
        onDragStateChange(true);
        lastX = e.clientX;
        lastY = e.clientY;
        lastMoveTime = performance.now();
        return;
      }

      // Active rotation
      const now = performance.now();
      const dtSec = Math.max(0.008, (now - lastMoveTime) / 1000);
      const stepX = e.clientX - lastX;
      const stepY = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMoveTime = now;

      // Tuned yaw sensitivity so a short drag smoothly reveals the chalet side wall
      const yawSensitivity = Math.min(0.0095, 2.55 / Math.max(280, size.width));
      const pitchSensitivity = 0.0038;

      const deltaYaw = -stepX * yawSensitivity;
      const deltaPitch = stepY * pitchSensitivity;

      yawRef.current += deltaYaw;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + deltaPitch,
        MIN_GLOBE_PITCH,
        MAX_GLOBE_PITCH
      );

      velocityYawRef.current = THREE.MathUtils.clamp(deltaYaw / dtSec, -4.2, 4.2);
      velocityPitchRef.current = THREE.MathUtils.clamp(deltaPitch / dtSec, -1.6, 1.6);

      if (!reportedRotateRef.current && Math.abs(totalDx) > 18) {
        reportedRotateRef.current = true;
        onUserRotated();
      }
      invalidate();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pointerId !== null && e.pointerId === pointerId) {
        finishDrag(true);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (pointerId !== null && e.pointerId === pointerId) {
        finishDrag(false);
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerCancel);

    return () => {
      finishDrag(false);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [
    gl.domElement,
    interactive,
    reducedMotion,
    size.width,
    isDraggingRef,
    onDragStateChange,
    onUserRotated,
    invalidate,
  ]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const damp = 1 - Math.exp(-delta * (reducedMotion ? 24 : 7.5));

    // Shared view transformation refs
    glassFadeProgress.current = THREE.MathUtils.lerp(
      glassFadeProgress.current,
      isGalleryLike ? 1 : 0,
      damp
    );
    shareProgress.current = THREE.MathUtils.lerp(
      shareProgress.current,
      isShareLike || isArchiveLike ? 1 : 0,
      damp
    );

    // Smooth stepped rotation from Rotate Left / Rotate Right buttons
    if (targetYawRef.current !== null) {
      const diff = targetYawRef.current - yawRef.current;
      if (Math.abs(diff) < 0.002) {
        yawRef.current = targetYawRef.current;
        targetYawRef.current = null;
      } else {
        yawRef.current += diff * (1 - Math.exp(-delta * 12));
        invalidate();
      }
    }

    // Capped 180ms release glide after manual drag
    if (glideRemainingRef.current > 0 && !isDraggingRef.current) {
      const step = Math.min(delta, glideRemainingRef.current);
      const decayFactor = glideRemainingRef.current / 0.18;
      yawRef.current += velocityYawRef.current * step * decayFactor * 0.45;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + velocityPitchRef.current * step * decayFactor * 0.35,
        MIN_GLOBE_PITCH,
        MAX_GLOBE_PITCH
      );
      glideRemainingRef.current = Math.max(0, glideRemainingRef.current - delta);
      if (glideRemainingRef.current <= 0.001) {
        velocityYawRef.current = 0;
        velocityPitchRef.current = 0;
      } else {
        invalidate();
      }
    }

    const fit = computeGlobeCameraFit(size.width, size.height);
    const activeDistance = isGalleryLike
      ? fit.distance * 1.05
      : fit.distance;
    const activePitch = isGalleryLike ? 0.52 : pitchRef.current;
    const activeTargetY = isGalleryLike ? 0.65 : fit.targetY;

    const horiz = Math.cos(activePitch) * activeDistance;
    DESIRED_POS.set(
      Math.sin(yawRef.current) * horiz,
      activeTargetY + Math.sin(activePitch) * activeDistance,
      Math.cos(yawRef.current) * horiz
    );
    TARGET_VEC.set(0, activeTargetY, 0);

    // Tight camera tracking during drag, smooth ease during view transitions
    if (isDraggingRef.current || reducedMotion) {
      camera.position.copy(DESIRED_POS);
    } else {
      camera.position.lerp(DESIRED_POS, 1 - Math.exp(-delta * 14));
    }
    camera.lookAt(TARGET_VEC);
  });

  return null;
}
