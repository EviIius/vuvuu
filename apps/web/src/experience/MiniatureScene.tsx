import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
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
  { position: [-0.82, 0.03, -0.32], scale: 1.05, rotationY: 0.4, hasOrnaments: true },
  { position: [-0.56, 0.04, -0.78], scale: 0.82, rotationY: 1.8 },
  { position: [0.84, 0.02, -0.36], scale: 0.94, rotationY: 2.3, hasOrnaments: true },
  { position: [0.64, 0.03, -0.82], scale: 0.72, rotationY: 0.9 },
  { position: [-0.94, -0.02, 0.34], scale: 0.66, rotationY: 1.2 },
];

const STEPPING_STONES: Array<[number, number, number, number]> = [
  [0.02, 0.055, 0.46, 0.1],
  [0.1, 0.048, 0.66, 0.09],
  [0.04, 0.035, 0.86, 0.095],
  [-0.08, 0.018, 1.05, 0.085],
  [-0.02, -0.005, 1.24, 0.075],
];

const STRING_LIGHT_POSITIONS: Array<[number, number, number]> = [
  [-0.44, 0.49, 0.33],
  [-0.29, 0.59, 0.33],
  [-0.14, 0.69, 0.33],
  [0.0, 0.78, 0.33],
  [0.14, 0.69, 0.33],
  [0.29, 0.59, 0.33],
  [0.44, 0.49, 0.33],
];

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
      {/* Trunk */}
      <mesh position={[0, 0.1, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.042, 0.062, 0.22, 10]} />
        <meshStandardMaterial color={woodColor} roughness={0.92} />
      </mesh>

      {/* Bottom bough tier + snow cap */}
      <mesh position={[0, 0.31, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.31, 0.38, 14]} />
        <meshStandardMaterial color={pineColor} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <coneGeometry args={[0.255, 0.22, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.78} />
      </mesh>

      {/* Middle bough tier + snow cap */}
      <mesh position={[0, 0.54, 0]} castShadow={castShadow} receiveShadow>
        <coneGeometry args={[0.24, 0.33, 14]} />
        <meshStandardMaterial color={pineLight} roughness={0.84} />
      </mesh>
      <mesh position={[0, 0.61, 0]}>
        <coneGeometry args={[0.19, 0.19, 14]} />
        <meshStandardMaterial color={snowColor} roughness={0.76} />
      </mesh>

      {/* Crown bough tier + snow mantle */}
      <mesh position={[0, 0.74, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.16, 0.26, 12]} />
        <meshStandardMaterial color={pineColor} roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.81, 0]}>
        <coneGeometry args={[0.11, 0.14, 12]} />
        <meshStandardMaterial color={snowColor} roughness={0.72} />
      </mesh>

      {/* Subtle collectible ornaments on hero evergreens */}
      {spec.hasOrnaments && (
        <group>
          <mesh position={[0.19, 0.26, 0.1]}>
            <sphereGeometry args={[0.032, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.3} metalness={0.25} />
          </mesh>
          <mesh position={[-0.14, 0.45, 0.13]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.28} metalness={0.68} />
          </mesh>
          <mesh position={[0.09, 0.62, 0.1]}>
            <sphereGeometry args={[0.025, 10, 10]} />
            <meshStandardMaterial color={burgundy} roughness={0.32} metalness={0.25} />
          </mesh>
          <mesh position={[-0.17, 0.29, -0.1]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={brass} roughness={0.28} metalness={0.68} />
          </mesh>
        </group>
      )}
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
        <meshStandardMaterial color={boxColor} roughness={0.62} />
      </mesh>
      <mesh>
        <boxGeometry args={[w + 0.008, h + 0.008, d * 0.22]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.35} metalness={0.35} />
      </mesh>
      <mesh>
        <boxGeometry args={[w * 0.22, h + 0.008, d + 0.008]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.35} metalness={0.35} />
      </mesh>
      <mesh position={[0, h / 2 + 0.015, 0]}>
        <torusGeometry args={[0.022, 0.007, 6, 12]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.35} metalness={0.35} />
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
  const stringLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const hearthLightRef = useRef<THREE.PointLight>(null);
  const lastArrivalPulseRef = useRef(arrivalPulse);
  const glowBoostRef = useRef(0);

  const castShadow = quality !== 'low';

  // Sculpted snow mound geometry with gentle organic rolling hills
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
          const dome = Math.max(0, 1 - (radial / 1.52) ** 2) * 0.16;
          const ripple =
            Math.sin(x * 2.7 + 0.4) * Math.cos(z * 2.4) * 0.032 +
            Math.sin((x + z) * 4.1) * 0.012;
          pos.setY(i, y + dome + ripple);
        }
      }
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  // Pitched alpine lodge roof geometry (extruded triangular gable with overhang)
  const roofGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0);
    shape.lineTo(0, 0.36);
    shape.lineTo(0.5, 0);
    shape.lineTo(0.42, -0.04);
    shape.lineTo(0, 0.28);
    shape.lineTo(-0.42, -0.04);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
    });
    extrude.translate(0, 0, -0.36);
    return extrude;
  }, []);

  const snowRoofGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.51, 0.02);
    shape.lineTo(0, 0.4);
    shape.lineTo(0.51, 0.02);
    shape.lineTo(0.47, -0.01);
    shape.lineTo(0, 0.33);
    shape.lineTo(-0.47, -0.01);
    shape.closePath();

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.74,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.028,
      bevelSegments: 4,
    });
    extrude.translate(0, 0, -0.37);
    return extrude;
  }, []);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    if (arrivalPulse !== lastArrivalPulseRef.current) {
      lastArrivalPulseRef.current = arrivalPulse;
      glowBoostRef.current = 1.0;
    }
    if (glowBoostRef.current > 0.001) {
      glowBoostRef.current = Math.max(0, glowBoostRef.current - delta * 0.75);
    }

    // Smooth collapse toward center during GLOBE -> GALLERY transformation
    if (rootRef.current) {
      const p = collapseProgress.current;
      const s = THREE.MathUtils.lerp(1, 0.34, p);
      rootRef.current.scale.setScalar(s);
      rootRef.current.position.y = THREE.MathUtils.lerp(-0.34, -0.58, p);
    }

    // Subtle hearth & fairy-light warmth shimmer
    const pulse = reducedMotion ? 0 : Math.sin(t * 2.2) * 0.14;
    const boost = glowBoostRef.current * 2.2;
    if (stringLightMatRef.current) {
      stringLightMatRef.current.emissiveIntensity = 1.85 + pulse + boost;
    }
    if (hearthLightRef.current) {
      hearthLightRef.current.intensity =
        theme.lighting.hearthIntensity + pulse * 0.6 + boost * 0.85;
    }

    // Gentle chimney smoke puffs rising into the snow dome
    if (!reducedMotion) {
      smokeRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const cycle = (t * 0.24 + idx * 0.33) % 1;
        mesh.position.set(
          0.26 + Math.sin(t * 1.1 + idx) * 0.035 + cycle * 0.08,
          0.95 + cycle * 0.42,
          -0.2 + Math.cos(t * 0.9 + idx) * 0.025
        );
        const s = 0.032 + cycle * 0.055;
        mesh.scale.setScalar(s);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.opacity = Math.sin(cycle * Math.PI) * 0.32;
      });
    }
  });

  const { palette } = theme;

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

      {/* Cozy alpine winter lodge */}
      <group position={[0, 0.06, -0.14]}>
        {/* Stone foundation plinth */}
        <mesh position={[0, 0.05, 0]} castShadow={castShadow} receiveShadow>
          <boxGeometry args={[0.8, 0.12, 0.64]} />
          <meshStandardMaterial color="#7F786E" roughness={0.94} />
        </mesh>

        {/* Warm ivory-plaster cottage walls */}
        <mesh position={[0, 0.31, 0]} castShadow={castShadow} receiveShadow>
          <boxGeometry args={[0.74, 0.42, 0.58]} />
          <meshStandardMaterial color="#EFE3CE" roughness={0.86} />
        </mesh>

        {/* Triangular gable fill front & back */}
        <mesh position={[0, 0.52, 0]} rotation={[0, Math.PI / 4, 0]} scale={[0.72, 0.5, 0.72]}>
          <coneGeometry args={[0.52, 0.56, 4]} />
          <meshStandardMaterial color="#EFE3CE" roughness={0.86} />
        </mesh>

        {/* Dark walnut timber corner beams */}
        {(
          [
            [-0.365, 0.31, 0.285],
            [0.365, 0.31, 0.285],
            [-0.365, 0.31, -0.285],
            [0.365, 0.31, -0.285],
          ] as Array<[number, number, number]>
        ).map((pos, i) => (
          <mesh key={i} position={pos}>
            <boxGeometry args={[0.045, 0.44, 0.045]} />
            <meshStandardMaterial color={palette.woodDark} roughness={0.9} />
          </mesh>
        ))}

        {/* Steep timber gable roof + thick pillowy snow eaves */}
        <mesh
          geometry={roofGeometry}
          position={[0, 0.5, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color={palette.wood} roughness={0.84} />
        </mesh>
        <mesh
          geometry={snowRoofGeometry}
          position={[0, 0.515, 0]}
          castShadow={castShadow}
          receiveShadow
        >
          <meshStandardMaterial color={palette.snow} roughness={0.78} />
        </mesh>

        {/* Stone chimney */}
        <mesh position={[0.25, 0.72, -0.08]} castShadow={castShadow}>
          <boxGeometry args={[0.13, 0.34, 0.13]} />
          <meshStandardMaterial color="#6D665E" roughness={0.95} />
        </mesh>
        <mesh position={[0.25, 0.9, -0.08]}>
          <boxGeometry args={[0.16, 0.045, 0.16]} />
          <meshStandardMaterial color={palette.snow} roughness={0.8} />
        </mesh>

        {/* Deep burgundy front door + brass knob + miniature wreath */}
        <group position={[0, 0.21, 0.295]}>
          <mesh>
            <boxGeometry args={[0.15, 0.26, 0.025]} />
            <meshStandardMaterial color="#6E1E2C" roughness={0.62} />
          </mesh>
          <mesh position={[0.045, -0.01, 0.018]}>
            <sphereGeometry args={[0.012, 8, 8]} />
            <meshStandardMaterial
              color={palette.brass}
              metalness={0.75}
              roughness={0.25}
            />
          </mesh>
          {/* Wreath */}
          <mesh position={[0, 0.045, 0.018]}>
            <torusGeometry args={[0.036, 0.012, 8, 16]} />
            <meshStandardMaterial color={palette.pine} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.012, 0.025]}>
            <sphereGeometry args={[0.012, 8, 8]} />
            <meshStandardMaterial color="#8F2233" roughness={0.45} />
          </mesh>
        </group>

        {/* Glowing warm-amber windows (front left, front right, side walls) */}
        {(
          [
            [-0.21, 0.31, 0.294, 0.14, 0.15, 0],
            [0.21, 0.31, 0.294, 0.14, 0.15, 0],
            [-0.374, 0.31, 0.02, 0.15, 0.15, Math.PI / 2],
            [0.374, 0.31, 0.02, 0.15, 0.15, Math.PI / 2],
          ] as Array<[number, number, number, number, number, number]>
        ).map(([x, y, z, w, h, rotY], idx) => (
          <group key={idx} position={[x, y, z]} rotation={[0, rotY, 0]}>
            <mesh>
              <boxGeometry args={[w + 0.028, h + 0.028, 0.016]} />
              <meshStandardMaterial color="#3A2317" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0, 0.009]}>
              <planeGeometry args={[w, h]} />
              <meshStandardMaterial
                color="#FFC96E"
                emissive="#F59E36"
                emissiveIntensity={1.65}
                roughness={0.25}
              />
            </mesh>
            {/* Window mullions */}
            <mesh position={[0, 0, 0.013]}>
              <boxGeometry args={[0.014, h, 0.008]} />
              <meshStandardMaterial color="#3A2317" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0, 0.013]}>
              <boxGeometry args={[w, 0.014, 0.008]} />
              <meshStandardMaterial color="#3A2317" roughness={0.85} />
            </mesh>
          </group>
        ))}

        {/* Warm circular attic window */}
        <mesh position={[0, 0.62, 0.296]}>
          <circleGeometry args={[0.062, 16]} />
          <meshStandardMaterial
            color="#FFD27A"
            emissive="#F59E36"
            emissiveIntensity={1.75}
          />
        </mesh>

        {/* Miniature warm roofline fairy string lights */}
        {STRING_LIGHT_POSITIONS.map((pos, idx) => (
          <mesh key={idx} position={pos}>
            <sphereGeometry args={[0.019, 8, 8]} />
            <meshStandardMaterial
              ref={idx === 0 ? stringLightMatRef : undefined}
              color="#FFF0C4"
              emissive="#FFB74D"
              emissiveIntensity={1.9}
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* Warm hearth glow spilling onto the snowy porch */}
        <pointLight
          ref={hearthLightRef}
          position={[0, 0.34, 0.56]}
          color={theme.lighting.hearthColor}
          intensity={theme.lighting.hearthIntensity}
          distance={2.8}
          decay={2}
        />
      </group>

      {/* Soft rising chimney smoke puffs */}
      {[0, 1, 2].map((idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            smokeRefs.current[idx] = el;
          }}
          position={[0.26, 0.96 + idx * 0.14, -0.2]}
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
        <mesh key={idx} position={[x, y, z]} rotation={[0, idx * 0.7, 0]} receiveShadow>
          <cylinderGeometry args={[r, r * 1.08, 0.026, 10]} />
          <meshStandardMaterial color="#9C9286" roughness={0.94} />
        </mesh>
      ))}

      {/* Vintage brass & dark-iron streetlamp beside the path */}
      <group position={[0.42, 0.03, 0.62]}>
        <mesh position={[0, 0.04, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.032, 0.048, 0.08, 10]} />
          <meshStandardMaterial color="#2C2A29" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.015, 0.022, 0.58, 8]} />
          <meshStandardMaterial color="#2C2A29" roughness={0.45} metalness={0.55} />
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
          <meshStandardMaterial color="#2C2A29" roughness={0.5} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.76, 0]}>
          <coneGeometry args={[0.055, 0.035, 6]} />
          <meshStandardMaterial color={palette.snow} roughness={0.8} />
        </mesh>
        <pointLight
          position={[0, 0.64, 0]}
          color="#FFC46B"
          intensity={0.95}
          distance={1.9}
          decay={2}
        />
      </group>

      {/* Snow-dusted evergreens */}
      {TREES.map((tree, idx) => (
        <SnowEvergreen
          key={idx}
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

      {/* Tiny wrapped gifts tucked near the lodge porch & tree */}
      <WrappedGift
        position={[-0.38, 0.095, 0.36]}
        rotationY={0.35}
        size={[0.12, 0.1, 0.11]}
        boxColor={palette.burgundy}
        ribbonColor={palette.brass}
      />
      <WrappedGift
        position={[-0.24, 0.082, 0.42]}
        rotationY={-0.42}
        size={[0.095, 0.075, 0.095]}
        boxColor={palette.pine}
        ribbonColor={palette.ivory}
      />
      <WrappedGift
        position={[0.45, 0.078, 0.25]}
        rotationY={0.62}
        size={[0.11, 0.09, 0.1]}
        boxColor={palette.slateBlue}
        ribbonColor={palette.brass}
      />
    </group>
  );
}
