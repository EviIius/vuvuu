import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import {
  createBrassPlaqueTexture,
  createGlassHighlightTexture,
  createRadialSoftDiscTexture,
  createWoodGrainTexture,
} from './proceduralTextures';

interface SnowGlobeProps {
  year: number;
  theme: ThemeConfig;
  quality: VisualQuality;
  shakePulse: number;
  reducedMotion: boolean;
  /** 0 = full globe, 1 = glass faded away for gallery view. */
  glassFadeProgress: React.MutableRefObject<number>;
  /** 0 = normal, 1 = share mode (globe rises/shrinks subtly). */
  shareProgress: React.MutableRefObject<number>;
  children?: React.ReactNode;
}

const BLUE_HOUR_GLASS_VERTEX = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = viewMatrix * worldPos;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * Blue Hour hand-blown crystal glass shader:
 * - Narrow crisp rim highlight defining the dome silhouette against dark winter blue
 * - Broad muted cool winter-window reflection high to the upper-left responding to camera angle
 * - Soft warm opposing bounce along the lower-right rim
 * - Crystal-clear transparent center over the glowing chalet and floating Polaroids
 */
const BLUE_HOUR_GLASS_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uReflectionStrength;
  uniform vec3 uRimCool;
  uniform vec3 uWindowColor;
  uniform vec3 uWarmBounce;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);

    // Narrow crisp rim edge (strongest at grazing angles, completely clean over center)
    float rimTight = pow(1.0 - ndotv, 4.2);
    float rimSoft = pow(1.0 - ndotv, 2.2) * 0.24;

    // View-dependent reflection vector in view space for camera-responsive highlights
    vec3 R = reflect(-V, N);

    // Upper-left winter window broad muted reflection (aligned with exterior window key light)
    vec3 winDir = normalize(vec3(-0.56, 0.58, 0.59));
    float winDot = max(dot(R, winDir), 0.0);
    float winBroad = pow(winDot, 9.0) * 0.34 * uReflectionStrength;
    float winCrisp = pow(winDot, 36.0) * 0.42 * uReflectionStrength;

    // Soft opposing lower-right bounce highlight (cool-warm room catchlight)
    vec3 bounceDir = normalize(vec3(0.66, -0.32, 0.68));
    float bounce = pow(max(dot(R, bounceDir), 0.0), 14.0) * 0.22 * uReflectionStrength;

    // Gentle upward skylight sheen along top crown of dome
    float crown = smoothstep(0.35, 0.95, normalize(vWorldNormal).y) * pow(1.0 - ndotv, 2.4) * 0.22;

    // Keep the center glass super clean where the chalet & photos sit
    float centerClear = smoothstep(0.95, 0.45, ndotv);

    vec3 col =
      uRimCool * (rimTight * 0.92 + rimSoft + crown) +
      uWindowColor * (winBroad + winCrisp) +
      uWarmBounce * (bounce + rimTight * 0.16 * max(0.0, N.x));

    float alpha = (
      0.012 +
      rimTight * 0.62 +
      rimSoft * 0.26 * centerClear +
      (winBroad * 0.55 + winCrisp * 0.68) * (0.45 + 0.55 * centerClear) +
      bounce * 0.5 +
      crown * 0.45
    ) * uOpacity;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
  }
`;

export function SnowGlobe({
  year,
  theme,
  quality,
  shakePulse,
  reducedMotion,
  glassFadeProgress,
  shareProgress,
  children,
}: SnowGlobeProps) {
  const outerGroupRef = useRef<THREE.Group>(null);
  const rockPivotRef = useRef<THREE.Group>(null);
  const baseGroupRef = useRef<THREE.Group>(null);
  const shadowGroupRef = useRef<THREE.Group>(null);
  const specularMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const highlightMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const lastShakePulseRef = useRef(shakePulse);
  const rockStartTimeRef = useRef<number | null>(null);
  const { size } = useThree();

  const woodTexture = useMemo(() => createWoodGrainTexture(), []);
  const plaqueTexture = useMemo(() => createBrassPlaqueTexture(year), [year]);
  const highlightTexture = useMemo(() => createGlassHighlightTexture(), []);
  const contactShadowTex = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(6, 4, 3, 0.78)',
        'rgba(10, 7, 5, 0.34)',
        'rgba(10, 7, 5, 0)'
      ),
    []
  );
  const warmSpillTex = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(242, 182, 106, 0.28)',
        'rgba(242, 182, 106, 0.09)',
        'rgba(242, 182, 106, 0)'
      ),
    []
  );

  useEffect(() => {
    return () => {
      woodTexture.dispose();
      highlightTexture.dispose();
      contactShadowTex.dispose();
      warmSpillTex.dispose();
    };
  }, [woodTexture, highlightTexture, contactShadowTex, warmSpillTex]);

  useEffect(() => {
    return () => {
      plaqueTexture.dispose();
    };
  }, [plaqueTexture]);

  // Hand-turned satin walnut heirloom pedestal (bottom sits cleanly at local y = -0.76)
  const pedestalGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -0.76),
      new THREE.Vector2(1.48, -0.76),
      new THREE.Vector2(1.52, -0.7),
      new THREE.Vector2(1.46, -0.6),
      new THREE.Vector2(1.34, -0.42),
      new THREE.Vector2(1.31, -0.25),
      new THREE.Vector2(1.41, -0.14),
      new THREE.Vector2(1.46, -0.04),
      new THREE.Vector2(1.42, 0.02),
      new THREE.Vector2(0.0, 0.02),
    ];
    return new THREE.LatheGeometry(pts, quality === 'low' ? 36 : 64);
  }, [quality]);

  // Curved engraved brass year plaque fitted smoothly to the pedestal waist
  const plaqueGeometry = useMemo(() => {
    return new THREE.CylinderGeometry(
      1.375,
      1.428,
      0.26,
      28,
      1,
      true,
      -0.41,
      0.82
    );
  }, []);

  const fresnelMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 1.0 },
          uReflectionStrength: { value: 1.0 },
          uRimCool: { value: new THREE.Color('#D5E8FA') },
          uWindowColor: { value: new THREE.Color('#C4DCF2') },
          uWarmBounce: { value: new THREE.Color('#F2B66A') },
        },
        vertexShader: BLUE_HOUR_GLASS_VERTEX,
        fragmentShader: BLUE_HOUR_GLASS_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    []
  );

  useEffect(() => {
    fresnelMaterial.uniforms.uReflectionStrength!.value =
      quality === 'high' ? 1.0 : quality === 'medium' ? 0.85 : 0.65;
  }, [quality, fresnelMaterial]);

  useEffect(() => {
    return () => {
      pedestalGeometry.dispose();
      plaqueGeometry.dispose();
      fresnelMaterial.dispose();
    };
  }, [pedestalGeometry, plaqueGeometry, fresnelMaterial]);

  useFrame((state) => {
    const fade = glassFadeProgress.current;
    const share = shareProgress.current;
    const visibility = Math.max(0, 1 - fade * 1.15);

    // Trigger 0–230ms pedestal-foot shake rock (2.5° desktop, ~half on phone)
    if (shakePulse !== lastShakePulseRef.current) {
      lastShakePulseRef.current = shakePulse;
      if (!reducedMotion) {
        rockStartTimeRef.current = state.clock.elapsedTime;
      }
    }

    if (rockPivotRef.current) {
      if (rockStartTimeRef.current !== null && !reducedMotion) {
        const elapsed = state.clock.elapsedTime - rockStartTimeRef.current;
        const duration = 0.24; // 0–240ms crisp tilt and spring back
        if (elapsed < duration) {
          const p = elapsed / duration;
          const isPhone = size.width < 640;
          const maxAngleRad = ((isPhone ? 1.35 : 2.65) * Math.PI) / 180;
          // Damped sine rock: quick tilt left -> small overshoot right -> settle cleanly to 0
          const envelope = Math.sin(p * Math.PI) * (1 - p * 0.45);
          const wave = Math.sin(p * Math.PI * 2.5);
          rockPivotRef.current.rotation.z = wave * envelope * maxAngleRad;
        } else {
          rockPivotRef.current.rotation.z = 0;
          rockStartTimeRef.current = null;
        }
      } else {
        rockPivotRef.current.rotation.z = 0;
      }
    }

    fresnelMaterial.uniforms.uOpacity!.value = visibility;

    if (specularMatRef.current) {
      specularMatRef.current.opacity =
        (quality === 'high' ? 0.085 : 0.06) * visibility;
      specularMatRef.current.visible = visibility > 0.02;
    }

    if (highlightMatRef.current) {
      highlightMatRef.current.opacity = 0.34 * visibility;
      highlightMatRef.current.visible = visibility > 0.02;
    }

    if (baseGroupRef.current) {
      const baseScale = THREE.MathUtils.lerp(1, 0.56, fade);
      baseGroupRef.current.scale.setScalar(baseScale);
      baseGroupRef.current.position.y = THREE.MathUtils.lerp(-0.48, -0.92, fade);
    }

    if (shadowGroupRef.current) {
      shadowGroupRef.current.visible = visibility > 0.15 && share < 0.4;
      const shadowScale = THREE.MathUtils.lerp(1, 0.55, share);
      shadowGroupRef.current.scale.setScalar(shadowScale);
    }

    if (outerGroupRef.current) {
      const shareScale = THREE.MathUtils.lerp(1, 0.62, share);
      outerGroupRef.current.scale.setScalar(shareScale);
      outerGroupRef.current.position.y = THREE.MathUtils.lerp(0, 1.15, share);
    }
  });

  const sphereSegments = quality === 'low' ? 32 : quality === 'medium' ? 48 : 64;

  // Pedestal foot sits cleanly at y = -1.24 in SnowGlobe local space!
  return (
    <group ref={outerGroupRef} position={[0, 0, 0]}>
      {/* Grounded windowsill contact patch + diffuse cast shadow + subtle warm spill (anchored on sill, never rocks) */}
      <group ref={shadowGroupRef} position={[0, -1.24, 0]}>
        {/* Dark core contact patch right beneath walnut base */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} renderOrder={1}>
          <planeGeometry args={[3.5, 3.1]} />
          <meshBasicMaterial
            map={contactShadowTex}
            transparent
            opacity={0.92}
            depthWrite={false}
          />
        </mesh>

        {/* Broader diffuse cast shadow shifted right/back from upper-left window key */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.42, 0.001, -0.14]} renderOrder={1}>
          <planeGeometry args={[4.8, 3.5]} />
          <meshBasicMaterial
            map={contactShadowTex}
            transparent
            opacity={0.44}
            depthWrite={false}
          />
        </mesh>

        {/* Faint warm cabin amber spill pooling gently forward onto walnut sill */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.06, 0.003, 0.72]} renderOrder={2}>
          <planeGeometry args={[3.4, 2.2]} />
          <meshBasicMaterial
            map={warmSpillTex}
            transparent
            opacity={0.62}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Pedestal-foot rock pivot at y = -1.24 so Shake rocks gently around the foot */}
      <group ref={rockPivotRef} position={[0, -1.24, 0]}>
        <group position={[0, 1.24, 0]}>
          {/* Interior diorama, memory tokens, and interior snowfall */}
          {children}

          {/* Hand-turned satin walnut pedestal + brushed brass collar & engraved year plaque */}
          <group ref={baseGroupRef} position={[0, -0.48, 0]}>
            <mesh
              geometry={pedestalGeometry}
              castShadow={quality !== 'low'}
              receiveShadow
            >
              <meshStandardMaterial
                map={theme.base.material === 'walnut' ? woodTexture : undefined}
                color={theme.base.material === 'walnut' ? '#E4C6AF' : '#EFE8DC'}
                emissive={theme.base.material === 'walnut' ? '#2A160D' : '#000000'}
                emissiveIntensity={0.32}
                roughness={theme.base.material === 'walnut' ? 0.42 : 0.36}
                metalness={0.08}
              />
            </mesh>

            {/* Finely brushed brass upper collar ring */}
            <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.43, 0.034, 14, 64]} />
              <meshStandardMaterial
                color="#D4AC6A"
                emissive="#6E4E1F"
                emissiveIntensity={0.28}
                roughness={0.3}
                metalness={0.78}
              />
            </mesh>

            {/* Finely brushed brass lower foot trim */}
            <mesh position={[0, -0.73, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.485, 0.022, 12, 64]} />
              <meshStandardMaterial
                color="#C89E5C"
                emissive="#5A3E18"
                emissiveIntensity={0.24}
                roughness={0.34}
                metalness={0.75}
              />
            </mesh>

            {/* Curved engraved brass 2026 year plaque */}
            <mesh geometry={plaqueGeometry} position={[0, -0.41, 0]}>
              <meshStandardMaterial
                map={plaqueTexture}
                emissiveMap={plaqueTexture}
                emissive="#D9B16B"
                emissiveIntensity={0.34}
                roughness={0.34}
                metalness={0.58}
              />
            </mesh>
          </group>

          {/* Hand-blown crystal glass dome (centerY = 0.62, radius = 1.74 -> topY = 2.36) */}
          <group position={[0, 0.62, 0]}>
            {/* Subtle physical clearcoat layer on Medium/High for crisp environment catchlights */}
            {quality !== 'low' && (
              <mesh renderOrder={8}>
                <sphereGeometry args={[1.736, sphereSegments, sphereSegments]} />
                <meshPhysicalMaterial
                  ref={specularMatRef}
                  color="#DCEBFA"
                  transparent
                  opacity={quality === 'high' ? 0.085 : 0.06}
                  roughness={0.07}
                  metalness={0.04}
                  clearcoat={1.0}
                  clearcoatRoughness={0.07}
                  reflectivity={0.95}
                  depthWrite={false}
                />
              </mesh>
            )}

            {/* Custom Blue Hour Fresnel rim + camera-responsive window reflection shader */}
            <mesh material={fresnelMaterial} renderOrder={9}>
              <sphereGeometry args={[1.744, sphereSegments, sphereSegments]} />
            </mesh>

            {/* Soft architectural frosted-window reflection accent high upper-left */}
            <mesh
              position={[-0.78, 0.92, 1.26]}
              rotation={[-0.46, -0.5, 0.22]}
              renderOrder={10}
            >
              <planeGeometry args={[0.98, 0.98]} />
              <meshBasicMaterial
                ref={highlightMatRef}
                map={highlightTexture}
                transparent
                opacity={0.34}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
