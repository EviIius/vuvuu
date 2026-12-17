import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { GLOBE_WORLD_BOUNDS } from './framing';
import { createSnowflakeSpriteTexture } from './proceduralTextures';

interface InteriorSnowProps {
  theme: ThemeConfig;
  quality: VisualQuality;
  shakePulse: number;
  /** Increments after a brisk user drag release (with 3s cooldown) to drop 3–5 quiet fir specks. */
  settlePulse?: number;
  reducedMotion: boolean;
}

const GLOBE_CENTER_Y = GLOBE_WORLD_BOUNDS.glassCenterY;
const GLOBE_INNER_RADIUS = 1.54;
const FLOOR_Y = -0.34;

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
  for (let tries = 0; tries < 28; tries += 1) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = Math.cbrt(Math.random()) * GLOBE_INNER_RADIUS;
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = GLOBE_CENTER_Y + r * Math.cos(phi);
    const z = r * Math.sin(phi) * Math.sin(theta);
    // Avoid clustering right at the top center crown
    const nearTopCenter = Math.hypot(x, z) < 0.25 && y > GLOBE_CENTER_Y + 1.15;
    if (y > FLOOR_Y + 0.14 && !nearTopCenter && z >= zMin && z <= zMax) {
      return [x, y, z];
    }
  }
  const zFallback = THREE.MathUtils.lerp(zMin, zMax, Math.random());
  return [
    (Math.random() - 0.5) * 1.6,
    GLOBE_CENTER_Y + (Math.random() - 0.3) * 1.1,
    zFallback,
  ];
}

function SnowDepthBand({
  band,
  color,
  calmDriftSpeed,
  shakeBurstSpeed,
  settleSeconds,
  shakePulse,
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
  reducedMotion: boolean;
  sprite: THREE.Texture;
  renderOrder: number;
}) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const lastPulseRef = useRef(shakePulse);
  const energyRef = useRef(0);

  const { geometry, velocities, phases, speeds } = useMemo(() => {
    const positions = new Float32Array(band.count * 3);
    const vels = new Float32Array(band.count * 3);
    const ph = new Float32Array(band.count);
    const spd = new Float32Array(band.count);

    for (let i = 0; i < band.count; i += 1) {
      const [x, y, z] = samplePointInBand(band.zMin, band.zMax);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      // Stable per-flake speed variation (~0.035D–0.075D per second)
      const flakeSpeed = calmDriftSpeed * band.speedMult * (0.7 + Math.random() * 0.72);
      spd[i] = flakeSpeed;
      vels[i * 3] = (Math.random() - 0.5) * 0.025;
      vels[i * 3 + 1] = -flakeSpeed;
      vels[i * 3 + 2] = (Math.random() - 0.5) * 0.025;
      ph[i] = Math.random() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, velocities: vels, phases: ph, speeds: spd };
  }, [band.count, band.zMin, band.zMax, band.speedMult, calmDriftSpeed]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, rawDelta) => {
    // Clamp first frame step on tab resume so particles never escape the shell
    const delta = Math.min(rawDelta, 0.05);
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const t = state.clock.elapsedTime;

    if (shakePulse !== lastPulseRef.current) {
      lastPulseRef.current = shakePulse;
      if (!reducedMotion) {
        energyRef.current = 1.0;
        for (let i = 0; i < band.count; i += 1) {
          const i3 = i * 3;
          const x = arr[i3]!;
          const y = arr[i3 + 1]! - GLOBE_CENTER_Y;
          const z = arr[i3 + 2]!;
          velocities[i3] = (-z * 1.2 + (Math.random() - 0.5) * 0.65) * shakeBurstSpeed * 0.36;
          velocities[i3 + 1] = (0.95 - y * 0.38 + Math.random() * 0.6) * shakeBurstSpeed * 0.44;
          velocities[i3 + 2] = (x * 1.2 + (Math.random() - 0.5) * 0.65) * shakeBurstSpeed * 0.36;
        }
      }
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
      const baseSpeed = speeds[i]!;

      const targetVx = Math.sin(t * 0.45 + phase) * 0.038;
      const targetVy = -baseSpeed;
      const targetVz = Math.cos(t * 0.42 + phase) * 0.034;

      const damp = 1 - Math.exp(-delta * (1.8 + (1 - energy) * 1.8));
      vx += (targetVx - vx) * damp;
      vy += (targetVy - vy) * damp;
      vz += (targetVz - vz) * damp;

      if (energy > 0.02) {
        vx += (-z * 0.95 + Math.sin(t * 2.8 + phase) * 0.2) * energy * delta;
        vz += (x * 0.95 + Math.cos(t * 2.8 + phase) * 0.2) * energy * delta;
      }

      x += vx * delta;
      y += vy * delta;
      z += vz * delta;

      // Confine strictly within the glass sphere interior
      const dy = y - GLOBE_CENTER_Y;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > GLOBE_INNER_RADIUS * GLOBE_INNER_RADIUS) {
        const dist = Math.sqrt(distSq);
        const scale = (GLOBE_INNER_RADIUS * 0.95) / dist;
        x *= scale;
        y = GLOBE_CENTER_Y + dy * scale;
        z *= scale;
        vx *= -0.2;
        vz *= -0.2;
      }

      // Respawn individually near upper varied shell coordinates (never all at once!)
      if (y < FLOOR_Y) {
        const angle = Math.random() * Math.PI * 2;
        const rad = (0.28 + Math.sqrt(Math.random()) * 0.62) * GLOBE_INNER_RADIUS;
        x = Math.cos(angle) * rad;
        z = THREE.MathUtils.clamp(Math.sin(angle) * rad, band.zMin, band.zMax);
        const maxY = Math.sqrt(
          Math.max(0.08, GLOBE_INNER_RADIUS ** 2 - x * x - z * z)
        );
        y = GLOBE_CENTER_Y + maxY * (0.55 + Math.random() * 0.36);
        vy = -baseSpeed;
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
 * Second dedicated snow pool lifted from near the ground during Shake (130–610ms),
 * curling upward around the firs and settling smoothly while leaving the cabin legible.
 */
function ShakeBurstSnowPool({
  count,
  color,
  shakePulse,
  reducedMotion,
  sprite,
}: {
  count: number;
  color: string;
  shakePulse: number;
  reducedMotion: boolean;
  sprite: THREE.Texture;
}) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const lastPulseRef = useRef(shakePulse);
  const burstStartRef = useRef<number | null>(null);

  const { geometry, velocities, phases } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = FLOOR_Y;
      positions[i * 3 + 2] = 0;
      ph[i] = Math.random() * Math.PI * 2;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, velocities: vels, phases: ph };
  }, [count]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;

    if (shakePulse !== lastPulseRef.current) {
      lastPulseRef.current = shakePulse;
      if (!reducedMotion) {
        burstStartRef.current = t;
        // Seed burst flakes around the lower snow rim & fir skirts
        for (let i = 0; i < count; i += 1) {
          const i3 = i * 3;
          const angle = Math.random() * Math.PI * 2;
          const rad = 0.42 + Math.random() * 0.96;
          const x = Math.cos(angle) * rad;
          const z = Math.sin(angle) * rad;
          const y = FLOOR_Y + 0.05 + Math.random() * 0.25;
          arr[i3] = x;
          arr[i3 + 1] = y;
          arr[i3 + 2] = z;

          // Shared upward counterclockwise curl carrying snow around trees
          velocities[i3] = -z * 1.35 + (Math.random() - 0.5) * 0.45;
          velocities[i3 + 1] = 1.45 + Math.random() * 1.15;
          velocities[i3 + 2] = x * 1.35 + (Math.random() - 0.5) * 0.45;
        }
        posAttr.needsUpdate = true;
      }
    }

    if (!matRef.current) return;
    if (burstStartRef.current === null || reducedMotion) {
      matRef.current.visible = false;
      matRef.current.opacity = 0;
      return;
    }

    const elapsed = t - burstStartRef.current;
    // Wait until 130ms into Shake before burst emerges, fade out cleanly by 2.4s
    if (elapsed < 0.12) {
      matRef.current.visible = false;
      matRef.current.opacity = 0;
      return;
    }

    const activeTime = elapsed - 0.12;
    const life = 2.25;
    if (activeTime >= life) {
      burstStartRef.current = null;
      matRef.current.visible = false;
      matRef.current.opacity = 0;
      return;
    }

    matRef.current.visible = true;
    const fadeIn = Math.min(1, activeTime / 0.16);
    const fadeOut = Math.max(0, 1 - Math.max(0, (activeTime - 0.85) / 1.4));
    matRef.current.opacity = 0.86 * fadeIn * fadeOut;

    const curlStrength = Math.max(0, 1 - activeTime / 0.65);

    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      let x = arr[i3]!;
      let y = arr[i3 + 1]!;
      let z = arr[i3 + 2]!;
      let vx = velocities[i3]!;
      let vy = velocities[i3 + 1]!;
      let vz = velocities[i3 + 2]!;
      const ph = phases[i]!;

      // Drag + gravity takeover after initial curl lift
      const drag = Math.exp(-delta * 2.1);
      vx *= drag;
      vz *= drag;
      if (curlStrength > 0.01) {
        vx += (-z * 1.15 + Math.sin(t * 3 + ph) * 0.25) * curlStrength * delta;
        vz += (x * 1.15 + Math.cos(t * 3 + ph) * 0.25) * curlStrength * delta;
      }
      vy = vy * Math.exp(-delta * 2.3) - 0.42 * delta;

      x += vx * delta;
      y += vy * delta;
      z += vz * delta;

      const dy = y - GLOBE_CENTER_Y;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > GLOBE_INNER_RADIUS * GLOBE_INNER_RADIUS) {
        const dist = Math.sqrt(distSq);
        const s = (GLOBE_INNER_RADIUS * 0.94) / dist;
        x *= s;
        y = GLOBE_CENTER_Y + dy * s;
        z *= s;
        vx *= -0.15;
        vz *= -0.15;
      }
      if (y < FLOOR_Y) {
        y = FLOOR_Y;
        vy = 0;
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
    <points geometry={geometry} renderOrder={7}>
      <pointsMaterial
        ref={matRef}
        map={sprite}
        color={color}
        size={0.095}
        sizeAttenuation
        transparent
        opacity={0}
        visible={false}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Quiet branch-settle effect (Section 7): 4 tiny specks drift gently off the nearest fir
 * over ~480ms after a brisk drag release.
 */
function DragSettleSpecks({
  settlePulse,
  reducedMotion,
  sprite,
}: {
  settlePulse: number;
  reducedMotion: boolean;
  sprite: THREE.Texture;
}) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const lastPulseRef = useRef(settlePulse);
  const startRef = useRef<number | null>(null);

  const count = 5;
  const { geometry, origins } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const orig = new Float32Array(count * 3);
    const seeds: Array<[number, number, number]> = [
      [-0.86, 0.42, -0.05],
      [-0.78, 0.28, 0.08],
      [-0.95, 0.18, 0.12],
      [0.88, 0.3, -0.08],
      [0.95, 0.16, 0.04],
    ];
    for (let i = 0; i < count; i += 1) {
      const [ox, oy, oz] = seeds[i]!;
      orig[i * 3] = ox;
      orig[i * 3 + 1] = oy;
      orig[i * 3 + 2] = oz;
      positions[i * 3] = ox;
      positions[i * 3 + 1] = oy;
      positions[i * 3 + 2] = oz;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, origins: orig };
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (settlePulse !== lastPulseRef.current) {
      lastPulseRef.current = settlePulse;
      if (!reducedMotion) {
        startRef.current = t;
      }
    }
    if (!matRef.current) return;
    if (startRef.current === null || reducedMotion) {
      matRef.current.visible = false;
      matRef.current.opacity = 0;
      return;
    }
    const elapsed = t - startRef.current;
    const duration = 0.52;
    if (elapsed > duration) {
      startRef.current = null;
      matRef.current.visible = false;
      matRef.current.opacity = 0;
      return;
    }

    const p = elapsed / duration;
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      arr[i3] = origins[i3]! + Math.sin(p * 4.2 + i) * 0.035;
      arr[i3 + 1] = origins[i3 + 1]! - p * (0.28 + (i % 2) * 0.08);
      arr[i3 + 2] = origins[i3 + 2]! + Math.cos(p * 3.6 + i) * 0.025;
    }
    posAttr.needsUpdate = true;
    matRef.current.visible = true;
    matRef.current.opacity = Math.sin(p * Math.PI) * 0.78;
  });

  return (
    <points geometry={geometry} renderOrder={6}>
      <pointsMaterial
        ref={matRef}
        map={sprite}
        color="#FFFDF8"
        size={0.072}
        sizeAttenuation
        transparent
        opacity={0}
        visible={false}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Interior-only snow particle system (Section 5 & 7):
 * Zero viewport-wide exterior snow. Quiet depth-layered idle snow + dedicated Shake burst pool
 * + subtle brisk-drag fir settle specks.
 */
export function InteriorSnowParticles({
  theme,
  quality,
  shakePulse,
  settlePulse = 0,
  reducedMotion,
}: InteriorSnowProps) {
  const sprite = useMemo(() => createSnowflakeSpriteTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const totalIdle = theme.particles.interiorCount[quality];
  const burstCount = theme.particles.shakeBurstCount[quality];

  const bands = useMemo<BandConfig[]>(() => {
    const rearCount = Math.max(4, Math.round(totalIdle * 0.34));
    const frontCount = Math.max(2, Math.round(totalIdle * 0.16));
    const cabinCount = Math.max(6, totalIdle - rearCount - frontCount);

    return [
      {
        id: 'rear',
        count: rearCount,
        size: 0.09,
        baseOpacity: 0.78,
        speedMult: 0.82,
        zMin: -1.44,
        zMax: -0.32,
      },
      {
        id: 'cabin',
        count: cabinCount,
        size: 0.118,
        baseOpacity: 0.96,
        speedMult: 1.0,
        zMin: -0.32,
        zMax: 0.72,
      },
      {
        id: 'front',
        count: frontCount,
        size: 0.14,
        baseOpacity: 0.68,
        speedMult: 1.12,
        zMin: 0.72,
        zMax: 1.44,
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
          reducedMotion={reducedMotion}
          sprite={sprite}
          renderOrder={5 + idx}
        />
      ))}

      <ShakeBurstSnowPool
        count={burstCount}
        color={theme.particles.flakeColor}
        shakePulse={shakePulse}
        reducedMotion={reducedMotion}
        sprite={sprite}
      />

      <DragSettleSpecks
        settlePulse={settlePulse}
        reducedMotion={reducedMotion}
        sprite={sprite}
      />
    </group>
  );
}
