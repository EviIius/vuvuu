import { ArrowLeft, EyeOff, ImagePlus } from 'lucide-react';
import { formatMemoryAltText, formatMemoryTimestamp } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';
import { AuthenticatedImage } from './AuthenticatedImage';

interface GalleryOverlayProps {
  reducedMotion: boolean;
}

/**
 * Semantic HTML gallery representation of every memory inside the snow globe.
 * Resolves smoothly after the 3D globe glass dissolves and memory tokens fly into a constellation.
 */
export function GalleryOverlay({ reducedMotion }: GalleryOverlayProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const selectMemory = useKeepsakeStore((s) => s.selectMemory);
  const closeGallery = useKeepsakeStore((s) => s.closeGallery);
  const openUpload = useKeepsakeStore((s) => s.openUpload);

  if (experienceState !== 'gallery') return null;

  const isHost = event?.role === 'admin';
  const canContribute =
    event &&
    (event.role === 'admin' || (event.role === 'contribute' && event.uploadsOpen));

  return (
    <section
      className={`gallery-overlay ${reducedMotion ? 'reduced' : ''}`}
      aria-label="Memory gallery"
      data-testid="memory-gallery"
    >
      <div className="gallery-inner">
        <header className="gallery-header">
          <div>
            <p className="gallery-eyebrow">{event?.year ?? 2026} Keepsake</p>
            <h2 className="gallery-heading">
              {event?.title ?? 'Shared Memories'}
            </h2>
          </div>

          <div className="gallery-header-actions">
            {canContribute && (
              <button
                type="button"
                className="secondary-btn"
                onClick={openUpload}
              >
                <ImagePlus size={16} />
                <span>Add memory</span>
              </button>
            )}
            <button
              type="button"
              className="primary-btn"
              onClick={() => closeGallery(reducedMotion)}
              data-testid="back-to-globe-button"
            >
              <ArrowLeft size={16} />
              <span>Return to Globe</span>
            </button>
          </div>
        </header>

        {memories.length === 0 ? (
          <div className="gallery-empty">
            <p className="gallery-empty-title">No memories placed yet</p>
            <p className="gallery-empty-copy">
              Each photograph shared becomes a floating Polaroid keepsake inside the
              globe.
            </p>
            {canContribute && (
              <button
                type="button"
                className="primary-btn"
                onClick={openUpload}
              >
                <ImagePlus size={16} />
                <span>Add the first memory</span>
              </button>
            )}
          </div>
        ) : (
          <ul className="gallery-grid" role="list">
            {memories.map((memory) => (
              <li key={memory.id} className="gallery-item">
                <button
                  type="button"
                  className={`gallery-polaroid-btn ${memory.hidden ? 'is-hidden' : ''}`}
                  onClick={() => selectMemory(memory.id)}
                  aria-label={formatMemoryAltText(memory)}
                >
                  <span className="gallery-thumb-box">
                    {activeToken && (
                      <AuthenticatedImage
                        memory={memory}
                        variant="thumb"
                        token={activeToken}
                        className="gallery-thumb-img"
                      />
                    )}
                    {memory.hidden && isHost && (
                      <span className="gallery-hidden-badge">
                        <EyeOff size={12} /> Hidden
                      </span>
                    )}
                  </span>
                  <span className="gallery-card-meta">
                    <span className="gallery-card-caption">
                      {memory.caption ??
                        (memory.contributorAlias
                          ? `From ${memory.contributorAlias}`
                          : formatMemoryTimestamp(memory.createdAt))}
                    </span>
                    {memory.caption && memory.contributorAlias && (
                      <span className="gallery-card-alias">
                        {memory.contributorAlias}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
