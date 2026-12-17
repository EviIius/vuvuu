import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { createSnowflakeSpriteTexture } from './proceduralTextures';

interface InteriorSnowProps {
  theme: ThemeConfig;
  quality: VisualQuality;
  shakePulse: number;
  fadeProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

const GLOBE_CENTER_Y = 0.62;
const GLOBE_INNER_RADIUS = 1.54;
const FLOOR_Y = -0.22;

interface BandConfig {
  id: 'rear' | 'cabin' | 'front';
  count: number;
  size: number;
  baseOpacity: number;
  speedMult: number;
  zMin: number;
  zMax: number;
}

function samplePointInBand(zMin: number, zMax: number): [number, number, number] {
  for (let tries = 0; tries < 24; tries += 1) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = Math.cbrt(Math.random()) * GLOBE_INNER_RADIUS;
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = GLOBE_CENTER_Y + r * Math.cos(phi);
    const z = r * Math.sin(phi) * Math.sin(theta);
    if (y > FLOOR_Y + 0.14 && z >= zMin && z <= zMax) {
      return [x, y, z];
    }
  }
  const zFallback = THREE.MathUtils.lerp(zMin, zMax, Math.random());
  return [(Math.random() - 0.5) * 1.4, GLOBE_CENTER_Y + 0.5 + Math.random() * 0.6, zFallback];
}

function SnowDepthBand({
  band,
  color,
  calmDriftSpeed,
  shakeBurstSpeed,
  settleSeconds,
  shakePulse,
  fadeProgress,
  reducedMotion,
  sprite,
  renderOrder,
}: {
  band: BandConfig;
  color: string;
  calmDriftSpeed: number;
  shakeBurstSpeed: number;
  settleSeconds: number;
  shakePulse: number;
  fadeProgress: React.MutableRefObject<number>;
  reducedMotion: boolean;
  sprite: THREE.Texture;
  renderOrder: number;
}) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const lastPulseRef = useRef(shakePulse);
  const energyRef = useRef(0);
  const shakeElapsedRef = useRef(99);

  const { geometry, velocities, phases } = useMemo(() => {
    const positions = new Float32Array(band.count * 3);
    const vels = new Float32Array(band.count * 3);
    const ph = new Float32Array(band.count);

    for (let i = 0; i < band.count; i += 1) {
      const [x, y, z] = samplePointInBand(band.zMin, band.zMax);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      vels[i * 3] = (Math.random() - 0.5) * 0.03;
      vels[i * 3 + 1] = -(calmDriftSpeed * band.speedMult * (0.8 + Math.random() * 0.45));
      vels[i * 3 + 2] = (Math.random() - 0.5) * 0.03;
      ph[i] = Math.random() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, velocities: vels, phases: ph };
  }, [band.count, band.zMin, band.zMax, band.speedMult, calmDriftSpeed]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const t = state.clock.elapsedTime;

    if (shakePulse !== lastPulseRef.current) {
      lastPulseRef.current = shakePulse;
      if (!reducedMotion) {
        energyRef.current = 1.0;
        shakeElapsedRef.current = 0;
        // Upward swirling vortex impulse launched from low inside the dome (100–720ms)
        for (let i = 0; i < band.count; i += 1) {
          const i3 = i * 3;
          const x = arr[i3]!;
          const y = arr[i3 + 1]! - GLOBE_CENTER_Y;
          const z = arr[i3 + 2]!;
          const radialBoost = 0.75 + Math.random() * 0.55;
          // Consistent counterclockwise swirl + strong upward lift from the floor
          velocities[i3] = (-z * 1.45 + (Math.random() - 0.5) * 0.9) * shakeBurstSpeed * 0.48 * radialBoost;
          velocities[i3 + 1] = (1.15 - y * 0.42 + Math.random() * 0.85) * shakeBurstSpeed * 0.52;
          velocities[i3 + 2] = (x * 1.45 + (Math.random() - 0.5) * 0.9) * shakeBurstSpeed * 0.48 * radialBoost;
        }
      }
    }

    shakeElapsedRef.current = Math.min(10, shakeElapsedRef.current + delta);

    if (matRef.current) {
      const fade = Math.max(0, 1 - fadeProgress.current * 1.2);
      // Softly clear foreground flakes between 600–1100ms as chosen Polaroid comes forward
      let frontRevealClear = 1.0;
      if (band.id === 'front' && shakeElapsedRef.current > 0.55 && shakeElapsedRef.current < 1.35) {
        const p = (shakeElapsedRef.current - 0.55) / 0.8;
        frontRevealClear = 1 - Math.sin(p * Math.PI) * 0.55;
      }
      matRef.current.opacity = band.baseOpacity * fade * frontRevealClear;
      matRef.current.visible = fade > 0.02;
    }

    if (reducedMotion) return;

    if (energyRef.current > 0.001) {
      energyRef.current = Math.max(0, energyRef.current - delta / settleSeconds);
    }

    const energy = energyRef.current;

    for (let i = 0; i < band.count; i += 1) {
      const i3 = i * 3;
      let x = arr[i3]!;
      let y = arr[i3 + 1]!;
      let z = arr[i3 + 2]!;
      let vx = velocities[i3]!;
      let vy = velocities[i3 + 1]!;
      let vz = velocities[i3 + 2]!;
      const phase = phases[i]!;

      // Calm natural drift with tiny lateral sway & speed variation
      const targetVx = Math.sin(t * 0.52 + phase) * 0.048;
      const targetVy = -(calmDriftSpeed * band.speedMult + (phase / (Math.PI * 2)) * 0.055);
      const targetVz = Math.cos(t * 0.48 + phase) * 0.042;

      const damp = 1 - Math.exp(-delta * (1.7 + (1 - energy) * 1.8));
      vx += (targetVx - vx) * damp;
      vy += (targetVy - vy) * damp;
      vz += (targetVz - vz) * damp;

      if (energy > 0.02) {
        vx += (-z * 1.1 + Math.sin(t * 3.2 + phase) * 0.25) * energy * delta;
        vz += (x * 1.1 + Math.cos(t * 3.2 + phase) * 0.25) * energy * delta;
      }

      x += vx * delta;
      y += vy * delta;
      z += vz * delta;

      // Confine strictly within the spherical interior volume
      const dy = y - GLOBE_CENTER_Y;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > GLOBE_INNER_RADIUS * GLOBE_INNER_RADIUS) {
        const dist = Math.sqrt(distSq);
        const scale = (GLOBE_INNER_RADIUS * 0.96) / dist;
        x *= scale;
        y = GLOBE_CENTER_Y + dy * scale;
        z *= scale;
        vx *= -0.25;
        vz *= -0.25;
      }

      // Gently respawn near upper crown inside this depth band when touching floor
      if (y < FLOOR_Y) {
        const angle = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * (GLOBE_INNER_RADIUS * 0.72);
        x = Math.cos(angle) * rad;
        z = THREE.MathUtils.clamp(Math.sin(angle) * rad, band.zMin, band.zMax);
        const maxY = Math.sqrt(
          Math.max(0.08, GLOBE_INNER_RADIUS ** 2 - x * x - z * z)
        );
        y = GLOBE_CENTER_Y + maxY * (0.68 + Math.random() * 0.26);
        vy = -calmDriftSpeed * band.speedMult;
      }

      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
      velocities[i3] = vx;
      velocities[i3 + 1] = vy;
      velocities[i3 + 2] = vz;
    }

    posAttr.needsUpdate = true;
  });

  return (
    <points geometry={geometry} renderOrder={renderOrder}>
      <pointsMaterial
        ref={matRef}
        map={sprite}
        color={color}
        size={band.size}
        sizeAttenuation
        transparent
        opacity={band.baseOpacity}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Layered 3-depth-band interior snow system:
 * - Background band behind rear trees (smaller, softer)
 * - Cabin mid-depth band (individually readable warm-white flakes)
 * - Sparse near-glass foreground band (slightly larger, softer lower opacity)
 * Total idle count ~18 / 28 / 36 flakes for calm, legible winter atmosphere,
 * plus an extra swirl burst layer activated only during Shake!
 */
export function InteriorSnowParticles({
  theme,
  quality,
  shakePulse,
  fadeProgress,
  reducedMotion,
}: InteriorSnowProps) {
  const sprite = useMemo(() => createSnowflakeSpriteTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const totalIdle = theme.particles.interiorCount[quality];

  const bands = useMemo<BandConfig[]>(() => {
    const rearCount = Math.max(5, Math.round(totalIdle * 0.34));
    const frontCount = Math.max(3, Math.round(totalIdle * 0.18));
    const cabinCount = Math.max(8, totalIdle - rearCount - frontCount);

    return [
      {
        id: 'rear',
        count: rearCount,
        size: 0.088,
        baseOpacity: 0.72,
        speedMult: 0.85,
        zMin: -1.46,
        zMax: -0.35,
      },
      {
        id: 'cabin',
        count: cabinCount,
        size: 0.112,
        baseOpacity: 0.95,
        speedMult: 1.0,
        zMin: -0.35,
        zMax: 0.72,
      },
      {
        id: 'front',
        count: frontCount,
        size: 0.14,
        baseOpacity: 0.48,
        speedMult: 1.15,
        zMin: 0.72,
        zMax: 1.46,
      },
    ];
  }, [totalIdle]);

  return (
    <group>
      {bands.map((band, idx) => (
        <SnowDepthBand
          key={`${band.id}-${band.count}`}
          band={band}
          color={theme.particles.flakeColor}
          calmDriftSpeed={theme.particles.calmDriftSpeed}
          shakeBurstSpeed={theme.particles.shakeBurstSpeed}
          settleSeconds={theme.particles.settleSeconds}
          shakePulse={shakePulse}
          fadeProgress={fadeProgress}
          reducedMotion={reducedMotion}
          sprite={sprite}
          renderOrder={5 + idx}
        />
      ))}
    </group>
  );
}

/**
 * Distinct slower exterior snowfall drifting quietly outside the frosted winter window,
 * strictly behind the snow globe (z < -2.4) in cooler twilight blue-white.
 */
export function AmbientSnowParticles({
  theme,
  quality,
  reducedMotion,
}: {
  theme: ThemeConfig;
  quality: VisualQuality;
  reducedMotion: boolean;
}) {
  const count = theme.particles.ambientCount[quality];
  const sprite = useMemo(() => createSnowflakeSpriteTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const { geometry, speeds, phases } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    const ph = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 11;
      positions[i * 3 + 1] = -0.4 + Math.random() * 5.2;
      positions[i * 3 + 2] = -3.8 - Math.random() * 2.4;
      // Distinctly slower than interior globe snowfall
      spd[i] = 0.055 + Math.random() * 0.065;
      ph[i] = Math.random() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, speeds: spd, phases: ph };
  }, [count]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, rawDelta) => {
    if (reducedMotion) return;
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;

    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      arr[i3] = arr[i3]! + Math.sin(t * 0.22 + phases[i]!) * 0.035 * delta;
      arr[i3 + 1] = arr[i3 + 1]! - speeds[i]! * delta;
      if (arr[i3 + 1]! < -0.6) {
        arr[i3 + 1] = 4.6;
        arr[i3] = (Math.random() - 0.5) * 11;
      }
    }
    posAttr.needsUpdate = true;
  });

  return (
    <points geometry={geometry} renderOrder={0}>
      <pointsMaterial
        map={sprite}
        color={theme.particles.exteriorFlakeColor}
        size={0.095}
        sizeAttenuation
        transparent
        opacity={0.44}
        depthWrite={false}
      />
    </points>
  );
}
