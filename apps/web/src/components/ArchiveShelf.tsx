import { ArrowLeft, Plus, Sparkles } from 'lucide-react';
import { useKeepsakeStore } from '../states/store';

interface ArchiveShelfProps {
  reducedMotion: boolean;
}

/**
 * Collectible multi-year Keepsake shelf.
 * Renders each Christmas edition as a miniature snow globe keepsake object rather than a folder list.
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
      className={`archive-overlay ${reducedMotion ? 'reduced' : ''}`}
      aria-label="Annual Keepsake archive"
      data-testid="archive-shelf"
    >
      <div className="archive-inner">
        <header className="archive-header">
          <div>
            <p className="gallery-eyebrow">Annual Collection · View-Only Archive</p>
            <h2 className="gallery-heading">
              {archive.displayName ?? 'Keepsake Archive'}
            </h2>
          </div>

          <div className="gallery-header-actions">
            {canAddNextYear && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setCreateModalOpen(true)}
              >
                <Plus size={15} />
                <span>New year</span>
              </button>
            )}
            {event && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => closeArchive(reducedMotion)}
              >
                <ArrowLeft size={16} />
                <span>Current globe</span>
              </button>
            )}
          </div>
        </header>

        {archive.events.length === 0 ? (
          <div className="gallery-empty">
            <p className="gallery-empty-title">No editions in this archive yet</p>
            <p className="gallery-empty-copy">
              Each Christmas globe you create is preserved here as a collectible keepsake.
            </p>
          </div>
        ) : (
          <div className="archive-shelf-rail" role="list">
            {archive.events.map((item) => (
              <button
                key={item.publicId}
                type="button"
                role="listitem"
                className={`archive-globe-card ${event?.publicId === item.publicId ? 'is-current' : ''}`}
                onClick={() => openArchiveYear(item.publicId)}
              >
                <span className="archive-mini-globe" aria-hidden="true">
                  <svg viewBox="0 0 120 132" className="archive-mini-svg">
                    <circle
                      cx="60"
                      cy="54"
                      r="44"
                      fill="#FAF7F1"
                      stroke="#C29C59"
                      strokeWidth="2.5"
                    />
                    <polygon points="40,76 50,52 60,76" fill="#1F3D31" />
                    <polygon points="62,76 74,48 86,76" fill="#2A5140" />
                    <rect x="49" y="60" width="22" height="18" fill="#F2EAD9" stroke="#4B3325" strokeWidth="1.5" />
                    <polygon points="45,62 60,47 75,62" fill="#5A3A28" />
                    <rect x="57" y="67" width="6" height="11" fill="#7A2432" />
                    <rect x="52" y="64" width="4" height="5" fill="#F2B45C" />
                    <rect x="64" y="64" width="4" height="5" fill="#F2B45C" />
                    <ellipse cx="60" cy="83" rx="34" ry="10" fill="#FBF8F1" />
                    <circle cx="44" cy="36" r="2.2" fill="#D9D0C1" />
                    <circle cx="76" cy="34" r="1.8" fill="#D9D0C1" />
                    <circle cx="66" cy="24" r="2.0" fill="#D9D0C1" />
                    <path
                      d="M32 95h56l5 22a6 6 0 0 1-6 6H33a6 6 0 0 1-6-6l5-22Z"
                      fill="#4B3325"
                    />
                    <rect x="41" y="103" width="38" height="12" rx="3" fill="#C9A35B" />
                  </svg>
                  <span className="archive-mini-year">{item.year}</span>
                </span>

                <span className="archive-card-title">{item.title}</span>
                <span className="archive-card-meta">
                  <Sparkles size={12} aria-hidden="true" />
                  {item.memoryCount}{' '}
                  {item.memoryCount === 1 ? 'memory' : 'memories'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
