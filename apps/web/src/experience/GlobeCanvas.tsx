import {
  Environment,
  Lightformer,
  PerformanceMonitor,
} from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { MemoryRecord } from '@keepsake/shared';
import type { ExperienceState } from '../states/machine';
import {
  getDprCapForQuality,
  type ThemeConfig,
  type VisualQuality,
} from '../themes/registry';
import { CameraDirector, type RotateCommand } from './CameraDirector';
import { MemoryOrbit } from './MemoryOrbit';
import { MiniatureScene } from './MiniatureScene';
import { SnowGlobe } from './SnowGlobe';
import { AmbientSnowParticles, InteriorSnowParticles } from './SnowParticles';

interface GlobeCanvasProps {
  year: number;
  theme: ThemeConfig;
  quality: VisualQuality;
  experienceState: ExperienceState;
  memories: MemoryRecord[];
  activeToken: string | null;
  selectedMemoryId: string | null;
  arrivingMemoryId: string | null;
  shufflingMemoryId: string | null;
  shakeStartTime: number | null;
  shakePulse: number;
  arrivalPulse: number;
  reducedMotion: boolean;
  /** Pauses continuous rendering & drag behind open dialogs/modals or hidden tabs. */
  paused: boolean;
  rotateCommand: RotateCommand | null;
  ready: boolean;
  onSelectMemory: (memoryId: string) => void;
  onUserRotated: () => void;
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
  memories,
  activeToken,
  selectedMemoryId,
  arrivingMemoryId,
  shufflingMemoryId,
  shakeStartTime,
  shakePulse,
  arrivalPulse,
  reducedMotion,
  paused,
  rotateCommand,
  onSelectMemory,
  onUserRotated,
  onDegradeQuality,
  onFirstFrame,
  onDragStateChange,
}: Omit<GlobeCanvasProps, 'onWebGLFailure' | 'onWebGLRestored' | 'ready'> & {
  onDragStateChange: (dragging: boolean) => void;
}) {
  const glassFadeProgress = useRef(0);
  const shareProgress = useRef(0);
  const isDraggingRef = useRef(false);

  return (
    <>
      <FirstFrameNotifier onFirstFrame={onFirstFrame} />
      <PerformanceMonitor
        ms={350}
        iterations={8}
        onDecline={() => onDegradeQuality()}
      />

      {/* Blue Hour lighting: cool winter window key from upper-left + local warm amber hearth inside cabin */}
      <ambientLight intensity={theme.lighting.ambientIntensity} color="#C8DDF2" />
      <directionalLight
        position={[-3.8, 5.2, 3.8]}
        intensity={theme.lighting.keyIntensity}
        color={theme.lighting.keyColor}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={quality === 'high' ? 1024 : 512}
        shadow-mapSize-height={quality === 'high' ? 1024 : 512}
        shadow-bias={-0.0004}
      />
      <directionalLight
        position={[3.4, 1.4, 3.8]}
        intensity={theme.lighting.fillIntensity + 0.32}
        color="#F0CFA0"
      />
      <hemisphereLight args={['#9BC0E2', '#3D261A', 0.56]} />

      {/* Self-contained procedural Blue Hour reflections (single upper-left window + soft warm room bounce) */}
      {quality !== 'low' && (
        <Environment
          resolution={quality === 'high' ? 64 : 32}
          environmentIntensity={quality === 'high' ? 0.56 : 0.42}
        >
          <Lightformer
            form="rect"
            intensity={2.6}
            color="#C9E0F7"
            scale={[5.5, 7, 1]}
            position={[-4.5, 4.2, 3.5]}
            target={[0, 0.55, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.9}
            color="#F2B66A"
            scale={[4, 3, 1]}
            position={[4.2, -0.6, 3.2]}
            target={[0, 0.4, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.7}
            color="#31495D"
            scale={[10, 5, 1]}
            position={[0, 4.5, -5]}
            target={[0, 0, 0]}
          />
        </Environment>
      )}

      {/* Distinct slower snowfall drifting outside the winter window behind the globe */}
      <AmbientSnowParticles
        theme={theme}
        quality={quality}
        reducedMotion={reducedMotion}
      />

      {/* Centerpiece Blue Hour snow globe collectible anchored on walnut sill */}
      <SnowGlobe
        year={year}
        theme={theme}
        quality={quality}
        shakePulse={shakePulse}
        reducedMotion={reducedMotion}
        glassFadeProgress={glassFadeProgress}
        shareProgress={shareProgress}
      >
        <MiniatureScene
          theme={theme}
          quality={quality}
          collapseProgress={glassFadeProgress}
          arrivalPulse={arrivalPulse}
          shakePulse={shakePulse}
          reducedMotion={reducedMotion}
        />
        <MemoryOrbit
          memories={memories}
          token={activeToken}
          theme={theme}
          quality={quality}
          selectedMemoryId={selectedMemoryId}
          arrivingMemoryId={arrivingMemoryId}
          shufflingMemoryId={shufflingMemoryId}
          shakeStartTime={shakeStartTime}
          isShuffling={experienceState === 'shuffling'}
          isDraggingRef={isDraggingRef}
          constellationProgress={glassFadeProgress}
          reducedMotion={reducedMotion}
          onSelectMemory={onSelectMemory}
        />
        <InteriorSnowParticles
          theme={theme}
          quality={quality}
          shakePulse={shakePulse}
          fadeProgress={glassFadeProgress}
          reducedMotion={reducedMotion}
        />
      </SnowGlobe>

      <CameraDirector
        experienceState={experienceState}
        reducedMotion={reducedMotion}
        controlsPaused={paused}
        rotateCommand={rotateCommand}
        isDraggingRef={isDraggingRef}
        onDragStateChange={onDragStateChange}
        onUserRotated={onUserRotated}
        glassFadeProgress={glassFadeProgress}
        shareProgress={shareProgress}
      />
    </>
  );
}

export default function GlobeCanvas(props: GlobeCanvasProps) {
  const maxDpr = getDprCapForQuality(props.quality);
  const [dragging, setDragging] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Suspend continuous R3F loop when tab is hidden, behind modals, or in reduced-motion idle
  const isAnimatingAction =
    props.experienceState === 'shuffling' ||
    props.experienceState === 'memory-arrival' ||
    props.experienceState === 'gallery-transition' ||
    props.experienceState === 'share-transition' ||
    props.experienceState === 'archive-transition';

  const demandOnly =
    tabHidden ||
    props.paused ||
    (props.reducedMotion && !isAnimatingAction && !dragging);

  return (
    <WebGLErrorBoundary onError={props.onWebGLFailure}>
      <div
        className={`globe-stage ${props.ready ? 'is-ready' : 'is-loading'} ${
          props.reducedMotion ? 'is-reduced' : ''
        } ${dragging ? 'is-dragging' : ''}`}
        aria-hidden="true"
        data-testid="webgl-globe-stage"
      >
        <Canvas
          frameloop={demandOnly ? 'demand' : 'always'}
          shadows={props.quality !== 'low'}
          dpr={[1, maxDpr]}
          camera={{ position: [2.5, 1.55, 6.8], fov: 34, near: 0.1, far: 45 }}
          gl={{
            antialias: props.quality !== 'low',
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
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
          <SceneContents {...props} onDragStateChange={setDragging} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
