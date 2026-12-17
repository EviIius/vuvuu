import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { DemoPropAnchorId } from '../demo/sampleMemories';
import type { ExperienceState } from '../states/machine';
import {
  getDprCapForQuality,
  type ThemeConfig,
  type VisualQuality,
} from '../themes/registry';
import {
  CameraDirector,
  type GlobeTurnCommand,
  type OriginProjector,
} from './CameraDirector';
import { DEFAULT_GLOBE_YAW } from './framing';
import { MiniatureScene } from './MiniatureScene';
import type { AnchorRegistry, PropHitResult } from './propDiscovery';
import { SnowGlobe } from './SnowGlobe';
import { InteriorSnowParticles } from './SnowParticles';

interface GlobeCanvasProps {
  year: number;
  theme: ThemeConfig;
  quality: VisualQuality;
  experienceState: ExperienceState;
  isPublicSampleDemo: boolean;
  eligibleDemoMemoryIds: readonly string[];
  /** Number of progressive front eave lights illuminated (0..8; 3 steady in demo). */
  litEaveCount: number;
  shakePulse: number;
  arrivalPulse: number;
  plaqueGlintPulse: number;
  /** Currently cued demo prop during Shake (380-680ms) or direct tap (0-180ms). */
  activeCueProp: DemoPropAnchorId | null;
  /** True during the one-time 400ms idle gift ribbon glint on fresh demo visit. */
  idleGiftGlintActive: boolean;
  reducedMotion: boolean;
  /** Freezes continuous rendering & input while any overlay/dialog obscures the globe. */
  paused: boolean;
  turnCommand: GlobeTurnCommand | null;
  ready: boolean;
  originProjectorRef: React.MutableRefObject<OriginProjector | null>;
  onDirectPropSelect: (hit: PropHitResult) => void;
  onTurnedAwayChange: (turnedAway: boolean) => void;
  onUserInteracted: () => void;
  onDegradeQuality: () => void;
  onWebGLFailure: () => void;
  onWebGLRestored?: () => void;
  onFirstFrame: () => void;
}

class WebGLErrorBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function FirstFrameNotifier({ onFirstFrame }: { onFirstFrame: () => void }) {
  const firedRef = useRef(false);
  useFrame(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      onFirstFrame();
    }
  });
  return null;
}

function SceneContents({
  year,
  theme,
  quality,
  experienceState,
  isPublicSampleDemo,
  eligibleDemoMemoryIds,
  litEaveCount,
  shakePulse,
  arrivalPulse,
  plaqueGlintPulse,
  activeCueProp,
  idleGiftGlintActive,
  reducedMotion,
  paused,
  turnCommand,
  originProjectorRef,
  onDirectPropSelect,
  onTurnedAwayChange,
  onUserInteracted,
  onDegradeQuality,
  onFirstFrame,
  onDragStateChange,
  onPointerOverPropChange,
}: Omit<GlobeCanvasProps, 'onWebGLFailure' | 'onWebGLRestored' | 'ready'> & {
  onDragStateChange: (dragging: boolean) => void;
  onPointerOverPropChange: (overProp: boolean) => void;
}) {
  const anchorRegistryRef = useRef<AnchorRegistry>({ objects: {}, occluders: [] });
  const cameraYawRef = useRef(DEFAULT_GLOBE_YAW);
  const [hoveredProp, setHoveredProp] = useState<DemoPropAnchorId | null>(null);
  const [settlePulse, setSettlePulse] = useState(0);

  return (
    <>
      <FirstFrameNotifier onFirstFrame={onFirstFrame} />
      <PerformanceMonitor
        ms={350}
        iterations={8}
        onDecline={() => onDegradeQuality()}
      />

      {/* Warm Winter Daylight lighting: broad soft key upper-left + cool sage room fill */}
      <ambientLight intensity={theme.lighting.ambientIntensity} color="#F6EFE2" />
      <directionalLight
        position={[-4.2, 5.4, 3.6]}
        intensity={theme.lighting.keyIntensity}
        color={theme.lighting.keyColor}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={quality === 'high' ? 1024 : 512}
        shadow-mapSize-height={quality === 'high' ? 1024 : 512}
        shadow-bias={-0.0005}
      />
      {/* Cool pale sage fill from opposite right side separating clear glass & snow planes */}
      <directionalLight
        position={[3.8, 1.6, 2.8]}
        intensity={theme.lighting.fillIntensity}
        color={theme.lighting.fillColor}
      />
      <hemisphereLight args={['#FFF7EA', '#8C7A68', 0.52]} />

      {/* Warm studio daylight IBL environment for wood roll, brushed brass, and crystal glass */}
      {quality !== 'low' && (
        <Environment
          resolution={quality === 'high' ? 64 : 32}
          environmentIntensity={quality === 'high' ? 0.58 : 0.44}
        >
          {/* Large diffused upper-left winter window */}
          <Lightformer
            form="rect"
            intensity={2.8}
            color="#FFF8EC"
            scale={[6, 7.5, 1]}
            position={[-4.6, 4.4, 3.6]}
            target={[0, 0.5, 0]}
          />
          {/* Soft sage studio bounce on far right */}
          <Lightformer
            form="rect"
            intensity={1.15}
            color="#C7D6D1"
            scale={[5, 5, 1]}
            position={[4.8, 0.4, 2.4]}
            target={[0, 0.4, 0]}
          />
          {/* Honey maple tabletop upward bounce illuminating lower wood bevel & brass */}
          <Lightformer
            form="rect"
            intensity={1.05}
            color="#F0DEC2"
            scale={[8, 6, 1]}
            position={[0, -3.5, 2.5]}
            target={[0, -0.8, 0]}
          />
        </Environment>
      )}

      {/* Centerpiece Warm Daylight snow globe collectible (ZERO idle floating Polaroids!) */}
      <SnowGlobe
        year={year}
        theme={theme}
        quality={quality}
        shakePulse={shakePulse}
        plaqueGlintPulse={plaqueGlintPulse}
        reducedMotion={reducedMotion}
      >
        <MiniatureScene
          theme={theme}
          quality={quality}
          litEaveCount={litEaveCount}
          arrivalPulse={arrivalPulse}
          shakePulse={shakePulse}
          cameraYawRef={cameraYawRef}
          hoveredProp={hoveredProp}
          activeCueProp={activeCueProp}
          idleGiftGlintActive={idleGiftGlintActive}
          anchorRegistryRef={anchorRegistryRef}
          reducedMotion={reducedMotion}
        />
        <InteriorSnowParticles
          theme={theme}
          quality={quality}
          shakePulse={shakePulse}
          settlePulse={settlePulse}
          reducedMotion={reducedMotion}
        />
      </SnowGlobe>

      <CameraDirector
        experienceState={experienceState}
        reducedMotion={reducedMotion}
        controlsPaused={paused}
        turnCommand={turnCommand}
        isPublicSampleDemo={isPublicSampleDemo}
        eligibleDemoMemoryIds={eligibleDemoMemoryIds}
        anchorRegistryRef={anchorRegistryRef}
        cameraYawRef={cameraYawRef}
        originProjectorRef={originProjectorRef}
        onDragStateChange={onDragStateChange}
        onPointerOverPropChange={onPointerOverPropChange}
        onHoverPropChange={setHoveredProp}
        onDirectPropSelect={onDirectPropSelect}
        onTurnedAwayChange={onTurnedAwayChange}
        onUserInteracted={onUserInteracted}
        onBriskRelease={() => setSettlePulse((n) => n + 1)}
      />
    </>
  );
}

export default function GlobeCanvas(props: GlobeCanvasProps) {
  const maxDpr = getDprCapForQuality(props.quality);
  const [dragging, setDragging] = useState(false);
  const [overProp, setOverProp] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const isAnimatingAction =
    props.experienceState === 'shuffling' ||
    props.experienceState === 'memory-arrival' ||
    props.activeCueProp !== null ||
    props.idleGiftGlintActive;

  const demandOnly =
    tabHidden ||
    props.paused ||
    (props.reducedMotion && !isAnimatingAction && !dragging);

  const stageClass = useMemo(() => {
    const parts = ['globe-stage'];
    parts.push(props.ready ? 'is-ready' : 'is-loading');
    if (props.reducedMotion) parts.push('is-reduced');
    if (dragging) parts.push('is-dragging');
    else if (overProp) parts.push('is-over-prop');
    return parts.join(' ');
  }, [props.ready, props.reducedMotion, dragging, overProp]);

  return (
    <WebGLErrorBoundary onError={props.onWebGLFailure}>
      <div
        className={stageClass}
        aria-hidden="true"
        data-testid="webgl-globe-stage"
      >
        <Canvas
          frameloop={demandOnly ? 'demand' : 'always'}
          shadows={props.quality !== 'low'}
          dpr={[1, maxDpr]}
          camera={{ position: [0, 1.35, 8.6], fov: 32, near: 0.1, far: 45 }}
          gl={{
            antialias: props.quality !== 'low',
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              props.onWebGLFailure();
            });
            gl.domElement.addEventListener('webglcontextrestored', () => {
              props.onWebGLRestored?.();
            });
          }}
        >
          <SceneContents
            {...props}
            onDragStateChange={setDragging}
            onPointerOverPropChange={setOverProp}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
