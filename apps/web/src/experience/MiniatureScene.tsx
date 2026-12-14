import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';

interface MiniatureSceneProps {
  theme: ThemeConfig;
  quality: VisualQuality;
  /** 0 in globe view, 1 in gallery view (gently scales miniature diorama toward center). */
  collapseProgress: React.MutableRefObject<number>;
  /** Increments when a new memory arrives, briefly brightening the warm string lights. */
  arrivalPulse: number;
  reducedMotion: boolean;
}

interface TreeSpec {
  position: [number, number, number];
  scale: number;
  rotationY: number;
  hasOrnaments?: boolean;
}

const TREES: TreeSpec[] = [
  { position: [-0.88, 0.01, -0.24], scale: 1.06, rotationY: 0.4, hasOrnaments: true },
  { position: [-0.58, 0.02, -0.82], scale: 0.86, rotationY: 1.8 },
  { position: [0.88, 0.0, -0.28], scale: 0.96, rotationY: 2.3, hasOrnaments: true },
  { position: [0.62, 0.02, -0.84], scale: 0.76, rotationY: 0.9 },
  { position: [-0.96, -0.04, 0.36], scale: 0.64, rotationY: 1.2 },
  { position: [0.1, 0.01, -0.98], scale: 0.72, rotationY: 2.7 },
];

const STEPPING_STONES: Array<[number, number, number, number]> = [
  [0.0, 0.048, 0.56, 0.095],
  [0.09, 0.038, 0.75, 0.088],
  [0.02, 0.024, 0.94, 0.09],
  [-0.08, 0.008, 1.12, 0.082],
  [-0.01, -0.012, 1.29, 0.072],
];

const FAIRY_BULB_COLORS = ['#FFD479', '#FFB347', '#FFE5A3', '#E86F51', '#FFD479'];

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
  snowColor,
  woodColor,
  burgundy,
  brass,
  castShadow,
}: {
  spec: TreeSpec;
  pineColor: string;
  pineLight: string;
  snowColor: string;
  woodColor: string;
  burgundy: string;
  brass: string;
  castShadow: boolean;
}) {
  return (
    <group
      position={spec.position}
      scale={spec.scale}
      rotation={[0, spec.rotationY, 0]}
    >
      {/* Bark trunk */}
      <mesh position={[0, 0.1, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.04, 0.062, 0.22, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.92} />
      </mesh>

      {/* 4 lush organic snow-dusted evergreen tiers */}
      <mesh position={[0, 0.27, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.31, 0.34, 14]} />
        <meshStandardMaterial color={pineColor} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <coneGeometry args={[0.255, 0.19, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.78} />
      </mesh>

      <mesh position={[0, 0.48, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.25, 0.3, 14]} />
        <meshStandardMaterial color={pineLight} roughness={0.84} />
      </mesh>
      <mesh position={[0, 0.545, 0]}>
        <coneGeometry args={[0.195, 0.17, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.76} />
      </mesh>

      <mesh position={[0, 0.67, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.185, 0.25, 14]} />
        <meshStandardMaterial color={pineColor} roughness={0.83} />
      </mesh>
      <mesh position={[0, 0.73, 0]}>
        <coneGeometry args={[0.135, 0.14, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.74} />
      </mesh>

      <mesh position={[0, 0.83, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.115, 0.19, 12]} />
        <meshStandardMaterial color={pineLight} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <coneGeometry args={[0.075, 0.1, 12]} />
        <meshStandardMaterial color={snowColor} roughness={0.72} />
      </mesh>

      {/* Heirloom burgundy & antique-brass ornaments on hero pines */}
      {spec.hasOrnaments && (
        <group>
          <mesh position={[0.19, 0.24, 0.1]}>
            <sphereGeometry args={[0.032, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.28} metalness={0.25} />
          </mesh>
          <mesh position={[-0.15, 0.43, 0.13]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.26} metalness={0.72} />
          </mesh>
          <mesh position={[0.1, 0.6, 0.1]}>
            <sphereGeometry args={[0.025, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.3} metalness={0.25} />
          </mesh>
          <mesh position={[-0.17, 0.26, -0.1]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.26} metalness={0.72} />
          </mesh>
          <mesh position={[0.02, 0.44, -0.17]}>
            <sphereGeometry args={[0.026, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.3} metalness={0.25} />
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
}: {
  position: [number, number, number];
  rotationY: number;
  snowColor: string;
  burgundy: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Three stacked creamy snowballs */}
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

      {/* Cozy burgundy knit scarf + tail */}
      <mesh position={[0, 0.242, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.048, 0.015, 8, 16]} />
        <meshStandardMaterial color={burgundy} roughness={0.75} />
      </mesh>
      <mesh position={[0.036, 0.2, 0.044]} rotation={[0.15, 0.2, -0.25]}>
        <boxGeometry args={[0.022, 0.075, 0.012]} />
        <meshStandardMaterial color={burgundy} roughness={0.75} />
      </mesh>

      {/* Carrot nose & coal eyes */}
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

      {/* Miniature wool top hat with burgundy band */}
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
}: {
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  woodDark: string;
  snowColor: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Outer timber frame */}
      <mesh>
        <boxGeometry args={[width + 0.036, height + 0.036, 0.024]} />
        <meshStandardMaterial color={woodDark} roughness={0.82} />
      </mesh>
      {/* Warm hearth-lit amber glass pane */}
      <mesh position={[0, 0, 0.013]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          color="#FFD27A"
          emissive="#F69B30"
          emissiveIntensity={1.7}
          roughness={0.2}
        />
      </mesh>
      {/* Mullion crossbars */}
      <mesh position={[0, 0, 0.016]}>
        <boxGeometry args={[0.014, height, 0.01]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>
      <mesh position={[0, 0, 0.016]}>
        <boxGeometry args={[width, 0.014, 0.01]} />
        <meshStandardMaterial color={woodDark} roughness={0.84} />
      </mesh>
      {/* Protruding timber sill + tiny snow ledge */}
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
}: {
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
}) {
  const [w, h, d] = size;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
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
  reducedMotion,
}: MiniatureSceneProps) {
  const rootRef = useRef<THREE.Group>(null);
  const smokeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bulbMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const hearthLightRef = useRef<THREE.PointLight>(null);
  const lastArrivalPulseRef = useRef(arrivalPulse);
  const glowBoostRef = useRef(0);

  const castShadow = quality !== 'low';

  // Sculpted creamy snow mound geometry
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
          const dome = Math.max(0, 1 - (radial / 1.52) ** 2) * 0.14;
          const ripple =
            Math.sin(x * 2.7 + 0.4) * Math.cos(z * 2.4) * 0.024 +
            Math.sin((x + z) * 4.1) * 0.01;
          pos.setY(i, y + dome + ripple);
        }
      }
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  // Unified solid 360° pentagon chalet body (walls + crisp front & back gable peaks, zero gaps or z-fighting!)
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

  // Solid thick overhanging timber gable roof matching the exact chalet roof slope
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

  // Plump sculpted snow mantle draped cleanly atop the overhanging roof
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
      glowBoostRef.current = 1.0;
    }
    if (glowBoostRef.current > 0.001) {
      glowBoostRef.current = Math.max(0, glowBoostRef.current - delta * 0.55);
    }

    // Smooth collapse toward center during GLOBE -> GALLERY transformation
    if (rootRef.current) {
      const p = collapseProgress.current;
      const s = THREE.MathUtils.lerp(1, 0.34, p);
      rootRef.current.scale.setScalar(s);
      rootRef.current.position.y = THREE.MathUtils.lerp(-0.34, -0.58, p);
    }

    // Twinkling warm holiday bulbs + festive hearth flare on memory arrival
    const boost = glowBoostRef.current * 2.5;
    bulbMatRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      const twinkle = reducedMotion ? 0 : Math.sin(t * 2.6 + idx * 1.1) * 0.32;
      mat.emissiveIntensity = 1.75 + twinkle + boost;
    });

    if (hearthLightRef.current) {
      const flicker = reducedMotion ? 0 : Math.sin(t * 3.1) * 0.16;
      hearthLightRef.current.intensity =
        theme.lighting.hearthIntensity + flicker + boost * 0.9;
    }

    // Soft rising chimney smoke puffs
    if (!reducedMotion) {
      smokeRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const cycle = (t * 0.22 + idx * 0.26) % 1;
        mesh.position.set(
          0.44 + Math.sin(t * 1.1 + idx) * 0.032 + cycle * 0.09,
          0.95 + cycle * 0.44,
          -0.2 + Math.cos(t * 0.9 + idx) * 0.024
        );
        const s = 0.032 + cycle * 0.055;
        mesh.scale.setScalar(s);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.opacity = Math.sin(cycle * Math.PI) * 0.3;
      });
    }
  });

  const { palette } = theme;
  const allLights = [...FRONT_EAVE_LIGHTS, ...BACK_EAVE_LIGHTS];

  return (
    <group ref={rootRef} position={[0, -0.34, 0]}>
      {/* Sculpted creamy snow ground mound */}
      <mesh
        geometry={snowTerrainGeometry}
        position={[0, -0.16, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={palette.snow}
          roughness={0.86}
          metalness={0.02}
        />
      </mesh>

      {/* Handcrafted 360° Alpine Winter Lodge */}
      <group position={[0, 0.05, -0.15]}>
        {/* River-stone masonry plinth wrapping all 4 walls */}
        <mesh position={[0, 0.065, 0]} castShadow={castShadow} receiveShadow>
          <boxGeometry args={[0.88, 0.14, 0.72]} />
          <meshStandardMaterial color="#7B7369" roughness={0.94} />
        </mesh>

        {/* Unified solid stucco walls + exact front & back gable triangles */}
        <mesh
          geometry={chaletBodyGeometry}
          position={[0, 0.07, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color="#F1E5D0" roughness={0.85} />
        </mesh>

        {/* Half-timber walnut beams on all 4 corners + horizontal mid-belt + gable timber bracing */}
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
            <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
          </mesh>
        ))}

        {/* Horizontal timber belt beams (front, back, left, right) */}
        <mesh position={[0, 0.49, 0.336]}>
          <boxGeometry args={[0.85, 0.036, 0.03]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.49, -0.336]}>
          <boxGeometry args={[0.85, 0.036, 0.03]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>
        <mesh position={[-0.416, 0.49, 0]}>
          <boxGeometry args={[0.03, 0.036, 0.69]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>
        <mesh position={[0.416, 0.49, 0]}>
          <boxGeometry args={[0.03, 0.036, 0.69]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>

        {/* Decorative chalet timber king-post in front & back gables */}
        <mesh position={[0, 0.67, 0.336]}>
          <boxGeometry args={[0.034, 0.32, 0.024]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.67, -0.336]}>
          <boxGeometry args={[0.034, 0.32, 0.024]} />
          <meshStandardMaterial color={palette.woodDark} roughness={0.86} />
        </mesh>

        {/* Overhanging dark-walnut gable roof + plump snow blanket */}
        <mesh
          geometry={timberRoofGeometry}
          position={[0, 0.07, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color={palette.wood} roughness={0.82} />
        </mesh>
        <mesh
          geometry={snowBlanketGeometry}
          position={[0, 0.085, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color={palette.snow} roughness={0.76} />
        </mesh>

        {/* Tiny delicate crystal icicles hanging along left & right roof eaves */}
        {[-0.28, -0.08, 0.12, 0.3].map((zPos, i) => (
          <group key={`icicles-${i}`}>
            <mesh position={[-0.51, 0.355, zPos]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.013, 0.055 + (i % 2) * 0.025, 6]} />
              <meshPhysicalMaterial
                color="#EEF6FF"
                roughness={0.12}
                transparent
                opacity={0.78}
              />
            </mesh>
            <mesh position={[0.51, 0.355, zPos]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.013, 0.06 + ((i + 1) % 2) * 0.02, 6]} />
              <meshPhysicalMaterial
                color="#EEF6FF"
                roughness={0.12}
                transparent
                opacity={0.78}
              />
            </mesh>
          </group>
        ))}

        {/* Tapered stacked-stone exterior chimney on right wall */}
        <group position={[0.44, 0, -0.06]}>
          <mesh position={[0, 0.26, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.17, 0.52, 0.22]} />
            <meshStandardMaterial color="#71685E" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.68, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.13, 0.42, 0.16]} />
            <meshStandardMaterial color="#675F56" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.165, 0.042, 0.195]} />
            <meshStandardMaterial color={palette.snow} roughness={0.78} />
          </mesh>
        </group>

        {/* Covered wooden front porch + snow steps + overhanging porch roof + warm brass porch lantern */}
        <group position={[0, 0, 0.34]}>
          {/* Porch deck & front stone steps */}
          <mesh position={[0, 0.055, 0.12]} receiveShadow>
            <boxGeometry args={[0.42, 0.09, 0.24]} />
            <meshStandardMaterial color={palette.wood} roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.022, 0.26]} receiveShadow>
            <boxGeometry args={[0.28, 0.045, 0.09]} />
            <meshStandardMaterial color="#8A8177" roughness={0.93} />
          </mesh>
          {/* Turned wooden porch posts */}
          <mesh position={[-0.17, 0.22, 0.21]} castShadow={castShadow}>
            <cylinderGeometry args={[0.018, 0.022, 0.27, 8]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
          </mesh>
          <mesh position={[0.17, 0.22, 0.21]} castShadow={castShadow}>
            <cylinderGeometry args={[0.018, 0.022, 0.27, 8]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.84} />
          </mesh>
          {/* Sloped porch awning + cozy snow cap */}
          <mesh position={[0, 0.37, 0.13]} rotation={[0.28, 0, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.44, 0.032, 0.26]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.394, 0.13]} rotation={[0.28, 0, 0]}>
            <boxGeometry args={[0.46, 0.028, 0.27]} />
            <meshStandardMaterial color={palette.snow} roughness={0.76} />
          </mesh>
          {/* Warm hanging porch lantern */}
          <mesh position={[0.12, 0.31, 0.16]}>
            <sphereGeometry args={[0.024, 8, 8]} />
            <meshStandardMaterial
              color="#FFE5A3"
              emissive="#FFB242"
              emissiveIntensity={2.1}
              toneMapped={false}
            />
          </mesh>

          {/* Deep burgundy front door + brass knob + lush evergreen holiday wreath */}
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
                metalness={0.8}
                roughness={0.22}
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
        {/* Front left & right */}
        <GlowingMullionWindow
          position={[-0.255, 0.305, 0.338]}
          width={0.145}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />
        <GlowingMullionWindow
          position={[0.255, 0.305, 0.338]}
          width={0.145}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />
        {/* Left side cozy double window */}
        <GlowingMullionWindow
          position={[-0.418, 0.305, 0.0]}
          rotationY={-Math.PI / 2}
          width={0.22}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />
        {/* Right side window next to chimney */}
        <GlowingMullionWindow
          position={[0.418, 0.305, 0.14]}
          rotationY={Math.PI / 2}
          width={0.15}
          height={0.155}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />
        {/* Back wall cozy twin windows (so rotating 180° looks equally enchanting!) */}
        <GlowingMullionWindow
          position={[-0.19, 0.305, -0.338]}
          rotationY={Math.PI}
          width={0.16}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />
        <GlowingMullionWindow
          position={[0.19, 0.305, -0.338]}
          rotationY={Math.PI}
          width={0.16}
          height={0.16}
          woodDark={palette.woodDark}
          snowColor={palette.snow}
        />

        {/* Circular warm attic loft windows (front & back, cleanly proud of gable trim) */}
        {[0.354, -0.354].map((zPos, i) => (
          <group
            key={`attic-${i}`}
            position={[0, 0.65, zPos]}
            rotation={[0, zPos < 0 ? Math.PI : 0, 0]}
          >
            <mesh>
              <torusGeometry args={[0.068, 0.013, 8, 20]} />
              <meshStandardMaterial color={palette.woodDark} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0, 0.004]}>
              <circleGeometry args={[0.062, 18]} />
              <meshStandardMaterial
                color="#FFD57E"
                emissive="#F69B30"
                emissiveIntensity={1.75}
              />
            </mesh>
          </group>
        ))}

        {/* Festive twinkling roofline fairy lights (front & back eaves) */}
        {allLights.map((pos, idx) => {
          const c = FAIRY_BULB_COLORS[idx % FAIRY_BULB_COLORS.length]!;
          return (
            <mesh key={`bulb-${idx}`} position={pos}>
              <sphereGeometry args={[0.018, 8, 8]} />
              <meshStandardMaterial
                ref={(el) => {
                  bulbMatRefs.current[idx] = el;
                }}
                color={c}
                emissive={c}
                emissiveIntensity={1.8}
                toneMapped={false}
              />
            </mesh>
          );
        })}

        {/* Stacked miniature firewood logs beside the left cottage wall */}
        <group position={[-0.45, 0.08, -0.18]}>
          {[0, 0.036, 0.072].map((yOff, row) =>
            [0, 0.04].map((zOff, col) => (
              <mesh
                key={`log-${row}-${col}`}
                position={[0, yOff, zOff]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.018, 0.018, 0.09, 6]} />
                <meshStandardMaterial color="#583825" roughness={0.94} />
              </mesh>
            ))
          )}
        </group>

        {/* Warm hearth glow spilling onto the snowy porch & yard */}
        <pointLight
          ref={hearthLightRef}
          position={[0, 0.36, 0.68]}
          color={theme.lighting.hearthColor}
          intensity={theme.lighting.hearthIntensity}
          distance={3.0}
          decay={2}
        />
      </group>

      {/* Soft rising chimney smoke puffs */}
      {[0, 1, 2, 3].map((idx) => (
        <mesh
          key={`smoke-${idx}`}
          ref={(el) => {
            smokeRefs.current[idx] = el;
          }}
          position={[0.44, 0.96 + idx * 0.12, -0.2]}
        >
          <sphereGeometry args={[1, 10, 10]} />
          <meshStandardMaterial
            color="#F8F4EC"
            transparent
            opacity={0.22}
            depthWrite={false}
            roughness={1}
          />
        </mesh>
      ))}

      {/* Winding cobblestone stepping path lying flat in the snow */}
      {STEPPING_STONES.map(([x, y, z, r], idx) => (
        <mesh key={`stone-${idx}`} position={[x, y, z]} rotation={[0, idx * 0.7, 0]} receiveShadow>
          <cylinderGeometry args={[r, r * 1.08, 0.026, 10]} />
          <meshStandardMaterial color="#9C9286" roughness={0.94} />
        </mesh>
      ))}

      {/* Charming miniature snowman beside the snowy yard */}
      <MiniatureSnowman
        position={[-0.56, 0.02, 0.56]}
        rotationY={0.45}
        snowColor={palette.snow}
        burgundy={palette.burgundy}
      />

      {/* Vintage wrought-iron & warm-amber streetlamp beside the path */}
      <group position={[0.45, 0.02, 0.66]}>
        <mesh position={[0, 0.04, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.032, 0.048, 0.08, 10]} />
          <meshStandardMaterial color="#2A2827" roughness={0.48} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.015, 0.022, 0.58, 8]} />
          <meshStandardMaterial color="#2A2827" roughness={0.44} metalness={0.58} />
        </mesh>
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.052, 0.038, 0.11, 6]} />
          <meshStandardMaterial
            color="#FFE2A8"
            emissive="#FFB347"
            emissiveIntensity={2.1}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.73, 0]}>
          <coneGeometry args={[0.072, 0.065, 6]} />
          <meshStandardMaterial color="#2A2827" roughness={0.48} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.76, 0]}>
          <coneGeometry args={[0.055, 0.035, 6]} />
          <meshStandardMaterial color={palette.snow} roughness={0.8} />
        </mesh>
        <pointLight
          position={[0, 0.64, 0]}
          color="#FFC46B"
          intensity={1.0}
          distance={2.1}
          decay={2}
        />
      </group>

      {/* Snow-dusted evergreen grove */}
      {TREES.map((tree, idx) => (
        <SnowEvergreen
          key={`tree-${idx}`}
          spec={tree}
          pineColor={palette.pine}
          pineLight={palette.pineLight}
          snowColor={palette.snow}
          woodColor={palette.woodDark}
          burgundy={palette.burgundy}
          brass={palette.brass}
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
      />
      <WrappedGift
        position={[-0.19, 0.078, 0.49]}
        rotationY={-0.42}
        size={[0.09, 0.072, 0.09]}
        boxColor={palette.pine}
        ribbonColor={palette.ivory}
      />
      <WrappedGift
        position={[0.48, 0.075, 0.3]}
        rotationY={0.62}
        size={[0.108, 0.088, 0.098]}
        boxColor={palette.slateBlue}
        ribbonColor={palette.brass}
      />
    </group>
  );
}
