import { resolvePermissions } from '@keepsake/shared';
import {
  Archive,
  ImagePlus,
  Images,
  Info,
  QrCode,
  RotateCcw,
  RotateCw,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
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
import { resolvePublicAssetUrl } from '../demo/sampleMemories';
import type { RotateCommand } from '../experience/CameraDirector';
import { ROTATE_BUTTON_STEP_RAD } from '../experience/framing';
import { subscribeToPhysicalShake } from '../motion/shakeDetector';
import { useKeepsakeStore } from '../states/store';
import { resolveTheme } from '../themes/registry';

const LazyGlobeCanvas = lazy(() => import('../experience/GlobeCanvas'));

export function App() {
  const systemReducedMotion = usePrefersReducedMotion();
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() =>
    detectWebGLSupport()
  );
  const [webglReady, setWebglReady] = useState(false);
  const [posterDismissed, setPosterDismissed] = useState(false);
  const [rotateCommand, setRotateCommand] = useState<RotateCommand | null>(null);

  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const event = useKeepsakeStore((s) => s.event);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const archiveContext = useKeepsakeStore((s) => s.archiveContext);
  const selectedMemoryId = useKeepsakeStore((s) => s.selectedMemoryId);
  const arrivingMemoryId = useKeepsakeStore((s) => s.arrivingMemoryId);
  const shufflingMemoryId = useKeepsakeStore((s) => s.shufflingMemoryId);
  const shakeStartTime = useKeepsakeStore((s) => s.shakeStartTime);
  const shakePulse = useKeepsakeStore((s) => s.shakePulse);
  const arrivalPulse = useKeepsakeStore((s) => s.arrivalPulse);
  const quality = useKeepsakeStore((s) => s.quality);
  const userReducedMotion = useKeepsakeStore((s) => s.userReducedMotion);
  const hasRotatedGlobe = useKeepsakeStore((s) => s.hasRotatedGlobe);
  const audioEnabled = useKeepsakeStore((s) => s.audioEnabled);
  const currentCarol = useKeepsakeStore((s) => s.currentCarol);
  const motionStatus = useKeepsakeStore((s) => s.motionStatus);
  const createModalOpen = useKeepsakeStore((s) => s.createModalOpen);
  const infoModalOpen = useKeepsakeStore((s) => s.infoModalOpen);
  const hostPanelOpen = useKeepsakeStore((s) => s.hostPanelOpen);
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
  const markGlobeRotated = useKeepsakeStore((s) => s.markGlobeRotated);
  const clearToast = useKeepsakeStore((s) => s.clearToast);
  const enablePhysicalShake = useKeepsakeStore((s) => s.enablePhysicalShake);
  const degradeQuality = useKeepsakeStore((s) => s.degradeQuality);
  const setHostPanelOpen = useKeepsakeStore((s) => s.setHostPanelOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const setInfoModalOpen = useKeepsakeStore((s) => s.setInfoModalOpen);
  const handleEscape = useKeepsakeStore((s) => s.handleEscape);

  const reducedMotion = systemReducedMotion || userReducedMotion;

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

  // Remove first-paint poster DOM node cleanly after its 220ms fade-out completes
  useEffect(() => {
    if (!webglAvailable || !webglReady) {
      setPosterDismissed(false);
      return;
    }
    if (reducedMotion) {
      setPosterDismissed(true);
      return;
    }
    const timer = window.setTimeout(() => setPosterDismissed(true), 280);
    return () => window.clearTimeout(timer);
  }, [webglAvailable, webglReady, reducedMotion]);

  // Update document title gracefully for the active edition
  useEffect(() => {
    document.title = event
      ? `${event.title} (${event.year}) · Keepsake`
      : 'Keepsake 2026 · Snowglobe Shuffle';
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

  // Visibility-aware metadata polling every 12 seconds in shared mode (strictly off during public sample demo)
  useEffect(() => {
    if (runtimeMode !== 'shared' || isPublicSampleDemo || !event || !activeToken) {
      return;
    }
    const tick = () => {
      if (document.visibilityState === 'visible') {
        void refreshMemories();
      }
    };
    const timer = window.setInterval(tick, 12_000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshMemories();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [runtimeMode, isPublicSampleDemo, event, activeToken, refreshMemories]);

  // Pause physical shake while any modal/dialog or photo viewer is open
  const anyOverlayOpen =
    createModalOpen ||
    infoModalOpen ||
    hostPanelOpen ||
    experienceState === 'memory-reveal' ||
    experienceState === 'upload-select' ||
    experienceState === 'upload-processing' ||
    experienceState === 'uploading' ||
    experienceState === 'gallery' ||
    experienceState === 'archive';

  useEffect(() => {
    if (anyOverlayOpen) return;
    if (motionStatus !== 'granted' && motionStatus !== 'ready') return;
    return subscribeToPhysicalShake(() => {
      triggerShake(reducedMotion, {
        directFallback: !webglAvailable || !webglReady,
      });
    });
  }, [
    anyOverlayOpen,
    motionStatus,
    triggerShake,
    reducedMotion,
    webglAvailable,
    webglReady,
  ]);

  const issueRotate = useCallback((direction: -1 | 1) => {
    setRotateCommand((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      deltaYaw: direction * ROTATE_BUTTON_STEP_RAD,
    }));
  }, []);

  const handleRotateKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      issueRotate(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      issueRotate(1);
    }
  };

  const handleShakePress = () => {
    triggerShake(reducedMotion, {
      directFallback: !webglAvailable || !webglReady,
    });
  };

  const showPrimaryStageControls =
    experienceState === 'globe-idle' ||
    experienceState === 'shuffling' ||
    experienceState === 'memory-arrival';

  const yearDisplay = event?.year ?? 2026;
  const visibleMemoryCount = memories.filter((m) => !m.hidden).length;
  const controlsDisabled =
    experienceState === 'shuffling' || experienceState === 'memory-arrival';

  const desktopBackdropUrl = resolvePublicAssetUrl('art/blue-hour-desktop.webp');
  const mobileBackdropUrl = resolvePublicAssetUrl('art/blue-hour-mobile.webp');

  return (
    <div
      className={`keepsake-viewport ${reducedMotion ? 'is-reduced-motion' : ''}`}
    >
      {/* Full-bleed Blue Hour winter window & walnut windowsill backdrop */}
      <div className="blue-hour-backdrop" aria-hidden="true">
        <picture className="backdrop-picture">
          <source media="(max-width: 640px)" srcSet={mobileBackdropUrl} />
          <img
            src={desktopBackdropUrl}
            alt=""
            className="backdrop-art-img"
            decoding="async"
          />
        </picture>
        <div className="backdrop-vignette" />
      </div>

      {/* Top corner minimal branding & accessible 44×44 controls */}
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
              <Archive size={18} aria-hidden="true" />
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
              <SlidersHorizontal size={18} aria-hidden="true" />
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
              <SkipForward size={16} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            className="corner-icon-btn corner-sound-btn"
            onClick={toggleAudio}
            aria-label={
              audioEnabled
                ? `Mute music box (now playing ${currentCarol})`
                : 'Turn on music box sound'
            }
            aria-pressed={audioEnabled}
            title={
              audioEnabled
                ? `Sound on (${currentCarol})`
                : 'Play Christmas music box'
            }
            data-testid="audio-toggle-button"
          >
            {audioEnabled ? (
              <Volume2 size={18} aria-hidden="true" />
            ) : (
              <VolumeX size={18} aria-hidden="true" />
            )}
            <span className="corner-btn-label">
              {audioEnabled ? 'Sound on' : 'Sound'}
            </span>
          </button>

          <button
            type="button"
            className="corner-icon-btn"
            onClick={() => setInfoModalOpen(true)}
            aria-label="About Keepsake and settings"
            title="About Keepsake"
            data-testid="info-button"
          >
            <Info size={18} aria-hidden="true" />
          </button>
        </nav>
      </header>

      {/* Main hero stage: snow globe anchored above the walnut windowsill + tightly grouped actions */}
      <main className="centerpiece-main">
        <div className="hero-stage-shell">
          <div className="globe-frame-box">
            {/* Static matching first-frame poster (crossfades out cleanly once WebGL paints frame 1)
                OR interactive non-WebGL 2D fallback if WebGL is unavailable/lost */}
            {(!webglAvailable || !posterDismissed) && (
              <Fallback2DGlobe
                year={yearDisplay}
                memories={memories}
                activeToken={activeToken}
                experienceState={experienceState}
                shakePulse={shakePulse}
                reducedMotion={reducedMotion}
                isPosterOverlay={webglAvailable}
                webglReady={webglReady}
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
                  shufflingMemoryId={shufflingMemoryId}
                  shakeStartTime={shakeStartTime}
                  shakePulse={shakePulse}
                  arrivalPulse={arrivalPulse}
                  reducedMotion={reducedMotion}
                  paused={anyOverlayOpen}
                  rotateCommand={rotateCommand}
                  ready={webglReady}
                  onSelectMemory={selectMemory}
                  onUserRotated={markGlobeRotated}
                  onDegradeQuality={degradeQuality}
                  onFirstFrame={() => setWebglReady(true)}
                  onWebGLFailure={() => {
                    setWebglReady(false);
                    setWebglAvailable(false);
                  }}
                  onWebGLRestored={() => {
                    setWebglAvailable(true);
                  }}
                />
              </Suspense>
            )}
          </div>

          {/* Tightly connected hero controls placed 16–22px below the pedestal base shadow */}
          {showPrimaryStageControls && (
            <section
              className="hero-action-group"
              aria-label="Snow globe controls"
            >
              {/* Accessible rotation controls + discoverable Drag to turn hint */}
              {webglAvailable && (
                <div className="globe-turn-bar">
                  <button
                    type="button"
                    className="turn-step-btn"
                    onClick={() => issueRotate(-1)}
                    onKeyDown={handleRotateKeyDown}
                    aria-label="Rotate snow globe left"
                    title="Rotate left (Left arrow)"
                    data-testid="rotate-left-button"
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span className="sr-only">Rotate left</span>
                  </button>

                  {!hasRotatedGlobe ? (
                    <span
                      className="drag-hint-pill"
                      data-testid="drag-hint"
                    >
                      Drag to turn
                    </span>
                  ) : (
                    <span className="drag-hint-pill is-quiet">Turn globe</span>
                  )}

                  <button
                    type="button"
                    className="turn-step-btn"
                    onClick={() => issueRotate(1)}
                    onKeyDown={handleRotateKeyDown}
                    aria-label="Rotate snow globe right"
                    title="Rotate right (Right arrow)"
                    data-testid="rotate-right-button"
                  >
                    <RotateCw size={16} aria-hidden="true" />
                    <span className="sr-only">Rotate right</span>
                  </button>
                </div>
              )}

              {/* PUBLIC ARRIVAL DEMO (Shared Mode root `/`) */}
              {isPublicSampleDemo && !event && (
                <div className="public-hero-controls">
                  <p className="hero-purpose-line">
                    A snow globe for your favorite photos of 2026.
                  </p>

                  <div className="hero-cta-row">
                    <button
                      type="button"
                      className="primary-btn hero-primary-cta"
                      onClick={() => setCreateModalOpen(true)}
                      data-testid="welcome-create-button"
                    >
                      <Sparkles size={16} aria-hidden="true" />
                      <span>Create a 2026 Keepsake</span>
                    </button>

                    <button
                      type="button"
                      className="hero-secondary-cta"
                      onClick={handleShakePress}
                      disabled={controlsDisabled}
                      data-testid="demo-shake-button"
                    >
                      <Sparkles size={16} aria-hidden="true" />
                      <span>
                        {experienceState === 'shuffling'
                          ? 'Shaking…'
                          : 'Shake the demo'}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="browse-tray-link"
                    onClick={() => openGallery(reducedMotion)}
                    disabled={controlsDisabled}
                    data-testid="browse-memories-button"
                  >
                    <Images size={15} aria-hidden="true" />
                    <span>
                      Browse sample memories ({visibleMemoryCount})
                    </span>
                  </button>
                </div>
              )}

              {/* ACTIVE PRIVATE / LOCAL EVENT GLOBE */}
              {event && (
                <div className="event-hero-controls">
                  {motionStatus === 'needs-permission' && (
                    <button
                      type="button"
                      className="motion-enable-chip"
                      onClick={() => void enablePhysicalShake()}
                      data-testid="enable-phone-shake-button"
                    >
                      <Smartphone size={14} aria-hidden="true" />
                      <span>Enable phone shake</span>
                    </button>
                  )}

                  {visibleMemoryCount === 0 &&
                    experienceState === 'globe-idle' && (
                      <p className="hero-purpose-line" data-testid="empty-globe-message">
                        {permissions.canContribute
                          ? 'Your snow globe is ready — add your first memory to place it inside.'
                          : 'No memories have been placed inside this snow globe yet.'}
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
                        disabled={controlsDisabled}
                        data-testid="dock-add-memory"
                      >
                        <ImagePlus size={17} aria-hidden="true" />
                        <span>
                          {visibleMemoryCount === 0
                            ? 'Add your first memory'
                            : 'Add Memory'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      className={`dock-btn ${
                        !permissions.canContribute && visibleMemoryCount > 0
                          ? 'dock-btn-primary'
                          : ''
                      }`}
                      onClick={handleShakePress}
                      disabled={controlsDisabled}
                      data-testid="dock-shake"
                    >
                      <Sparkles size={17} aria-hidden="true" />
                      <span>
                        {experienceState === 'shuffling' ? 'Shaking…' : 'Shake'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="dock-btn"
                      onClick={() => openGallery(reducedMotion)}
                      disabled={controlsDisabled}
                      data-testid="dock-gallery"
                    >
                      <Images size={17} aria-hidden="true" />
                      <span>
                        Browse
                        {visibleMemoryCount > 0 && (
                          <span
                            className="dock-count"
                            aria-label={`${visibleMemoryCount} ${
                              visibleMemoryCount === 1 ? 'memory' : 'memories'
                            }`}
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
                      disabled={controlsDisabled}
                      data-testid="dock-share"
                    >
                      <QrCode size={17} aria-hidden="true" />
                      <span>Share</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Non-revealing error state when a capability link is invalid or expired */}
        {experienceState === 'error' && (
          <div
            className="error-card-overlay"
            role="alert"
            data-testid="invalid-link-error"
          >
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
      <InfoModal
        systemReducedMotion={systemReducedMotion}
        effectiveReducedMotion={reducedMotion}
      />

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
