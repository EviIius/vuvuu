import { useFrame, useThree } from '@react-three/fiber';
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
  shufflingMemoryId: string | null;
  shakeStartTime: number | null;
  isShuffling: boolean;
  isDraggingRef: React.MutableRefObject<boolean>;
  constellationProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  onSelectMemory: (memoryId: string) => void;
}

/**
 * Warm golden sparkle trail guiding a newly uploaded photo into the snow globe.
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
      const spiral = frac * Math.PI * 2.1;
      const spread = (1 - frac) * 0.4 + 0.05;
      arr[i * 3] = Math.cos(spiral + i) * spread;
      arr[i * 3 + 1] =
        THREE.MathUtils.lerp(2.3, 1.32, frac) + Math.sin(frac * Math.PI) * 0.35;
      arr[i * 3 + 2] =
        THREE.MathUtils.lerp(2.5, 0.44, frac) + Math.sin(spiral + i) * spread * 0.35;
    }
    pos.needsUpdate = true;
  });

  if (!active || reducedMotion) return null;

  return (
    <points ref={pointsRef} geometry={geometry} renderOrder={7}>
      <pointsMaterial
        map={sprite}
        color="#F2B66A"
        size={0.14}
        transparent
        opacity={0.9}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Showcases up to 3 curated floating instant-photo cards inside the globe,
 * leaving the glowing cabin, streetlamp, and engraved 2026 plaque cleanly readable.
 * Always prioritizes arriving, shuffling-chosen, or selected photos; hides gracefully
 * on very short screens while the DOM Browse memories tray keeps every photo reachable.
 */
export function MemoryOrbit({
  memories,
  token,
  theme,
  quality,
  selectedMemoryId,
  arrivingMemoryId,
  shufflingMemoryId,
  shakeStartTime,
  isShuffling,
  isDraggingRef,
  constellationProgress,
  reducedMotion,
  onSelectMemory,
}: MemoryOrbitProps) {
  const { size } = useThree();
  const maxResident = theme.tokenStyle.maxResidentTextures[quality];
  const [recentHeroId, setRecentHeroId] = useState<string | null>(null);

  useEffect(() => {
    if (!arrivingMemoryId) return;
    setRecentHeroId(arrivingMemoryId);
    const timer = window.setTimeout(() => {
      setRecentHeroId((curr) => (curr === arrivingMemoryId ? null : curr));
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [arrivingMemoryId]);

  const residentMemories = useMemo(() => {
    const visible = memories.filter((m) => !m.hidden);
    if (visible.length === 0) return [];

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

    pushIfFound(shufflingMemoryId);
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
  }, [
    memories,
    maxResident,
    shufflingMemoryId,
    arrivingMemoryId,
    recentHeroId,
    selectedMemoryId,
  ]);

  // Relax scene cards on very short landscape viewports (Browse tray remains reachable!)
  const hideForTinyViewport = size.height < 235 && !isShuffling && !arrivingMemoryId;
  if (hideForTinyViewport || residentMemories.length === 0) return null;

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
          isShakeChosen={shufflingMemoryId === memory.id}
          shakeStartTime={shakeStartTime}
          isDraggingRef={isDraggingRef}
          constellationProgress={constellationProgress}
          reducedMotion={reducedMotion}
          onSelect={onSelectMemory}
        />
      ))}
    </group>
  );
}
