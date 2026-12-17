import { ArrowLeft, Plus } from 'lucide-react';
import { useKeepsakeStore } from '../states/store';

interface ArchiveShelfProps {
  reducedMotion: boolean;
}

/**
 * Warm paper multi-year Keepsake shelf rendering each edition cleanly.
 */
export function ArchiveShelf({ reducedMotion }: ArchiveShelfProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const archive = useKeepsakeStore((s) => s.archive);
  const event = useKeepsakeStore((s) => s.event);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const closeArchive = useKeepsakeStore((s) => s.closeArchive);
  const openArchiveYear = useKeepsakeStore((s) => s.openArchiveYear);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);

  if (experienceState !== 'archive' || !archive) return null;

  const canAddNextYear = Boolean(hostBundle?.familyAdminToken);

  return (
    <section
      className={`album-overlay ${reducedMotion ? 'is-reduced' : ''}`}
      aria-label="Annual Keepsake archive"
      data-testid="archive-shelf"
    >
      <div className="album-inner">
        <header className="album-header">
          <div className="album-top-row">
            {event ? (
              <button
                type="button"
                className="album-back-link"
                onClick={() => closeArchive(reducedMotion)}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back to globe</span>
              </button>
            ) : (
              <span className="album-count-line">Yearly archive</span>
            )}

            {canAddNextYear && (
              <button
                type="button"
                className="cranberry-btn album-primary-cta"
                onClick={() => setCreateModalOpen(true)}
              >
                <Plus size={15} aria-hidden="true" />
                <span>New year</span>
              </button>
            )}
          </div>

          <div className="album-title-row">
            <h2 className="album-heading">
              {archive.displayName ?? 'Keepsake Archive'}
            </h2>
          </div>
        </header>

        {archive.events.length === 0 ? (
          <div className="album-empty">
            <p className="album-empty-title">No editions in this archive yet</p>
            <p className="album-empty-copy">
              Each Christmas globe you create is kept here as a yearly keepsake.
            </p>
          </div>
        ) : (
          <div className="archive-shelf-rail" role="list">
            {archive.events.map((item) => (
              <button
                key={item.publicId}
                type="button"
                role="listitem"
                className={`archive-globe-card ${
                  event?.publicId === item.publicId ? 'is-current' : ''
                }`}
                onClick={() => openArchiveYear(item.publicId)}
              >
                <span className="archive-mini-globe" aria-hidden="true">
                  <svg viewBox="0 0 120 136" className="archive-mini-svg">
                    <circle
                      cx="60"
                      cy="54"
                      r="44"
                      fill="#FAF6EE"
                      stroke="#9DB0AA"
                      strokeWidth="2.2"
                    />
                    <polygon points="38,76 49,50 60,76" fill="#1F4639" />
                    <polygon points="62,76 74,48 86,76" fill="#2E5B4B" />
                    <rect
                      x="48"
                      y="60"
                      width="24"
                      height="18"
                      fill="#F2E9D9"
                      stroke="#563222"
                      strokeWidth="1.5"
                    />
                    <polygon points="44,62 60,46 76,62" fill="#6A442C" />
                    <rect x="57" y="67" width="6" height="11" fill="#822F37" />
                    <rect x="64" y="64" width="4" height="5" fill="#FFC77D" />
                    <ellipse cx="60" cy="83" rx="34" ry="10" fill="#F7F3EA" />
                    <path
                      d="M32 95h56l5 22a6 6 0 0 1-6 6H33a6 6 0 0 1-6-6l5-22Z"
                      fill="#563222"
                    />
                    <rect x="41" y="103" width="38" height="12" rx="3" fill="#B5935A" />
                  </svg>
                  <span className="archive-mini-year">{item.year}</span>
                </span>

                <span className="archive-card-title">{item.title}</span>
                <span className="archive-card-meta">
                  {item.memoryCount} {item.memoryCount === 1 ? 'photo' : 'photos'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
