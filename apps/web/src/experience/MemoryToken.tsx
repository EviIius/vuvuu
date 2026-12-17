import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MemoryRecord } from '@keepsake/shared';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';
import type { ThemeConfig } from '../themes/registry';

interface MemoryTokenProps {
  memory: MemoryRecord;
  token: string | null;
  index: number;
  total: number;
  theme: ThemeConfig;
  isSelected: boolean;
  isArriving: boolean;
  isHighlighted: boolean;
  isShuffling: boolean;
  /** True when this card is the chosen photo rising forward during the 600–1100ms Shake storyboard! */
  isShakeChosen: boolean;
  shakeStartTime: number | null;
  isDraggingRef: React.MutableRefObject<boolean>;
  constellationProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  onSelect: (memoryId: string) => void;
}

const WORLD_POS = new THREE.Vector3();

/**
 * Three carefully balanced floating anchor points inside the upper glass dome
 * that leave the glowing alpine chalet, front lamp, and engraved 2026 plaque completely clear.
 */
const ANCHOR_SLOTS: ReadonlyArray<{
  pos: [number, number, number];
  tilt: number;
  phase: number;
}> = [
  // Upper-left quiet floating anchor
  { pos: [-0.88, 1.32, 0.44], tilt: 0.085, phase: 0.2 },
  // Upper-right balanced floating anchor
  { pos: [0.92, 1.24, 0.34], tilt: -0.075, phase: 2.3 },
  // Upper-rear crown floating anchor (revealed prominently when turning the globe)
  { pos: [-0.08, 1.54, -0.76], tilt: 0.045, phase: 4.4 },
];

/**
 * Tactile warm-ivory Polaroid instant-photo card anchored inside the snow globe.
 *
 * - Showcases up to 3 well-anchored cards inside the dome keeping cabin & plaque clear.
 * - Uses 512px thumbnails only with strict GPU texture disposal.
 * - Rises smoothly forward and eases its tilt during 600–1100ms of the Shake storyboard.
 * - Suppresses accidental taps while the visitor is dragging to rotate the globe.
 */
export function MemoryToken({
  memory,
  token,
  index,
  theme,
  isSelected,
  isArriving,
  isHighlighted,
  isShuffling,
  isShakeChosen,
  shakeStartTime,
  isDraggingRef,
  constellationProgress,
  reducedMotion,
  onSelect,
}: MemoryTokenProps) {
  const groupRef = useRef<THREE.Group>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const { gl } = useThree();

  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const [hovered, setHovered] = useState(false);
  const arrivalStartRef = useRef<number | null>(null);

  const anchor = useMemo(() => {
    const slot = ANCHOR_SLOTS[index % ANCHOR_SLOTS.length]!;
    return {
      baseX: slot.pos[0],
      baseY: slot.pos[1],
      baseZ: slot.pos[2],
      tilt: slot.tilt,
      bobPhase: slot.phase,
      constellationX: Math.cos((index / 3) * Math.PI * 2 + 0.5) * 2.5,
      constellationY: 0.9 + (index - 1) * 0.38,
      constellationZ: Math.sin((index / 3) * Math.PI * 2 + 0.5) * 2.2,
    };
  }, [index]);

  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  // Load 512px thumbnail (isolated static public path for demo samples, authenticated client for events)
  useEffect(() => {
    let active = true;
    let loadedTex: THREE.Texture | null = null;
    const mem = memoryRef.current;

    const loadUrlPromise = isSampleMemory(mem)
      ? Promise.resolve(resolvePublicAssetUrl(mem.thumbPath))
      : token
        ? getDataClient().resolveMediaUrl(mem, 'thumb', token)
        : Promise.reject(new Error('No token'));

    loadUrlPromise
      .then((url) => {
        if (!active) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!active) return;
          const tex = new THREE.Texture(img);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          loadedTex = tex;
          setTexture(tex);
        };
        img.src = url;
      })
      .catch(() => {
        // Keep warm ivory card placeholder if thumbnail transiently fails
      });

    return () => {
      active = false;
      if (loadedTex) {
        loadedTex.dispose();
      }
      setTexture(null);
    };
  }, [memory.id, memory.thumbPath, token, gl]);

  useFrame((state, rawDelta) => {
    if (!groupRef.current) return;
    const t = state.clock.elapsedTime;
    const delta = Math.min(rawDelta, 0.05);
    const constellation = constellationProgress.current;

    if (isArriving && arrivalStartRef.current === null) {
      arrivalStartRef.current = t;
    } else if (!isArriving) {
      arrivalStartRef.current = null;
    }

    const bob = reducedMotion ? 0 : Math.sin(t * 1.05 + anchor.bobPhase) * 0.036;
    const driftX = reducedMotion ? 0 : Math.cos(t * 0.65 + anchor.bobPhase) * 0.024;

    let targetX = THREE.MathUtils.lerp(
      anchor.baseX + driftX,
      anchor.constellationX,
      constellation
    );
    let targetY = THREE.MathUtils.lerp(
      anchor.baseY + bob,
      anchor.constellationY,
      constellation
    );
    let targetZ = THREE.MathUtils.lerp(
      anchor.baseZ,
      anchor.constellationZ,
      constellation
    );

    let targetScale = hovered ? 1.12 : isHighlighted ? 1.1 : 1.0;
    let targetTilt = anchor.tilt * (1 - constellation * 0.7);

    // 600–1,100 ms Shake Storyboard: chosen Polaroid rises forward inside the dome & eases tilt upright!
    if (isShuffling && isShakeChosen && shakeStartTime !== null && !reducedMotion) {
      const elapsedMs = (performance.now() - shakeStartTime);
      if (elapsedMs >= 520) {
        const riseProgress = Math.min(1, (elapsedMs - 520) / 540);
        // Smooth cubic ease-out toward the front interior glass facing the viewer
        const ease = 1 - (1 - riseProgress) ** 3;
        // Compute a forward spot along camera viewing vector inside the dome (r ≈ 1.08)
        const camDirX = state.camera.position.x;
        const camDirZ = state.camera.position.z;
        const camLen = Math.max(0.001, Math.hypot(camDirX, camDirZ));
        const frontX = (camDirX / camLen) * 1.04;
        const frontZ = (camDirZ / camLen) * 1.04;
        const frontY = 1.06;

        targetX = THREE.MathUtils.lerp(targetX, frontX, ease);
        targetY = THREE.MathUtils.lerp(targetY, frontY, ease);
        targetZ = THREE.MathUtils.lerp(targetZ, frontZ, ease);
        targetScale = THREE.MathUtils.lerp(1.0, 1.38, ease);
        targetTilt = THREE.MathUtils.lerp(anchor.tilt, 0, ease);
      } else {
        // Gentle buoyant lift during initial swirl (100–520ms)
        targetY += 0.06;
        targetTilt += Math.sin(t * 7 + index) * 0.06;
      }
    } else if (isShuffling && !reducedMotion) {
      // Other non-chosen cards flutter subtly away slightly to keep focal clarity
      targetY += Math.sin(t * 5.2 + index * 2.1) * 0.04;
      targetTilt += Math.sin(t * 6.5 + index) * 0.07;
    }

    // Sweeping arrival arc when a visitor uploads a new memory
    if (isArriving && arrivalStartRef.current !== null && !reducedMotion) {
      const elapsed = Math.min(1, (t - arrivalStartRef.current) / 1.2);
      const ease = 1 - (1 - elapsed) ** 3;
      const arcLift = Math.sin(ease * Math.PI) * 0.4;
      targetX = THREE.MathUtils.lerp(0, targetX, ease);
      targetY = THREE.MathUtils.lerp(2.2, targetY, ease) + arcLift;
      targetZ = THREE.MathUtils.lerp(2.5, targetZ, ease);
      targetScale = THREE.MathUtils.lerp(1.5, 1.12, ease);
    }

    if (isSelected) {
      targetScale = 1.2;
      targetY += 0.08;
    }

    const lerpRate = 1 - Math.exp(-delta * (isShakeChosen && isShuffling ? 10 : 7));
    groupRef.current.position.x = THREE.MathUtils.lerp(
      groupRef.current.position.x,
      targetX,
      lerpRate
    );
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY,
      lerpRate
    );
    groupRef.current.position.z = THREE.MathUtils.lerp(
      groupRef.current.position.z,
      targetZ,
      lerpRate
    );

    const nextScale = THREE.MathUtils.lerp(
      groupRef.current.scale.x,
      targetScale,
      lerpRate
    );
    groupRef.current.scale.setScalar(nextScale);

    // Stay upright enough to read clearly from any angle
    groupRef.current.getWorldPosition(WORLD_POS);
    const camDx = state.camera.position.x - WORLD_POS.x;
    const camDz = state.camera.position.z - WORLD_POS.z;
    const sway =
      reducedMotion || (isShuffling && isShakeChosen)
        ? 0
        : Math.sin(t * 0.75 + anchor.bobPhase) * 0.08;
    const targetYaw = Math.atan2(camDx, camDz) + sway;

    let diff = targetYaw - groupRef.current.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    groupRef.current.rotation.y += diff * Math.min(1, delta * 8);

    groupRef.current.rotation.z = THREE.MathUtils.lerp(
      groupRef.current.rotation.z,
      targetTilt,
      lerpRate
    );

    if (haloMatRef.current) {
      const activeGlow = isHighlighted || isArriving || hovered || (isShuffling && isShakeChosen);
      const pulse = reducedMotion ? 0.36 : 0.28 + Math.sin(t * 3.2) * 0.12;
      haloMatRef.current.opacity = activeGlow ? pulse : 0;
      haloMatRef.current.visible = activeGlow;
    }
  });

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    // Suppress accidental photo taps while turning the globe
    if (isDraggingRef.current) return;
    onSelect(memory.id);
  };

  const emissiveBoost =
    isHighlighted || isArriving || hovered || (isShuffling && isShakeChosen)
      ? 0.44
      : 0.3;

  return (
    <group
      ref={groupRef}
      position={[anchor.baseX, anchor.baseY, anchor.baseZ]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (!isDraggingRef.current) setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Generous invisible touch/click hitbox */}
      <mesh visible={false}>
        <boxGeometry args={[0.58, 0.68, 0.16]} />
        <meshBasicMaterial />
      </mesh>

      {/* Subtle warm-amber aura behind hovered or rising chosen card */}
      <mesh position={[0, 0, -0.02]}>
        <planeGeometry args={[0.52, 0.61]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color="#F2B66A"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Fine dark-walnut edge shadow backing for tactile paper separation */}
      <mesh position={[0.008, -0.01, -0.016]}>
        <planeGeometry args={[0.425, 0.505]} />
        <meshBasicMaterial
          color="#101824"
          transparent
          opacity={0.34}
          depthWrite={false}
        />
      </mesh>

      {/* Warm ivory instant-photo paper frame (#F6F0E5) */}
      <mesh>
        <boxGeometry args={[0.42, 0.5, 0.022]} />
        <meshStandardMaterial
          color={theme.tokenStyle.frameColor}
          emissive="#FFF3DE"
          emissiveIntensity={isShuffling && isShakeChosen ? 0.24 : 0.12}
          roughness={0.62}
          metalness={0.02}
        />
      </mesh>

      {/* Front photograph inside warm ivory Polaroid mat */}
      <mesh position={[0, 0.036, 0.0125]}>
        <planeGeometry args={[0.362, 0.362]} />
        <meshStandardMaterial
          key={texture ? 'front-loaded' : 'front-placeholder'}
          map={texture ?? undefined}
          emissiveMap={texture ?? undefined}
          emissive="#FFFFFF"
          emissiveIntensity={texture ? emissiveBoost : 0}
          color={texture ? '#FFFFFF' : '#E5DCCB'}
          roughness={0.38}
        />
      </mesh>

      {/* Back photograph so rotating 180° never shows a blank slate */}
      <mesh position={[0, 0.036, -0.0125]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.362, 0.362]} />
        <meshStandardMaterial
          key={texture ? 'back-loaded' : 'back-placeholder'}
          map={texture ?? undefined}
          emissiveMap={texture ?? undefined}
          emissive="#FFFFFF"
          emissiveIntensity={texture ? emissiveBoost : 0}
          color={texture ? '#FFFFFF' : '#E5DCCB'}
          roughness={0.38}
        />
      </mesh>
    </group>
  );
}
