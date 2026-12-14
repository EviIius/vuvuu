import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { MemoryRecord } from '@keepsake/shared';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { MemoryToken } from './MemoryToken';
import { createSnowflakeSpriteTexture } from './proceduralTextures';

interface MemoryOrbitProps {
  memories: MemoryRecord[];
  token: string | null;
  theme: ThemeConfig;
  quality: VisualQuality;
  selectedMemoryId: string | null;
  arrivingMemoryId: string | null;
  isShuffling: boolean;
  constellationProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  onSelectMemory: (memoryId: string) => void;
}

/**
 * Warm golden sparkle trail that guides a newly uploaded photo into the globe.
 */
function ArrivalSparkleTrail({
  active,
  reducedMotion,
}: {
  active: boolean;
  reducedMotion: boolean;
}) {
  const count = 36;
  const pointsRef = useRef<THREE.Points>(null);
  const startRef = useRef<number | null>(null);
  const sprite = useMemo(() => createSnowflakeSpriteTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    );
    return geom;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    if (!active || reducedMotion) {
      startRef.current = null;
      return;
    }
    const t = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = t;
    const progress = Math.min(1, (t - startRef.current) / 1.2);
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;

    for (let i = 0; i < count; i += 1) {
      const frac = Math.max(0, progress - i * 0.018);
      const angle = frac * Math.PI * 2.4;
      const rad = THREE.MathUtils.lerp(2.3, 1.15, frac);
      arr[i * 3] = Math.cos(angle) * rad * (1 - frac * 0.15) + Math.sin(i * 3.1) * 0.08;
      arr[i * 3 + 1] = THREE.MathUtils.lerp(2.4, 0.95, frac) + Math.sin(frac * Math.PI) * 0.4;
      arr[i * 3 + 2] = Math.sin(angle) * rad * 0.7 + (1 - frac) * 1.4;
    }
    pos.needsUpdate = true;
  });

  if (!active || reducedMotion) return null;

  return (
    <points ref={pointsRef} geometry={geometry} renderOrder={7}>
      <pointsMaterial
        map={sprite}
        color="#FFCA74"
        size={0.14}
        transparent
        opacity={0.92}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Manages the active resident 3D memory token pool (strictly capped at 8 / 12 / 16 textures
 * by visual quality tier), always keeping arriving or selected memories resident.
 */
export function MemoryOrbit({
  memories,
  token,
  theme,
  quality,
  selectedMemoryId,
  arrivingMemoryId,
  isShuffling,
  constellationProgress,
  reducedMotion,
  onSelectMemory,
}: MemoryOrbitProps) {
  const maxResident = theme.tokenStyle.maxResidentTextures[quality];

  const residentMemories = useMemo(() => {
    const visible = memories.filter((m) => !m.hidden);
    if (visible.length <= maxResident) return visible;

    const prioritized: MemoryRecord[] = [];
    const seen = new Set<string>();

    const pushIfFound = (id: string | null) => {
      if (!id) return;
      const found = visible.find((m) => m.id === id);
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        prioritized.push(found);
      }
    };

    pushIfFound(arrivingMemoryId);
    pushIfFound(selectedMemoryId);

    for (const m of visible) {
      if (prioritized.length >= maxResident) break;
      if (!seen.has(m.id)) {
        seen.add(m.id);
        prioritized.push(m);
      }
    }

    return prioritized;
  }, [memories, maxResident, arrivingMemoryId, selectedMemoryId]);

  if (!token) return null;

  return (
    <group>
      <ArrivalSparkleTrail
        active={Boolean(arrivingMemoryId)}
        reducedMotion={reducedMotion}
      />
      {residentMemories.map((memory, idx) => (
        <MemoryToken
          key={memory.id}
          memory={memory}
          token={token}
          index={idx}
          total={residentMemories.length}
          theme={theme}
          isSelected={selectedMemoryId === memory.id}
          isArriving={arrivingMemoryId === memory.id}
          isShuffling={isShuffling}
          constellationProgress={constellationProgress}
          reducedMotion={reducedMotion}
          onSelect={onSelectMemory}
        />
      ))}
    </group>
  );
}
