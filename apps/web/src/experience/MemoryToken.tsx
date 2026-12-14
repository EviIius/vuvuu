import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MemoryRecord } from '@keepsake/shared';
import { getDataClient } from '../backend/runtime';
import type { ThemeConfig } from '../themes/registry';

interface MemoryTokenProps {
  memory: MemoryRecord;
  token: string;
  index: number;
  total: number;
  theme: ThemeConfig;
  isSelected: boolean;
  isArriving: boolean;
  isShuffling: boolean;
  constellationProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  onSelect: (memoryId: string) => void;
}

/**
 * Physical 3D Polaroid memory frame (with subtle alternate ornament medallion accents)
 * suspended inside the snow globe. Uses ONLY the 512px thumbnail derivative and
 * strictly disposes its GPU Texture when evicted or unmounted.
 */
export function MemoryToken({
  memory,
  token,
  index,
  total,
  theme,
  isSelected,
  isArriving,
  isShuffling,
  constellationProgress,
  reducedMotion,
  onSelect,
}: MemoryTokenProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const [hovered, setHovered] = useState(false);
  const arrivalStartRef = useRef<number | null>(null);

  const isOrnamentStyle = index % 4 === 3;
  const ornamentAccent =
    theme.tokenStyle.ornamentColors[index % theme.tokenStyle.ornamentColors.length] ??
    theme.palette.burgundy;

  // Deterministic orbit slot inside the snow globe sphere
  const orbitSpec = useMemo(() => {
    const count = Math.max(1, total);
    const angle = (index / count) * Math.PI * 2 + 0.35;
    const tier = index % 2;
    const radius = tier === 0 ? 1.12 : 1.24;
    const height = tier === 0 ? 0.88 : 1.22;
    const tilt = ((index % 5) - 2) * 0.065;
    const bobPhase = index * 1.37;

    // Radial constellation target outside the globe for GLOBE -> MEMORY ORBIT -> GALLERY
    const constellationRadius = 2.45 + (index % 3) * 0.42;
    const constellationY = 0.72 + ((index % 4) - 1.5) * 0.48;

    return {
      angle,
      radius,
      height,
      tilt,
      bobPhase,
      constellationRadius,
      constellationY,
    };
  }, [index, total]);

  // Load 512px thumbnail via authenticated client (never full 1600px display image in 3D!)
  useEffect(() => {
    let active = true;
    let loadedTex: THREE.Texture | null = null;
    const client = getDataClient();

    client
      .resolveMediaUrl(memory, 'thumb', token)
      .then((objectUrl) => {
        if (!active) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!active) return;
          const tex = new THREE.Texture(img);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          loadedTex = tex;
          setTexture(tex);
        };
        img.src = objectUrl;
      })
      .catch(() => {
        // Keep graceful cream frame placeholder if fetch transiently fails
      });

    return () => {
      active = false;
      if (loadedTex) {
        loadedTex.dispose();
      }
      setTexture(null);
    };
  }, [memory, token]);

  useEffect(() => {
    if (hovered) {
      document.body.style.cursor = 'pointer';
      return () => {
        document.body.style.cursor = 'auto';
      };
    }
    return undefined;
  }, [hovered]);

  useFrame((state, rawDelta) => {
    if (!groupRef.current) return;
    const t = state.clock.elapsedTime;
    const delta = Math.min(rawDelta, 0.05);
    const constellation = constellationProgress.current;

    // Track arrival arc timestamp
    if (isArriving && arrivalStartRef.current === null) {
      arrivalStartRef.current = t;
    } else if (!isArriving) {
      arrivalStartRef.current = null;
    }

    const orbitSpin = reducedMotion
      ? 0
      : t * (isShuffling ? 1.85 : 0.14);
    const angle = orbitSpec.angle + orbitSpin;

    const r = THREE.MathUtils.lerp(
      orbitSpec.radius,
      orbitSpec.constellationRadius,
      constellation
    );
    const baseY = THREE.MathUtils.lerp(
      orbitSpec.height,
      orbitSpec.constellationY,
      constellation
    );
    const bob = reducedMotion ? 0 : Math.sin(t * 1.35 + orbitSpec.bobPhase) * 0.042;

    let targetX = Math.cos(angle) * r;
    let targetY = baseY + bob;
    let targetZ = Math.sin(angle) * r;
    let targetScale = hovered ? 1.12 : 1.0;

    // Newly uploaded memory sweeps gracefully from upper foreground into the globe
    if (isArriving && arrivalStartRef.current !== null && !reducedMotion) {
      const elapsed = Math.min(1, (t - arrivalStartRef.current) / 1.15);
      const ease = 1 - (1 - elapsed) ** 3;
      const startX = 0;
      const startY = 2.6;
      const startZ = 2.4;
      const arcLift = Math.sin(ease * Math.PI) * 0.65;
      targetX = THREE.MathUtils.lerp(startX, targetX, ease);
      targetY = THREE.MathUtils.lerp(startY, targetY, ease) + arcLift;
      targetZ = THREE.MathUtils.lerp(startZ, targetZ, ease);
      targetScale = THREE.MathUtils.lerp(1.45, 1.0, ease);
    }

    if (isSelected) {
      targetScale = 1.2;
      targetY += 0.12;
    }

    const lerpRate = 1 - Math.exp(-delta * (isShuffling ? 6 : 8));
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

    // Orient Polaroids cleanly outward from center (or facing slightly toward camera in constellation)
    const outwardY = Math.atan2(
      groupRef.current.position.x,
      groupRef.current.position.z
    );
    groupRef.current.rotation.y = outwardY;
    groupRef.current.rotation.z =
      orbitSpec.tilt * (1 - constellation * 0.65) +
      (isShuffling && !reducedMotion ? Math.sin(t * 9 + index) * 0.18 : 0);
  });

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect(memory.id);
  };

  if (isOrnamentStyle) {
    // Alternate tactile heirloom brass/burgundy medallion ornament frame
    return (
      <group
        ref={groupRef}
        position={[
          Math.cos(orbitSpec.angle) * orbitSpec.radius,
          orbitSpec.height,
          Math.sin(orbitSpec.angle) * orbitSpec.radius,
        ]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Brass hanging ring */}
        <mesh position={[0, 0.215, 0]}>
          <torusGeometry args={[0.032, 0.008, 8, 16]} />
          <meshStandardMaterial
            color={theme.palette.brass}
            metalness={0.78}
            roughness={0.28}
          />
        </mesh>

        {/* Ornament medallion body */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.19, 0.19, 0.028, 28]} />
          <meshStandardMaterial
            color={ornamentAccent}
            roughness={0.38}
            metalness={0.22}
          />
        </mesh>

        {/* Brass rim bezel */}
        <mesh>
          <torusGeometry args={[0.182, 0.012, 10, 28]} />
          <meshStandardMaterial
            color={theme.palette.brass}
            metalness={0.75}
            roughness={0.3}
          />
        </mesh>

        {/* Circular thumbnail inset (front & back) */}
        <mesh position={[0, 0, 0.016]}>
          <circleGeometry args={[0.152, 24]} />
          <meshStandardMaterial
            map={texture ?? undefined}
            color={texture ? '#FFFFFF' : '#EFE7DA'}
            roughness={0.42}
          />
        </mesh>
        <mesh position={[0, 0, -0.016]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[0.152, 24]} />
          <meshStandardMaterial color={theme.tokenStyle.backColor} roughness={0.72} />
        </mesh>
      </group>
    );
  }

  // Primary tactile Polaroid-style physical keepsake card
  return (
    <group
      ref={groupRef}
      position={[
        Math.cos(orbitSpec.angle) * orbitSpec.radius,
        orbitSpec.height,
        Math.sin(orbitSpec.angle) * orbitSpec.radius,
      ]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Tiny brass hanging eyelet */}
      <mesh position={[0, 0.215, 0]}>
        <torusGeometry args={[0.024, 0.006, 6, 14]} />
        <meshStandardMaterial
          color={theme.palette.brass}
          metalness={0.78}
          roughness={0.28}
        />
      </mesh>

      {/* Thick cream cardstock Polaroid body */}
      <mesh>
        <boxGeometry args={[0.31, 0.38, 0.022]} />
        <meshStandardMaterial
          color={theme.tokenStyle.frameColor}
          roughness={0.68}
          metalness={0.02}
        />
      </mesh>

      {/* Subtle warm back-plate detailing */}
      <mesh position={[0, 0, -0.012]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.27, 0.34]} />
        <meshStandardMaterial color={theme.tokenStyle.backColor} roughness={0.85} />
      </mesh>

      {/* Crisp 512px thumbnail surface */}
      <mesh position={[0, 0.028, 0.013]}>
        <planeGeometry args={[0.265, 0.265]} />
        <meshStandardMaterial
          map={texture ?? undefined}
          color={texture ? '#FFFFFF' : '#EDE6D8'}
          roughness={0.45}
        />
      </mesh>
    </group>
  );
}
