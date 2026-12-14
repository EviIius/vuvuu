import { useFrame, useThree } from '@react-three/fiber';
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
  isHighlighted: boolean;
  isShuffling: boolean;
  constellationProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  onSelect: (memoryId: string) => void;
}

const WORLD_POS = new THREE.Vector3();

/**
 * Large, double-sided, gently camera-facing physical 3D Polaroid memory card
 * (with heirloom medallion accent variants) suspended inside the snow globe.
 *
 * - Uses ONLY 512px thumbnails with strict GPU texture disposal.
 * - Faces gently toward the viewer horizontally so photos never appear as edge-on slivers.
 * - Warm backlit emissive tint + subtle golden highlight halo for newly placed memories.
 * - Generous invisible tap target for effortless mobile touchscreen taps.
 */
export function MemoryToken({
  memory,
  token,
  index,
  total,
  theme,
  isSelected,
  isArriving,
  isHighlighted,
  isShuffling,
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

  const isOrnamentStyle = index > 0 && index % 4 === 3;
  const ornamentAccent =
    theme.tokenStyle.ornamentColors[index % theme.tokenStyle.ornamentColors.length] ??
    theme.palette.burgundy;

  // Deterministic orbit slot: index 0 (newest memory) sits proudly in the front-center hero arc!
  const orbitSpec = useMemo(() => {
    const count = Math.max(1, total);
    // Start at angle = +PI/2 so sin(angle)=1, cos(angle)=0 -> z=+radius (directly facing front camera!)
    const baseAngle = Math.PI / 2 + (index / count) * Math.PI * 2;
    const isHero = index === 0;
    const tier = index % 2;
    const radius = isHero ? 0.94 : tier === 0 ? 1.06 : 1.15;
    const height = isHero ? 1.24 : tier === 0 ? 1.04 : 1.38;
    const tilt = isHero ? -0.04 : ((index % 5) - 2) * 0.065;
    const bobPhase = index * 1.41;

    // Radial constellation target outside the globe for GLOBE -> MEMORY ORBIT -> GALLERY
    const constellationRadius = 2.55 + (index % 3) * 0.45;
    const constellationY = 0.78 + ((index % 4) - 1.5) * 0.48;

    return {
      baseAngle,
      isHero,
      radius,
      height,
      tilt,
      bobPhase,
      constellationRadius,
      constellationY,
    };
  }, [index, total]);

  // Load 512px thumbnail via authenticated client (never full 1600px display image in 3D!)
  // Depend on memory.id + thumbPath (not object reference) so existing Polaroids never flash blank on poll or new uploads.
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  useEffect(() => {
    let active = true;
    let loadedTex: THREE.Texture | null = null;
    const client = getDataClient();

    client
      .resolveMediaUrl(memoryRef.current, 'thumb', token)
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
          tex.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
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
  }, [memory.id, memory.thumbPath, token, gl]);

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

    if (isArriving && arrivalStartRef.current === null) {
      arrivalStartRef.current = t;
    } else if (!isArriving) {
      arrivalStartRef.current = null;
    }

    // Gentle drift (slower when highlighted so the newly placed photo stays right in view!)
    const orbitSpeed = reducedMotion
      ? 0
      : isShuffling
        ? 1.95
        : isHighlighted
          ? 0.03
          : 0.095;
    const angle = orbitSpec.baseAngle + t * orbitSpeed;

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
    const bob = reducedMotion ? 0 : Math.sin(t * 1.4 + orbitSpec.bobPhase) * 0.048;

    let targetX = Math.cos(angle) * r;
    let targetY = baseY + bob;
    let targetZ = Math.sin(angle) * r;

    // Emphasize newly placed / hero memory slightly larger so it immediately catches the eye!
    let targetScale = hovered
      ? 1.16
      : isHighlighted
        ? 1.15
        : orbitSpec.isHero && total <= 6
          ? 1.08
          : 1.0;

    // Dramatic sweeping arrival arc right into the hero front position inside the globe
    if (isArriving && arrivalStartRef.current !== null && !reducedMotion) {
      const elapsed = Math.min(1, (t - arrivalStartRef.current) / 1.25);
      const ease = 1 - (1 - elapsed) ** 3;
      const startX = 0;
      const startY = 2.45;
      const startZ = 2.95;
      const arcLift = Math.sin(ease * Math.PI) * 0.45;
      targetX = THREE.MathUtils.lerp(startX, targetX, ease);
      targetY = THREE.MathUtils.lerp(startY, targetY, ease) + arcLift;
      targetZ = THREE.MathUtils.lerp(startZ, targetZ, ease);
      targetScale = THREE.MathUtils.lerp(1.65, 1.18, ease);
    }

    if (isSelected) {
      targetScale = 1.24;
      targetY += 0.12;
    }

    const lerpRate = 1 - Math.exp(-delta * (isShuffling ? 6.5 : 8));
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

    // Gently face camera horizontally so EVERY Polaroid is clearly readable (never paper-thin slivers!)
    groupRef.current.getWorldPosition(WORLD_POS);
    const camDx = state.camera.position.x - WORLD_POS.x;
    const camDz = state.camera.position.z - WORLD_POS.z;
    const sway = reducedMotion ? 0 : Math.sin(t * 0.9 + orbitSpec.bobPhase) * 0.14;
    const targetYaw = Math.atan2(camDx, camDz) + sway;

    // Shortest-angle yaw lerp
    let diff = targetYaw - groupRef.current.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    groupRef.current.rotation.y += diff * Math.min(1, delta * 7);

    groupRef.current.rotation.z =
      orbitSpec.tilt * (1 - constellation * 0.7) +
      (isShuffling && !reducedMotion ? Math.sin(t * 9.5 + index) * 0.18 : 0);

    // Warm golden halo pulse around newly arrived photo
    if (haloMatRef.current) {
      const activeGlow = isHighlighted || isArriving || hovered;
      const pulse = reducedMotion ? 0.45 : 0.35 + Math.sin(t * 3.8) * 0.16;
      haloMatRef.current.opacity = activeGlow ? pulse : 0;
      haloMatRef.current.visible = activeGlow;
    }
  });

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect(memory.id);
  };

  const emissiveBoost = isHighlighted || isArriving || hovered ? 0.42 : 0.28;

  if (isOrnamentStyle) {
    return (
      <group
        ref={groupRef}
        position={[
          Math.cos(orbitSpec.baseAngle) * orbitSpec.radius,
          orbitSpec.height,
          Math.sin(orbitSpec.baseAngle) * orbitSpec.radius,
        ]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* Invisible generous mobile tap hitbox */}
        <mesh visible={false}>
          <boxGeometry args={[0.66, 0.66, 0.18]} />
          <meshBasicMaterial />
        </mesh>

        {/* Warm spotlight halo for newly arrived / hovered token */}
        <mesh position={[0, 0, -0.02]}>
          <ringGeometry args={[0.25, 0.34, 28]} />
          <meshBasicMaterial
            ref={haloMatRef}
            color="#FFD27D"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Antique brass hanging ring */}
        <mesh position={[0, 0.285, 0]}>
          <torusGeometry args={[0.04, 0.01, 8, 16]} />
          <meshStandardMaterial
            color={theme.palette.brass}
            metalness={0.8}
            roughness={0.24}
          />
        </mesh>

        {/* Heirloom medallion body */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.036, 30]} />
          <meshStandardMaterial
            color={ornamentAccent}
            roughness={0.34}
            metalness={0.22}
          />
        </mesh>

        {/* Brushed brass rim bezel */}
        <mesh>
          <torusGeometry args={[0.252, 0.016, 10, 30]} />
          <meshStandardMaterial
            color={theme.palette.brass}
            metalness={0.78}
            roughness={0.28}
          />
        </mesh>

        {/* Double-sided warmly backlit circular photograph */}
        <mesh position={[0, 0, 0.02]}>
          <circleGeometry args={[0.215, 28]} />
          <meshStandardMaterial
            map={texture ?? undefined}
            emissiveMap={texture ?? undefined}
            emissive="#FFFFFF"
            emissiveIntensity={texture ? emissiveBoost : 0}
            color={texture ? '#FFFFFF' : '#EFE7DA'}
            roughness={0.36}
          />
        </mesh>
        <mesh position={[0, 0, -0.02]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[0.215, 28]} />
          <meshStandardMaterial
            map={texture ?? undefined}
            emissiveMap={texture ?? undefined}
            emissive="#FFFFFF"
            emissiveIntensity={texture ? emissiveBoost : 0}
            color={texture ? '#FFFFFF' : '#EFE7DA'}
            roughness={0.36}
          />
        </mesh>
      </group>
    );
  }

  // Primary large, tactile, double-sided Polaroid keepsake frame
  return (
    <group
      ref={groupRef}
      position={[
        Math.cos(orbitSpec.baseAngle) * orbitSpec.radius,
        orbitSpec.height,
        Math.sin(orbitSpec.baseAngle) * orbitSpec.radius,
      ]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Generous invisible tap collider for effortless mobile tapping */}
      <mesh visible={false}>
        <boxGeometry args={[0.66, 0.76, 0.2]} />
        <meshBasicMaterial />
      </mesh>

      {/* Soft golden aura ring behind newly placed or hovered Polaroid */}
      <mesh position={[0, 0, -0.022]}>
        <planeGeometry args={[0.62, 0.72]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color="#FFD074"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Brass hanging eyelet & clasp */}
      <mesh position={[0, 0.31, 0]}>
        <torusGeometry args={[0.034, 0.008, 8, 16]} />
        <meshStandardMaterial
          color={theme.palette.brass}
          metalness={0.8}
          roughness={0.24}
        />
      </mesh>

      {/* Crisp warm-ivory cardstock Polaroid frame */}
      <mesh>
        <boxGeometry args={[0.47, 0.56, 0.028]} />
        <meshStandardMaterial
          color="#FCF9F2"
          emissive="#FFF6E5"
          emissiveIntensity={isHighlighted ? 0.25 : 0.1}
          roughness={0.56}
          metalness={0.02}
        />
      </mesh>

      {/* Subtle gold-foil inner border accent */}
      <mesh position={[0, 0.042, 0.0148]}>
        <planeGeometry args={[0.422, 0.422]} />
        <meshStandardMaterial
          color={theme.palette.brass}
          metalness={0.6}
          roughness={0.4}
        />
      </mesh>

      {/* Front brightly backlit 512px photograph */}
      <mesh position={[0, 0.042, 0.016]}>
        <planeGeometry args={[0.405, 0.405]} />
        <meshStandardMaterial
          map={texture ?? undefined}
          emissiveMap={texture ?? undefined}
          emissive="#FFFFFF"
          emissiveIntensity={texture ? emissiveBoost : 0}
          color={texture ? '#FFFFFF' : '#EDE6D8'}
          roughness={0.35}
        />
      </mesh>

      {/* Back gold-foil inner border + brightly backlit 512px photograph (no blank backs!) */}
      <mesh position={[0, 0.042, -0.0148]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.422, 0.422]} />
        <meshStandardMaterial
          color={theme.palette.brass}
          metalness={0.6}
          roughness={0.4}
        />
      </mesh>
      <mesh position={[0, 0.042, -0.016]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.405, 0.405]} />
        <meshStandardMaterial
          map={texture ?? undefined}
          emissiveMap={texture ?? undefined}
          emissive="#FFFFFF"
          emissiveIntensity={texture ? emissiveBoost : 0}
          color={texture ? '#FFFFFF' : '#EDE6D8'}
          roughness={0.35}
        />
      </mesh>
    </group>
  );
}
