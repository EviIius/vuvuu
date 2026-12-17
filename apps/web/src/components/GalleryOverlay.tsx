import { ArrowLeft, EyeOff, ImagePlus, Sparkles } from 'lucide-react';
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
 * Accessible DOM tray / gallery view giving every visitor a deterministic route
 * to every photo inside the globe (public demo samples or real shared event photos),
 * even when WebGL is unavailable or many uploads are present.
 */
export function GalleryOverlay({ reducedMotion }: GalleryOverlayProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const selectMemory = useKeepsakeStore((s) => s.selectMemory);
  const closeGallery = useKeepsakeStore((s) => s.closeGallery);
  const openUpload = useKeepsakeStore((s) => s.openUpload);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);

  const open = experienceState === 'gallery';
  const trapRef = useFocusTrap(open);

  if (!open) return null;

  const isHost = !isPublicSampleDemo && event?.role === 'admin';
  const canContribute =
    !isPublicSampleDemo &&
    Boolean(
      event &&
        (event.role === 'admin' ||
          (event.role === 'contribute' && event.uploadsOpen))
    );

  const visibleList = isHost ? memories : memories.filter((m) => !m.hidden);
  const totalCount = visibleList.length;

  return (
    <section
      className={`gallery-overlay ${reducedMotion ? 'reduced' : ''}`}
      aria-label={isPublicSampleDemo ? 'Sample memories tray' : 'Browse memories'}
      data-testid="memory-gallery"
    >
      <div ref={trapRef} className="gallery-inner" tabIndex={-1}>
        <header className="gallery-header">
          <div>
            <p className="gallery-eyebrow">
              {isPublicSampleDemo
                ? 'Public Demo · Sample Memories'
                : `${event?.year ?? 2026} Keepsake · ${totalCount} ${
                    totalCount === 1 ? 'memory' : 'memories'
                  }`}
            </p>
            <h2 className="gallery-heading">
              {isPublicSampleDemo
                ? 'Inside the demo snow globe'
                : event?.title ?? 'Shared Memories'}
            </h2>
          </div>

          <div className="gallery-header-actions">
            {isPublicSampleDemo && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  closeGallery(reducedMotion);
                  setCreateModalOpen(true);
                }}
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>Create yours</span>
              </button>
            )}
            {canContribute && (
              <button
                type="button"
                className="secondary-btn"
                onClick={openUpload}
              >
                <ImagePlus size={16} aria-hidden="true" />
                <span>Add memory</span>
              </button>
            )}
            <button
              type="button"
              className="primary-btn"
              onClick={() => closeGallery(reducedMotion)}
              data-testid="back-to-globe-button"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Return to Globe</span>
            </button>
          </div>
        </header>

        {visibleList.length === 0 ? (
          <div className="gallery-empty">
            <p className="gallery-empty-title">No memories placed yet</p>
            <p className="gallery-empty-copy">
              {canContribute
                ? 'Each photograph you add floats gently inside the snow globe and reveals when someone shakes it.'
                : 'No photos have been added to this keepsake yet. Check back once your host or guests share moments.'}
            </p>
            {canContribute && (
              <button
                type="button"
                className="primary-btn"
                onClick={openUpload}
              >
                <ImagePlus size={16} aria-hidden="true" />
                <span>Add your first memory</span>
              </button>
            )}
          </div>
        ) : (
          <ul className="gallery-grid" role="list">
            {visibleList.map((memory, idx) => {
              const fallbackLabel = `Memory ${idx + 1} of ${totalCount}`;
              const cardTitle = memory.caption?.trim() || fallbackLabel;
              const sample = isSampleMemory(memory) || isPublicSampleDemo;
              return (
                <li key={memory.id} className="gallery-item">
                  <button
                    type="button"
                    className={`gallery-polaroid-btn ${memory.hidden ? 'is-hidden' : ''}`}
                    onClick={() => selectMemory(memory.id)}
                    aria-label={
                      memory.caption
                        ? `${formatMemoryAltText(memory)} (${idx + 1} of ${totalCount})`
                        : fallbackLabel
                    }
                  >
                    <span className="gallery-thumb-box">
                      <AuthenticatedImage
                        memory={memory}
                        variant="thumb"
                        token={activeToken}
                        className="gallery-thumb-img"
                        altOverride={cardTitle}
                      />
                      {sample && (
                        <span className="gallery-sample-badge">Sample</span>
                      )}
                      {memory.hidden && isHost && (
                        <span className="gallery-hidden-badge">
                          <EyeOff size={12} aria-hidden="true" /> Hidden
                        </span>
                      )}
                    </span>
                    <span className="gallery-card-meta">
                      <span className="gallery-card-caption">{cardTitle}</span>
                      <span className="gallery-card-alias">
                        {sample
                          ? isSampleMemory(memory)
                            ? memory.displayDateLabel
                            : 'Sample memory'
                          : memory.contributorAlias
                            ? `Shared by ${memory.contributorAlias}`
                            : formatMemoryTimestamp(memory.createdAt)}
                      </span>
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
