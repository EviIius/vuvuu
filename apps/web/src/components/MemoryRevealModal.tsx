import { Eye, EyeOff, Shuffle, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatMemoryTimestamp, useFocusTrap } from '../accessibility/hooks';
import { getMemoryDeleteToken } from '../backend/runtime';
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
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const closeReveal = useKeepsakeStore((s) => s.closeReveal);
  const triggerShake = useKeepsakeStore((s) => s.triggerShake);
  const toggleMemoryHidden = useKeepsakeStore((s) => s.toggleMemoryHidden);
  const deleteMemoryById = useKeepsakeStore((s) => s.deleteMemoryById);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const memory = memories.find((m) => m.id === selectedMemoryId) ?? null;
  const open = experienceState === 'memory-reveal' && Boolean(memory);
  const trapRef = useFocusTrap(open);

  if (!open || !memory || !activeToken) return null;

  const isHost = event?.role === 'admin';
  const canSelfDelete = Boolean(getMemoryDeleteToken(memory.id));
  const canDelete = isHost || canSelfDelete;
  const visibleCount = memories.filter((m) => !m.hidden).length;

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
        aria-label={memory.caption ?? 'Revealed memory'}
        data-testid="memory-reveal-modal"
        tabIndex={-1}
      >
        <button
          type="button"
          className="reveal-close-btn"
          onClick={() => {
            setConfirmDelete(false);
            closeReveal();
          }}
          aria-label="Close memory"
        >
          <X size={18} />
        </button>

        <div className="reveal-image-frame">
          <AuthenticatedImage
            memory={memory}
            variant="display"
            token={activeToken}
            className="reveal-image"
          />
          {memory.hidden && isHost && (
            <span className="hidden-pill">Hidden from guests</span>
          )}
        </div>

        <div className="reveal-footer">
          <div className="reveal-copy">
            {memory.caption && (
              <p className="reveal-caption">{memory.caption}</p>
            )}
            <p className="reveal-meta">
              {memory.contributorAlias && (
                <span>Shared by {memory.contributorAlias} · </span>
              )}
              <time dateTime={memory.createdAt}>
                {formatMemoryTimestamp(memory.createdAt)}
              </time>
            </p>
          </div>

          <div className="reveal-actions">
            {visibleCount > 1 && (
              <button
                type="button"
                className="ghost-pill-btn"
                onClick={() => {
                  setConfirmDelete(false);
                  triggerShake(reducedMotion);
                }}
                disabled={busy}
              >
                <Shuffle size={15} />
                <span>Shuffle</span>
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
