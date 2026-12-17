import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { useFocusTrap } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';
import { useKeepsakeStore } from '../states/store';

interface SlideshowOverlayProps {
  reducedMotion: boolean;
}

type SlideDurationSec = 5 | 8 | 12;

async function resolveSlideUrl(
  memory: MemoryRecord,
  token: string | null
): Promise<string> {
  if (isSampleMemory(memory)) {
    return resolvePublicAssetUrl(memory.displayPath);
  }
  if (!token) {
    throw new Error('Missing link token.');
  }
  return getDataClient().resolveMediaUrl(memory, 'display', token);
}

/**
 * Optional gathering dinner-table slideshow launched from populated Album (Section 19).
 *
 * - Natural aspect ratio print up to 78vh × 84vw on warm ivory backdrop.
 * - Shows ONLY photo + visible caption (omits private back-of-print notes, names, URLs, share/edit controls).
 * - Decodes only the next slide ahead; pauses on Space, Pause, tab hidden (stays paused on return), or timing menu.
 * - Default 8s one-pass ending on the last photo with "Play again" and "Back to album".
 */
export function SlideshowOverlay({ reducedMotion }: SlideshowOverlayProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const selectedMemoryId = useKeepsakeStore((s) => s.selectedMemoryId);
  const closeSlideshow = useKeepsakeStore((s) => s.closeSlideshow);

  const open = experienceState === 'slideshow';
  const trapRef = useFocusTrap(open);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Snapshot eligible visible photo IDs on start, dropping any revoked/hidden photo immediately
  const [slideIds, setSlideIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [ended, setEnded] = useState(false);
  const [durationSec, setDurationSec] = useState<SlideDurationSec>(8);
  const [repeat, setRepeat] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [currentSrc, setCurrentSrc] = useState<string | null>(null);
  const [slideReady, setSlideReady] = useState(false);
  const [slideFailed, setSlideFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const visibleById = useMemo(() => {
    const map = new Map<string, MemoryRecord>();
    for (const m of memories) {
      if (!m.hidden) map.set(m.id, m);
    }
    return map;
  }, [memories]);

  // Initialize slide list when entering slideshow
  useEffect(() => {
    if (!open) {
      setSlideIds([]);
      setCurrentSrc(null);
      setSlideReady(false);
      setSlideFailed(false);
      setMenuOpen(false);
      setEnded(false);
      return;
    }
    const visible = memories.filter((m) => !m.hidden);
    const ids = visible.map((m) => m.id);
    const startIdx = selectedMemoryId
      ? Math.max(0, ids.indexOf(selectedMemoryId))
      : 0;
    setSlideIds(ids);
    setCurrentIndex(startIdx);
    setPlaying(true);
    setEnded(false);
    setMenuOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Remove any revoked/deleted photos immediately; keep newly added ones for next pass (Section 19.2 item 5)
  useEffect(() => {
    if (!open || slideIds.length === 0) return;
    const stillValid = slideIds.filter((id) => visibleById.has(id));
    if (stillValid.length === 0) {
      closeSlideshow(null);
      return;
    }
    if (stillValid.length !== slideIds.length) {
      setSlideIds(stillValid);
      setCurrentIndex((i) => Math.min(i, stillValid.length - 1));
    }
  }, [open, slideIds, visibleById, closeSlideshow]);

  const currentId = slideIds[currentIndex] ?? null;
  const currentMemory = currentId ? visibleById.get(currentId) ?? null : null;
  const nextIndex =
    slideIds.length > 1
      ? currentIndex + 1 < slideIds.length
        ? currentIndex + 1
        : repeat
          ? 0
          : -1
      : -1;
  const nextMemory =
    nextIndex >= 0 ? visibleById.get(slideIds[nextIndex]!) ?? null : null;

  // Load current slide (keeping prior visible until ready) and preload ONLY the next slide
  useEffect(() => {
    if (!open || !currentMemory) return;
    let active = true;
    setSlideFailed(false);
    setSlideReady(false);

    resolveSlideUrl(currentMemory, activeToken)
      .then((url) => {
        if (!active) return;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (!active) return;
          setCurrentSrc(url);
          setSlideReady(true);
        };
        img.onerror = () => {
          if (!active) return;
          setSlideFailed(true);
        };
        img.src = url;
      })
      .catch(() => {
        if (active) setSlideFailed(true);
      });

    return () => {
      active = false;
    };
  }, [open, currentMemory, activeToken, retryCount]);

  // Preload ONLY the next slide once current is ready
  useEffect(() => {
    if (!open || !slideReady || !nextMemory) return;
    let active = true;
    resolveSlideUrl(nextMemory, activeToken)
      .then((url) => {
        if (!active) return;
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = url;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, slideReady, nextMemory, activeToken]);

  const stepSlide = useCallback(
    (delta: -1 | 1, fromTimer = false) => {
      if (slideIds.length === 0) return;
      const target = currentIndex + delta;
      if (target >= slideIds.length) {
        if (repeat) {
          setCurrentIndex(0);
          setEnded(false);
        } else {
          setPlaying(false);
          setEnded(true);
        }
        return;
      }
      if (target < 0) {
        setCurrentIndex(slideIds.length - 1);
        setEnded(false);
        return;
      }
      setCurrentIndex(target);
      if (!fromTimer) setEnded(false);
    },
    [currentIndex, slideIds.length, repeat]
  );

  // Playback timer: starts only after current slide is ready; pauses when menu open or tab hidden!
  useEffect(() => {
    if (!open || !playing || ended || !slideReady || slideFailed || menuOpen) return;
    const timer = window.setTimeout(() => {
      stepSlide(1, true);
    }, durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [
    open,
    playing,
    ended,
    slideReady,
    slideFailed,
    menuOpen,
    durationSec,
    currentIndex,
    stepSlide,
  ]);

  // Pause immediately when page loses visibility & stay paused on return (Section 19.2 item 4)
  useEffect(() => {
    if (!open) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        setPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [open]);

  // Track browser fullscreen state independently
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleEndSlideshow = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    closeSlideshow(currentId);
  }, [closeSlideshow, currentId]);

  // Keyboard shortcuts (Space pauses/plays, Left/Right steps, Escape ends)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const onInteractive =
        target &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        e.preventDefault();
        if (menuOpen) {
          setMenuOpen(false);
        } else {
          handleEndSlideshow();
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSlide(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepSlide(1);
      } else if (e.key === ' ' && !onInteractive) {
        e.preventDefault();
        if (ended) {
          setCurrentIndex(0);
          setEnded(false);
          setPlaying(true);
        } else {
          setPlaying((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, menuOpen, ended, stepSlide, handleEndSlideshow]);

  if (!open) return null;

  const canFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  const toggleFullscreen = () => {
    if (!canFullscreen) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (containerRef.current?.requestFullscreen) {
      void containerRef.current.requestFullscreen().catch(() => undefined);
    }
  };

  const titleDisplay = isPublicSampleDemo
    ? 'Sample photos'
    : event?.title ?? 'Keepsake';
  const captionText = currentMemory?.caption?.trim() || null;

  return (
    <div
      ref={(el) => {
        (trapRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        containerRef.current = el;
      }}
      className={`slideshow-overlay ${reducedMotion ? 'is-reduced' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${titleDisplay} slideshow`}
      data-testid="slideshow-overlay"
      tabIndex={-1}
    >
      {/* Top chrome: small gathering title top-left, End slideshow top-right */}
      <header className="slideshow-top-bar">
        <p className="slideshow-title">{titleDisplay}</p>
        <div className="slideshow-top-actions">
          {canFullscreen && (
            <button
              type="button"
              className="slideshow-control-btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 size={18} aria-hidden="true" />
              ) : (
                <Maximize2 size={18} aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            className="slideshow-end-btn"
            onClick={handleEndSlideshow}
            data-testid="end-slideshow-button"
          >
            <X size={18} aria-hidden="true" />
            <span>End slideshow</span>
          </button>
        </div>
      </header>

      {/* Main print canvas: natural ratio up to 78vh × 84vw */}
      <div className="slideshow-stage">
        {slideFailed ? (
          <div className="slideshow-error-card" role="alert">
            <p>This photo could not be loaded.</p>
            <div className="slideshow-error-actions">
              <button
                type="button"
                className="paper-ghost-btn"
                onClick={() => setRetryCount((n) => n + 1)}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                className="cranberry-btn"
                onClick={() => stepSlide(1)}
              >
                <SkipForward size={15} aria-hidden="true" />
                <span>Skip</span>
              </button>
            </div>
          </div>
        ) : (
          <figure className="slideshow-print-frame">
            {currentSrc && (
              <img
                key={currentId ?? 'slide'}
                src={currentSrc}
                alt={
                  currentMemory && isSampleMemory(currentMemory)
                    ? currentMemory.imageAlt
                    : captionText || `Photo ${currentIndex + 1}`
                }
                className={`slideshow-photo-img ${slideReady ? 'is-ready' : ''}`}
              />
            )}
            {captionText && (
              <figcaption className="slideshow-caption">{captionText}</figcaption>
            )}
          </figure>
        )}

        {/* End-of-pass gentle banner on last photo when Repeat is off */}
        {ended && (
          <div className="slideshow-ended-bar" role="status">
            <button
              type="button"
              className="cranberry-btn"
              onClick={() => {
                setCurrentIndex(0);
                setEnded(false);
                setPlaying(true);
              }}
              data-testid="slideshow-play-again-button"
            >
              Play again
            </button>
            <button
              type="button"
              className="paper-ghost-btn"
              onClick={handleEndSlideshow}
            >
              Back to album
            </button>
          </div>
        )}
      </div>

      {/* Bottom single 52px control row (Section 19.1) */}
      <footer className="slideshow-bottom-bar">
        <div className="slideshow-controls-row">
          <button
            type="button"
            className="slideshow-control-btn"
            onClick={() => stepSlide(-1)}
            aria-label="Previous photo"
            data-testid="slideshow-prev-button"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="slideshow-control-btn is-primary-toggle"
            onClick={() => {
              if (ended) {
                setCurrentIndex(0);
                setEnded(false);
                setPlaying(true);
              } else {
                setPlaying((p) => !p);
              }
            }}
            aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
            data-testid="slideshow-play-pause-button"
          >
            {playing ? (
              <Pause size={18} aria-hidden="true" />
            ) : (
              <Play size={18} aria-hidden="true" />
            )}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            className="slideshow-control-btn"
            onClick={() => stepSlide(1)}
            aria-label="Next photo"
            data-testid="slideshow-next-button"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>

          <span className="slideshow-count" aria-live="polite">
            {currentIndex + 1} of {slideIds.length}
          </span>

          <div className="slideshow-timing-wrap">
            <button
              type="button"
              className="slideshow-control-btn"
              aria-expanded={menuOpen}
              aria-label="Slideshow timing options"
              onClick={() => {
                setMenuOpen((prev) => {
                  const next = !prev;
                  if (next) setPlaying(false); // Pause on opening timing menu (Section 19.2)
                  return next;
                });
              }}
              data-testid="slideshow-timing-button"
            >
              <Clock size={17} aria-hidden="true" />
              <span>{durationSec}s</span>
            </button>

            {menuOpen && (
              <div className="slideshow-timing-menu" role="menu">
                <p className="slideshow-menu-heading">Time per photo</p>
                <div className="slideshow-menu-durations">
                  {([5, 8, 12] as SlideDurationSec[]).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      role="menuitemradio"
                      aria-checked={durationSec === sec}
                      className={`slideshow-duration-btn ${
                        durationSec === sec ? 'is-selected' : ''
                      }`}
                      onClick={() => {
                        setDurationSec(sec);
                        setMenuOpen(false);
                      }}
                    >
                      {sec} seconds
                    </button>
                  ))}
                </div>
                <label className="slideshow-repeat-toggle">
                  <input
                    type="checkbox"
                    checked={repeat}
                    onChange={(e) => setRepeat(e.target.checked)}
                  />
                  <span>Repeat</span>
                </label>
              </div>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
