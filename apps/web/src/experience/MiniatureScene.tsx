import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { DemoPropAnchorId } from '../demo/sampleMemories';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { CABIN_INTERIOR_YAW } from './framing';
import {
  createChaletTimberTexture,
  createRadialSoftDiscTexture,
  createStoneMasonryTexture,
  createStripedCurtainTexture,
  createStuccoPlasterTexture,
} from './proceduralTextures';
import type { AnchorRegistry } from './propDiscovery';

interface MiniatureSceneProps {
  theme: ThemeConfig;
  quality: VisualQuality;
  /** Number of front eave bulbs currently lit (0..8; 3 steady in public demo). */
  litEaveCount: number;
  /** Increments when confirmed upload(s) arrive, animating ONLY newly reached eave bulbs. */
  arrivalPulse: number;
  /** Increments on Shake. */
  shakePulse: number;
  /** Current camera yaw (radians) so ~60° / ~180° / ~270° side discoveries react gently. */
  cameraYawRef: React.MutableRefObject<number>;
  /** Currently hovered demo prop (fine pointer after 140ms dwell). */
  hoveredProp: DemoPropAnchorId | null;
  /** Actively cued demo prop during Shake (380-680ms) or direct prop tap (0-180ms). */
  activeCueProp: DemoPropAnchorId | null;
  /** True during the one-time 400ms idle gift ribbon glint for fresh demo visitors. */
  idleGiftGlintActive: boolean;
  /** Registry where MiniatureScene registers world-tracked 3D prop anchors and opaque occluders. */
  anchorRegistryRef: React.MutableRefObject<AnchorRegistry>;
  reducedMotion: boolean;
}

/**
 * 8 front eave light coordinates along the overhanging front gable,
 * ordered door-side first and alternating outward left/right (Section 16.1):
 * 4 on left slope, 4 on right slope, leaving a gap at ridge and chimney.
 */
const EAVE_BULB_COORDS: ReadonlyArray<[number, number, number]> = [
  // 1: nearest door side (right-inner)
  [0.14, 0.72, 0.435],
  // 2: left-inner
  [-0.14, 0.72, 0.435],
  // 3: right-mid-inner
  [0.255, 0.625, 0.435],
  // 4: left-mid-inner
  [-0.255, 0.625, 0.435],
  // 5: right-mid-outer
  [0.37, 0.53, 0.435],
  // 6: left-mid-outer
  [-0.37, 0.53, 0.435],
  // 7: right-outer
  [0.485, 0.435, 0.435],
  // 8: left-outer
  [-0.485, 0.435, 0.435],
];

/**
 * Exact height of the sculpted winter snow surface at (x, z) inside the
 * MiniatureScene root (<group position={[0, -0.34, 0]}>).
 * Shared by the displaced snow mesh and every grounded prop so stones,
 * gifts, snowman, trees, chalet, footprints, and lamp never float or sink.
 */
function sampleSnowSurfaceY(x: number, z: number): number {
  const radial = Math.hypot(x, z);
  // Convex snow cushion dropping cleanly toward the glass rim
  const dome = Math.max(0, 1 - (radial / 1.42) ** 2) * 0.145;
  // Drift 1: gentle left-rear snow drift raising snowman & left firs
  const d1 =
    Math.exp(-(((x + 0.72) ** 2) / 0.45 + ((z - 0.15) ** 2) / 0.55)) * 0.082;
  // Drift 2: gentle right-front drift curving beside path and lamp
  const d2 =
    Math.exp(-(((x - 0.68) ** 2) / 0.5 + ((z - 0.38) ** 2) / 0.48)) * 0.064;
  // Shallow carved channel for front stepping stones
  const pathCarve =
    z > 0.22 ? Math.exp(-((x - 0.01) ** 2) / 0.11) * 0.028 : 0;
  const frontSlope = Math.max(0, z - 0.48) * -0.052;
  return dome + d1 + d2 - pathCarve + frontSlope;
}

const STEPPING_STONES: ReadonlyArray<[number, number, number]> = [
  [-0.14, 1.04, 0.09], // foremost stone above front snow lip
  [0.03, 0.87, 0.084],
  [0.09, 0.7, 0.085],
  [0.04, 0.53, 0.08],
  [-0.01, 0.38, 0.076], // meets cabin porch step
];

const REAR_FOOTPRINTS: ReadonlyArray<[number, number]> = [
  [-0.08, -0.66],
  [-0.15, -0.76],
  [-0.11, -0.86],
  [-0.21, -0.96],
  [-0.28, -1.06],
  [-0.38, -1.14],
];

/**
 * Handcrafted sculpted fir tree with staggered irregular evergreen bough clusters
 * and organic sculpted snow pillows interrupting foliage in broken arcs (Section 5 & 12.2).
 */
function SculptedEvergreen({
  position,
  scale,
  rotationY,
  leanZ = 0,
  leanX = 0,
  isRear = false,
  pineColor,
  pineLight,
  pineRear,
  snowColor,
  snowShade,
  woodColor,
  aoTexture,
  castShadow,
  children,
}: {
  position: [number, number, number];
  scale: number;
  rotationY: number;
  leanZ?: number;
  leanX?: number;
  isRear?: boolean;
  pineColor: string;
  pineLight: string;
  pineRear: string;
  snowColor: string;
  snowShade: string;
  woodColor: string;
  aoTexture: THREE.Texture;
  castShadow: boolean;
  children?: React.ReactNode;
}) {
  const foliageA = isRear ? pineRear : pineColor;
  const foliageB = isRear ? '#44635A' : pineLight;
  const pillowColor = isRear ? '#E0E8E5' : snowColor;

  const tiers = [
    { y: 0.25, r: 0.31, h: 0.32, ox: 0.015, oz: -0.01, snowAngles: [0.2, 2.2, 4.4] },
    { y: 0.46, r: 0.25, h: 0.28, ox: -0.018, oz: 0.014, snowAngles: [0.8, 3.1, 5.1] },
    { y: 0.66, r: 0.19, h: 0.25, ox: 0.014, oz: 0.012, snowAngles: [0.4, 2.7] },
    { y: 0.84, r: 0.13, h: 0.21, ox: -0.01, oz: -0.008, snowAngles: [1.1, 4.0] },
    { y: 0.99, r: 0.075, h: 0.15, ox: 0.005, oz: 0.004, snowAngles: [0.0] },
  ];

  return (
    <group
      position={position}
      scale={scale}
      rotation={[leanX, rotationY, leanZ]}
    >
      {/* Subtle 1–4px local root contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <planeGeometry args={[0.56, 0.56]} />
        <meshBasicMaterial
          map={aoTexture}
          transparent
          opacity={isRear ? 0.24 : 0.34}
          depthWrite={false}
        />
      </mesh>

      {/* Tapered painted trunk nestled into snow */}
      <mesh position={[0, 0.1, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.036, 0.062, 0.24, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.92} />
      </mesh>

      {tiers.map((tier, idx) => (
        <group key={idx} position={[tier.ox, tier.y, tier.oz]}>
          {/* Staggered evergreen bough mass */}
          <mesh
            castShadow={castShadow}
            receiveShadow
            rotation={[0, idx * 0.9, 0]}
          >
            <coneGeometry args={[tier.r, tier.h, 9]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? foliageA : foliageB}
              roughness={0.86}
            />
          </mesh>

          {/* Irregular sculpted snow pillows resting atop branch ledges (broken arcs, never uniform white rings!) */}
          {tier.snowAngles.map((ang, sIdx) => {
            const dist = idx === tiers.length - 1 ? 0 : tier.r * 0.42;
            const px = Math.cos(ang) * dist;
            const pz = Math.sin(ang) * dist;
            const pr = idx === tiers.length - 1 ? 0.056 : tier.r * (0.44 - sIdx * 0.04);
            return (
              <mesh
                key={sIdx}
                position={[px, tier.h * 0.18, pz]}
                scale={[1.15, 0.48, 0.92]}
                rotation={[0.14, ang, -0.1]}
                receiveShadow
              >
                <dodecahedronGeometry args={[pr, 1]} />
                <meshStandardMaterial
                  color={sIdx === 0 ? pillowColor : snowShade}
                  roughness={0.82}
                />
              </mesh>
            );
          })}
        </group>
      ))}

      {children}
    </group>
  );
}

/** Hand-painted miniature snowman perched on the left drift with cranberry scarf. */
function MiniatureSnowman({
  position,
  rotationY,
  snowColor,
  burgundy,
  aoTexture,
}: {
  position: [number, number, number];
  rotationY: number;
  snowColor: string;
  burgundy: string;
  aoTexture: THREE.Texture;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <planeGeometry args={[0.28, 0.28]} />
        <meshBasicMaterial map={aoTexture} transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.088, 0]} castShadow>
        <sphereGeometry args={[0.094, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.205, 0]} castShadow>
        <sphereGeometry args={[0.07, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.76} />
      </mesh>
      <mesh position={[0, 0.3, 0]} castShadow>
        <sphereGeometry args={[0.052, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.74} />
      </mesh>
      {/* Cranberry wool scarf */}
      <mesh position={[0, 0.256, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.05, 0.016, 8, 16]} />
        <meshStandardMaterial color={burgundy} roughness={0.78} />
      </mesh>
      <mesh position={[0.038, 0.21, 0.044]} rotation={[0.14, 0.22, -0.26]}>
        <boxGeometry args={[0.022, 0.078, 0.013]} />
        <meshStandardMaterial color={burgundy} roughness={0.78} />
      </mesh>
      {/* Carrot nose & coal eyes */}
      <mesh position={[0, 0.298, 0.064]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.011, 0.045, 8]} />
        <meshStandardMaterial color="#CF6324" roughness={0.68} />
      </mesh>
      <mesh position={[-0.018, 0.314, 0.046]}>
        <sphereGeometry args={[0.007, 6, 6]} />
        <meshStandardMaterial color="#231E1B" roughness={0.55} />
      </mesh>
      <mesh position={[0.018, 0.314, 0.046]}>
        <sphereGeometry args={[0.007, 6, 6]} />
        <meshStandardMaterial color="#231E1B" roughness={0.55} />
      </mesh>
      {/* Dark stove hat with cranberry band */}
      <mesh position={[0, 0.345, 0]}>
        <cylinderGeometry args={[0.058, 0.058, 0.011, 14]} />
        <meshStandardMaterial color="#2A2421" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[0.038, 0.04, 0.066, 14]} />
        <meshStandardMaterial color="#2A2421" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.356, 0]}>
        <cylinderGeometry args={[0.041, 0.041, 0.012, 14]} />
        <meshStandardMaterial color={burgundy} roughness={0.64} />
      </mesh>
    </group>
  );
}

/**
 * Recessed cabin window with true 4-bar raised wood surround, lintel, sill,
 * mullions, and unobstructed warm golden glowing interior glass pane.
 */
function RecessedWindow({
  position,
  rotationY = 0,
  width = 0.16,
  height = 0.17,
  woodDark,
  trimColor = '#E6DBC7',
  snowColor,
  curtainMap,
  paneRef,
  shadowCurtainRef,
}: {
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  woodDark: string;
  trimColor?: string;
  snowColor: string;
  curtainMap?: THREE.Texture;
  paneRef?: (mat: THREE.MeshStandardMaterial | null) => void;
  shadowCurtainRef?: (mesh: THREE.Mesh | null) => void;
}) {
  const frameBar = 0.022;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Thin dark backing plate sitting flush against the plaster wall */}
      <mesh position={[0, 0, 0.002]}>
        <boxGeometry args={[width + frameBar * 2, height + frameBar * 2, 0.006]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>

      {/* Warm golden glowing interior glass pane sitting cleanly IN FRONT of backing */}
      <mesh position={[0, 0, 0.0085]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          ref={paneRef}
          map={curtainMap}
          color={curtainMap ? '#FFF4DB' : '#FFE09A'}
          emissive="#F4A847"
          emissiveIntensity={1.65}
          roughness={0.22}
        />
      </mesh>

      {/* Optional slow passing shadow silhouette behind side kitchen curtain (~60° discovery) */}
      {shadowCurtainRef && (
        <mesh ref={shadowCurtainRef} position={[0, 0, 0.0115]} visible={false}>
          <planeGeometry args={[width * 0.42, height * 0.85]} />
          <meshBasicMaterial color="#5A331C" transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Raised 4-bar perimeter surround creating a crisp 3D recess around the glowing pane */}
      <mesh position={[-width / 2 - frameBar / 2, 0, 0.013]}>
        <boxGeometry args={[frameBar, height + frameBar * 2, 0.022]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[width / 2 + frameBar / 2, 0, 0.013]}>
        <boxGeometry args={[frameBar, height + frameBar * 2, 0.022]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[0, height / 2 + frameBar / 2, 0.013]}>
        <boxGeometry args={[width, frameBar, 0.022]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[0, -height / 2 - frameBar / 2, 0.013]}>
        <boxGeometry args={[width, frameBar, 0.022]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>

      {/* Crisp mullion crossbars sitting forward of recessed glass */}
      <mesh position={[0, 0, 0.0155]}>
        <boxGeometry args={[0.013, height, 0.011]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>
      <mesh position={[0, 0, 0.0155]}>
        <boxGeometry args={[width, 0.013, 0.011]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>

      {/* Discernible pale cream top lintel */}
      <mesh position={[0, height / 2 + 0.027, 0.019]}>
        <boxGeometry args={[width + 0.064, 0.02, 0.032]} />
        <meshStandardMaterial color={trimColor} roughness={0.84} />
      </mesh>

      {/* Window sill + soft snow dusting */}
      <mesh position={[0, -height / 2 - 0.024, 0.022]}>
        <boxGeometry args={[width + 0.062, 0.022, 0.044]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[0, -height / 2 - 0.008, 0.028]}>
        <boxGeometry args={[width + 0.048, 0.014, 0.032]} />
        <meshStandardMaterial color={snowColor} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** Hand-wrapped holiday parcel with horizontal & vertical ribbon plus bow. */
function WrappedGift({
  position,
  rotationY,
  size,
  boxColor,
  ribbonColor,
  aoTexture,
  propAnchorId,
  anchorRef,
  ribbonMatRef,
}: {
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
  aoTexture: THREE.Texture;
  propAnchorId?: DemoPropAnchorId;
  anchorRef?: (obj: THREE.Object3D | null) => void;
  ribbonMatRef?: (mat: THREE.MeshStandardMaterial | null) => void;
}) {
  const [w, h, d] = size;
  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      userData={propAnchorId ? { propAnchorId } : undefined}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -h / 2 + 0.003, 0]}>
        <planeGeometry args={[w * 1.9, d * 1.9]} />
        <meshBasicMaterial map={aoTexture} transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={boxColor} roughness={0.68} />
      </mesh>
      {/* Vertical ribbon cross-wrap */}
      <mesh>
        <boxGeometry args={[w + 0.008, h + 0.008, d * 0.2]} />
        <meshStandardMaterial
          ref={ribbonMatRef}
          color={ribbonColor}
          emissive="#A6343E"
          emissiveIntensity={0}
          roughness={0.36}
          metalness={0.22}
        />
      </mesh>
      {/* Horizontal ribbon band around waist + orthogonal vertical wrap */}
      <mesh>
        <boxGeometry args={[w * 0.2, h + 0.008, d + 0.008]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.36} metalness={0.22} />
      </mesh>
      <mesh>
        <boxGeometry args={[w + 0.01, h * 0.18, d + 0.01]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.36} metalness={0.22} />
      </mesh>
      {/* Ribbon knot anchor + bow loops */}
      <group
        ref={anchorRef}
        position={[0, h / 2 + 0.016, 0]}
        userData={propAnchorId ? { propAnchorId } : undefined}
      >
        <mesh position={[-0.018, 0, 0]} rotation={[0, 0, 0.35]}>
          <torusGeometry args={[0.02, 0.0065, 6, 12]} />
          <meshStandardMaterial color={ribbonColor} roughness={0.34} metalness={0.24} />
        </mesh>
        <mesh position={[0.018, 0, 0]} rotation={[0, 0, -0.35]}>
          <torusGeometry args={[0.02, 0.0065, 6, 12]} />
          <meshStandardMaterial color={ribbonColor} roughness={0.34} metalness={0.24} />
        </mesh>
      </group>
    </group>
  );
}

export function MiniatureScene({
  theme,
  quality,
  litEaveCount,
  arrivalPulse,
  shakePulse,
  cameraYawRef,
  hoveredProp,
  activeCueProp,
  idleGiftGlintActive,
  anchorRegistryRef,
  reducedMotion,
}: MiniatureSceneProps) {
  const occluderGroupRef = useRef<THREE.Group>(null);
  const smokeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bulbMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const bulbGlowRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const kitchenPaneRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const sideCurtainShadowRef = useRef<THREE.Mesh | null>(null);
  const giftRibbonMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ornamentMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ornamentGroupRef = useRef<THREE.Group | null>(null);
  const lanternGlassMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const lanternPoolMeshRef = useRef<THREE.Mesh | null>(null);
  const lanternLightRef = useRef<THREE.PointLight | null>(null);
  const sledRunnerMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rearLooseFlakeRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Progressive eave light animation state (Section 16.1: animate ONLY newly reached bulbs!)
  const prevLitCountRef = useRef(litEaveCount);
  const bulbBrightnessRef = useRef<number[]>(
    EAVE_BULB_COORDS.map((_, i) => (i < litEaveCount ? 1 : 0))
  );
  const bulbRevealQueueRef = useRef<Array<{ idx: number; startAt: number }>>([]);
  const lastArrivalPulseRef = useRef(arrivalPulse);

  // Side discovery dwell + cooldown tracking (Section 12.3: 1.5s dwell, 12s cooldown)
  const kitchenDwellRef = useRef(0);
  const lastSideEffectTimeRef = useRef(-30);
  const curtainShadowStartRef = useRef<number | null>(null);
  const rearFlakesStartRef = useRef<number | null>(null);
  const prevYawSampleRef = useRef(0);

  // Smooth prop hover/cue intensities (0..1)
  const propEnergyRef = useRef<Record<DemoPropAnchorId, number>>({
    gift: 0,
    window: 0,
    lantern: 0,
    ornament: 0,
  });

  // Extra chimney puff timer triggered by kitchen window cue
  const windowCueSmokeRef = useRef<number | null>(null);
  const lastCuePropRef = useRef<DemoPropAnchorId | null>(null);

  const castShadow = quality !== 'low';

  const timberTexture = useMemo(() => createChaletTimberTexture(), []);
  const stuccoTexture = useMemo(() => createStuccoPlasterTexture(), []);
  const stoneTexture = useMemo(() => createStoneMasonryTexture(), []);
  const curtainTexture = useMemo(() => createStripedCurtainTexture(), []);
  const aoTexture = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(32, 48, 52, 0.44)',
        'rgba(46, 66, 70, 0.16)',
        'rgba(46, 66, 70, 0)'
      ),
    []
  );
  const warmPoolTexture = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(255, 199, 125, 0.52)',
        'rgba(248, 178, 92, 0.2)',
        'rgba(248, 178, 92, 0)'
      ),
    []
  );

  useEffect(() => {
    return () => {
      timberTexture.dispose();
      stuccoTexture.dispose();
      stoneTexture.dispose();
      curtainTexture.dispose();
      aoTexture.dispose();
      warmPoolTexture.dispose();
    };
  }, [
    timberTexture,
    stuccoTexture,
    stoneTexture,
    curtainTexture,
    aoTexture,
    warmPoolTexture,
  ]);

  // Register opaque village group as occluder for direct prop discovery hit testing
  useEffect(() => {
    if (occluderGroupRef.current) {
      anchorRegistryRef.current.occluders = [occluderGroupRef.current];
    }
    return () => {
      anchorRegistryRef.current.occluders = [];
    };
  }, [anchorRegistryRef]);

  // Update progressive eave lights cleanly when count increases or decreases
  useEffect(() => {
    const prev = prevLitCountRef.current;
    prevLitCountRef.current = litEaveCount;

    if (reducedMotion || arrivalPulse === lastArrivalPulseRef.current) {
      // Restoring saved globe or reduced motion: show exact arrangement on first frame!
      bulbRevealQueueRef.current = [];
      for (let i = 0; i < EAVE_BULB_COORDS.length; i += 1) {
        bulbBrightnessRef.current[i] = i < litEaveCount ? 1 : 0;
      }
      return;
    }

    lastArrivalPulseRef.current = arrivalPulse;
    if (litEaveCount > prev) {
      // Newly reached bulbs animate over 220ms each, staggered by 65ms, capped at 750ms total
      const newlyLitCount = litEaveCount - prev;
      const maxStagger =
        newlyLitCount > 1 ? Math.min(0.065, (0.75 - 0.22) / (newlyLitCount - 1)) : 0;
      const now = performance.now() / 1000;
      const queue: Array<{ idx: number; startAt: number }> = [];
      for (let i = prev; i < litEaveCount && i < EAVE_BULB_COORDS.length; i += 1) {
        queue.push({ idx: i, startAt: now + (i - prev) * maxStagger });
      }
      bulbRevealQueueRef.current = queue;
    }
  }, [litEaveCount, arrivalPulse, reducedMotion]);

  // Sculpted winter snow mound seated cleanly inside the glass sphere & brass seat collar
  const snowTerrainGeometry = useMemo(() => {
    const geom = new THREE.CylinderGeometry(1.4, 1.21, 0.22, 56, 10);
    const pos = geom.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        // Only displace the top cap vertices (undeformed top sits at y = +0.11 -> local y = 0)
        if (y > 0.1) {
          pos.setY(i, 0.11 + sampleSnowSurfaceY(x, z));
        }
      }
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  // Solid 360° pentagon chalet body (~0.36D wide with roof overhang)
  const chaletBodyGeometry = useMemo(() => {
    const halfW = 0.44;
    const eaveH = 0.46;
    const ridgeH = 0.85;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(halfW, 0);
    shape.lineTo(halfW, eaveH);
    shape.lineTo(0, ridgeH);
    shape.lineTo(-halfW, eaveH);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    extrude.translate(0, 0, -0.34);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  // Beveled overhanging chestnut timber gable roof
  const timberRoofGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.57, 0.36);
    shape.lineTo(0, 0.905);
    shape.lineTo(0.57, 0.36);
    shape.lineTo(0.52, 0.31);
    shape.lineTo(0, 0.82);
    shape.lineTo(-0.52, 0.31);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.86,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 3,
    });
    extrude.translate(0, 0, -0.43);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  // Thick rounded snow roof cap with subtle uneven overhang & shallow warm dip around chimney (Section 12.2)
  const snowBlanketGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.6, 0.385);
    shape.lineTo(0, 0.96);
    shape.lineTo(0.6, 0.385);
    shape.lineTo(0.555, 0.345);
    shape.lineTo(0, 0.885);
    shape.lineTo(-0.555, 0.345);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.88,
      bevelEnabled: true,
      bevelThickness: 0.042,
      bevelSize: 0.034,
      bevelSegments: 5,
    });
    extrude.translate(0, 0, -0.44);

    // Sculpt gentle organic snow pillow ripple & shallow melt dip near chimney (x ~ 0.34, z ~ -0.14)
    const pos = extrude.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const chimneyDist = Math.hypot(x - 0.34, z + 0.14);
        const chimneyDip = Math.exp(-(chimneyDist * chimneyDist) / 0.032) * 0.045;
        const unevenEave = Math.sin(z * 7.5 + x * 4.2) * 0.008;
        pos.setY(i, y - chimneyDip + unevenEave);
      }
    }
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  // Thin sagging dark eave light cord along both front roof slopes (gap at ridge)
  const [leftCordGeo, rightCordGeo] = useMemo(() => {
    const makeSlopeCord = (pts: THREE.Vector3[]) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      return new THREE.TubeGeometry(curve, 16, 0.0055, 5, false);
    };
    const right = makeSlopeCord([
      new THREE.Vector3(0.11, 0.745, 0.435),
      new THREE.Vector3(0.2, 0.66, 0.435),
      new THREE.Vector3(0.31, 0.568, 0.435),
      new THREE.Vector3(0.425, 0.472, 0.435),
      new THREE.Vector3(0.51, 0.415, 0.435),
    ]);
    const left = makeSlopeCord([
      new THREE.Vector3(-0.11, 0.745, 0.435),
      new THREE.Vector3(-0.2, 0.66, 0.435),
      new THREE.Vector3(-0.31, 0.568, 0.435),
      new THREE.Vector3(-0.425, 0.472, 0.435),
      new THREE.Vector3(-0.51, 0.415, 0.435),
    ]);
    return [left, right] as const;
  }, []);

  useEffect(() => {
    return () => {
      snowTerrainGeometry.dispose();
      chaletBodyGeometry.dispose();
      timberRoofGeometry.dispose();
      snowBlanketGeometry.dispose();
      leftCordGeo.dispose();
      rightCordGeo.dispose();
    };
  }, [
    snowTerrainGeometry,
    chaletBodyGeometry,
    timberRoofGeometry,
    snowBlanketGeometry,
    leftCordGeo,
    rightCordGeo,
  ]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const nowWallSec = performance.now() / 1000;

    // Detect window cue activation for extra chimney wisp
    if (activeCueProp !== lastCuePropRef.current) {
      lastCuePropRef.current = activeCueProp;
      if (activeCueProp === 'window' && !reducedMotion) {
        windowCueSmokeRef.current = t;
      }
    }

    // 1. Progressive eave lights (8 amber glass bulbs on front eaves)
    const queue = bulbRevealQueueRef.current;
    for (let i = 0; i < EAVE_BULB_COORDS.length; i += 1) {
      const shouldBeLit = i < litEaveCount;
      const queued = queue.find((q) => q.idx === i);
      let b = bulbBrightnessRef.current[i] ?? 0;

      if (reducedMotion) {
        b = shouldBeLit ? 1 : 0;
      } else if (queued) {
        const dt = nowWallSec - queued.startAt;
        if (dt <= 0) {
          b = 0;
        } else if (dt >= 0.22) {
          b = 1;
        } else {
          b = dt / 0.22;
        }
      } else {
        const target = shouldBeLit ? 1 : 0;
        b += (target - b) * (1 - Math.exp(-delta * 6.5));
      }
      bulbBrightnessRef.current[i] = b;

      const mat = bulbMatRefs.current[i];
      if (mat) {
        mat.emissiveIntensity = b * 1.9;
        mat.color.set(b > 0.08 ? '#FFE099' : '#4E443B');
      }
      const glow = bulbGlowRefs.current[i];
      if (glow) {
        glow.opacity = b * (quality === 'low' ? 0.22 : 0.34);
      }
    }

    // 2. Direct prop hover & cue highlights (140ms hover / 120ms exit feel, subtle headroom!)
    const props: DemoPropAnchorId[] = ['gift', 'window', 'lantern', 'ornament'];
    for (const p of props) {
      let target = 0;
      if (activeCueProp === p) {
        target = 1.0;
      } else if (hoveredProp === p) {
        target = 0.55;
      } else if (p === 'gift' && idleGiftGlintActive) {
        target = 0.72;
      }
      const speed = target > propEnergyRef.current[p] ? 14 : 16;
      propEnergyRef.current[p] = reducedMotion
        ? target
        : THREE.MathUtils.lerp(
            propEnergyRef.current[p],
            target,
            1 - Math.exp(-delta * speed)
          );
    }

    // Gift parcel ribbon catchlight
    if (giftRibbonMatRef.current) {
      const e = propEnergyRef.current.gift;
      giftRibbonMatRef.current.emissiveIntensity = e * 0.85;
      giftRibbonMatRef.current.roughness = THREE.MathUtils.lerp(0.36, 0.16, e);
    }

    // Kitchen window warm glow boost
    if (kitchenPaneRef.current) {
      const e = propEnergyRef.current.window;
      kitchenPaneRef.current.emissiveIntensity = 1.55 + e * 0.95;
    }

    // Streetlamp pool grows ~8% + warms slightly on hover/cue (steady at rest!)
    const lanternE = propEnergyRef.current.lantern;
    if (lanternGlassMatRef.current) {
      lanternGlassMatRef.current.emissiveIntensity = 1.85 + lanternE * 0.75;
    }
    if (lanternPoolMeshRef.current) {
      const poolScale = 1 + lanternE * 0.11;
      lanternPoolMeshRef.current.scale.set(poolScale, poolScale, 1);
      const mat = lanternPoolMeshRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.62 + lanternE * 0.22;
    }
    if (lanternLightRef.current) {
      lanternLightRef.current.intensity = 0.95 + lanternE * 0.45;
    }

    // Gold brass bauble glint & tiny branch settle on cue
    const ornE = propEnergyRef.current.ornament;
    if (ornamentMatRef.current) {
      ornamentMatRef.current.emissiveIntensity = 0.15 + ornE * 1.05;
      ornamentMatRef.current.roughness = THREE.MathUtils.lerp(0.24, 0.1, ornE);
    }
    if (ornamentGroupRef.current && !reducedMotion) {
      ornamentGroupRef.current.rotation.z =
        ornE > 0.1 ? Math.sin(t * 14) * 0.07 * ornE : 0;
    }

    // 3. Occasional chimney smoke wisp (irregular 7.6s cycle, soft warm-gray ribbon fading before glass)
    const smokePeriod = 7.8;
    const smokeLife = 3.1;
    const cueElapsed =
      windowCueSmokeRef.current !== null ? t - windowCueSmokeRef.current : 99;
    const cueSmokeActive = cueElapsed >= 0 && cueElapsed < 2.2;

    smokeRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (reducedMotion) {
        mesh.visible = false;
        mat.opacity = 0;
        return;
      }

      let localT = ((t + idx * 0.34) % smokePeriod) / smokeLife;
      if (cueSmokeActive) {
        localT = Math.max(0, (cueElapsed - idx * 0.16) / 1.8);
      }

      if (localT >= 0 && localT <= 1) {
        mesh.visible = true;
        const ease = 1 - (1 - localT) ** 2;
        mesh.position.set(
          0.34 + Math.sin(localT * 3.5 + idx) * 0.02 + ease * 0.065,
          1.01 + ease * 0.34,
          -0.16 + Math.cos(localT * 2.9 + idx) * 0.015
        );
        const rad = 0.018 + ease * 0.036;
        mesh.scale.set(rad * 0.9, rad * 1.15, rad * 0.9);
        mat.opacity = Math.sin(localT * Math.PI) * (1 - localT * 0.4) * 0.24;
      } else {
        mesh.visible = false;
        mat.opacity = 0;
      }
    });

    // 4. Three-sided discoveries subtle signs of life (Section 12.3: 12s cooldown, skipped on Low / quiet)
    if (!reducedMotion && quality !== 'low') {
      const yaw = ((cameraYawRef.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const yawDeg = (yaw * 180) / Math.PI;
      const yawDelta = Math.abs(cameraYawRef.current - prevYawSampleRef.current);
      prevYawSampleRef.current = cameraYawRef.current;

      // ~60° kitchen side window: shadow passes once after settling for 1.5s
      const viewingKitchenSide = yawDeg > 38 && yawDeg < 95;
      if (viewingKitchenSide && yawDelta < 0.015) {
        kitchenDwellRef.current += delta;
        if (
          kitchenDwellRef.current >= 1.5 &&
          t - lastSideEffectTimeRef.current >= 12 &&
          curtainShadowStartRef.current === null
        ) {
          curtainShadowStartRef.current = t;
          lastSideEffectTimeRef.current = t;
        }
      } else {
        kitchenDwellRef.current = 0;
      }

      if (sideCurtainShadowRef.current) {
        const mat = sideCurtainShadowRef.current.material as THREE.MeshBasicMaterial;
        if (curtainShadowStartRef.current !== null) {
          const dt = t - curtainShadowStartRef.current;
          const dur = 2.4;
          if (dt <= dur) {
            const p = dt / dur;
            sideCurtainShadowRef.current.visible = true;
            sideCurtainShadowRef.current.position.x = THREE.MathUtils.lerp(-0.045, 0.045, p);
            mat.opacity = Math.sin(p * Math.PI) * 0.34;
          } else {
            sideCurtainShadowRef.current.visible = false;
            mat.opacity = 0;
            curtainShadowStartRef.current = null;
          }
        } else {
          sideCurtainShadowRef.current.visible = false;
          mat.opacity = 0;
        }
      }

      // ~150-210° rear: 2 loose flakes drop off rear roof after a brisk turn
      const viewingRear = yawDeg > 145 && yawDeg < 215;
      if (
        viewingRear &&
        yawDelta > 0.035 &&
        t - lastSideEffectTimeRef.current >= 12 &&
        rearFlakesStartRef.current === null
      ) {
        rearFlakesStartRef.current = t;
        lastSideEffectTimeRef.current = t;
      }
      rearLooseFlakeRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (rearFlakesStartRef.current !== null) {
          const dt = t - rearFlakesStartRef.current - idx * 0.14;
          const dur = 0.85;
          if (dt >= 0 && dt <= dur) {
            const p = dt / dur;
            mesh.visible = true;
            mesh.position.set(
              (idx === 0 ? -0.24 : 0.18) + Math.sin(p * 4) * 0.02,
              0.46 - p * 0.42,
              -0.46 - p * 0.06
            );
            mat.opacity = Math.sin(p * Math.PI) * 0.85;
          } else if (dt > dur) {
            mesh.visible = false;
            mat.opacity = 0;
            if (idx === 1) rearFlakesStartRef.current = null;
          } else {
            mesh.visible = false;
          }
        } else {
          mesh.visible = false;
        }
      });

      // ~270° sled brass runners catch soft key highlight when rotated to left side
      if (sledRunnerMatRef.current) {
        const sledFacing = Math.max(0, Math.cos(((yawDeg - 265) * Math.PI) / 180));
        sledRunnerMatRef.current.emissiveIntensity = sledFacing > 0.7 ? (sledFacing - 0.7) * 0.65 : 0;
      }
    }
  });

  const { palette } = theme;
  const chaletGroundY = sampleSnowSurfaceY(0, -0.16) - 0.032;
  const lampGroundY = sampleSnowSurfaceY(0.73, 0.44) - 0.01;
  const gift1GroundY = sampleSnowSurfaceY(-0.46, 0.62) + 0.065 - 0.01;
  const gift2GroundY = sampleSnowSurfaceY(-0.62, 0.69) + 0.041 - 0.008;
  const snowmanGroundY = sampleSnowSurfaceY(-0.78, 0.45) - 0.012;
  const sledGroundY = sampleSnowSurfaceY(-0.88, -0.62) - 0.01;

  return (
    <group position={[0, -0.34, 0]}>
      {/* Opaque miniature occluder container (used for occlusion-aware prop discovery) */}
      <group ref={occluderGroupRef}>
        {/* Sculpted snow ground mound with 2 shallow drifts, seated strictly inside brass collar */}
        <mesh
          geometry={snowTerrainGeometry}
          position={[0, -0.11, 0]}
          receiveShadow
        >
          <meshStandardMaterial
            color={palette.snow}
            roughness={0.86}
            metalness={0.01}
          />
        </mesh>

        {/* Neutral front-snow fallback anchor (for real shared-globe shakes or occluded demo props) */}
        <group
          ref={(obj) => {
            anchorRegistryRef.current.objects.frontSnow = obj;
          }}
          position={[0.02, sampleSnowSurfaceY(0.02, 0.74) + 0.06, 0.74]}
        />

        {/* Soft local contact shadow beneath chalet footprint */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, sampleSnowSurfaceY(0, -0.14) + 0.006, -0.14]}
        >
          <planeGeometry args={[1.42, 1.24]} />
          <meshBasicMaterial map={aoTexture} transparent opacity={0.34} depthWrite={false} />
        </mesh>

        {/* Warm golden wedge spilling ~0.07D from door onto snow (fading before 3rd stone) */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0.02, sampleSnowSurfaceY(0.02, 0.44) + 0.014, 0.44]}
        >
          <planeGeometry args={[0.56, 0.46]} />
          <meshBasicMaterial
            map={warmPoolTexture}
            transparent
            opacity={0.58}
            depthWrite={false}
          />
        </mesh>

        {/* Handcrafted 360° Alpine Cabin — turned ~10° three-quarter while brass plaque stays centered! */}
        <group position={[0, chaletGroundY, -0.16]} rotation={[0, CABIN_INTERIOR_YAW, 0]}>
          {/* Fieldstone masonry plinth */}
          <mesh position={[0, 0.065, 0]} castShadow={castShadow} receiveShadow>
            <boxGeometry args={[0.93, 0.14, 0.74]} />
            <meshStandardMaterial map={stoneTexture} color="#C4BBAE" roughness={0.92} />
          </mesh>

          {/* Muted warm-cream plaster walls + gables */}
          <mesh
            geometry={chaletBodyGeometry}
            position={[0, 0.07, 0]}
            castShadow={castShadow}
            receiveShadow
          >
            <meshStandardMaterial map={stuccoTexture} color="#F3EADF" roughness={0.84} />
          </mesh>

          {/* Chestnut half-timber corner beams */}
          {(
            [
              [-0.445, 0.3, 0.345],
              [0.445, 0.3, 0.345],
              [-0.445, 0.3, -0.345],
              [0.445, 0.3, -0.345],
            ] as Array<[number, number, number]>
          ).map((pos, i) => (
            <mesh key={`corner-${i}`} position={pos}>
              <boxGeometry args={[0.048, 0.47, 0.048]} />
              <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
            </mesh>
          ))}

          {/* Horizontal chestnut belt beams */}
          <mesh position={[0, 0.515, 0.348]}>
            <boxGeometry args={[0.91, 0.036, 0.03]} />
            <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.515, -0.348]}>
            <boxGeometry args={[0.91, 0.036, 0.03]} />
            <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
          </mesh>
          <mesh position={[-0.448, 0.515, 0]}>
            <boxGeometry args={[0.03, 0.036, 0.71]} />
            <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
          </mesh>
          <mesh position={[0.448, 0.515, 0]}>
            <boxGeometry args={[0.03, 0.036, 0.71]} />
            <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
          </mesh>

          {/* Gable diagonal braces */}
          {[0.348, -0.348].map((zPos, side) => (
            <group key={`gable-brace-${side}`}>
              <mesh position={[-0.15, 0.62, zPos]} rotation={[0, 0, -0.34]}>
                <boxGeometry args={[0.024, 0.19, 0.022]} />
                <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
              </mesh>
              <mesh position={[0.15, 0.62, zPos]} rotation={[0, 0, 0.34]}>
                <boxGeometry args={[0.024, 0.19, 0.022]} />
                <meshStandardMaterial map={timberTexture} color="#8B5E42" roughness={0.82} />
              </mesh>
            </group>
          ))}

          {/* Beveled overhanging chestnut gable roof + thick rounded snow cap */}
          <mesh
            geometry={timberRoofGeometry}
            position={[0, 0.07, 0]}
            castShadow={castShadow}
            receiveShadow
          >
            <meshStandardMaterial map={timberTexture} color="#916448" roughness={0.78} />
          </mesh>
          <mesh
            geometry={snowBlanketGeometry}
            position={[0, 0.088, 0]}
            castShadow={castShadow}
            receiveShadow
          >
            <meshStandardMaterial color={palette.snow} roughness={0.78} />
          </mesh>

          {/* 8 progressive front eave lights on thin dark sagging cord (Section 16) */}
          <mesh geometry={leftCordGeo}>
            <meshStandardMaterial color="#2A2420" roughness={0.85} />
          </mesh>
          <mesh geometry={rightCordGeo}>
            <meshStandardMaterial color="#2A2420" roughness={0.85} />
          </mesh>
          {EAVE_BULB_COORDS.map((pos, idx) => (
            <group key={`eave-bulb-${idx}`} position={pos}>
              {/* Small dark socket */}
              <mesh position={[0, 0.014, 0]}>
                <cylinderGeometry args={[0.006, 0.008, 0.014, 6]} />
                <meshStandardMaterial color="#2C2520" roughness={0.8} />
              </mesh>
              {/* Warm amber glass bulb (~0.011D diameter) */}
              <mesh>
                <sphereGeometry args={[0.0195, 8, 8]} />
                <meshStandardMaterial
                  ref={(el) => {
                    bulbMatRefs.current[idx] = el;
                  }}
                  color="#4E443B"
                  emissive="#FFC77D"
                  emissiveIntensity={0}
                  roughness={0.26}
                />
              </mesh>
              {/* Tiny soft reflection beneath lit socket */}
              <mesh position={[0, -0.018, 0.008]}>
                <planeGeometry args={[0.072, 0.072]} />
                <meshBasicMaterial
                  ref={(el) => {
                    bulbGlowRefs.current[idx] = el;
                  }}
                  map={warmPoolTexture}
                  transparent
                  opacity={0}
                  depthWrite={false}
                />
              </mesh>
            </group>
          ))}

          {/* Tapered stone chimney on right roof plane behind ridge */}
          <group position={[0.34, 0.02, -0.14]}>
            <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
              <boxGeometry args={[0.17, 0.64, 0.2]} />
              <meshStandardMaterial map={stoneTexture} color="#B8AEA2" roughness={0.92} />
            </mesh>
            <mesh position={[0, 0.77, 0]} castShadow={castShadow}>
              <boxGeometry args={[0.14, 0.36, 0.16]} />
              <meshStandardMaterial map={stoneTexture} color="#ADA295" roughness={0.92} />
            </mesh>
            <mesh position={[0, 0.96, 0]}>
              <boxGeometry args={[0.175, 0.036, 0.195]} />
              <meshStandardMaterial color={palette.snow} roughness={0.8} />
            </mesh>
          </group>

          {/* Front porch + 3-plank cranberry door + warm door-bottom glow + dimensional wreath */}
          <group position={[0, 0, 0.354]}>
            <mesh position={[0, 0.052, 0.1]} receiveShadow>
              <boxGeometry args={[0.38, 0.085, 0.2]} />
              <meshStandardMaterial map={timberTexture} color="#966A4E" roughness={0.84} />
            </mesh>
            <mesh position={[0, 0.02, 0.22]} receiveShadow>
              <boxGeometry args={[0.25, 0.042, 0.08]} />
              <meshStandardMaterial map={stoneTexture} color="#C6BCB0" roughness={0.9} />
            </mesh>
            <mesh position={[-0.155, 0.21, 0.18]} castShadow={castShadow}>
              <cylinderGeometry args={[0.017, 0.02, 0.26, 8]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
            </mesh>
            <mesh position={[0.155, 0.21, 0.18]} castShadow={castShadow}>
              <cylinderGeometry args={[0.017, 0.02, 0.26, 8]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
            </mesh>
            <mesh position={[0, 0.355, 0.11]} rotation={[0.26, 0, 0]} castShadow={castShadow}>
              <boxGeometry args={[0.4, 0.03, 0.23]} />
              <meshStandardMaterial map={timberTexture} color="#83583D" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.38, 0.11]} rotation={[0.26, 0, 0]}>
              <boxGeometry args={[0.42, 0.03, 0.24]} />
              <meshStandardMaterial color={palette.snow} roughness={0.78} />
            </mesh>

            {/* Cranberry 3-plank front door */}
            <group position={[0, 0.215, 0.004]}>
              {/* Frame */}
              <mesh>
                <boxGeometry args={[0.182, 0.292, 0.026]} />
                <meshStandardMaterial color="#E6DBC7" roughness={0.82} />
              </mesh>
              {/* Three subtly varied vertical cranberry planks */}
              <mesh position={[-0.049, 0, 0.008]}>
                <boxGeometry args={[0.046, 0.258, 0.02]} />
                <meshStandardMaterial color="#822F37" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0, 0.009]}>
                <boxGeometry args={[0.048, 0.258, 0.02]} />
                <meshStandardMaterial color="#7B2B33" roughness={0.62} />
              </mesh>
              <mesh position={[0.049, 0, 0.008]}>
                <boxGeometry args={[0.046, 0.258, 0.02]} />
                <meshStandardMaterial color="#88333B" roughness={0.58} />
              </mesh>
              {/* Thin warm golden crack beneath door hinting at room inside (Section 12.2) */}
              <mesh position={[0, -0.132, 0.02]}>
                <planeGeometry args={[0.148, 0.013]} />
                <meshBasicMaterial color="#FFD893" />
              </mesh>
              {/* Brass doorknob */}
              <mesh position={[0.048, -0.012, 0.023]}>
                <sphereGeometry args={[0.012, 8, 8]} />
                <meshStandardMaterial color="#C9A362" metalness={0.8} roughness={0.26} />
              </mesh>
              {/* Dimensional evergreen wreath + cranberry bow */}
              <mesh position={[0, 0.046, 0.023]}>
                <torusGeometry args={[0.038, 0.013, 8, 16]} />
                <meshStandardMaterial color={palette.pine} roughness={0.8} />
              </mesh>
              <mesh position={[-0.012, 0.008, 0.031]} rotation={[0, 0, 0.35]}>
                <boxGeometry args={[0.022, 0.014, 0.01]} />
                <meshStandardMaterial color="#9E2D38" roughness={0.48} />
              </mesh>
              <mesh position={[0.012, 0.008, 0.031]} rotation={[0, 0, -0.35]}>
                <boxGeometry args={[0.022, 0.014, 0.01]} />
                <meshStandardMaterial color="#9E2D38" roughness={0.48} />
              </mesh>
            </group>
          </group>

          {/* Front Left Window (flush outside plaster wall bevel z=+0.354) */}
          <RecessedWindow
            position={[-0.27, 0.31, 0.356]}
            width={0.148}
            height={0.158}
            woodDark={palette.woodDark}
            snowColor={palette.snow}
          />

          {/* Front Right KITCHEN WINDOW (Demo Prop Anchor: 'window' -> Gingerbread afternoon) */}
          <group
            ref={(obj) => {
              anchorRegistryRef.current.objects.window = obj;
            }}
            position={[0.27, 0.31, 0.356]}
            userData={{ propAnchorId: 'window' }}
          >
            <RecessedWindow
              position={[0, 0, 0]}
              width={0.158}
              height={0.162}
              woodDark={palette.woodDark}
              snowColor={palette.snow}
              paneRef={(el) => {
                kitchenPaneRef.current = el;
              }}
            />
          </group>

          {/* ~60° Right Side Discovery: narrow kitchen side window with striped curtain + 2 logs under eaves */}
          <RecessedWindow
            position={[0.456, 0.31, 0.14]}
            rotationY={Math.PI / 2}
            width={0.135}
            height={0.175}
            woodDark={palette.woodDark}
            snowColor={palette.snow}
            curtainMap={curtainTexture}
            shadowCurtainRef={(el) => {
              sideCurtainShadowRef.current = el;
            }}
          />
          <group position={[0.49, 0.04, 0.14]}>
            <mesh position={[0, 0.022, -0.03]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.022, 0.022, 0.14, 8]} />
              <meshStandardMaterial color="#68412A" roughness={0.92} />
            </mesh>
            <mesh position={[0, 0.022, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.021, 0.021, 0.13, 8]} />
              <meshStandardMaterial color="#5E3A25" roughness={0.92} />
            </mesh>
          </group>

          {/* Left Side Window */}
          <RecessedWindow
            position={[-0.456, 0.31, 0.05]}
            rotationY={-Math.PI / 2}
            width={0.19}
            height={0.155}
            woodDark={palette.woodDark}
            snowColor={palette.snow}
          />

          {/* ~150-210° Rear Side Discovery: tiny back door, rear window, and low timber wood stack */}
          <RecessedWindow
            position={[0.19, 0.31, -0.356]}
            rotationY={Math.PI}
            width={0.158}
            height={0.158}
            woodDark={palette.woodDark}
            snowColor={palette.snow}
          />
          {/* Tiny wooden back door + snow step */}
          <group position={[-0.17, 0.195, -0.356]} rotation={[0, Math.PI, 0]}>
            <mesh>
              <boxGeometry args={[0.145, 0.24, 0.024]} />
              <meshStandardMaterial color="#E6DBC7" roughness={0.84} />
            </mesh>
            <mesh position={[0, 0, 0.008]}>
              <boxGeometry args={[0.118, 0.215, 0.02]} />
              <meshStandardMaterial color="#6D462E" roughness={0.82} />
            </mesh>
            <mesh position={[0.036, -0.01, 0.02]}>
              <sphereGeometry args={[0.009, 8, 8]} />
              <meshStandardMaterial color="#C8A060" metalness={0.78} roughness={0.28} />
            </mesh>
            <mesh position={[0, -0.13, 0.05]}>
              <boxGeometry args={[0.17, 0.036, 0.08]} />
              <meshStandardMaterial color={palette.snow} roughness={0.84} />
            </mesh>
          </group>

          {/* Low timber wood stack tucked against rear-left wall */}
          <group position={[-0.49, 0.02, -0.18]}>
            <mesh position={[0, 0.095, -0.11]}>
              <boxGeometry args={[0.018, 0.19, 0.018]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.095, 0.11]}>
              <boxGeometry args={[0.018, 0.19, 0.018]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.88} />
            </mesh>
            <mesh position={[0.008, 0.195, 0]} rotation={[0, 0, 0.22]}>
              <boxGeometry args={[0.125, 0.015, 0.25]} />
              <meshStandardMaterial color={palette.wood} roughness={0.86} />
            </mesh>
            <mesh position={[0.006, 0.208, 0]} rotation={[0, 0, 0.22]}>
              <boxGeometry args={[0.13, 0.015, 0.26]} />
              <meshStandardMaterial color={palette.snow} roughness={0.8} />
            </mesh>
            {[0.03, 0.064, 0.098, 0.132].map((yOff, row) =>
              [-0.07, -0.024, 0.022, 0.068].map((zOff, col) => (
                <group
                  key={`log-${row}-${col}`}
                  position={[0, yOff, zOff + (row % 2) * 0.01]}
                >
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.016, 0.016, 0.1, 7]} />
                    <meshStandardMaterial color="#5E3A25" roughness={0.92} />
                  </mesh>
                  <mesh position={[-0.051, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
                    <circleGeometry args={[0.013, 7]} />
                    <meshStandardMaterial color="#D6B58E" roughness={0.88} />
                  </mesh>
                </group>
              ))
            )}
          </group>

          {/* Circular attic windows (front & back gables, cleanly clear of wall bevel) */}
          {[0.358, -0.358].map((zPos, i) => (
            <group
              key={`attic-${i}`}
              position={[0, 0.67, zPos]}
              rotation={[0, zPos < 0 ? Math.PI : 0, 0]}
            >
              <mesh>
                <torusGeometry args={[0.068, 0.013, 8, 22]} />
                <meshStandardMaterial color={palette.woodDark} roughness={0.82} />
              </mesh>
              <mesh position={[0, 0, 0.005]}>
                <circleGeometry args={[0.062, 20]} />
                <meshStandardMaterial
                  color="#FFE099"
                  emissive="#F4A847"
                  emissiveIntensity={1.65}
                />
              </mesh>
              <mesh position={[0, 0, 0.01]}>
                <boxGeometry args={[0.01, 0.12, 0.008]} />
                <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0, 0.01]}>
                <boxGeometry args={[0.12, 0.01, 0.008]} />
                <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
              </mesh>
            </group>
          ))}

          {/* Warm hearth light confined locally to front porch & threshold */}
          <pointLight
            position={[0, 0.34, 0.64]}
            color={theme.lighting.hearthColor}
            intensity={theme.lighting.hearthIntensity}
            distance={2.6}
            decay={2}
          />
        </group>

        {/* Curved trail of 5 partially-buried stepping stones seated accurately on sculpted snow */}
        {STEPPING_STONES.map(([x, z, r], idx) => {
          const sy = sampleSnowSurfaceY(x, z);
          return (
            <group
              key={`stone-${idx}`}
              position={[x, sy + 0.008, z]}
              rotation={[0, idx * 0.65, 0]}
            >
              {/* Tiny shadow behind stone */}
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.01, -0.004, -0.012]}>
                <planeGeometry args={[r * 2.4, r * 2.2]} />
                <meshBasicMaterial map={aoTexture} transparent opacity={0.3} depthWrite={false} />
              </mesh>
              <mesh receiveShadow>
                <cylinderGeometry args={[r, r * 1.12, 0.028, 10]} />
                <meshStandardMaterial color="#8A8176" roughness={0.94} />
              </mesh>
            </group>
          );
        })}

        {/* Rear discovery footprints leading from back door toward rear trees */}
        {REAR_FOOTPRINTS.map(([x, z], idx) => (
          <mesh
            key={`footprint-${idx}`}
            position={[x, sampleSnowSurfaceY(x, z) + 0.007, z]}
            rotation={[-Math.PI / 2, 0, idx * 0.25 + 0.4]}
          >
            <circleGeometry args={[0.028, 8]} />
            <meshStandardMaterial color="#B5C6C2" roughness={0.95} />
          </mesh>
        ))}

        {/* Tall rear-left fir (~0.238D) carrying the visible front-facing antique GOLD ORNAMENT */}
        <SculptedEvergreen
          position={[-0.86, sampleSnowSurfaceY(-0.86, -0.22) - 0.02, -0.22]}
          scale={1.16}
          rotationY={0.35}
          leanZ={0.03}
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          snowShade={palette.snowShade}
          woodColor={palette.woodDark}
          aoTexture={aoTexture}
          castShadow={castShadow}
        >
          {/* Gold brass bauble (~0.032D diameter) with cap & hanging loop (Demo Prop Anchor: 'ornament') */}
          <group
            ref={(obj) => {
              ornamentGroupRef.current = obj;
              anchorRegistryRef.current.objects.ornament = obj;
            }}
            position={[0.06, 0.56, 0.23]}
            userData={{ propAnchorId: 'ornament' }}
          >
            {/* Tiny hanging loop */}
            <mesh position={[0, 0.066, 0]}>
              <torusGeometry args={[0.012, 0.0032, 6, 12]} />
              <meshStandardMaterial color="#C9A25B" metalness={0.85} roughness={0.22} />
            </mesh>
            {/* Ornament cap */}
            <mesh position={[0, 0.05, 0]}>
              <cylinderGeometry args={[0.016, 0.02, 0.018, 10]} />
              <meshStandardMaterial color="#B58D49" metalness={0.85} roughness={0.24} />
            </mesh>
            {/* Polished antique gold sphere */}
            <mesh castShadow={castShadow}>
              <sphereGeometry args={[0.052, 16, 16]} />
              <meshStandardMaterial
                ref={ornamentMatRef}
                color="#D9B15E"
                emissive="#F6C869"
                emissiveIntensity={0.18}
                metalness={0.82}
                roughness={0.24}
              />
            </mesh>
          </group>
        </SculptedEvergreen>

        {/* Small front-left fir (~0.195D, offset ahead of tall fir) */}
        <SculptedEvergreen
          position={[-1.03, sampleSnowSurfaceY(-1.03, 0.24) - 0.02, 0.24]}
          scale={0.6}
          rotationY={1.45}
          leanZ={-0.04}
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          snowShade={palette.snowShade}
          woodColor={palette.woodDark}
          aoTexture={aoTexture}
          castShadow={castShadow}
        />

        {/* Lower right fir behind streetlamp (~0.794D) with light snow edge against dark iron post */}
        <SculptedEvergreen
          position={[0.92, sampleSnowSurfaceY(0.92, -0.2) - 0.02, -0.2]}
          scale={0.9}
          rotationY={2.4}
          leanZ={-0.035}
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          snowShade={palette.snowShade}
          woodColor={palette.woodDark}
          aoTexture={aoTexture}
          castShadow={castShadow}
        />

        {/* Soft rear evergreen grove silhouettes framing back & chimney cleanly */}
        <SculptedEvergreen
          position={[-0.48, sampleSnowSurfaceY(-0.48, -0.84) - 0.02, -0.84]}
          scale={0.86}
          rotationY={1.9}
          isRear
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          snowShade={palette.snowShade}
          woodColor={palette.woodDark}
          aoTexture={aoTexture}
          castShadow={false}
        />
        <SculptedEvergreen
          position={[0.54, sampleSnowSurfaceY(0.54, -0.82) - 0.02, -0.82]}
          scale={0.72}
          rotationY={0.7}
          isRear
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          snowShade={palette.snowShade}
          woodColor={palette.woodDark}
          aoTexture={aoTexture}
          castShadow={false}
        />

        {/* Snowman on slightly elevated left drift (~0.255D) separated cleanly from gift */}
        <MiniatureSnowman
          position={[-0.78, snowmanGroundY, 0.45]}
          rotationY={0.48}
          snowColor={palette.snow}
          burgundy={palette.burgundy}
          aoTexture={aoTexture}
        />

        {/* ~270° Left Side Discovery: short painted wooden sled with brass runners leaning on stump + coiled rope */}
        <group position={[-0.88, sledGroundY, -0.62]} rotation={[0, -0.55, 0]}>
          {/* Tree stump */}
          <mesh position={[0, 0.065, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.068, 0.082, 0.13, 10]} />
            <meshStandardMaterial color="#5A3925" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0.132, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.065, 10]} />
            <meshStandardMaterial color="#D4B58D" roughness={0.86} />
          </mesh>
          {/* Painted chestnut wooden sled leaning against stump (stays below snowman shoulder) */}
          <group position={[-0.08, 0.11, 0.02]} rotation={[0.12, 0.35, -0.62]}>
            {/* Slatted wood deck */}
            <mesh castShadow={castShadow}>
              <boxGeometry args={[0.21, 0.014, 0.1]} />
              <meshStandardMaterial color="#822F37" roughness={0.62} />
            </mesh>
            <mesh position={[0, 0.006, 0]}>
              <boxGeometry args={[0.19, 0.01, 0.055]} />
              <meshStandardMaterial map={timberTexture} color="#8E6044" roughness={0.78} />
            </mesh>
            {/* Brass runners */}
            {[-0.044, 0.044].map((zOff, i) => (
              <mesh key={`runner-${i}`} position={[0, -0.024, zOff]}>
                <boxGeometry args={[0.23, 0.01, 0.009]} />
                <meshStandardMaterial
                  ref={i === 0 ? sledRunnerMatRef : undefined}
                  color="#C8A25C"
                  emissive="#FFE19D"
                  emissiveIntensity={0}
                  metalness={0.82}
                  roughness={0.26}
                />
              </mesh>
            ))}
          </group>
          {/* Coiled twine rope resting beside stump */}
          <mesh position={[0.08, 0.024, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.036, 0.011, 7, 16]} />
            <meshStandardMaterial color="#BFA27A" roughness={0.9} />
          </mesh>
        </group>

        {/* Primary Gift Parcel under left fir (~0.345D, rotated 12° from cabin) — Demo Prop Anchor: 'gift' */}
        <WrappedGift
          position={[-0.46, gift1GroundY, 0.62]}
          rotationY={CABIN_INTERIOR_YAW + (12 * Math.PI) / 180}
          size={[0.185, 0.13, 0.155]}
          boxColor="#E6D5BA"
          ribbonColor={palette.burgundy}
          aoTexture={aoTexture}
          propAnchorId="gift"
          anchorRef={(obj) => {
            anchorRegistryRef.current.objects.gift = obj;
          }}
          ribbonMatRef={(mat) => {
            giftRibbonMatRef.current = mat;
          }}
        />
        {/* Secondary small tucked parcel beside primary gift */}
        <WrappedGift
          position={[-0.62, gift2GroundY, 0.69]}
          rotationY={-0.36}
          size={[0.105, 0.082, 0.1]}
          boxColor={palette.pine}
          ribbonColor="#C8A25E"
          aoTexture={aoTexture}
        />

        {/* Wrought-iron Streetlamp positioned cleanly RIGHT of cabin (~72% dome width, Demo Prop Anchor: 'lantern') */}
        <group
          position={[0.73, lampGroundY, 0.44]}
          userData={{ propAnchorId: 'lantern' }}
        >
          {/* Cast foot contact shadow */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
            <planeGeometry args={[0.2, 0.2]} />
            <meshBasicMaterial map={aoTexture} transparent opacity={0.36} depthWrite={false} />
          </mesh>
          {/* Oval warm pool of lantern light on snow below (grows ~8% on hover/cue) */}
          <mesh
            ref={lanternPoolMeshRef}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[-0.08, 0.022, 0.04]}
          >
            <planeGeometry args={[0.66, 0.48]} />
            <meshBasicMaterial
              map={warmPoolTexture}
              transparent
              opacity={0.62}
              depthWrite={false}
            />
          </mesh>
          {/* Tapered cast-iron foot & slender post */}
          <mesh position={[0, 0.045, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.028, 0.048, 0.09, 10]} />
            <meshStandardMaterial color="#272628" roughness={0.48} metalness={0.56} />
          </mesh>
          <mesh position={[0, 0.355, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.014, 0.022, 0.6, 8]} />
            <meshStandardMaterial color="#272628" roughness={0.44} metalness={0.58} />
          </mesh>
          {/* Lantern head + anchor inside glowing glass panels */}
          <group
            ref={(obj) => {
              anchorRegistryRef.current.objects.lantern = obj;
            }}
            position={[0, 0.68, 0]}
            userData={{ propAnchorId: 'lantern' }}
          >
            <mesh>
              <cylinderGeometry args={[0.056, 0.04, 0.118, 6]} />
              <meshStandardMaterial
                ref={lanternGlassMatRef}
                color="#FFE5AE"
                emissive="#F6B04C"
                emissiveIntensity={1.85}
                roughness={0.22}
              />
            </mesh>
            {/* Rounded lantern roof & soft snow cap */}
            <mesh position={[0, 0.075, 0]}>
              <sphereGeometry args={[0.068, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              <meshStandardMaterial color="#272628" roughness={0.48} metalness={0.46} />
            </mesh>
            <mesh position={[0, 0.112, 0]}>
              <sphereGeometry args={[0.052, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
              <meshStandardMaterial color={palette.snow} roughness={0.82} />
            </mesh>
            <pointLight
              ref={lanternLightRef}
              position={[0, 0, 0]}
              color="#FFC77D"
              intensity={0.95}
              distance={2.1}
              decay={2}
            />
          </group>
        </group>
      </group>

      {/* Non-occluding atmospheric details: delicate chimney smoke wisp & rear loose roof flakes */}
      {[0, 1, 2].map((idx) => (
        <mesh
          key={`smoke-${idx}`}
          ref={(el) => {
            smokeRefs.current[idx] = el;
          }}
          position={[0.34, 1.01, -0.16]}
          visible={false}
        >
          <sphereGeometry args={[1, 10, 10]} />
          <meshStandardMaterial
            color="#D6D2C8"
            transparent
            opacity={0}
            depthWrite={false}
            roughness={1}
          />
        </mesh>
      ))}

      {[0, 1].map((idx) => (
        <mesh
          key={`rear-flake-${idx}`}
          ref={(el) => {
            rearLooseFlakeRefs.current[idx] = el;
          }}
          visible={false}
        >
          <sphereGeometry args={[0.022, 6, 6]} />
          <meshStandardMaterial color="#FFFDF8" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
