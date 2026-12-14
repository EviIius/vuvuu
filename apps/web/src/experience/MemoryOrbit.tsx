import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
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
 * Warm golden sparkle trail that guides a newly uploaded photo right into the front hero slot.
 */
function ArrivalSparkleTrail({
  active,
  reducedMotion,
}: {
  active: boolean;
  reducedMotion: boolean;
}) {
  const count = 48;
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
    const progress = Math.min(1, (t - startRef.current) / 1.25);
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;

    for (let i = 0; i < count; i += 1) {
      const frac = Math.max(0, progress - i * 0.015);
      const spiral = frac * Math.PI * 2.2;
      const spread = (1 - frac) * 0.45 + 0.06;
      arr[i * 3] = Math.cos(spiral + i) * spread;
      arr[i * 3 + 1] = THREE.MathUtils.lerp(2.45, 1.24, frac) + Math.sin(frac * Math.PI) * 0.42;
      arr[i * 3 + 2] = THREE.MathUtils.lerp(2.95, 0.94, frac) + Math.sin(spiral + i) * spread * 0.4;
    }
    pos.needsUpdate = true;
  });

  if (!active || reducedMotion) return null;

  return (
    <points ref={pointsRef} geometry={geometry} renderOrder={7}>
      <pointsMaterial
        map={sprite}
        color="#FFD074"
        size={0.17}
        transparent
        opacity={0.95}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Manages the active resident 3D memory token pool (strictly capped at 8 / 12 / 16 textures
 * by visual quality tier), always keeping arriving, recently highlighted, or selected memories
 * right at index 0 (front-center hero slot).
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
  const [recentHeroId, setRecentHeroId] = useState<string | null>(null);

  // Keep newly placed memory softly spotlighted for 7.5 seconds after arrival completes!
  useEffect(() => {
    if (!arrivingMemoryId) return;
    setRecentHeroId(arrivingMemoryId);
    const timer = window.setTimeout(() => {
      setRecentHeroId((curr) => (curr === arrivingMemoryId ? null : curr));
    }, 7500);
    return () => window.clearTimeout(timer);
  }, [arrivingMemoryId]);

  const residentMemories = useMemo(() => {
    const visible = memories.filter((m) => !m.hidden);
    if (visible.length <= maxResident && !arrivingMemoryId && !recentHeroId) {
      return visible;
    }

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

    // Place arriving / just-added photo strictly at index 0 (front-center hero spot!)
    pushIfFound(arrivingMemoryId);
    pushIfFound(recentHeroId);
    pushIfFound(selectedMemoryId);

    for (const m of visible) {
      if (prioritized.length >= maxResident) break;
      if (!seen.has(m.id)) {
        seen.add(m.id);
        prioritized.push(m);
      }
    }

    return prioritized;
  }, [memories, maxResident, arrivingMemoryId, recentHeroId, selectedMemoryId]);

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
          isHighlighted={recentHeroId === memory.id}
          isShuffling={isShuffling}
          constellationProgress={constellationProgress}
          reducedMotion={reducedMotion}
          onSelect={onSelectMemory}
        />
      ))}
    </group>
  );
}
