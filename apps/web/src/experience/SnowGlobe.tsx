import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import {
  createBrassPlaqueTexture,
  createGlassHighlightTexture,
  createWoodGrainTexture,
} from './proceduralTextures';

interface SnowGlobeProps {
  year: number;
  theme: ThemeConfig;
  quality: VisualQuality;
  /** 0 = full globe, 1 = glass faded away for gallery view. */
  glassFadeProgress: React.MutableRefObject<number>;
  /** 0 = normal, 1 = share mode (globe rises/shrinks subtly). */
  shareProgress: React.MutableRefObject<number>;
  children?: React.ReactNode;
}

const FRESNEL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRESNEL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uRimColor;
  uniform vec3 uWarmColor;

  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.8);
    // Warm top-left studio reflection + crisp crystal edge
    vec3 col = mix(uWarmColor, uRimColor, smoothstep(0.15, 0.85, fresnel));
    float alpha = (0.045 + fresnel * 0.48) * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function SnowGlobe({
  year,
  theme,
  quality,
  glassFadeProgress,
  shareProgress,
  children,
}: SnowGlobeProps) {
  const outerGroupRef = useRef<THREE.Group>(null);
  const baseGroupRef = useRef<THREE.Group>(null);
  const specularMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const highlightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const highlightSecondaryMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const woodTexture = useMemo(() => createWoodGrainTexture(), []);
  const plaqueTexture = useMemo(() => createBrassPlaqueTexture(year), [year]);
  const highlightTexture = useMemo(() => createGlassHighlightTexture(), []);

  useEffect(() => {
    return () => {
      woodTexture.dispose();
      highlightTexture.dispose();
    };
  }, [woodTexture, highlightTexture]);

  useEffect(() => {
    return () => {
      plaqueTexture.dispose();
    };
  }, [plaqueTexture]);

  // Sculpted lathe profile for a hand-turned walnut heirloom pedestal
  const pedestalGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -0.78),
      new THREE.Vector2(1.48, -0.78),
      new THREE.Vector2(1.52, -0.72),
      new THREE.Vector2(1.46, -0.62),
      new THREE.Vector2(1.34, -0.44),
      new THREE.Vector2(1.31, -0.26),
      new THREE.Vector2(1.41, -0.14),
      new THREE.Vector2(1.46, -0.05),
      new THREE.Vector2(1.42, 0.02),
      new THREE.Vector2(0.0, 0.02),
    ];
    return new THREE.LatheGeometry(pts, 64);
  }, []);

  // Curved brass plaque fitting neatly on the front waist of the wooden pedestal
  const plaqueGeometry = useMemo(() => {
    const geom = new THREE.CylinderGeometry(
      1.375,
      1.425,
      0.24,
      24,
      1,
      true,
      -0.38,
      0.76
    );
    return geom;
  }, []);

  const fresnelMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 1.0 },
          uRimColor: { value: new THREE.Color('#FFFFFF') },
          uWarmColor: { value: new THREE.Color('#FFF4DF') },
        },
        vertexShader: FRESNEL_VERTEX_SHADER,
        fragmentShader: FRESNEL_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    []
  );

  useEffect(() => {
    return () => {
      pedestalGeometry.dispose();
      plaqueGeometry.dispose();
      fresnelMaterial.dispose();
    };
  }, [pedestalGeometry, plaqueGeometry, fresnelMaterial]);

  useFrame(() => {
    const fade = glassFadeProgress.current;
    const share = shareProgress.current;
    const visibility = Math.max(0, 1 - fade * 1.15);

    fresnelMaterial.uniforms.uOpacity!.value = visibility;

    if (specularMatRef.current) {
      specularMatRef.current.opacity =
        (quality === 'high' ? 0.14 : 0.1) * visibility;
      specularMatRef.current.visible = visibility > 0.02;
    }

    if (highlightMatRef.current) {
      highlightMatRef.current.opacity = 0.55 * visibility;
      highlightMatRef.current.visible = visibility > 0.02;
    }

    if (highlightSecondaryMatRef.current) {
      highlightSecondaryMatRef.current.opacity = 0.24 * visibility;
      highlightSecondaryMatRef.current.visible = visibility > 0.02;
    }

    if (baseGroupRef.current) {
      const baseScale = THREE.MathUtils.lerp(1, 0.55, fade);
      baseGroupRef.current.scale.setScalar(baseScale);
      baseGroupRef.current.position.y = THREE.MathUtils.lerp(-0.52, -0.95, fade);
    }

    if (outerGroupRef.current) {
      const shareScale = THREE.MathUtils.lerp(1, 0.5, share);
      outerGroupRef.current.scale.setScalar(shareScale);
      outerGroupRef.current.position.y = THREE.MathUtils.lerp(0.18, 1.78, share);
    }
  });

  const sphereSegments = quality === 'low' ? 32 : quality === 'medium' ? 48 : 64;

  return (
    <group ref={outerGroupRef} position={[0, 0.12, 0]}>
      {/* Interior diorama, memory tokens, and interior snowfall */}
      {children}

      {/* Carved wooden / ceramic pedestal base + brass collar + engraved year plaque */}
      <group ref={baseGroupRef} position={[0, -0.52, 0]}>
        <mesh
          geometry={pedestalGeometry}
          castShadow={quality !== 'low'}
          receiveShadow
        >
          <meshStandardMaterial
            map={theme.base.material === 'walnut' ? woodTexture : undefined}
            color={theme.base.material === 'walnut' ? '#C7A994' : '#EFE8DC'}
            roughness={theme.base.material === 'walnut' ? 0.52 : 0.36}
            metalness={0.05}
          />
        </mesh>

        {/* Brushed brass upper collar ring */}
        <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.43, 0.032, 14, 64]} />
          <meshStandardMaterial
            color={theme.base.plaqueColor}
            roughness={0.32}
            metalness={0.78}
          />
        </mesh>

        {/* Brushed brass lower foot trim */}
        <mesh position={[0, -0.74, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.48, 0.022, 12, 64]} />
          <meshStandardMaterial
            color={theme.base.plaqueColor}
            roughness={0.36}
            metalness={0.74}
          />
        </mesh>

        {/* Curved engraved brass year plaque */}
        <mesh geometry={plaqueGeometry} position={[0, -0.43, 0]}>
          <meshStandardMaterial
            map={plaqueTexture}
            roughness={0.34}
            metalness={0.72}
          />
        </mesh>
      </group>

      {/* Outer hand-blown glass dome — layered low-cost high-craft illusion */}
      <group position={[0, 0.6, 0]}>
        {/* Reflective subtle physical clearcoat shell */}
        <mesh renderOrder={8}>
          <sphereGeometry args={[1.74, sphereSegments, sphereSegments]} />
          <meshPhysicalMaterial
            ref={specularMatRef}
            color="#FFFFFF"
            transparent
            opacity={quality === 'high' ? 0.14 : 0.1}
            roughness={0.08}
            metalness={0.05}
            clearcoat={1.0}
            clearcoatRoughness={0.06}
            reflectivity={0.9}
            depthWrite={false}
          />
        </mesh>

        {/* Custom Fresnel crystal rim highlight */}
        <mesh material={fresnelMaterial} renderOrder={9}>
          <sphereGeometry args={[1.748, sphereSegments, sphereSegments]} />
        </mesh>

        {/* Primary curved studio window highlight decal */}
        <mesh
          position={[-0.74, 0.88, 1.33]}
          rotation={[-0.45, -0.48, 0.2]}
          renderOrder={10}
        >
          <planeGeometry args={[0.92, 0.92]} />
          <meshBasicMaterial
            ref={highlightMatRef}
            map={highlightTexture}
            transparent
            opacity={0.55}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Secondary warm bottom-right bounce highlight */}
        <mesh
          position={[0.88, -0.42, 1.44]}
          rotation={[0.25, 0.55, -0.5]}
          renderOrder={10}
        >
          <planeGeometry args={[0.56, 0.56]} />
          <meshBasicMaterial
            ref={highlightSecondaryMatRef}
            map={highlightTexture}
            color="#FFE9C7"
            transparent
            opacity={0.24}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </group>
  );
}
