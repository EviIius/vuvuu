import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { GLOBE_WORLD_BOUNDS } from './framing';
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
  /** Increments on newly created globe so the brass year engraving catches a 300ms passing metal glint. */
  plaqueGlintPulse?: number;
  reducedMotion: boolean;
  children?: React.ReactNode;
}

const WARM_DAYLIGHT_GLASS_VERTEX = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldNormal;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = viewMatrix * worldPos;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * Warm Winter Daylight crystal glass shader (Section 5 & 12.4):
 * - Legible curved glass silhouette against warm ivory (#F6EFE2) AND plain gray
 * - Cool sage-slate grazing rim on the outer contour so both sides read clearly
 * - Soft daylight reflection high upper-left (10–11 o'clock) + long soft reflection low on the right
 * - Optically clear center so the cabin, windows, wreath, and snow remain crisp
 */
const WARM_DAYLIGHT_GLASS_FRAGMENT = /* glsl */ `
  uniform float uReflectionStrength;
  uniform vec3 uRimTint;
  uniform vec3 uRimHighlight;
  uniform vec3 uDaylightColor;
  uniform vec3 uRightBounce;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);

    // Distinct glass thickness edge: darker cool-sage refractive rim right at the grazing silhouette
    float outerContour = pow(1.0 - ndotv, 5.5);
    float midRim = pow(1.0 - ndotv, 2.6) * 0.34;
    float centerClear = smoothstep(0.92, 0.42, ndotv);

    // View-dependent reflection vector (stays aligned with fixed daylight room light as globe turns)
    vec3 R = reflect(-V, N);

    // Upper-left winter daylight window reflection (10-11 o'clock, clear of cabin face)
    vec3 winDir = normalize(vec3(-0.62, 0.56, 0.55));
    float winDot = max(dot(R, winDir), 0.0);
    float winBroad = pow(winDot, 11.0) * 0.28 * uReflectionStrength;
    float winCrisp = pow(winDot, 42.0) * 0.46 * uReflectionStrength;

    // Long soft opposing right-edge reflection (warm ivory tabletop + cool sage room bounce)
    vec3 rightDir = normalize(vec3(0.76, -0.14, 0.63));
    float rightEdge = pow(max(dot(R, rightDir), 0.0), 12.0) * 0.32 * uReflectionStrength;

    // Subtle upper crown skylight reflection
    float crown = smoothstep(0.45, 0.96, normalize(vWorldNormal).y) * pow(1.0 - ndotv, 2.8) * 0.18;

    // Blend cool sage glass thickness tint at extreme rim with bright daylight catchlights
    float brightFactor = clamp(winBroad * 1.1 + winCrisp * 1.4 + rightEdge * 0.85 + crown, 0.0, 1.0);
    vec3 rimCol = mix(uRimTint, uRimHighlight, clamp(N.y * 0.45 + 0.35 - N.x * 0.25, 0.0, 1.0));
    vec3 col = mix(rimCol, uDaylightColor, brightFactor) + uRightBounce * rightEdge * 0.35;

    float alpha = (
      0.008 +
      outerContour * 0.54 +
      midRim * 0.22 * centerClear +
      (winBroad * 0.42 + winCrisp * 0.62) * (0.36 + 0.64 * centerClear) +
      rightEdge * 0.44 +
      crown * 0.34
    );

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
  }
`;

export function SnowGlobe({
  year,
  theme,
  quality,
  shakePulse,
  plaqueGlintPulse = 0,
  reducedMotion,
  children,
}: SnowGlobeProps) {
  const rockPivotRef = useRef<THREE.Group>(null);
  const shadowGroupRef = useRef<THREE.Group>(null);
  const plaqueGlintMeshRef = useRef<THREE.Mesh>(null);

  const lastShakePulseRef = useRef(shakePulse);
  const rockStartTimeRef = useRef<number | null>(null);
  const lastGlintPulseRef = useRef(plaqueGlintPulse);
  const glintStartTimeRef = useRef<number | null>(null);
  const { size } = useThree();

  const woodTexture = useMemo(() => createWoodGrainTexture(), []);
  const plaqueTexture = useMemo(() => createBrassPlaqueTexture(year), [year]);
  const highlightTexture = useMemo(() => createGlassHighlightTexture(), []);
  const contactCoreTex = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(32, 22, 14, 0.56)',
        'rgba(46, 32, 20, 0.26)',
        'rgba(46, 32, 20, 0)'
      ),
    []
  );
  const penumbraTex = useMemo(
    () =>
      createRadialSoftDiscTexture(
        'rgba(66, 52, 36, 0.24)',
        'rgba(88, 72, 54, 0.11)',
        'rgba(88, 72, 54, 0)'
      ),
    []
  );

  useEffect(() => {
    return () => {
      woodTexture.dispose();
      highlightTexture.dispose();
      contactCoreTex.dispose();
      penumbraTex.dispose();
    };
  }, [woodTexture, highlightTexture, contactCoreTex, penumbraTex]);

  useEffect(() => {
    return () => {
      plaqueTexture.dispose();
    };
  }, [plaqueTexture]);

  /**
   * Hand-turned satin walnut heirloom pedestal (Section 5 & 12.2):
   * - Local coordinates placed in SnowGlobe root (foot plane at exact GLOBE_WORLD_BOUNDS.footY = -1.29)
   * - 3px lower bevel, 8-11px rounded roll catching thin honey highlight, narrow inset, smooth waist,
   *   shallow neck, and dark recessed groove directly below the brushed brass glass seat (-0.55).
   */
  const pedestalGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -1.29),
      new THREE.Vector2(1.335, -1.29), // flat tabletop bottom
      new THREE.Vector2(1.375, -1.268), // crisp 3px lower bevel
      new THREE.Vector2(1.388, -1.22), // rounded bottom roll peak
      new THREE.Vector2(1.355, -1.175), // upper roll curve catching honey light
      new THREE.Vector2(1.295, -1.145), // narrow turned inset
      new THREE.Vector2(1.318, -1.09), // lower waist flare
      new THREE.Vector2(1.312, -0.94), // curved waist hosting centered brass plaque
      new THREE.Vector2(1.288, -0.78), // upper waist taper
      new THREE.Vector2(1.255, -0.68), // shallow neck
      new THREE.Vector2(1.29, -0.625), // gentle shoulder under seat
      new THREE.Vector2(1.225, -0.595), // darker recessed groove right under brass seat
      new THREE.Vector2(1.25, -0.56), // inner shelf
      new THREE.Vector2(0.0, -0.56),
    ];
    return new THREE.LatheGeometry(pts, quality === 'low' ? 40 : 72);
  }, [quality]);

  // Curved brushed brass year plaque (~0.29D wide = 1.01, ~0.075D tall = 0.255), dead-centered at yaw = 0
  const plaqueGeometry = useMemo(() => {
    return new THREE.CylinderGeometry(
      1.314,
      1.324,
      0.255,
      32,
      1,
      true,
      -0.38,
      0.76
    );
  }, []);

  // Brushed brass seat collar (~5px tall at D=444) where glass meets walnut
  const brassSeatGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector2(1.205, -0.598),
      new THREE.Vector2(1.292, -0.592),
      new THREE.Vector2(1.308, -0.568),
      new THREE.Vector2(1.294, -0.542),
      new THREE.Vector2(1.215, -0.538),
    ];
    return new THREE.LatheGeometry(pts, quality === 'low' ? 44 : 72);
  }, [quality]);

  const fresnelMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uReflectionStrength: { value: 1.0 },
          uRimTint: { value: new THREE.Color('#6F8784') },
          uRimHighlight: { value: new THREE.Color('#E8EFEA') },
          uDaylightColor: { value: new THREE.Color('#FFFBF2') },
          uRightBounce: { value: new THREE.Color('#C4D3CE') },
        },
        vertexShader: WARM_DAYLIGHT_GLASS_VERTEX,
        fragmentShader: WARM_DAYLIGHT_GLASS_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    []
  );

  useEffect(() => {
    fresnelMaterial.uniforms.uReflectionStrength!.value =
      quality === 'high' ? 1.0 : quality === 'medium' ? 0.88 : 0.78;
  }, [quality, fresnelMaterial]);

  useEffect(() => {
    return () => {
      pedestalGeometry.dispose();
      plaqueGeometry.dispose();
      brassSeatGeometry.dispose();
      fresnelMaterial.dispose();
    };
  }, [pedestalGeometry, plaqueGeometry, brassSeatGeometry, fresnelMaterial]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    // Signature Shake pedestal-foot rock (Section 8: 80–430ms, +1.8°, -1.2°, +0.45°, half on phone)
    if (shakePulse !== lastShakePulseRef.current) {
      lastShakePulseRef.current = shakePulse;
      if (!reducedMotion) {
        rockStartTimeRef.current = t;
      }
    }

    let rockRad = 0;
    if (rockStartTimeRef.current !== null && !reducedMotion) {
      const elapsed = t - rockStartTimeRef.current;
      const isCompact = size.width < 520;
      const scale = isCompact ? 0.52 : 1.0;

      if (elapsed < 0.08) {
        // 0–80ms subtle anticipation lean
        const p = elapsed / 0.08;
        rockRad = -(0.35 * scale * Math.sin(p * Math.PI * 0.5) * Math.PI) / 180;
      } else if (elapsed < 0.43) {
        // 80–430ms: +1.8° at ~100ms, -1.2° at ~210ms, +0.45° at ~310ms, settle by 430ms
        const u = (elapsed - 0.08) / 0.35; // 0..1
        const decay = Math.exp(-u * 3.1) * (1 - u);
        const angleDeg = 2.15 * scale * decay * Math.sin(u * Math.PI * 3.0 + 0.35);
        rockRad = (angleDeg * Math.PI) / 180;
      } else {
        rockRad = 0;
        rockStartTimeRef.current = null;
      }
    }

    if (rockPivotRef.current) {
      rockPivotRef.current.rotation.z = rockRad;
    }

    // Shift contact shadow subtly with the physical rock pivot
    if (shadowGroupRef.current) {
      shadowGroupRef.current.position.x = -rockRad * 1.1;
    }

    // 300ms passing metal glint across newly engraved year plaque (Section 14.3)
    if (plaqueGlintPulse !== lastGlintPulseRef.current) {
      lastGlintPulseRef.current = plaqueGlintPulse;
      if (!reducedMotion) {
        glintStartTimeRef.current = t;
      }
    }
    if (plaqueGlintMeshRef.current) {
      const mat = plaqueGlintMeshRef.current.material as THREE.MeshBasicMaterial;
      if (glintStartTimeRef.current !== null && !reducedMotion) {
        const dt = t - glintStartTimeRef.current;
        if (dt <= 0.32) {
          const p = dt / 0.32;
          plaqueGlintMeshRef.current.visible = true;
          plaqueGlintMeshRef.current.rotation.y = THREE.MathUtils.lerp(-0.34, 0.34, p);
          mat.opacity = Math.sin(p * Math.PI) * 0.55;
        } else {
          plaqueGlintMeshRef.current.visible = false;
          mat.opacity = 0;
          glintStartTimeRef.current = null;
        }
      } else {
        plaqueGlintMeshRef.current.visible = false;
        mat.opacity = 0;
      }
    }
  });

  const sphereSegments = quality === 'low' ? 32 : quality === 'medium' ? 48 : 64;
  const footY = GLOBE_WORLD_BOUNDS.footY;

  return (
    <group position={[0, 0, 0]}>
      {/* Grounded tabletop contact shadow + soft cast penumbra (offset slightly right/down from upper-left daylight) */}
      <group ref={shadowGroupRef} position={[0, footY - 0.002, 0]}>
        {/* Dark core contact ellipse tucked directly under the curved walnut foot (~300×18 at D=444) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0.02]} renderOrder={1}>
          <planeGeometry args={[2.92, 2.55]} />
          <meshBasicMaterial
            map={contactCoreTex}
            transparent
            opacity={0.94}
            depthWrite={false}
          />
        </mesh>

        {/* Larger soft penumbra stretching slightly right and forward (~390×42 at D=444) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.26, 0.001, 0.14]} renderOrder={0}>
          <planeGeometry args={[3.72, 3.05]} />
          <meshBasicMaterial
            map={penumbraTex}
            transparent
            opacity={0.82}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Pedestal-foot rock pivot at exact foot plane y = -1.29 so the whole globe rocks as one physical object */}
      <group ref={rockPivotRef} position={[0, footY, 0]}>
        <group position={[0, -footY, 0]}>
          {/* Interior diorama & snowfall (no idle floating Polaroids!) */}
          {children}

          {/* Hand-turned satin walnut pedestal + brushed brass collar & centered 2026 plaque */}
          <group name="walnut-pedestal">
            <mesh
              geometry={pedestalGeometry}
              castShadow={quality !== 'low'}
              receiveShadow
            >
              <meshStandardMaterial
                map={theme.base.material === 'walnut' ? woodTexture : undefined}
                color={theme.base.material === 'walnut' ? '#DFC2A8' : '#EFE8DC'}
                emissive={theme.base.material === 'walnut' ? '#24130A' : '#000000'}
                emissiveIntensity={0.22}
                roughness={0.46}
                metalness={0.06}
              />
            </mesh>

            {/* Thin warm honey reflected rim along lower bevel so base edge is unmistakable */}
            <mesh position={[0, -1.258, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.384, 0.009, 8, 64]} />
              <meshStandardMaterial
                color="#A67A52"
                roughness={0.42}
                metalness={0.14}
              />
            </mesh>

            {/* Dark recessed groove line right below brass seat */}
            <mesh position={[0, -0.602, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.255, 0.012, 8, 64]} />
              <meshStandardMaterial color="#2A170E" roughness={0.78} />
            </mesh>

            {/* Brushed antique brass glass seat collar */}
            <mesh geometry={brassSeatGeometry}>
              <meshStandardMaterial
                color="#D4B270"
                emissive="#5E4318"
                emissiveIntensity={0.26}
                roughness={0.32}
                metalness={0.68}
              />
            </mesh>

            {/* Centered curved brushed-brass engraved year plaque */}
            <mesh
              geometry={plaqueGeometry}
              position={[0, GLOBE_WORLD_BOUNDS.plaqueCenterY, 0]}
            >
              <meshStandardMaterial
                map={plaqueTexture}
                emissiveMap={plaqueTexture}
                emissive="#9C7B44"
                emissiveIntensity={0.28}
                roughness={0.34}
                metalness={0.42}
              />
            </mesh>

            {/* Passing 300ms metal glint band confined to the brass plaque on new globe creation */}
            <mesh
              ref={plaqueGlintMeshRef}
              position={[0, GLOBE_WORLD_BOUNDS.plaqueCenterY, 0]}
              visible={false}
              renderOrder={6}
            >
              <cylinderGeometry args={[1.329, 1.339, 0.24, 12, 1, true, -0.07, 0.14]} />
              <meshBasicMaterial
                color="#FFF8E2"
                transparent
                opacity={0}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Hand-blown crystal glass dome (centerY = 0.62, radius = 1.74 -> topY = 2.36) */}
          <group position={[0, GLOBE_WORLD_BOUNDS.glassCenterY, 0]}>
            {/* Subtle clearcoat reflection pass on Medium/High */}
            {quality !== 'low' && (
              <mesh renderOrder={8}>
                <sphereGeometry args={[1.735, sphereSegments, sphereSegments]} />
                <meshPhysicalMaterial
                  color="#EEF3F1"
                  transparent
                  opacity={quality === 'high' ? 0.065 : 0.048}
                  roughness={0.08}
                  metalness={0.02}
                  clearcoat={1.0}
                  clearcoatRoughness={0.09}
                  reflectivity={0.9}
                  depthWrite={false}
                />
              </mesh>
            )}

            {/* Warm daylight Fresnel grazing rim + view-aligned reflections */}
            <mesh material={fresnelMaterial} renderOrder={9}>
              <sphereGeometry
                args={[GLOBE_WORLD_BOUNDS.glassRadius, sphereSegments, sphereSegments]}
              />
            </mesh>

            {/* Asymmetric upper-left daylight window reflection (10-11 o'clock, split panes, clear of cabin) */}
            <mesh
              position={[-0.88, 0.94, 1.18]}
              rotation={[-0.48, -0.56, 0.24]}
              renderOrder={10}
            >
              <planeGeometry args={[0.92, 0.96]} />
              <meshBasicMaterial
                map={highlightTexture}
                transparent
                opacity={quality === 'low' ? 0.4 : 0.54}
                depthWrite={false}
                blending={THREE.NormalBlending}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
