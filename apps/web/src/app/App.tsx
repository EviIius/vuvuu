import { computeLitEaveBulbCount, resolvePermissions } from '@keepsake/shared';
import {
  Archive,
  Eye,
  Info,
  Mail,
  RotateCcw,
  RotateCw,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  detectWebGLSupport,
  usePrefersReducedMotion,
} from '../accessibility/hooks';
import { ArchiveShelf } from '../components/ArchiveShelf';
import { CreateEventModal } from '../components/CreateEventModal';
import { EmergingPrintOverlay } from '../components/EmergingPrintOverlay';
import { Fallback2DGlobe } from '../components/Fallback2DGlobe';
import { GalleryOverlay } from '../components/GalleryOverlay';
import { GiftNoteModal, hasGiftNote } from '../components/GiftNoteCard';
import { HostPanel } from '../components/HostPanel';
import { InfoModal } from '../components/InfoModal';
import { MemoryRevealModal } from '../components/MemoryRevealModal';
import { ShareCard } from '../components/ShareCard';
import { SlideshowOverlay } from '../components/SlideshowOverlay';
import { UploadSheet } from '../components/UploadSheet';
import {
  PUBLIC_SAMPLE_MEMORIES,
  resolvePublicAssetUrl,
} from '../demo/sampleMemories';
import type {
  GlobeTurnCommand,
  OriginProjector,
} from '../experience/CameraDirector';
import { ROTATE_BUTTON_STEP_RAD } from '../experience/framing';
import type { PropHitResult } from '../experience/propDiscovery';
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
  const [turnCommand, setTurnCommand] = useState<GlobeTurnCommand | null>(null);
  const [isTurnedAway, setIsTurnedAway] = useState(false);
  const [idleGiftGlintActive, setIdleGiftGlintActive] = useState(false);

  const originProjectorRef = useRef<OriginProjector | null>(null);
  const rotateLeftBtnRef = useRef<HTMLButtonElement | null>(null);
  const frontViewBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasUserInteractedRef = useRef(false);

  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const event = useKeepsakeStore((s) => s.event);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const archiveContext = useKeepsakeStore((s) => s.archiveContext);
  const guestPreviewOrigin = useKeepsakeStore((s) => s.guestPreviewOrigin);
  const activeCueProp = useKeepsakeStore((s) => s.activeCueProp);
  const emergingPrintSpec = useKeepsakeStore((s) => s.emergingPrintSpec);
  const shakePulse = useKeepsakeStore((s) => s.shakePulse);
  const arrivalPulse = useKeepsakeStore((s) => s.arrivalPulse);
  const plaqueGlintPulse = useKeepsakeStore((s) => s.plaqueGlintPulse);
  const quality = useKeepsakeStore((s) => s.quality);
  const userReducedMotion = useKeepsakeStore((s) => s.userReducedMotion);
  const audioEnabled = useKeepsakeStore((s) => s.audioEnabled);
  const currentCarol = useKeepsakeStore((s) => s.currentCarol);
  const motionStatus = useKeepsakeStore((s) => s.motionStatus);
  const createModalOpen = useKeepsakeStore((s) => s.createModalOpen);
  const infoModalOpen = useKeepsakeStore((s) => s.infoModalOpen);
  const hostPanelOpen = useKeepsakeStore((s) => s.hostPanelOpen);
  const giftNoteOpen = useKeepsakeStore((s) => s.giftNoteOpen);
  const newArrivalsNotice = useKeepsakeStore((s) => s.newArrivalsNotice);
  const errorMessage = useKeepsakeStore((s) => s.errorMessage);
  const toastMessage = useKeepsakeStore((s) => s.toastMessage);
  const toastActionMemoryId = useKeepsakeStore((s) => s.toastActionMemoryId);
  const liveAnnouncement = useKeepsakeStore((s) => s.liveAnnouncement);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);

  const loadFromHash = useKeepsakeStore((s) => s.loadFromHash);
  const refreshMemories = useKeepsakeStore((s) => s.refreshMemories);
  const openUpload = useKeepsakeStore((s) => s.openUpload);
  const triggerShake = useKeepsakeStore((s) => s.triggerShake);
  const triggerDirectPropReveal = useKeepsakeStore((s) => s.triggerDirectPropReveal);
  const selectMemory = useKeepsakeStore((s) => s.selectMemory);
  const openGallery = useKeepsakeStore((s) => s.openGallery);
  const openShare = useKeepsakeStore((s) => s.openShare);
  const openArchive = useKeepsakeStore((s) => s.openArchive);
  const exitGuestPreview = useKeepsakeStore((s) => s.exitGuestPreview);
  const toggleAudio = useKeepsakeStore((s) => s.toggleAudio);
  const nextCarol = useKeepsakeStore((s) => s.nextCarol);
  const markGlobeRotated = useKeepsakeStore((s) => s.markGlobeRotated);
  const clearToast = useKeepsakeStore((s) => s.clearToast);
  const enablePhysicalShake = useKeepsakeStore((s) => s.enablePhysicalShake);
  const degradeQuality = useKeepsakeStore((s) => s.degradeQuality);
  const setHostPanelOpen = useKeepsakeStore((s) => s.setHostPanelOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const setInfoModalOpen = useKeepsakeStore((s) => s.setInfoModalOpen);
  const setGiftNoteOpen = useKeepsakeStore((s) => s.setGiftNoteOpen);
  const handleEscape = useKeepsakeStore((s) => s.handleEscape);

  const reducedMotion = systemReducedMotion || userReducedMotion;
  const theme = useMemo(() => resolveTheme(event?.themeId), [event?.themeId]);
  const permissions = useMemo(
    () => resolvePermissions(event?.role ?? null, event?.uploadsOpen ?? false),
    [event?.role, event?.uploadsOpen]
  );

  // Any open overlay freezes continuous WebGL rendering & marks background home shell inert
  const anyOverlayOpen =
    createModalOpen ||
    infoModalOpen ||
    hostPanelOpen ||
    giftNoteOpen ||
    experienceState === 'memory-reveal' ||
    experienceState === 'upload-select' ||
    experienceState === 'upload-processing' ||
    experienceState === 'uploading' ||
    experienceState === 'gallery' ||
    experienceState === 'slideshow' ||
    experienceState === 'share' ||
    experienceState === 'archive';

  // Sync URL hash route on mount & hashchange
  useEffect(() => {
    void loadFromHash(window.location.hash);
    const onHashChange = () => {
      void loadFromHash(window.location.hash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [loadFromHash]);

  // Document title — keep gift dedication content strictly out of browser titles (Section 14.2)
  useEffect(() => {
    document.title = event
      ? `${event.title} (${event.year}) · Keepsake`
      : 'Keepsake 2026 · Snowglobe Shuffle';
  }, [event]);

  // Global Escape handler returning naturally one layer at a time
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleEscape(reducedMotion);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEscape, reducedMotion]);

  // One-time 400ms gift ribbon glint after 3.5s idle for fresh public demo visitors (Section 13.1 item 2)
  useEffect(() => {
    if (
      !isPublicSampleDemo ||
      !webglReady ||
      reducedMotion ||
      anyOverlayOpen ||
      experienceState !== 'globe-idle' ||
      hasUserInteractedRef.current
    ) {
      return;
    }
    let clearTimer: number | null = null;
    const startTimer = window.setTimeout(() => {
      if (hasUserInteractedRef.current) return;
      hasUserInteractedRef.current = true;
      setIdleGiftGlintActive(true);
      clearTimer = window.setTimeout(() => {
        setIdleGiftGlintActive(false);
      }, 420);
    }, 3500);

    return () => {
      window.clearTimeout(startTimer);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [isPublicSampleDemo, webglReady, reducedMotion, anyOverlayOpen, experienceState]);

  // Suppress idle glint immediately when any overlay opens or interaction happens
  const noteUserInteraction = useCallback(() => {
    hasUserInteractedRef.current = true;
    setIdleGiftGlintActive(false);
  }, []);

  useEffect(() => {
    if (anyOverlayOpen) {
      noteUserInteraction();
    }
  }, [anyOverlayOpen, noteUserInteraction]);

  // Visibility-aware background metadata polling every 12s in shared mode (strictly off during public demo)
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

  // Physical device shake gesture when resting on globe
  useEffect(() => {
    if (anyOverlayOpen) return;
    if (motionStatus !== 'granted' && motionStatus !== 'ready') return;
    return subscribeToPhysicalShake(() => {
      noteUserInteraction();
      triggerShake(reducedMotion, {
        directFallback: !webglAvailable || !webglReady,
        originProjector: originProjectorRef.current,
      });
    });
  }, [
    anyOverlayOpen,
    motionStatus,
    triggerShake,
    reducedMotion,
    webglAvailable,
    webglReady,
    noteUserInteraction,
  ]);

  const issueStepRotate = useCallback(
    (direction: -1 | 1) => {
      noteUserInteraction();
      markGlobeRotated();
      setTurnCommand((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        kind: 'step',
        deltaYaw: direction * ROTATE_BUTTON_STEP_RAD,
      }));
    },
    [noteUserInteraction, markGlobeRotated]
  );

  const issueFrontViewReset = useCallback(() => {
    noteUserInteraction();
    // Restore focus cleanly to persistent Left arrow before "Front view" button disappears (Section 13.3)
    if (document.activeElement === frontViewBtnRef.current) {
      rotateLeftBtnRef.current?.focus({ preventScroll: true });
    }
    setTurnCommand((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      kind: 'reset',
    }));
  }, [noteUserInteraction]);

  const handleTurnedAwayChange = useCallback((turned: boolean) => {
    if (!turned && document.activeElement === frontViewBtnRef.current) {
      rotateLeftBtnRef.current?.focus({ preventScroll: true });
    }
    setIsTurnedAway(turned);
  }, []);

  const handleRotateKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      issueStepRotate(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      issueStepRotate(1);
    }
  };

  const handleShakePress = useCallback(() => {
    noteUserInteraction();
    triggerShake(reducedMotion, {
      directFallback: !webglAvailable || !webglReady,
      originProjector: originProjectorRef.current,
    });
  }, [noteUserInteraction, triggerShake, reducedMotion, webglAvailable, webglReady]);

  const handleShakeAgainFromViewer = useCallback(() => {
    // Return to the current globe angle and trigger one fresh Signature Shake (Section 8)
    useKeepsakeStore.getState().closeReveal();
    window.requestAnimationFrame(() => {
      triggerShake(reducedMotion, {
        directFallback: !webglAvailable || !webglReady,
        originProjector: originProjectorRef.current,
      });
    });
  }, [triggerShake, reducedMotion, webglAvailable, webglReady]);

  const handleDirectPropSelect = useCallback(
    (hit: PropHitResult) => {
      noteUserInteraction();
      triggerDirectPropReveal({
        memoryId: hit.memoryId,
        anchorId: hit.anchorId,
        originX: hit.screenX,
        originY: hit.screenY,
        reducedMotion,
      });
    },
    [noteUserInteraction, triggerDirectPropReveal, reducedMotion]
  );

  const yearDisplay = event?.year ?? 2026;
  const visibleMemories = useMemo(
    () => memories.filter((m) => !m.hidden),
    [memories]
  );
  const visibleMemoryCount = visibleMemories.length;
  const eligibleDemoIds = useMemo(
    () => (isPublicSampleDemo ? visibleMemories.map((m) => m.id) : []),
    [isPublicSampleDemo, visibleMemories]
  );

  // Progressive eave lights (Section 16.1: 3 steady bulbs in public demo; 0..8 threshold-based in real globes)
  const litEaveCount = isPublicSampleDemo
    ? 3
    : computeLitEaveBulbCount(visibleMemoryCount, event?.memoryCap);

  const controlsDisabled =
    experienceState === 'shuffling' || experienceState === 'memory-arrival';

  const eventHasGiftNote = Boolean(
    event &&
      hasGiftNote({
        recipient: event.giftRecipient,
        message: event.giftMessage,
        signature: event.giftSignature,
      })
  );

  // Sample print stack thumbnail URLs (wrapping rear -7°, baking front +3°)
  const sampleRearThumb = resolvePublicAssetUrl(
    PUBLIC_SAMPLE_MEMORIES[0]!.thumbPath
  );
  const sampleFrontThumb = resolvePublicAssetUrl(
    PUBLIC_SAMPLE_MEMORIES[1]!.thumbPath
  );

  const isLongEventTitle = Boolean(event && event.title.length > 26);

  return (
    <div
      className={`keepsake-viewport ${reducedMotion ? 'is-reduced-motion' : ''}`}
    >
      {/* Continuous Warm Winter Daylight studio sweep + broad pale sage right bounce + subtle peripheral fir tips (wide only) */}
      <div className="daylight-backdrop" aria-hidden="true">
        <div className="daylight-sage-bounce" />
        <div className="daylight-tabletop-warmth" />
        <div className="daylight-grain" />
        {/* Restrained out-of-focus fir needle tips at extreme lower-right corner on wide screens only (<=9% width) */}
        <svg
          className="daylight-corner-fir"
          viewBox="0 0 180 140"
          fill="none"
          aria-hidden="true"
        >
          <g opacity="0.58">
            <path
              d="M190 135 C150 112 118 98 78 90"
              stroke="#3B5B4E"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M158 118 L128 84 M144 112 L106 86 M126 105 L94 74 M112 100 L76 80 M152 122 L116 118 M132 114 L92 114"
              stroke="#2C4E41"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M188 106 C158 94 134 78 108 62"
              stroke="#4D6E61"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M164 95 L146 64 M146 84 L124 54 M130 76 L108 48"
              stroke="#385B4E"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>

      {/* Guest Preview return bar (only visible when owner explicitly clicked "Preview as guest") */}
      {guestPreviewOrigin && (
        <div className="guest-preview-banner" role="status" data-testid="guest-preview-banner">
          <Eye size={14} aria-hidden="true" />
          <span>Guest preview · {guestPreviewOrigin.roleLabel}</span>
          <button
            type="button"
            className="guest-preview-exit-btn"
            onClick={exitGuestPreview}
            data-testid="exit-guest-preview-button"
          >
            Return to owner view
          </button>
        </div>
      )}

      {/* Underlying home stage container — stays mounted, unshrunk, and inert while overlays open! */}
      <div
        className="keepsake-composition"
        aria-hidden={anyOverlayOpen || undefined}
        // @ts-expect-error React 18 forwards boolean/string inert cleanly to modern browsers
        inert={anyOverlayOpen ? '' : undefined}
      >
        {/* Minimal top bar: Keepsake 2026 wordmark left + unboxed line icons right */}
        <header className="top-bar">
          <a
            href="#/"
            className="brand-wordmark"
            aria-label={`Keepsake ${yearDisplay} home`}
          >
            <span className="wordmark-name">Keepsake</span>{' '}
            <em className="wordmark-year">{yearDisplay}</em>
          </a>

          <nav className="header-tools" aria-label="Experience controls">
            {archiveContext && experienceState !== 'archive' && (
              <button
                type="button"
                className="header-tool-btn"
                onClick={() => void openArchive(reducedMotion)}
                aria-label="Open yearly archive"
                title="Yearly archive"
                data-testid="open-archive-button"
              >
                <Archive size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}

            {permissions.canManageEvent && !guestPreviewOrigin && (
              <button
                type="button"
                className="header-tool-btn"
                onClick={() => setHostPanelOpen(true)}
                aria-label="Open host controls"
                title="Host controls"
                data-testid="open-host-panel-button"
              >
                <SlidersHorizontal size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}

            {audioEnabled && (
              <button
                type="button"
                className="header-tool-btn"
                onClick={nextCarol}
                aria-label={`Next carol (now playing ${currentCarol})`}
                title={`Next carol (${currentCarol})`}
                data-testid="next-carol-button"
              >
                <SkipForward size={17} strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="header-tool-btn header-music-btn"
              onClick={toggleAudio}
              aria-label={
                audioEnabled
                  ? `Music on, playing ${currentCarol}`
                  : 'Music off'
              }
              aria-pressed={audioEnabled}
              data-testid="audio-toggle-button"
            >
              {audioEnabled ? (
                <Volume2 size={18} strokeWidth={1.7} aria-hidden="true" />
              ) : (
                <VolumeX size={18} strokeWidth={1.7} aria-hidden="true" />
              )}
              <span className="header-music-label">
                {audioEnabled ? 'Music on' : 'Music off'}
              </span>
            </button>

            <button
              type="button"
              className="header-tool-btn"
              onClick={() => setInfoModalOpen(true)}
              aria-label="About Keepsake"
              title="About Keepsake"
              data-testid="info-button"
            >
              <Info size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </nav>
        </header>

        {/* Responsive editorial composition: Wide 2-col, Compact landscape 2-col, Portrait 1-col */}
        <main className="keepsake-main-grid">
          {/* Slot 1: Heading & editorial invitation copy */}
          <section className="invitation-head-slot">
            {isPublicSampleDemo && !event ? (
              <>
                <h1 className="hero-heading">
                  <span>A snow globe</span>
                  <em>for your photos.</em>
                </h1>
                <p className="hero-intro-body">
                  Gather your favorite photos in one globe. Share it with family and
                  friends, then shake it to reveal a memory.
                </p>
              </>
            ) : event ? (
              <>
                <h1
                  className={`hero-heading event-hero-heading ${
                    isLongEventTitle ? 'is-long-title' : ''
                  }`}
                  data-testid="event-title-display"
                >
                  <span>{event.title}</span>
                </h1>

                {eventHasGiftNote && (
                  <button
                    type="button"
                    className="gift-note-trigger-btn"
                    onClick={() => setGiftNoteOpen(true)}
                    data-testid="read-gift-note-button"
                  >
                    <Mail size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>Read the gift note</span>
                  </button>
                )}

                {visibleMemoryCount === 0 && (
                  <p className="hero-event-empty-line" data-testid="empty-globe-message">
                    {permissions.canContribute
                      ? 'Your globe is ready for its first photo.'
                      : 'Photos will appear here as they’re added.'}
                  </p>
                )}
              </>
            ) : null}
          </section>

          {/* Slot 2: Stable 3D / static snow globe stage + unboxed turn controls directly beneath shadow */}
          <section className="globe-stage-slot" aria-label="Interactive snow globe">
            <div className="globe-frame-box">
              {(!webglAvailable || !webglReady) && (
                <Fallback2DGlobe
                  year={yearDisplay}
                  experienceState={experienceState}
                  reducedMotion={reducedMotion}
                  isPosterOverlay={webglAvailable}
                  webglReady={webglReady}
                />
              )}

              {webglAvailable && (
                <Suspense fallback={null}>
                  <LazyGlobeCanvas
                    year={yearDisplay}
                    theme={theme}
                    quality={quality}
                    experienceState={experienceState}
                    isPublicSampleDemo={isPublicSampleDemo}
                    eligibleDemoMemoryIds={eligibleDemoIds}
                    litEaveCount={litEaveCount}
                    shakePulse={shakePulse}
                    arrivalPulse={arrivalPulse}
                    plaqueGlintPulse={plaqueGlintPulse}
                    activeCueProp={activeCueProp}
                    idleGiftGlintActive={idleGiftGlintActive}
                    reducedMotion={reducedMotion}
                    paused={anyOverlayOpen}
                    turnCommand={turnCommand}
                    ready={webglReady}
                    originProjectorRef={originProjectorRef}
                    onDirectPropSelect={handleDirectPropSelect}
                    onTurnedAwayChange={handleTurnedAwayChange}
                    onUserInteracted={noteUserInteraction}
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

            {/* Unboxed object control directly below shadow: ↶ Drag to turn ↷ -> Front view */}
            {webglAvailable && (
              <div className="globe-turn-bar">
                <button
                  ref={rotateLeftBtnRef}
                  type="button"
                  className="turn-arrow-btn"
                  onClick={() => issueStepRotate(-1)}
                  onKeyDown={handleRotateKeyDown}
                  aria-label="Turn snow globe left"
                  title="Turn left"
                  data-testid="rotate-left-button"
                >
                  <RotateCcw size={18} strokeWidth={1.7} aria-hidden="true" />
                </button>

                <span className="turn-center-slot">
                  {isTurnedAway ? (
                    <button
                      ref={frontViewBtnRef}
                      type="button"
                      className="front-view-reset-btn"
                      onClick={issueFrontViewReset}
                      data-testid="front-view-button"
                    >
                      Front view
                    </button>
                  ) : (
                    <span className="turn-hint-text" data-testid="drag-hint">
                      Drag to turn
                    </span>
                  )}
                </span>

                <button
                  type="button"
                  className="turn-arrow-btn"
                  onClick={() => issueStepRotate(1)}
                  onKeyDown={handleRotateKeyDown}
                  aria-label="Turn snow globe right"
                  title="Turn right"
                  data-testid="rotate-right-button"
                >
                  <RotateCw size={18} strokeWidth={1.7} aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          {/* Slot 3: Primary & secondary actions + physical two-print album link */}
          <section className="invitation-actions-slot" aria-label="Snow globe actions">
            {/* PUBLIC HOME DEMO */}
            {isPublicSampleDemo && !event && (
              <div className="public-actions-block">
                <div className="primary-action-row">
                  <button
                    type="button"
                    className="cranberry-btn hero-create-btn"
                    onClick={() => setCreateModalOpen(true)}
                    data-testid="welcome-create-button"
                  >
                    Create a globe
                  </button>

                  <button
                    type="button"
                    className="shake-underline-btn"
                    onClick={handleShakePress}
                    disabled={controlsDisabled}
                    data-testid="demo-shake-button"
                  >
                    <span>Shake the demo</span>
                  </button>
                </div>

                {/* Two offset miniature paper prints + text forming ONE button (Section 3) */}
                <button
                  type="button"
                  className="sample-stack-btn"
                  onClick={() => openGallery(reducedMotion)}
                  disabled={controlsDisabled}
                  data-testid="browse-memories-button"
                >
                  <span className="print-stack-visual" aria-hidden="true">
                    <span className="mini-print mini-print-rear">
                      <img src={sampleRearThumb} alt="" decoding="async" />
                    </span>
                    <span className="mini-print mini-print-front">
                      <img src={sampleFrontThumb} alt="" decoding="async" />
                    </span>
                  </span>
                  <span className="sample-stack-label">
                    See {visibleMemoryCount} sample{' '}
                    {visibleMemoryCount === 1 ? 'photo' : 'photos'}
                  </span>
                </button>
              </div>
            )}

            {/* REAL SHARED / LOCAL EVENT GLOBE */}
            {event && (
              <div className="event-actions-block">
                {motionStatus === 'needs-permission' && visibleMemoryCount > 0 && (
                  <button
                    type="button"
                    className="motion-enable-link"
                    onClick={() => void enablePhysicalShake()}
                    data-testid="enable-phone-shake-button"
                  >
                    <Smartphone size={14} aria-hidden="true" />
                    <span>Enable phone shake</span>
                  </button>
                )}

                <div className="primary-action-row">
                  {visibleMemoryCount === 0 ? (
                    permissions.canContribute ? (
                      <button
                        type="button"
                        className="cranberry-btn"
                        onClick={openUpload}
                        disabled={controlsDisabled}
                        data-testid="dock-add-memory"
                      >
                        Add photos
                      </button>
                    ) : null
                  ) : (
                    <>
                      <button
                        type="button"
                        className="cranberry-btn"
                        onClick={handleShakePress}
                        disabled={controlsDisabled}
                        data-testid="dock-shake"
                      >
                        Shake the globe
                      </button>

                      {permissions.canContribute && (
                        <button
                          type="button"
                          className="shake-underline-btn"
                          onClick={openUpload}
                          disabled={controlsDisabled}
                          data-testid="dock-add-memory"
                        >
                          <span>Add photos</span>
                        </button>
                      )}
                    </>
                  )}

                  {!guestPreviewOrigin && (
                    <button
                      type="button"
                      className="event-share-link"
                      onClick={() => openShare(reducedMotion)}
                      disabled={controlsDisabled}
                      data-testid="dock-share"
                    >
                      <Share2 size={15} strokeWidth={1.7} aria-hidden="true" />
                      <span>Share</span>
                    </button>
                  )}
                </div>

                {visibleMemoryCount > 0 && (
                  <div className="event-album-link-wrap">
                    <button
                      type="button"
                      className="event-see-photos-btn"
                      onClick={() => openGallery(reducedMotion)}
                      disabled={controlsDisabled}
                      data-testid="dock-gallery"
                    >
                      See {visibleMemoryCount}{' '}
                      {visibleMemoryCount === 1 ? 'photo' : 'photos'}
                    </button>
                    <p
                      className={`arrivals-quiet-notice ${
                        newArrivalsNotice ? 'is-visible' : ''
                      }`}
                      role="status"
                      aria-live="polite"
                    >
                      {newArrivalsNotice ?? '\u00A0'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Non-revealing recovery screen when a capability link is invalid or unavailable */}
      {experienceState === 'error' && (
        <div
          className="paper-backdrop"
          role="alert"
          data-testid="invalid-link-error"
        >
          <div className="paper-dialog error-paper-dialog">
            <h2 className="paper-dialog-title">Keepsake unavailable</h2>
            <p className="info-paper-copy">
              {errorMessage ??
                'This Keepsake link could not be opened. Check the link or ask your host for a fresh invitation.'}
            </p>
            <div className="paper-dialog-footer">
              <button
                type="button"
                className="cranberry-btn"
                onClick={() => {
                  window.location.hash = '#/';
                }}
              >
                Return to Keepsake
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single emerging ivory-edged paper print during Shake / Direct Prop lift */}
      <EmergingPrintOverlay spec={emergingPrintSpec} activeToken={activeToken} />

      {/* Independent fixed overlay layers (never collapse or shift the underlying 3D globe!) */}
      <UploadSheet
        open={
          experienceState === 'upload-select' ||
          experienceState === 'upload-processing' ||
          experienceState === 'uploading'
        }
        reducedMotion={reducedMotion}
      />
      <MemoryRevealModal
        reducedMotion={reducedMotion}
        onShakeAgain={handleShakeAgainFromViewer}
      />
      <GalleryOverlay reducedMotion={reducedMotion} />
      <SlideshowOverlay reducedMotion={reducedMotion} />
      <ShareCard reducedMotion={reducedMotion} />
      <ArchiveShelf reducedMotion={reducedMotion} />
      <HostPanel />
      <CreateEventModal />
      <InfoModal
        systemReducedMotion={systemReducedMotion}
        effectiveReducedMotion={reducedMotion}
      />
      {event && eventHasGiftNote && (
        <GiftNoteModal
          open={giftNoteOpen}
          title={event.title}
          note={{
            recipient: event.giftRecipient,
            message: event.giftMessage,
            signature: event.giftSignature,
          }}
          reducedMotion={reducedMotion}
          onClose={() => setGiftNoteOpen(false)}
        />
      )}

      {/* Quiet warm-paper status toast */}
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

      {/* Screen-reader live announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
    </div>
  );
}
