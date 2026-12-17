import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatMemoryTimestamp, useFocusTrap } from '../accessibility/hooks';
import { getMemoryDeleteToken } from '../backend/runtime';
import { isSampleMemory } from '../demo/sampleMemories';
import { useKeepsakeStore } from '../states/store';
import { AuthenticatedImage } from './AuthenticatedImage';

interface MemoryRevealModalProps {
  reducedMotion: boolean;
}

export function MemoryRevealModal({ reducedMotion }: MemoryRevealModalProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const selectedMemoryId = useKeepsakeStore((s) => s.selectedMemoryId);
  const memories = useKeepsakeStore((s) => s.memories);
  const event = useKeepsakeStore((s) => s.event);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const closeReveal = useKeepsakeStore((s) => s.closeReveal);
  const triggerShake = useKeepsakeStore((s) => s.triggerShake);
  const stepSelectedMemory = useKeepsakeStore((s) => s.stepSelectedMemory);
  const toggleMemoryHidden = useKeepsakeStore((s) => s.toggleMemoryHidden);
  const deleteMemoryById = useKeepsakeStore((s) => s.deleteMemoryById);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const isHost = !isPublicSampleDemo && event?.role === 'admin';
  const navigable = isHost ? memories : memories.filter((m) => !m.hidden);
  const currentIdx = navigable.findIndex((m) => m.id === selectedMemoryId);
  const memory = currentIdx >= 0 ? navigable[currentIdx]! : null;

  const open = experienceState === 'memory-reveal' && Boolean(memory);
  const trapRef = useFocusTrap(open);

  // Reset inline delete confirmation when stepping to another memory
  useEffect(() => {
    setConfirmDelete(false);
  }, [selectedMemoryId]);

  // Keyboard Left/Right navigation inside the open photo viewer
  useEffect(() => {
    if (!open || navigable.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSelectedMemory(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepSelectedMemory(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, navigable.length, stepSelectedMemory]);

  if (!open || !memory) return null;

  const isSample = isSampleMemory(memory) || isPublicSampleDemo;
  const canSelfDelete = !isSample && Boolean(getMemoryDeleteToken(memory.id));
  const canDelete = !isSample && (isHost || canSelfDelete);
  const visibleCount = memories.filter((m) => !m.hidden).length;
  const positionNumber = currentIdx + 1;
  const totalCount = navigable.length;
  const fallbackTitle = `Memory ${positionNumber} of ${totalCount}`;
  const displayCaption = memory.caption?.trim() || fallbackTitle;
  const displayDate = isSampleMemory(memory)
    ? memory.displayDateLabel
    : formatMemoryTimestamp(memory.createdAt);

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteMemoryById(memory.id);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`reveal-backdrop ${reducedMotion ? 'reduced' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setConfirmDelete(false);
          closeReveal();
        }
      }}
    >
      <div
        ref={trapRef}
        className="reveal-polaroid-card"
        role="dialog"
        aria-modal="true"
        aria-label={displayCaption}
        data-testid="memory-reveal-modal"
        tabIndex={-1}
      >
        <div className="reveal-top-bar">
          <div className="reveal-badges">
            {isSample && (
              <span className="sample-badge" data-testid="sample-memory-badge">
                Sample memory
              </span>
            )}
            <span className="reveal-counter" aria-live="polite">
              {positionNumber} of {totalCount}
            </span>
          </div>

          <button
            type="button"
            className="icon-btn reveal-close-inline"
            onClick={() => {
              setConfirmDelete(false);
              closeReveal();
            }}
            aria-label="Close memory viewer"
            data-testid="reveal-close-button"
          >
            <X size={18} />
          </button>
        </div>

        <div className="reveal-stage-row">
          {totalCount > 1 && (
            <button
              type="button"
              className="reveal-nav-btn reveal-nav-prev"
              onClick={() => stepSelectedMemory(-1)}
              aria-label="Previous memory"
              data-testid="reveal-prev-button"
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
          )}

          <div className="reveal-image-frame">
            <AuthenticatedImage
              memory={memory}
              variant="display"
              token={activeToken}
              className="reveal-image"
              altOverride={displayCaption}
            />
            {memory.hidden && isHost && (
              <span className="hidden-pill">Hidden from guests</span>
            )}
          </div>

          {totalCount > 1 && (
            <button
              type="button"
              className="reveal-nav-btn reveal-nav-next"
              onClick={() => stepSelectedMemory(1)}
              aria-label="Next memory"
              data-testid="reveal-next-button"
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="reveal-footer">
          <div className="reveal-copy">
            <p className="reveal-caption">{displayCaption}</p>
            <p className="reveal-meta">
              {isSample ? (
                <span>Bundled example · {displayDate}</span>
              ) : (
                <>
                  {memory.contributorAlias && (
                    <span>Shared by {memory.contributorAlias} · </span>
                  )}
                  <time dateTime={memory.createdAt}>{displayDate}</time>
                </>
              )}
            </p>
          </div>

          <div className="reveal-actions">
            {totalCount > 1 && (
              <div className="reveal-mobile-nav-group">
                <button
                  type="button"
                  className="ghost-pill-btn"
                  onClick={() => stepSelectedMemory(-1)}
                  aria-label="Previous memory"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  className="ghost-pill-btn"
                  onClick={() => stepSelectedMemory(1)}
                  aria-label="Next memory"
                >
                  <span>Next</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}

            {visibleCount > 1 && (
              <button
                type="button"
                className="ghost-pill-btn"
                onClick={() => {
                  setConfirmDelete(false);
                  triggerShake(reducedMotion);
                }}
                disabled={busy}
                data-testid="reveal-shuffle-button"
              >
                <Shuffle size={15} aria-hidden="true" />
                <span>{isSample ? 'Shake another' : 'Shake again'}</span>
              </button>
            )}

            {isHost && (
              <button
                type="button"
                className="ghost-pill-btn"
                onClick={() => void toggleMemoryHidden(memory.id, !memory.hidden)}
                disabled={busy}
              >
                {memory.hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                <span>{memory.hidden ? 'Restore' : 'Hide'}</span>
              </button>
            )}

            {canDelete && !confirmDelete && (
              <button
                type="button"
                className="ghost-pill-btn danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                data-testid="reveal-delete-button"
              >
                <Trash2 size={15} />
                <span>Remove</span>
              </button>
            )}

            {canDelete && confirmDelete && (
              <div className="inline-confirm">
                <button
                  type="button"
                  className="danger-btn-sm"
                  onClick={() => void handleDelete()}
                  disabled={busy}
                  data-testid="confirm-delete-memory-button"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  className="ghost-pill-btn"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                >
                  Keep
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
