import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import {
  createChaletTimberTexture,
  createRadialSoftDiscTexture,
  createStoneMasonryTexture,
  createStuccoPlasterTexture,
} from './proceduralTextures';

interface MiniatureSceneProps {
  theme: ThemeConfig;
  quality: VisualQuality;
  /** 0 in globe view, 1 in gallery view (gently scales miniature diorama toward center). */
  collapseProgress: React.MutableRefObject<number>;
  /** Increments when a new memory arrives, briefly brightening the warm string lights. */
  arrivalPulse: number;
  /** Increments on Shake, giving cabin hearth light a subtle amber reaction during swirl. */
  shakePulse: number;
  reducedMotion: boolean;
}

interface TreeSpec {
  position: [number, number, number];
  scale: number;
  rotationY: number;
  isRear?: boolean;
  hasOrnaments?: boolean;
}

/**
 * Asymmetric alpine evergreen arrangement:
 * - Lower-contrast rear grove frames the cabin windows & three-quarter silhouette
 * - Foreground hero pines anchor the left/right edges while leaving front windows & firewood clear
 */
const TREES: TreeSpec[] = [
  { position: [-0.92, 0.0, -0.18], scale: 1.04, rotationY: 0.42, hasOrnaments: true },
  { position: [0.88, 0.0, -0.22], scale: 0.94, rotationY: 2.25, hasOrnaments: true },
  { position: [-0.95, -0.04, 0.44], scale: 0.62, rotationY: 1.15 },
  // Lower-contrast atmospheric rear firs arranged asymmetrically
  { position: [-0.56, 0.02, -0.86], scale: 0.96, rotationY: 1.8, isRear: true },
  { position: [0.16, 0.02, -1.0], scale: 0.82, rotationY: 2.7, isRear: true },
  { position: [0.66, 0.02, -0.82], scale: 0.72, rotationY: 0.9, isRear: true },
  { position: [-0.18, 0.02, -0.96], scale: 0.68, rotationY: 0.3, isRear: true },
];

const STEPPING_STONES: Array<[number, number, number, number]> = [
  [0.0, 0.048, 0.57, 0.092],
  [0.085, 0.038, 0.76, 0.084],
  [0.015, 0.024, 0.95, 0.086],
  [-0.075, 0.008, 1.13, 0.078],
  [-0.01, -0.012, 1.29, 0.068],
];

const FAIRY_BULB_COLORS = ['#FFD479', '#F2B66A', '#FFE5A3', '#E88B5A', '#FFD479'];

const FRONT_EAVE_LIGHTS: Array<[number, number, number]> = [
  [-0.49, 0.47, 0.38],
  [-0.36, 0.57, 0.38],
  [-0.24, 0.67, 0.38],
  [-0.12, 0.76, 0.38],
  [0.0, 0.85, 0.38],
  [0.12, 0.76, 0.38],
  [0.24, 0.67, 0.38],
  [0.36, 0.57, 0.38],
  [0.49, 0.47, 0.38],
];

const BACK_EAVE_LIGHTS: Array<[number, number, number]> = FRONT_EAVE_LIGHTS.map(
  ([x, y]) => [x, y, -0.38]
);

function SnowEvergreen({
  spec,
  pineColor,
  pineLight,
  pineRear,
  snowColor,
  woodColor,
  burgundy,
  brass,
  aoTexture,
  castShadow,
}: {
  spec: TreeSpec;
  pineColor: string;
  pineLight: string;
  pineRear: string;
  snowColor: string;
  woodColor: string;
  burgundy: string;
  brass: string;
  aoTexture: THREE.Texture;
  castShadow: boolean;
}) {
  const foliageA = spec.isRear ? pineRear : pineColor;
  const foliageB = spec.isRear ? '#253E3B' : pineLight;
  const treeSnow = spec.isRear ? '#CDD8E2' : snowColor;

  return (
    <group
      position={spec.position}
      scale={spec.scale}
      rotation={[0, spec.rotationY, 0]}
    >
      {/* Soft ambient occlusion grounding where tree meets snow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]}>
        <planeGeometry args={[0.58, 0.58]} />
        <meshBasicMaterial
          map={aoTexture}
          transparent
          opacity={spec.isRear ? 0.34 : 0.44}
          depthWrite={false}
        />
      </mesh>

      {/* Bark trunk */}
      <mesh position={[0, 0.1, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.04, 0.062, 0.22, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.92} />
      </mesh>

      {/* 4 snow-dusted evergreen tiers */}
      <mesh position={[0, 0.27, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.31, 0.34, 14]} />
        <meshStandardMaterial color={foliageA} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <coneGeometry args={[0.255, 0.19, 14]} />
        <meshStandardMaterial color={treeSnow} roughness={0.8} />
      </mesh>

      <mesh position={[0, 0.48, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.25, 0.3, 14]} />
        <meshStandardMaterial color={foliageB} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.545, 0]}>
        <coneGeometry args={[0.195, 0.17, 14]} />
        <meshStandardMaterial color={treeSnow} roughness={0.78} />
      </mesh>

      <mesh position={[0, 0.67, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.185, 0.25, 14]} />
        <meshStandardMaterial color={foliageA} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.73, 0]}>
        <coneGeometry args={[0.135, 0.14, 14]} />
        <meshStandardMaterial color={treeSnow} roughness={0.76} />
      </mesh>

      <mesh position={[0, 0.83, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.115, 0.19, 12]} />
        <meshStandardMaterial color={foliageB} roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <coneGeometry args={[0.075, 0.1, 12]} />
        <meshStandardMaterial color={treeSnow} roughness={0.74} />
      </mesh>

      {/* Subtle burgundy & brass heirloom ornaments on hero foreground pines */}
      {spec.hasOrnaments && (
        <group>
          <mesh position={[0.19, 0.24, 0.1]}>
            <sphereGeometry args={[0.03, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.3} metalness={0.25} />
          </mesh>
          <mesh position={[-0.15, 0.43, 0.13]}>
            <sphereGeometry args={[0.026, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.28} metalness={0.74} />
          </mesh>
          <mesh position={[0.1, 0.6, 0.1]}>
            <sphereGeometry args={[0.024, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.32} metalness={0.25} />
          </mesh>
          <mesh position={[-0.17, 0.26, -0.1]}>
            <sphereGeometry args={[0.026, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.28} metalness={0.74} />
          </mesh>
        </group>
      )}
    </group>
  );
}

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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
        <planeGeometry args={[0.28, 0.28]} />
        <meshBasicMaterial map={aoTexture} transparent opacity={0.4} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.085, 0]} castShadow>
        <sphereGeometry args={[0.09, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.195, 0]} castShadow>
        <sphereGeometry args={[0.068, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.76} />
      </mesh>
      <mesh position={[0, 0.285, 0]} castShadow>
        <sphereGeometry args={[0.05, 14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.74} />
      </mesh>
      <mesh position={[0, 0.242, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.048, 0.015, 8, 16]} />
        <meshStandardMaterial color={burgundy} roughness={0.75} />
      </mesh>
      <mesh position={[0.036, 0.2, 0.044]} rotation={[0.15, 0.2, -0.25]}>
        <boxGeometry args={[0.022, 0.075, 0.012]} />
        <meshStandardMaterial color={burgundy} roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.284, 0.062]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.011, 0.045, 8]} />
        <meshStandardMaterial color="#D96B27" roughness={0.65} />
      </mesh>
      <mesh position={[-0.017, 0.3, 0.044]}>
        <sphereGeometry args={[0.007, 6, 6]} />
        <meshStandardMaterial color="#231E1B" roughness={0.5} />
      </mesh>
      <mesh position={[0.017, 0.3, 0.044]}>
        <sphereGeometry args={[0.007, 6, 6]} />
        <meshStandardMaterial color="#231E1B" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.328, 0]}>
        <cylinderGeometry args={[0.056, 0.056, 0.01, 14]} />
        <meshStandardMaterial color="#282321" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.362, 0]}>
        <cylinderGeometry args={[0.036, 0.038, 0.065, 14]} />
        <meshStandardMaterial color="#282321" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.338, 0]}>
        <cylinderGeometry args={[0.039, 0.039, 0.012, 14]} />
        <meshStandardMaterial color={burgundy} roughness={0.6} />
      </mesh>
    </group>
  );
}

function GlowingMullionWindow({
  position,
  rotationY = 0,
  width = 0.16,
  height = 0.17,
  woodDark,
  snowColor,
  paneRef,
}: {
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  woodDark: string;
  snowColor: string;
  paneRef?: (mat: THREE.MeshStandardMaterial | null) => void;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh>
        <boxGeometry args={[width + 0.036, height + 0.036, 0.024]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[0, 0, 0.013]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          ref={paneRef}
          color="#FFD68A"
          emissive="#F4A13B"
          emissiveIntensity={2.05}
          roughness={0.18}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0, 0.016]}>
        <boxGeometry args={[0.013, height, 0.01]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>
      <mesh position={[0, 0, 0.016]}>
        <boxGeometry args={[width, 0.013, 0.01]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>
      <mesh position={[0, -height / 2 - 0.022, 0.016]}>
        <boxGeometry args={[width + 0.054, 0.022, 0.044]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      <mesh position={[0, -height / 2 - 0.008, 0.022]}>
        <boxGeometry args={[width + 0.044, 0.014, 0.032]} />
        <meshStandardMaterial color={snowColor} roughness={0.78} />
      </mesh>
    </group>
  );
}

function WrappedGift({
  position,
  rotationY,
  size,
  boxColor,
  ribbonColor,
  aoTexture,
}: {
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
  aoTexture: THREE.Texture;
}) {
  const [w, h, d] = size;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -h / 2 + 0.003, 0]}>
        <planeGeometry args={[w * 1.9, d * 1.9]} />
        <meshBasicMaterial map={aoTexture} transparent opacity={0.38} depthWrite={false} />
      </mesh>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={boxColor} roughness={0.58} />
      </mesh>
      <mesh>
        <boxGeometry args={[w + 0.008, h + 0.008, d * 0.22]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.32} metalness={0.38} />
      </mesh>
      <mesh>
        <boxGeometry args={[w * 0.22, h + 0.008, d + 0.008]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.32} metalness={0.38} />
      </mesh>
      <mesh position={[0, h / 2 + 0.014, 0]}>
        <torusGeometry args={[0.02, 0.007, 6, 12]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.32} metalness={0.38} />
      </mesh>
    </group>
  );
}

export function MiniatureScene({
  theme,
  quality,
  collapseProgress,
  arrivalPulse,
  shakePulse,
  reducedMotion,
}: MiniatureSceneProps) {
  const rootRef = useRef<THREE.Group>(null);
  const smokeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bulbMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const windowPaneRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const hearthLightRef = useRef<THREE.PointLight>(null);

  const lastArrivalPulseRef = useRef(arrivalPulse);
  const lastShakePulseRef = useRef(shakePulse);
  const arrivalBoostRef = useRef(0);
  const shakeWarmthStartRef = useRef<number | null>(null);

  const castShadow = quality !== 'low';

  // Tactile handcrafted procedural textures
  const timberTexture = useMemo(() => createChaletTimberTexture(), []);
  const stuccoTexture = useMemo(() => createStuccoPlasterTexture(), []);
  const stoneTexture = useMemo(() => createStoneMasonryTexture(), []);
  const aoTexture = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(18, 28, 42, 0.62)',
        'rgba(18, 28, 42, 0.22)',
        'rgba(18, 28, 42, 0)'
      ),
    []
  );
  const warmPoolTexture = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(248, 190, 108, 0.56)',
        'rgba(242, 174, 88, 0.22)',
        'rgba(242, 174, 88, 0)'
      ),
    []
  );

  useEffect(() => {
    return () => {
      timberTexture.dispose();
      stuccoTexture.dispose();
      stoneTexture.dispose();
      aoTexture.dispose();
      warmPoolTexture.dispose();
    };
  }, [timberTexture, stuccoTexture, stoneTexture, aoTexture, warmPoolTexture]);

  // Sculpted snow ground mound with gentle wind-drifted contours
  const snowTerrainGeometry = useMemo(() => {
    const geom = new THREE.CylinderGeometry(1.48, 1.38, 0.28, 48, 8);
    const pos = geom.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (y > 0) {
          const radial = Math.sqrt(x * x + z * z);
          const dome = Math.max(0, 1 - (radial / 1.52) ** 2) * 0.145;
          // Gentle snow drift higher in rear grove, carved slightly softer along front path
          const rearDrift = Math.max(0, -z) * 0.045;
          const ripple =
            Math.sin(x * 2.7 + 0.4) * Math.cos(z * 2.4) * 0.022 +
            Math.sin((x + z) * 4.1) * 0.009;
          pos.setY(i, y + dome + rearDrift + ripple);
        }
      }
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  // Unified solid 360° pentagon chalet body with crisp bevels
  const chaletBodyGeometry = useMemo(() => {
    const halfW = 0.41;
    const eaveH = 0.44;
    const ridgeH = 0.8;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(halfW, 0);
    shape.lineTo(halfW, eaveH);
    shape.lineTo(0, ridgeH);
    shape.lineTo(-halfW, eaveH);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.66,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    extrude.translate(0, 0, -0.33);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  // Thick beveled overhanging timber gable roof
  const timberRoofGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.54, 0.35);
    shape.lineTo(0, 0.855);
    shape.lineTo(0.54, 0.35);
    shape.lineTo(0.49, 0.3);
    shape.lineTo(0, 0.775);
    shape.lineTo(-0.49, 0.3);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.82,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 3,
    });
    extrude.translate(0, 0, -0.41);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  // Soft contoured snow mantle draped atop the chalet roof
  const snowBlanketGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.56, 0.375);
    shape.lineTo(0, 0.905);
    shape.lineTo(0.56, 0.375);
    shape.lineTo(0.525, 0.345);
    shape.lineTo(0, 0.845);
    shape.lineTo(-0.525, 0.345);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.84,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.026,
      bevelSegments: 4,
    });
    extrude.translate(0, 0, -0.42);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  useEffect(() => {
    return () => {
      snowTerrainGeometry.dispose();
      chaletBodyGeometry.dispose();
      timberRoofGeometry.dispose();
      snowBlanketGeometry.dispose();
    };
  }, [
    snowTerrainGeometry,
    chaletBodyGeometry,
    timberRoofGeometry,
    snowBlanketGeometry,
  ]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    if (arrivalPulse !== lastArrivalPulseRef.current) {
      lastArrivalPulseRef.current = arrivalPulse;
      arrivalBoostRef.current = 1.0;
    }
    if (arrivalBoostRef.current > 0.001) {
      arrivalBoostRef.current = Math.max(0, arrivalBoostRef.current - delta * 0.6);
    }

    // Trigger subtle cabin amber brighten during 100–720ms of Shake swirl
    if (shakePulse !== lastShakePulseRef.current) {
      lastShakePulseRef.current = shakePulse;
      if (!reducedMotion) {
        shakeWarmthStartRef.current = t;
      }
    }

    let shakeWarmth = 0;
    if (shakeWarmthStartRef.current !== null && !reducedMotion) {
      const elapsed = t - shakeWarmthStartRef.current;
      if (elapsed >= 0.08 && elapsed <= 0.82) {
        const norm = (elapsed - 0.08) / 0.74;
        shakeWarmth = Math.sin(norm * Math.PI);
      } else if (elapsed > 0.82) {
        shakeWarmthStartRef.current = null;
      }
    }

    // Smooth collapse toward center during GLOBE -> GALLERY transformation
    if (rootRef.current) {
      const p = collapseProgress.current;
      const s = THREE.MathUtils.lerp(1, 0.34, p);
      rootRef.current.scale.setScalar(s);
      rootRef.current.position.y = THREE.MathUtils.lerp(-0.34, -0.58, p);
    }

    // Gentle hearth breathing at idle + warm brighten on shake / arrival
    const idlePulse = reducedMotion ? 0 : Math.sin(t * 0.85) * 0.08;
    const windowGlow =
      2.05 + idlePulse + shakeWarmth * 0.55 + arrivalBoostRef.current * 0.7;

    windowPaneRefs.current.forEach((mat) => {
      if (mat) {
        mat.emissiveIntensity = windowGlow;
      }
    });

    const bulbBoost = arrivalBoostRef.current * 1.4 + shakeWarmth * 0.45;
    bulbMatRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      const twinkle = reducedMotion ? 0 : Math.sin(t * 2.0 + idx * 1.1) * 0.2;
      mat.emissiveIntensity = 1.65 + twinkle + bulbBoost;
    });

    if (hearthLightRef.current) {
      hearthLightRef.current.intensity =
        theme.lighting.hearthIntensity +
        idlePulse * 1.4 +
        shakeWarmth * 0.95 +
        arrivalBoostRef.current * 1.2;
    }

    // Occasional thin puff of chimney smoke (~6.8s interval, rises, disperses & fades before glass)
    const smokePeriod = 6.8;
    const smokeLife = 3.2;
    smokeRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (reducedMotion) {
        mat.opacity = 0;
        mesh.visible = false;
        return;
      }
      const localT = ((t + idx * 0.38) % smokePeriod) / smokeLife;
      if (localT >= 0 && localT <= 1) {
        mesh.visible = true;
        const ease = 1 - (1 - localT) ** 2;
        mesh.position.set(
          0.44 + Math.sin(localT * 3.8 + idx) * 0.028 + ease * 0.08,
          0.95 + ease * 0.46,
          -0.2 + Math.cos(localT * 3.1 + idx) * 0.02
        );
        const radius = 0.022 + ease * 0.052;
        mesh.scale.setScalar(radius);
        // Smooth rise-and-fade well before reaching the dome ceiling
        mat.opacity = Math.sin(localT * Math.PI) * (1 - localT * 0.35) * 0.22;
      } else {
        mesh.visible = false;
        mat.opacity = 0;
      }
    });
  });

  const { palette } = theme;
  const allLights = [...FRONT_EAVE_LIGHTS, ...BACK_EAVE_LIGHTS];

  return (
    <group ref={rootRef} position={[0, -0.34, 0]}>
      {/* Sculpted winter snow ground mound */}
      <mesh
        geometry={snowTerrainGeometry}
        position={[0, -0.16, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={palette.snow}
          roughness={0.88}
          metalness={0.02}
        />
      </mesh>

      {/* Soft ambient occlusion beneath the chalet footprint */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.056, -0.12]}>
        <planeGeometry args={[1.38, 1.18]} />
        <meshBasicMaterial map={aoTexture} transparent opacity={0.46} depthWrite={false} />
      </mesh>

      {/* Warm amber light pool on snow in front of porch steps */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.062, 0.44]}>
        <planeGeometry args={[0.72, 0.62]} />
        <meshBasicMaterial
          map={warmPoolTexture}
          transparent
          opacity={0.78}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Handcrafted 360° Alpine Winter Chalet */}
      <group position={[0, 0.05, -0.15]}>
        {/* River-stone masonry plinth wrapping all 4 walls */}
        <mesh position={[0, 0.065, 0]} castShadow={castShadow} receiveShadow>
          <boxGeometry args={[0.88, 0.14, 0.72]} />
          <meshStandardMaterial
            map={stoneTexture}
            color="#B5ACA1"
            roughness={0.94}
          />
        </mesh>

        {/* Solid plaster stucco walls + front & back gable triangles */}
        <mesh
          geometry={chaletBodyGeometry}
          position={[0, 0.07, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial
            map={stuccoTexture}
            color="#EFE3CF"
            roughness={0.86}
          />
        </mesh>

        {/* Half-timber corner posts with subtle painted wood grain */}
        {(
          [
            [-0.415, 0.29, 0.335],
            [0.415, 0.29, 0.335],
            [-0.415, 0.29, -0.335],
            [0.415, 0.29, -0.335],
          ] as Array<[number, number, number]>
        ).map((pos, i) => (
          <mesh key={`corner-${i}`} position={pos}>
            <boxGeometry args={[0.048, 0.45, 0.048]} />
            <meshStandardMaterial
              map={timberTexture}
              color="#7A5640"
              roughness={0.84}
            />
          </mesh>
        ))}

        {/* Horizontal timber belt beams (all 4 sides) */}
        <mesh position={[0, 0.49, 0.336]}>
          <boxGeometry args={[0.85, 0.036, 0.03]} />
          <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.49, -0.336]}>
          <boxGeometry args={[0.85, 0.036, 0.03]} />
          <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
        </mesh>
        <mesh position={[-0.416, 0.49, 0]}>
          <boxGeometry args={[0.03, 0.036, 0.69]} />
          <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
        </mesh>
        <mesh position={[0.416, 0.49, 0]}>
          <boxGeometry args={[0.03, 0.036, 0.69]} />
          <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
        </mesh>

        {/* Gable timber struts framing cleanly beside (NOT across!) the circular attic window */}
        {[0.336, -0.336].map((zPos, side) => (
          <group key={`gable-braces-${side}`}>
            <mesh position={[-0.14, 0.59, zPos]} rotation={[0, 0, -0.34]}>
              <boxGeometry args={[0.024, 0.18, 0.022]} />
              <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
            </mesh>
            <mesh position={[0.14, 0.59, zPos]} rotation={[0, 0, 0.34]}>
              <boxGeometry args={[0.024, 0.18, 0.022]} />
              <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.84} />
            </mesh>
          </group>
        ))}

        {/* Overhanging dark-walnut timber gable roof + plump snow blanket */}
        <mesh
          geometry={timberRoofGeometry}
          position={[0, 0.07, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial
            map={timberTexture}
            color="#8A6148"
            roughness={0.8}
          />
        </mesh>
        <mesh
          geometry={snowBlanketGeometry}
          position={[0, 0.085, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color={palette.snow} roughness={0.76} />
        </mesh>

        {/* Subtle icicles along left & right roof eaves */}
        {[-0.28, -0.08, 0.12, 0.3].map((zPos, i) => (
          <group key={`icicles-${i}`}>
            <mesh position={[-0.51, 0.355, zPos]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.012, 0.052 + (i % 2) * 0.022, 6]} />
              <meshPhysicalMaterial
                color="#E5F2FF"
                roughness={0.14}
                transparent
                opacity={0.76}
              />
            </mesh>
            <mesh position={[0.51, 0.355, zPos]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.012, 0.056 + ((i + 1) % 2) * 0.02, 6]} />
              <meshPhysicalMaterial
                color="#E5F2FF"
                roughness={0.14}
                transparent
                opacity={0.76}
              />
            </mesh>
          </group>
        ))}

        {/* Tapered river-stone chimney on right wall */}
        <group position={[0.44, 0, -0.06]}>
          <mesh position={[0, 0.26, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.17, 0.52, 0.22]} />
            <meshStandardMaterial map={stoneTexture} color="#A69C91" roughness={0.94} />
          </mesh>
          <mesh position={[0, 0.68, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.13, 0.42, 0.16]} />
            <meshStandardMaterial map={stoneTexture} color="#9A9086" roughness={0.94} />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.165, 0.042, 0.195]} />
            <meshStandardMaterial color={palette.snow} roughness={0.78} />
          </mesh>
        </group>

        {/* Covered wooden front porch + snow steps + overhanging roof + brass porch lantern */}
        <group position={[0, 0, 0.34]}>
          <mesh position={[0, 0.055, 0.12]} receiveShadow>
            <boxGeometry args={[0.42, 0.09, 0.24]} />
            <meshStandardMaterial map={timberTexture} color="#8D644B" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.022, 0.26]} receiveShadow>
            <boxGeometry args={[0.28, 0.045, 0.09]} />
            <meshStandardMaterial map={stoneTexture} color="#B8AFA4" roughness={0.93} />
          </mesh>
          <mesh position={[-0.17, 0.22, 0.21]} castShadow={castShadow}>
            <cylinderGeometry args={[0.018, 0.022, 0.27, 8]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
          </mesh>
          <mesh position={[0.17, 0.22, 0.21]} castShadow={castShadow}>
            <cylinderGeometry args={[0.018, 0.022, 0.27, 8]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.37, 0.13]} rotation={[0.28, 0, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.44, 0.032, 0.26]} />
            <meshStandardMaterial map={timberTexture} color="#7A5640" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.394, 0.13]} rotation={[0.28, 0, 0]}>
            <boxGeometry args={[0.46, 0.028, 0.27]} />
            <meshStandardMaterial color={palette.snow} roughness={0.76} />
          </mesh>
          <mesh position={[0.12, 0.31, 0.16]}>
            <sphereGeometry args={[0.024, 8, 8]} />
            <meshStandardMaterial
              color="#FFE5A3"
              emissive="#F5B24C"
              emissiveIntensity={2.2}
              toneMapped={false}
            />
          </mesh>

          {/* Deep burgundy front door + brass knob + evergreen holiday wreath */}
          <group position={[0, 0.215, 0.004]}>
            <mesh>
              <boxGeometry args={[0.175, 0.285, 0.026]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
            </mesh>
            <mesh position={[0, 0, 0.007]}>
              <boxGeometry args={[0.145, 0.255, 0.022]} />
              <meshStandardMaterial color="#6D1D2B" roughness={0.58} />
            </mesh>
            <mesh position={[0.045, -0.01, 0.022]}>
              <sphereGeometry args={[0.012, 8, 8]} />
              <meshStandardMaterial
                color={palette.brass}
                metalness={0.82}
                roughness={0.24}
              />
            </mesh>
            <mesh position={[0, 0.045, 0.022]}>
              <torusGeometry args={[0.038, 0.013, 8, 16]} />
              <meshStandardMaterial color={palette.pine} roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.01, 0.03]}>
              <sphereGeometry args={[0.013, 8, 8]} />
              <meshStandardMaterial color="#9E2235" roughness={0.42} />
            </mesh>
          </group>
        </group>

        {/* Warm glowing mullioned windows on ALL 4 sides */}
        <GlowingMullionWindow
          position={[-0.255, 0.305, 0.338]}
          width={0.145}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[0] = el;
          }}
        />
        <GlowingMullionWindow
          position={[0.255, 0.305, 0.338]}
          width={0.145}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[1] = el;
          }}
        />
        <GlowingMullionWindow
          position={[-0.418, 0.305, 0.04]}
          rotationY={-Math.PI / 2}
          width={0.22}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[2] = el;
          }}
        />
        <GlowingMullionWindow
          position={[0.418, 0.305, 0.14]}
          rotationY={Math.PI / 2}
          width={0.15}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[3] = el;
          }}
        />
        <GlowingMullionWindow
          position={[-0.19, 0.305, -0.338]}
          rotationY={Math.PI}
          width={0.16}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[4] = el;
          }}
        />
        <GlowingMullionWindow
          position={[0.19, 0.305, -0.338]}
          rotationY={Math.PI}
          width={0.16}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
          paneRef={(el) => {
            windowPaneRefs.current[5] = el;
          }}
        />

        {/* Circular warm attic loft windows (cleanly unobstructed front & back!) */}
        {[0.348, -0.348].map((zPos, i) => (
          <group
            key={`attic-${i}`}
            position={[0, 0.64, zPos]}
            rotation={[0, zPos < 0 ? Math.PI : 0, 0]}
          >
            <mesh>
              <torusGeometry args={[0.068, 0.013, 8, 22]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0, 0.004]}>
              <circleGeometry args={[0.062, 20]} />
              <meshStandardMaterial
                ref={(el) => {
                  windowPaneRefs.current[6 + i] = el;
                }}
                color="#FFD88C"
                emissive="#F4A13B"
                emissiveIntensity={2.05}
                toneMapped={false}
              />
            </mesh>
            {/* Delicate cross-mullions inside round attic glass */}
            <mesh position={[0, 0, 0.008]}>
              <boxGeometry args={[0.01, 0.12, 0.008]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
            </mesh>
            <mesh position={[0, 0, 0.008]}>
              <boxGeometry args={[0.12, 0.01, 0.008]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
            </mesh>
          </group>
        ))}

        {/* Warm roofline fairy bulbs (front & back eaves) */}
        {allLights.map((pos, idx) => {
          const c = FAIRY_BULB_COLORS[idx % FAIRY_BULB_COLORS.length]!;
          return (
            <mesh key={`bulb-${idx}`} position={pos}>
              <sphereGeometry args={[0.016, 8, 8]} />
              <meshStandardMaterial
                ref={(el) => {
                  bulbMatRefs.current[idx] = el;
                }}
                color={c}
                emissive={c}
                emissiveIntensity={1.65}
                toneMapped={false}
              />
            </mesh>
          );
        })}

        {/* Handcrafted stacked firewood rack with snow-dusted lean-to roof on the three-quarter left side */}
        <group position={[-0.47, 0.02, -0.15]}>
          {/* Timber side posts & sloped snow lean-to shelf */}
          <mesh position={[0, 0.11, -0.12]}>
            <boxGeometry args={[0.018, 0.22, 0.018]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.11, 0.12]}>
            <boxGeometry args={[0.018, 0.22, 0.018]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.88} />
          </mesh>
          <mesh position={[0.01, 0.22, 0]} rotation={[0, 0, 0.24]}>
            <boxGeometry args={[0.13, 0.016, 0.27]} />
            <meshStandardMaterial color={palette.wood} roughness={0.86} />
          </mesh>
          <mesh position={[0.008, 0.234, 0]} rotation={[0, 0, 0.24]}>
            <boxGeometry args={[0.135, 0.015, 0.275]} />
            <meshStandardMaterial color={palette.snow} roughness={0.78} />
          </mesh>
          {/* Neatly stacked split firewood logs */}
          {[0.032, 0.068, 0.104, 0.14].map((yOff, row) =>
            [-0.075, -0.025, 0.025, 0.075].map((zOff, col) => (
              <group key={`log-${row}-${col}`} position={[0, yOff, zOff + (row % 2) * 0.012]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.017, 0.017, 0.1, 7]} />
                  <meshStandardMaterial color="#583825" roughness={0.94} />
                </mesh>
                {/* Pale cut log end catching window light */}
                <mesh position={[-0.051, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
                  <circleGeometry args={[0.014, 7]} />
                  <meshStandardMaterial color="#C8A27A" roughness={0.9} />
                </mesh>
              </group>
            ))
          )}
        </group>

        {/* Warm amber hearth glow spilling onto snowy porch & yard */}
        <pointLight
          ref={hearthLightRef}
          position={[0, 0.36, 0.68]}
          color={theme.lighting.hearthColor}
          intensity={theme.lighting.hearthIntensity}
          distance={3.2}
          decay={2}
        />
      </group>

      {/* Delicate occasional rising chimney smoke puffs (~6.8s cycle) */}
      {[0, 1, 2].map((idx) => (
        <mesh
          key={`smoke-${idx}`}
          ref={(el) => {
            smokeRefs.current[idx] = el;
          }}
          position={[0.44, 0.96, -0.2]}
          visible={false}
        >
          <sphereGeometry args={[1, 10, 10]} />
          <meshStandardMaterial
            color="#DCE6F0"
            transparent
            opacity={0}
            depthWrite={false}
            roughness={1}
          />
        </mesh>
      ))}

      {/* Winding cobblestone stepping path lying flat in the snow */}
      {STEPPING_STONES.map(([x, y, z, r], idx) => (
        <mesh key={`stone-${idx}`} position={[x, y, z]} rotation={[0, idx * 0.7, 0]} receiveShadow>
          <cylinderGeometry args={[r, r * 1.08, 0.026, 10]} />
          <meshStandardMaterial color="#8E867D" roughness={0.94} />
        </mesh>
      ))}

      {/* Charming miniature snowman beside the snowy yard */}
      <MiniatureSnowman
        position={[-0.56, 0.02, 0.56]}
        rotationY={0.45}
        snowColor={palette.snow}
        burgundy={palette.burgundy}
        aoTexture={aoTexture}
      />

      {/* Steady wrought-iron & warm-amber streetlamp with soft pool of light on snow */}
      <group position={[0.45, 0.02, 0.66]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
          <planeGeometry args={[0.18, 0.18]} />
          <meshBasicMaterial map={aoTexture} transparent opacity={0.42} depthWrite={false} />
        </mesh>
        {/* Warm pool of golden lamp light on snow below */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <planeGeometry args={[0.62, 0.62]} />
          <meshBasicMaterial
            map={warmPoolTexture}
            transparent
            opacity={0.72}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 0.04, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.032, 0.048, 0.08, 10]} />
          <meshStandardMaterial color="#232224" roughness={0.48} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.015, 0.022, 0.58, 8]} />
          <meshStandardMaterial color="#232224" roughness={0.44} metalness={0.58} />
        </mesh>
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.052, 0.038, 0.11, 6]} />
          <meshStandardMaterial
            color="#FFE2A8"
            emissive="#F4AE48"
            emissiveIntensity={2.15}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.73, 0]}>
          <coneGeometry args={[0.072, 0.065, 6]} />
          <meshStandardMaterial color="#232224" roughness={0.48} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.76, 0]}>
          <coneGeometry args={[0.055, 0.035, 6]} />
          <meshStandardMaterial color={palette.snow} roughness={0.8} />
        </mesh>
        <pointLight
          position={[0, 0.64, 0]}
          color="#F5BD68"
          intensity={1.15}
          distance={2.2}
          decay={2}
        />
      </group>

      {/* Asymmetric snow-dusted evergreen grove with soft depth */}
      {TREES.map((tree, idx) => (
        <SnowEvergreen
          key={`tree-${idx}`}
          spec={tree}
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          pineRear={palette.pineRear}
          snowColor={palette.snow}
          woodColor={palette.woodDark}
          burgundy={palette.burgundy}
          brass={palette.brass}
          aoTexture={aoTexture}
          castShadow={castShadow}
        />
      ))}

      {/* Tiny holiday gifts tucked by the porch & evergreen */}
      <WrappedGift
        position={[-0.32, 0.09, 0.44]}
        rotationY={0.35}
        size={[0.115, 0.095, 0.105]}
        boxColor={palette.burgundy}
        ribbonColor={palette.brass}
        aoTexture={aoTexture}
      />
      <WrappedGift
        position={[-0.19, 0.078, 0.49]}
        rotationY={-0.42}
        size={[0.09, 0.072, 0.09]}
        boxColor={palette.pine}
        ribbonColor={palette.ivory}
        aoTexture={aoTexture}
      />
      <WrappedGift
        position={[0.48, 0.075, 0.3]}
        rotationY={0.62}
        size={[0.108, 0.088, 0.098]}
        boxColor={palette.slateBlue}
        ribbonColor={palette.brass}
        aoTexture={aoTexture}
      />
    </group>
  );
}
