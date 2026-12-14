import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ExperienceState } from '../states/machine';

interface CameraDirectorProps {
  experienceState: ExperienceState;
  reducedMotion: boolean;
  glassFadeProgress: React.MutableRefObject<number>;
  shareProgress: React.MutableRefObject<number>;
}

const TARGET_IDLE_DESKTOP = new THREE.Vector3(0, 0.25, 0);
const TARGET_IDLE_MOBILE = new THREE.Vector3(0, -0.08, 0);
const TARGET_GALLERY = new THREE.Vector3(0, 0.65, 0);
const TARGET_SHARE = new THREE.Vector3(0, 0.45, 0);

const CAM_GALLERY = new THREE.Vector3(0, 4.2, 6.8);
const CAM_SHARE = new THREE.Vector3(0, 0.85, 7.6);

/**
 * Choreographs camera transitions and damped OrbitControls across experience states,
 * framing the globe at ~60–65% viewport height on desktop and lifting it cleanly above
 * the bottom dock on narrow mobile screens.
 */
export function CameraDirector({
  experienceState,
  reducedMotion,
  glassFadeProgress,
  shareProgress,
}: CameraDirectorProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const prevStateRef = useRef<ExperienceState>(experienceState);
  const isMobile = size.width < 640;

  const isGalleryLike =
    experienceState === 'gallery' || experienceState === 'gallery-transition';
  const isShareLike =
    experienceState === 'share' || experienceState === 'share-transition';
  const isArchiveLike =
    experienceState === 'archive' || experienceState === 'archive-transition';

  // Position camera gracefully on initial responsive viewport layout
  useEffect(() => {
    if (experienceState === 'globe-idle' || experienceState === 'boot') {
      camera.position.set(0, isMobile ? 1.25 : 1.15, isMobile ? 10.6 : 7.55);
      camera.lookAt(isMobile ? TARGET_IDLE_MOBILE : TARGET_IDLE_DESKTOP);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const speed = reducedMotion ? 24 : 4.6;
    const damp = 1 - Math.exp(-delta * speed);

    // Drive shared transformation progress refs cleanly for glass, miniature & orbit
    const targetGlassFade = isGalleryLike ? 1 : 0;
    const targetShare = isShareLike || isArchiveLike ? 1 : 0;
    glassFadeProgress.current = THREE.MathUtils.lerp(
      glassFadeProgress.current,
      targetGlassFade,
      damp
    );
    shareProgress.current = THREE.MathUtils.lerp(
      shareProgress.current,
      targetShare,
      damp
    );

    const controls = controlsRef.current;
    if (!controls) return;

    const desiredTarget = isGalleryLike
      ? TARGET_GALLERY
      : isShareLike || isArchiveLike
        ? TARGET_SHARE
        : isMobile
          ? TARGET_IDLE_MOBILE
          : TARGET_IDLE_DESKTOP;

    controls.target.lerp(desiredTarget, damp);

    // Guide camera position smoothly during major view transformations & memory arrival
    if (isGalleryLike) {
      camera.position.lerp(CAM_GALLERY, damp);
    } else if (isShareLike || isArchiveLike) {
      camera.position.lerp(CAM_SHARE, damp);
    } else if (experienceState === 'memory-arrival') {
      const arrivalCam = new THREE.Vector3(
        0,
        isMobile ? 1.25 : 1.15,
        isMobile ? 10.2 : 7.35
      );
      camera.position.lerp(arrivalCam, damp * 1.15);
    } else if (
      prevStateRef.current !== 'globe-idle' &&
      experienceState === 'globe-idle'
    ) {
      const idleCam = new THREE.Vector3(
        0,
        isMobile ? 1.25 : 1.15,
        isMobile ? 10.6 : 7.55
      );
      camera.position.lerp(idleCam, damp);
      if (camera.position.distanceTo(idleCam) < 0.08) {
        prevStateRef.current = 'globe-idle';
      }
    }

    if (experienceState !== 'globe-idle') {
      prevStateRef.current = experienceState;
    }

    controls.update();
  });

  const interactiveOrbit =
    experienceState === 'globe-idle' ||
    experienceState === 'memory-arrival' ||
    experienceState === 'shuffling';

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={interactiveOrbit}
      enablePan={false}
      enableZoom={true}
      enableDamping={true}
      dampingFactor={0.065}
      rotateSpeed={0.68}
      minDistance={5.2}
      maxDistance={11.5}
      minPolarAngle={0.48}
      maxPolarAngle={1.68}
      autoRotate={interactiveOrbit && !reducedMotion}
      autoRotateSpeed={0.28}
    />
  );
}
