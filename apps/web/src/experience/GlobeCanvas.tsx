import {
  ContactShadows,
  Environment,
  Lightformer,
  PerformanceMonitor,
} from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Component, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import type { MemoryRecord } from '@keepsake/shared';
import type { ExperienceState } from '../states/machine';
import type { ThemeConfig, VisualQuality } from '../themes/registry';
import { CameraDirector } from './CameraDirector';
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
  shakePulse: number;
  arrivalPulse: number;
  reducedMotion: boolean;
  ready: boolean;
  onSelectMemory: (memoryId: string) => void;
  onDegradeQuality: () => void;
  onWebGLFailure: () => void;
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
  shakePulse,
  arrivalPulse,
  reducedMotion,
  onSelectMemory,
  onDegradeQuality,
  onFirstFrame,
}: Omit<GlobeCanvasProps, 'onWebGLFailure' | 'ready'>) {
  const glassFadeProgress = useRef(0);
  const shareProgress = useRef(0);

  return (
    <>
      <FirstFrameNotifier onFirstFrame={onFirstFrame} />
      <PerformanceMonitor
        ms={350}
        iterations={8}
        onDecline={() => onDegradeQuality()}
      />

      {/* Warm studio key + crisp cool alpine fill lighting */}
      <ambientLight intensity={theme.lighting.ambientIntensity} color="#FFF9F0" />
      <directionalLight
        position={[3.8, 5.4, 4.2]}
        intensity={theme.lighting.keyIntensity}
        color={theme.lighting.keyColor}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={quality === 'high' ? 1024 : 512}
        shadow-mapSize-height={quality === 'high' ? 1024 : 512}
        shadow-bias={-0.0004}
      />
      <directionalLight
        position={[-4.2, 2.4, -2.5]}
        intensity={theme.lighting.fillIntensity}
        color={theme.lighting.fillColor}
      />
      <hemisphereLight args={['#FFFDF8', '#D8CEC0', 0.45]} />

      {/* Self-contained procedural studio reflections for crystal glass & antique brass (zero external CDN fetches) */}
      <Environment resolution={64} environmentIntensity={0.42}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#FFF7E8"
          scale={[6, 6, 1]}
          position={[-4, 4, 4]}
          target={[0, 0.4, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.3}
          color="#FFE3B8"
          scale={5}
          position={[4, 2.5, 3]}
          target={[0, 0.4, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#E5EEF8"
          scale={[8, 4, 1]}
          position={[0, 5, -4]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Sparse exterior snowfall on the warm parchment canvas */}
      <AmbientSnowParticles
        theme={theme}
        quality={quality}
        reducedMotion={reducedMotion}
      />

      {/* Centerpiece snow globe collectible */}
      <SnowGlobe
        year={year}
        theme={theme}
        quality={quality}
        glassFadeProgress={glassFadeProgress}
        shareProgress={shareProgress}
      >
        <MiniatureScene
          theme={theme}
          quality={quality}
          collapseProgress={glassFadeProgress}
          arrivalPulse={arrivalPulse}
          reducedMotion={reducedMotion}
        />
        <MemoryOrbit
          memories={memories}
          token={activeToken}
          theme={theme}
          quality={quality}
          selectedMemoryId={selectedMemoryId}
          arrivingMemoryId={arrivingMemoryId}
          isShuffling={experienceState === 'shuffling'}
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

      {/* Soft grounded studio contact shadow baked once beneath the walnut base */}
      {quality !== 'low' &&
      experienceState !== 'share' &&
      experienceState !== 'share-transition' &&
      experienceState !== 'gallery' &&
      experienceState !== 'gallery-transition' ? (
        <ContactShadows
          position={[0, -1.24, 0]}
          frames={1}
          resolution={256}
          opacity={0.26}
          scale={8.2}
          blur={2.8}
          far={3.6}
          color="#3A281C"
        />
      ) : null}

      <CameraDirector
        experienceState={experienceState}
        reducedMotion={reducedMotion}
        glassFadeProgress={glassFadeProgress}
        shareProgress={shareProgress}
      />
    </>
  );
}

export default function GlobeCanvas(props: GlobeCanvasProps) {
  const maxDpr = props.quality === 'high' ? 2 : props.quality === 'medium' ? 1.5 : 1;

  return (
    <WebGLErrorBoundary onError={props.onWebGLFailure}>
      <div
        className={`globe-stage ${props.ready ? 'is-ready' : 'is-loading'}`}
        aria-hidden="true"
        data-testid="webgl-globe-stage"
      >
        <Canvas
          shadows={props.quality !== 'low'}
          dpr={[1, maxDpr]}
          camera={{ position: [0, 1.15, 7.55], fov: 36, near: 0.1, far: 45 }}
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
          }}
        >
          <SceneContents {...props} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
