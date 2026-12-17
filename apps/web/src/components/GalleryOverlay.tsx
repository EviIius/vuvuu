import { ArrowLeft, EyeOff, ImagePlus, Play } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  formatMemoryAltText,
  formatMemoryTimestamp,
  useFocusTrap,
} from '../accessibility/hooks';
import { isSampleMemory } from '../demo/sampleMemories';
import { useKeepsakeStore } from '../states/store';
import { AuthenticatedImage } from './AuthenticatedImage';

interface GalleryOverlayProps {
  reducedMotion: boolean;
}

/**
 * Warm paper album integrated cleanly into the room (Section 9 & 17.3).
 * Mounts in its own fixed layer so the 3D globe behind remains mounted and unshrunk.
 */
export function GalleryOverlay({ reducedMotion }: GalleryOverlayProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const lastAlbumFocusId = useKeepsakeStore((s) => s.lastAlbumFocusId);
  const selectMemory = useKeepsakeStore((s) => s.selectMemory);
  const closeGallery = useKeepsakeStore((s) => s.closeGallery);
  const openUpload = useKeepsakeStore((s) => s.openUpload);
  const openSlideshow = useKeepsakeStore((s) => s.openSlideshow);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);

  const open = experienceState === 'gallery';
  const trapRef = useFocusTrap(open);
  const tileButtonRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const backButtonRef = useRef<HTMLButtonElement | null>(null);

  const isHost = !isPublicSampleDemo && event?.role === 'admin';
  const canContribute =
    !isPublicSampleDemo &&
    Boolean(
      event &&
        (event.role === 'admin' ||
          (event.role === 'contribute' && event.uploadsOpen))
    );

  const visibleList = isHost ? memories : memories.filter((m) => !m.hidden);
  const visibleGuestCount = memories.filter((m) => !m.hidden).length;
  const totalCount = visibleList.length;

  // Restore focus cleanly to the last viewed photo tile (or Back to globe, never Create!) when opening/returning
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      if (lastAlbumFocusId) {
        const target = tileButtonRefs.current.get(lastAlbumFocusId);
        if (target) {
          target.focus({ preventScroll: false });
          return;
        }
      }
      backButtonRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, lastAlbumFocusId]);

  if (!open) return null;

  const canStartSlideshow = visibleGuestCount >= 2;

  return (
    <section
      className={`album-overlay ${reducedMotion ? 'is-reduced' : ''}`}
      aria-label={isPublicSampleDemo ? 'Sample photos' : `${event?.title ?? 'Shared'} photos`}
      data-testid="memory-gallery"
    >
      <div
        ref={trapRef}
        className={`album-inner ${totalCount <= 4 ? 'is-compact-collection' : ''}`}
        tabIndex={-1}
      >
        <header className="album-header">
          <div className="album-top-row">
            <button
              ref={backButtonRef}
              type="button"
              className="album-back-link"
              onClick={() => closeGallery(reducedMotion)}
              data-testid="back-to-globe-button"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to globe</span>
            </button>

            <div className="album-header-actions">
              {canStartSlideshow && (
                <button
                  type="button"
                  className="album-secondary-link"
                  onClick={() => openSlideshow()}
                  data-testid="play-slideshow-button"
                >
                  <Play size={14} aria-hidden="true" />
                  <span>Play slideshow</span>
                </button>
              )}

              {canContribute && (
                <button
                  type="button"
                  className="cranberry-btn album-primary-cta"
                  onClick={openUpload}
                  data-testid="album-add-photos-button"
                >
                  <ImagePlus size={15} aria-hidden="true" />
                  <span>Add photos</span>
                </button>
              )}

              {isPublicSampleDemo && (
                <button
                  type="button"
                  className="cranberry-btn album-primary-cta"
                  onClick={() => setCreateModalOpen(true)}
                  data-testid="album-create-globe-button"
                >
                  Create a globe
                </button>
              )}
            </div>
          </div>

          <div className="album-title-row">
            <h2 className="album-heading">
              {isPublicSampleDemo
                ? 'Sample photos'
                : event?.title ?? 'Shared photos'}
            </h2>
            {!isPublicSampleDemo && (
              <p className="album-count-line">
                {totalCount} {totalCount === 1 ? 'photo' : 'photos'}
              </p>
            )}
          </div>
        </header>

        {visibleList.length === 0 ? (
          <div className="album-empty">
            <p className="album-empty-title">No photos placed yet</p>
            <p className="album-empty-copy">
              {canContribute
                ? 'Your globe is ready for its first photo.'
                : 'Photos will appear here as they’re added.'}
            </p>
            {canContribute && (
              <button
                type="button"
                className="cranberry-btn"
                onClick={openUpload}
              >
                Add photos
              </button>
            )}
          </div>
        ) : (
          <ul className="album-grid" role="list">
            {visibleList.map((memory, idx) => {
              const fallbackLabel = `Memory ${idx + 1}`;
              const cardTitle = memory.caption?.trim() || fallbackLabel;
              const sample = isSampleMemory(memory);
              const dateLabel = sample
                ? memory.displayDateLabel
                : memory.contributorAlias
                  ? `${memory.contributorAlias} · ${formatMemoryTimestamp(memory.createdAt)}`
                  : formatMemoryTimestamp(memory.createdAt);

              // Section 13.1 item 5: include physical globe prop hint in accessible description for sample tiles
              const ariaLabel = sample
                ? `${cardTitle}. ${memory.propHint} ${memory.displayDateLabel}.`
                : `${formatMemoryAltText(memory)} (${idx + 1} of ${totalCount})`;

              return (
                <li key={memory.id} className="album-item">
                  <button
                    ref={(el) => {
                      tileButtonRefs.current.set(memory.id, el);
                    }}
                    type="button"
                    className={`album-print-tile ${memory.hidden ? 'is-hidden' : ''}`}
                    onClick={() => selectMemory(memory.id)}
                    aria-label={ariaLabel}
                    data-testid={`album-tile-${memory.id}`}
                  >
                    <span className="album-thumb-box">
                      <AuthenticatedImage
                        memory={memory}
                        variant="thumb"
                        token={activeToken}
                        className="album-thumb-img"
                        style={
                          sample
                            ? { objectPosition: memory.thumbObjectPosition }
                            : undefined
                        }
                        altOverride={sample ? memory.imageAlt : cardTitle}
                      />
                      {memory.hidden && isHost && (
                        <span className="album-hidden-badge">
                          <EyeOff size={12} aria-hidden="true" /> Hidden
                        </span>
                      )}
                    </span>
                    <span className="album-tile-meta">
                      <span className="album-tile-caption" title={cardTitle}>
                        {cardTitle}
                      </span>
                      <span className="album-tile-date">{dateLabel}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
