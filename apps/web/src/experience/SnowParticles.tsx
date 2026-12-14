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

const GLOBE_CENTER_Y = 0.6;
const GLOBE_INNER_RADIUS = 1.56;
const FLOOR_Y = -0.24;

function randomPointInsideGlobe(): [number, number, number] {
  for (let tries = 0; tries < 12; tries += 1) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * 2 * Math.PI;
    const phi = Math.acos(2 * v - 1);
    const r = Math.cbrt(Math.random()) * GLOBE_INNER_RADIUS;
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = GLOBE_CENTER_Y + r * Math.cos(phi);
    const z = r * Math.sin(phi) * Math.sin(theta);
    if (y > FLOOR_Y + 0.08) {
      return [x, y, z];
    }
  }
  return [0, GLOBE_CENTER_Y + 0.6, 0];
}

/**
 * Pure GPU Points snow system inside the snow globe.
 * Approximates spherical confinement and bursts into turbulent swirl on shake,
 * settling smoothly back into calm snowfall over 2.5–3.5 seconds.
 */
export function InteriorSnowParticles({
  theme,
  quality,
  shakePulse,
  fadeProgress,
  reducedMotion,
}: InteriorSnowProps) {
  const count = theme.particles.interiorCount[quality];
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.PointsMaterial>(null);
  const lastPulseRef = useRef(shakePulse);
  const energyRef = useRef(0);

  const sprite = useMemo(() => createSnowflakeSpriteTexture(), []);
  useEffect(() => () => sprite.dispose(), [sprite]);

  const { geometry, velocities, phases } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const ph = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = randomPointInsideGlobe();
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      vels[i * 3] = (Math.random() - 0.5) * 0.04;
      vels[i * 3 + 1] = -(0.08 + Math.random() * 0.14);
      vels[i * 3 + 2] = (Math.random() - 0.5) * 0.04;
      ph[i] = Math.random() * Math.PI * 2;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, velocities: vels, phases: ph };
  }, [count]);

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
        // Apply energetic radial & upward impulse to all interior flakes
        for (let i = 0; i < count; i += 1) {
          const i3 = i * 3;
          const x = arr[i3]!;
          const y = arr[i3 + 1]! - GLOBE_CENTER_Y;
          const z = arr[i3 + 2]!;
          const burst = theme.particles.shakeBurstSpeed;
          velocities[i3] = (-z * 1.4 + (Math.random() - 0.5) * 2.2) * burst * 0.55;
          velocities[i3 + 1] = (0.8 + Math.random() * 1.4 - y * 0.35) * burst * 0.55;
          velocities[i3 + 2] = (x * 1.4 + (Math.random() - 0.5) * 2.2) * burst * 0.55;
        }
      }
    }

    if (materialRef.current) {
      const fade = Math.max(0, 1 - fadeProgress.current * 1.2);
      materialRef.current.opacity = 0.88 * fade;
      materialRef.current.visible = fade > 0.02;
    }

    if (reducedMotion) return;

    if (energyRef.current > 0.001) {
      energyRef.current = Math.max(
        0,
        energyRef.current - delta / theme.particles.settleSeconds
      );
    }

    const energy = energyRef.current;
    const calmSpeed = theme.particles.calmDriftSpeed;

    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      let x = arr[i3]!;
      let y = arr[i3 + 1]!;
      let z = arr[i3 + 2]!;
      let vx = velocities[i3]!;
      let vy = velocities[i3 + 1]!;
      let vz = velocities[i3 + 2]!;
      const phase = phases[i]!;

      // Drag velocities gently toward calm snowfall drift
      const targetVx = Math.sin(t * 0.6 + phase) * 0.07;
      const targetVy = -(calmSpeed + (phase / (Math.PI * 2)) * 0.09);
      const targetVz = Math.cos(t * 0.55 + phase) * 0.07;

      const damp = 1 - Math.exp(-delta * (1.8 + (1 - energy) * 1.6));
      vx += (targetVx - vx) * damp;
      vy += (targetVy - vy) * damp;
      vz += (targetVz - vz) * damp;

      // Swirling turbulence while shaken
      if (energy > 0.02) {
        vx += (-z * 1.15 + Math.sin(t * 4 + phase) * 0.4) * energy * delta;
        vz += (x * 1.15 + Math.cos(t * 4 + phase) * 0.4) * energy * delta;
      }

      x += vx * delta;
      y += vy * delta;
      z += vz * delta;

      // Keep confined inside the glass sphere
      const dy = y - GLOBE_CENTER_Y;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > GLOBE_INNER_RADIUS * GLOBE_INNER_RADIUS) {
        const dist = Math.sqrt(distSq);
        const scale = (GLOBE_INNER_RADIUS * 0.96) / dist;
        x *= scale;
        y = GLOBE_CENTER_Y + dy * scale;
        z *= scale;
        vx *= -0.3;
        vz *= -0.3;
      }

      // Respawn flakes near the top dome when they settle onto the snow ground
      if (y < FLOOR_Y) {
        const angle = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * (GLOBE_INNER_RADIUS * 0.72);
        x = Math.cos(angle) * rad;
        z = Math.sin(angle) * rad;
        y =
          GLOBE_CENTER_Y +
          Math.sqrt(Math.max(0.1, GLOBE_INNER_RADIUS ** 2 - rad ** 2)) *
            (0.65 + Math.random() * 0.3);
        vy = -calmSpeed;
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
    <points ref={pointsRef} geometry={geometry} renderOrder={6}>
      <pointsMaterial
        ref={materialRef}
        map={sprite}
        color={theme.particles.flakeColor}
        size={quality === 'low' ? 0.075 : 0.068}
        sizeAttenuation
        transparent
        opacity={0.88}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Sparse ambient snow drifting slowly outside the globe across the warm parchment backdrop.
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
      positions[i * 3] = (Math.random() - 0.5) * 12;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 2] = -3.8 + Math.random() * 5.2;
      spd[i] = 0.14 + Math.random() * 0.2;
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
      arr[i3] = arr[i3]! + Math.sin(t * 0.35 + phases[i]!) * 0.08 * delta;
      arr[i3 + 1] = arr[i3 + 1]! - speeds[i]! * delta;
      if (arr[i3 + 1]! < -4.2) {
        arr[i3 + 1] = 4.2;
        arr[i3] = (Math.random() - 0.5) * 12;
      }
    }
    posAttr.needsUpdate = true;
  });

  return (
    <points geometry={geometry} renderOrder={1}>
      <pointsMaterial
        map={sprite}
        color="#DFD7C8"
        size={0.11}
        sizeAttenuation
        transparent
        opacity={0.58}
        depthWrite={false}
      />
    </points>
  );
}
