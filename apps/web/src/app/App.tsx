import { resolvePermissions } from '@keepsake/shared';
import {
  Archive,
  Images,
  ImagePlus,
  Info,
  QrCode,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  detectWebGLSupport,
  usePrefersReducedMotion,
} from '../accessibility/hooks';
import { ArchiveShelf } from '../components/ArchiveShelf';
import { CreateEventModal } from '../components/CreateEventModal';
import { Fallback2DGlobe } from '../components/Fallback2DGlobe';
import { GalleryOverlay } from '../components/GalleryOverlay';
import { HostPanel } from '../components/HostPanel';
import { InfoModal } from '../components/InfoModal';
import { MemoryRevealModal } from '../components/MemoryRevealModal';
import { ShareCard } from '../components/ShareCard';
import { MemoryArrivalOverlay, UploadSheet } from '../components/UploadSheet';
import { subscribeToPhysicalShake } from '../motion/shakeDetector';
import { useKeepsakeStore } from '../states/store';
import { resolveTheme } from '../themes/registry';

const LazyGlobeCanvas = lazy(() => import('../experience/GlobeCanvas'));

export function App() {
  const reducedMotion = usePrefersReducedMotion();
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() =>
    detectWebGLSupport()
  );
  const [webglReady, setWebglReady] = useState(false);

  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const archiveContext = useKeepsakeStore((s) => s.archiveContext);
  const selectedMemoryId = useKeepsakeStore((s) => s.selectedMemoryId);
  const arrivingMemoryId = useKeepsakeStore((s) => s.arrivingMemoryId);
  const shakePulse = useKeepsakeStore((s) => s.shakePulse);
  const arrivalPulse = useKeepsakeStore((s) => s.arrivalPulse);
  const quality = useKeepsakeStore((s) => s.quality);
  const audioEnabled = useKeepsakeStore((s) => s.audioEnabled);
  const currentCarol = useKeepsakeStore((s) => s.currentCarol);
  const motionStatus = useKeepsakeStore((s) => s.motionStatus);
  const errorMessage = useKeepsakeStore((s) => s.errorMessage);
  const toastMessage = useKeepsakeStore((s) => s.toastMessage);
  const toastActionMemoryId = useKeepsakeStore((s) => s.toastActionMemoryId);
  const liveAnnouncement = useKeepsakeStore((s) => s.liveAnnouncement);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);

  const loadFromHash = useKeepsakeStore((s) => s.loadFromHash);
  const refreshMemories = useKeepsakeStore((s) => s.refreshMemories);
  const openUpload = useKeepsakeStore((s) => s.openUpload);
  const triggerShake = useKeepsakeStore((s) => s.triggerShake);
  const selectMemory = useKeepsakeStore((s) => s.selectMemory);
  const openGallery = useKeepsakeStore((s) => s.openGallery);
  const openShare = useKeepsakeStore((s) => s.openShare);
  const openArchive = useKeepsakeStore((s) => s.openArchive);
  const toggleAudio = useKeepsakeStore((s) => s.toggleAudio);
  const nextCarol = useKeepsakeStore((s) => s.nextCarol);
  const clearToast = useKeepsakeStore((s) => s.clearToast);
  const enablePhysicalShake = useKeepsakeStore((s) => s.enablePhysicalShake);
  const degradeQuality = useKeepsakeStore((s) => s.degradeQuality);
  const setHostPanelOpen = useKeepsakeStore((s) => s.setHostPanelOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const setInfoModalOpen = useKeepsakeStore((s) => s.setInfoModalOpen);
  const handleEscape = useKeepsakeStore((s) => s.handleEscape);

  const theme = useMemo(() => resolveTheme(event?.themeId), [event?.themeId]);
  const permissions = useMemo(
    () => resolvePermissions(event?.role ?? null, event?.uploadsOpen ?? false),
    [event?.role, event?.uploadsOpen]
  );

  // Sync URL hash capability route on mount & hashchange
  useEffect(() => {
    void loadFromHash(window.location.hash);
    const onHashChange = () => {
      void loadFromHash(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [loadFromHash]);

  // Update document title gracefully for the active edition
  useEffect(() => {
    document.title = event
      ? `${event.title} (${event.year}) · Keepsake`
      : 'Keepsake · Snowglobe Shuffle';
  }, [event]);

  // Global Escape handler returning naturally toward globe-idle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleEscape(reducedMotion);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEscape, reducedMotion]);

  // Visibility-aware metadata polling every 12 seconds in shared mode (paused when tab hidden)
  useEffect(() => {
    if (runtimeMode !== 'shared' || !event || !activeToken) return;
    let timer: number | null = null;

    const tick = () => {
      if (document.visibilityState === 'visible') {
        void refreshMemories();
      }
    };

    timer = window.setInterval(tick, 12_000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshMemories();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [runtimeMode, event, activeToken, refreshMemories]);

  // Physical shake sensor listener when supported/granted
  useEffect(() => {
    if (motionStatus !== 'granted' && motionStatus !== 'ready') return;
    return subscribeToPhysicalShake(() => {
      triggerShake(reducedMotion);
    });
  }, [motionStatus, triggerShake, reducedMotion]);

  const showPrimaryDock =
    experienceState === 'globe-idle' ||
    experienceState === 'shuffling' ||
    experienceState === 'memory-arrival';

  const yearDisplay = event?.year ?? 2026;
  const visibleMemoryCount = memories.filter((m) => !m.hidden).length;

  return (
    <div className="keepsake-viewport">
      {/* Subtle handmade paper texture overlay */}
      <div className="paper-grain" aria-hidden="true" />

      {/* Top corner minimal branding & peripheral icon controls */}
      <header className="top-bar">
        <div className="brand-corner">
          <h1 className="wordmark">
            Keepsake <span className="wordmark-year">{yearDisplay}</span>
          </h1>
          {event && (
            <p className="edition-caption" data-testid="event-title-display">
              {event.title}
              {!event.uploadsOpen && (
                <span className="sealed-dot" title="Uploads closed">
                  {' '}
                  · Sealed
                </span>
              )}
            </p>
          )}
        </div>

        <nav className="corner-controls" aria-label="Experience controls">
          {archiveContext && experienceState !== 'archive' && (
            <button
              type="button"
              className="corner-icon-btn"
              onClick={() => void openArchive(reducedMotion)}
              aria-label="Open yearly archive"
              title="Yearly archive"
              data-testid="open-archive-button"
            >
              <Archive size={17} />
            </button>
          )}

          {permissions.canManageEvent && (
            <button
              type="button"
              className="corner-icon-btn"
              onClick={() => setHostPanelOpen(true)}
              aria-label="Open host controls"
              title="Host controls"
              data-testid="open-host-panel-button"
            >
              <SlidersHorizontal size={17} />
            </button>
          )}

          {audioEnabled && (
            <button
              type="button"
              className="corner-icon-btn"
              onClick={nextCarol}
              aria-label={`Next Christmas carol (now playing ${currentCarol})`}
              title={`Now playing: ${currentCarol} · Skip to next carol`}
              data-testid="next-carol-button"
            >
              <SkipForward size={15} />
            </button>
          )}

          <button
            type="button"
            className="corner-icon-btn"
            onClick={toggleAudio}
            aria-label={audioEnabled ? 'Mute Christmas music box' : 'Play Christmas music box'}
            aria-pressed={audioEnabled}
            title={
              audioEnabled
                ? `Mute music box (${currentCarol})`
                : 'Play Christmas music box'
            }
            data-testid="audio-toggle-button"
          >
            {audioEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>

          <button
            type="button"
            className="corner-icon-btn"
            onClick={() => setInfoModalOpen(true)}
            aria-label="About Keepsake and settings"
            title="About Keepsake"
            data-testid="info-button"
          >
            <Info size={17} />
          </button>
        </nav>
      </header>

      {/* Main visual stage: single centerpiece snow globe (instant 2D preview crossfading into 3D WebGL on first frame) */}
      <main className="centerpiece-main">
        {(!webglAvailable || !webglReady) && (
          <Fallback2DGlobe
            year={yearDisplay}
            memories={memories}
            activeToken={activeToken}
            experienceState={experienceState}
            shakePulse={shakePulse}
            reducedMotion={reducedMotion}
            onSelectMemory={selectMemory}
          />
        )}

        {webglAvailable && (
          <Suspense fallback={null}>
            <LazyGlobeCanvas
              year={yearDisplay}
              theme={theme}
              quality={quality}
              experienceState={experienceState}
              memories={memories}
              activeToken={activeToken}
              selectedMemoryId={selectedMemoryId}
              arrivingMemoryId={arrivingMemoryId}
              shakePulse={shakePulse}
              arrivalPulse={arrivalPulse}
              reducedMotion={reducedMotion}
              ready={webglReady}
              onSelectMemory={selectMemory}
              onDegradeQuality={degradeQuality}
              onFirstFrame={() => setWebglReady(true)}
              onWebGLFailure={() => {
                setWebglReady(false);
                setWebglAvailable(false);
              }}
            />
          </Suspense>
        )}

        {/* Non-revealing error state when a capability link is invalid or expired */}
        {experienceState === 'error' && (
          <div className="error-card-overlay" role="alert" data-testid="invalid-link-error">
            <div className="frosted-dialog error-dialog">
              <h2 className="dialog-title">Keepsake unavailable</h2>
              <p className="info-copy">
                {errorMessage ??
                  'This Keepsake link could not be opened. Please check the link or ask your host.'}
              </p>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => {
                    window.location.hash = '#/';
                  }}
                >
                  Return home
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Welcoming action when in Shared production mode at bare root URL */}
        {runtimeMode === 'shared' && !event && experienceState === 'globe-idle' && (
          <div className="welcome-pill-wrap">
            <button
              type="button"
              className="primary-btn welcome-cta"
              onClick={() => setCreateModalOpen(true)}
              data-testid="welcome-create-button"
            >
              <Sparkles size={16} />
              <span>Create a 2026 Keepsake</span>
            </button>
          </div>
        )}

        {/* Subtle bottom floating control dock */}
        {showPrimaryDock && event && (
          <div className="dock-container">
            {motionStatus === 'needs-permission' && (
              <button
                type="button"
                className="motion-enable-chip"
                onClick={() => void enablePhysicalShake()}
                data-testid="enable-phone-shake-button"
              >
                <Smartphone size={13} aria-hidden="true" />
                <span>Enable phone shake</span>
              </button>
            )}

            {visibleMemoryCount === 0 &&
              permissions.canContribute &&
              experienceState === 'globe-idle' && (
                <p className="globe-whisper-hint">
                  Drag to turn · Tap <strong>Add Memory</strong> to place a photo inside
                </p>
              )}

            <div
              className="floating-dock"
              role="toolbar"
              aria-label="Snow globe actions"
            >
              {permissions.canContribute && (
                <button
                  type="button"
                  className="dock-btn dock-btn-primary"
                  onClick={openUpload}
                  disabled={
                    experienceState === 'shuffling' ||
                    experienceState === 'memory-arrival'
                  }
                  data-testid="dock-add-memory"
                >
                  <ImagePlus size={17} aria-hidden="true" />
                  <span>Add Memory</span>
                </button>
              )}

              <button
                type="button"
                className="dock-btn"
                onClick={() => triggerShake(reducedMotion)}
                disabled={
                  experienceState === 'shuffling' ||
                  experienceState === 'memory-arrival'
                }
                data-testid="dock-shake"
              >
                <Sparkles size={17} aria-hidden="true" />
                <span>Shake</span>
              </button>

              <button
                type="button"
                className="dock-btn"
                onClick={() => openGallery(reducedMotion)}
                disabled={
                  experienceState === 'shuffling' ||
                  experienceState === 'memory-arrival'
                }
                data-testid="dock-gallery"
              >
                <Images size={17} aria-hidden="true" />
                <span>
                  Gallery
                  {visibleMemoryCount > 0 && (
                    <span
                      className="dock-count"
                      aria-label={`${visibleMemoryCount} ${visibleMemoryCount === 1 ? 'memory' : 'memories'}`}
                    >
                      {visibleMemoryCount}
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                className="dock-btn"
                onClick={() => openShare(reducedMotion)}
                disabled={
                  experienceState === 'shuffling' ||
                  experienceState === 'memory-arrival'
                }
                data-testid="dock-share"
              >
                <QrCode size={17} aria-hidden="true" />
                <span>Share</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Overlays & animated views */}
      <MemoryArrivalOverlay reducedMotion={reducedMotion} />
      <UploadSheet
        open={
          experienceState === 'upload-select' ||
          experienceState === 'upload-processing' ||
          experienceState === 'uploading'
        }
        reducedMotion={reducedMotion}
      />
      <MemoryRevealModal reducedMotion={reducedMotion} />
      <GalleryOverlay reducedMotion={reducedMotion} />
      <ShareCard reducedMotion={reducedMotion} />
      <ArchiveShelf reducedMotion={reducedMotion} />
      <HostPanel />
      <CreateEventModal />
      <InfoModal reducedMotion={reducedMotion} />

      {/* Quiet floating toast (with optional direct View action right after adding a photo) */}
      {toastMessage && (
        <div className="toast-pill" role="status" aria-live="polite">
          <span>{toastMessage}</span>
          {toastActionMemoryId && (
            <button
              type="button"
              className="toast-action-btn"
              onClick={() => {
                const id = toastActionMemoryId;
                clearToast();
                selectMemory(id);
              }}
            >
              View
            </button>
          )}
        </div>
      )}

      {/* Screen-reader live region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
    </div>
  );
}
