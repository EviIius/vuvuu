import { countGraphemes, KEEPSAKE_LIMITS, type MemoryRecord } from '@keepsake/shared';
import {
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  CornerUpRight,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatMemoryTimestamp, useFocusTrap } from '../accessibility/hooks';
import { ApiClientError } from '../backend/client';
import { getMemoryDeleteToken } from '../backend/runtime';
import { isSampleMemory } from '../demo/sampleMemories';
import { useKeepsakeStore } from '../states/store';
import { AuthenticatedImage } from './AuthenticatedImage';
import { computeTargetViewerPrintRect } from './EmergingPrintOverlay';

interface MemoryRevealModalProps {
  reducedMotion: boolean;
  onShakeAgain: () => void;
}

/**
 * Fit-to-photo physical paper print viewer with back-of-print personal story flip (Sections 9 & 17).
 *
 * - Strictly wraps the decoded naturalWidth/naturalHeight aspect ratio so ZERO black letterbox bars appear.
 * - Single plain header ("Sample photo · 1 of 4") + Close opposite.
 * - 330ms 3D vertical-center flip (or crossfade/instant in reduced motion) to warm uncoated paper back.
 * - Supports authorized host note editing with grapheme limit (360) and conflict preservation.
 * - Mobile puts Previous, Shake again, and Next on one centered 44px row.
 */
export function MemoryRevealModal({
  reducedMotion,
  onShakeAgain,
}: MemoryRevealModalProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const selectedMemoryId = useKeepsakeStore((s) => s.selectedMemoryId);
  const memories = useKeepsakeStore((s) => s.memories);
  const event = useKeepsakeStore((s) => s.event);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const closeReveal = useKeepsakeStore((s) => s.closeReveal);
  const stepSelectedMemory = useKeepsakeStore((s) => s.stepSelectedMemory);
  const toggleMemoryHidden = useKeepsakeStore((s) => s.toggleMemoryHidden);
  const updateMemoryNote = useKeepsakeStore((s) => s.updateMemoryNote);
  const deleteMemoryById = useKeepsakeStore((s) => s.deleteMemoryById);

  const isHost = !isPublicSampleDemo && event?.role === 'admin';
  const navigable = isHost ? memories : memories.filter((m) => !m.hidden);
  const currentIdx = navigable.findIndex((m) => m.id === selectedMemoryId);
  const memory = currentIdx >= 0 ? navigable[currentIdx]! : null;
  const open = experienceState === 'memory-reveal' && Boolean(memory);

  const trapRef = useFocusTrap(open);
  const flipToggleRef = useRef<HTMLButtonElement | null>(null);
  const flipMidTimerRef = useRef<number | null>(null);
  const flipEndTimerRef = useRef<number | null>(null);

  // Track exact decoded natural photo dimensions for zero-letterbox sizing
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: memory?.width || 4,
    h: memory?.height || 3,
  });
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  // Back-of-print flip state
  const [face, setFace] = useState<'front' | 'back'>('front');
  const [flipPhase, setFlipPhase] = useState<'idle' | 'out' | 'in'>('idle');
  const [noteAnnouncement, setNoteAnnouncement] = useState('');

  // Back-of-print note editor state (real globes with host permission)
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteBaseText, setNoteBaseText] = useState<string | null>(null);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [conflictLatest, setConflictLatest] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Reset face & editor cleanly whenever selected photo changes (Section 17.1 item 5)
  useEffect(() => {
    if (flipMidTimerRef.current) window.clearTimeout(flipMidTimerRef.current);
    if (flipEndTimerRef.current) window.clearTimeout(flipEndTimerRef.current);
    setFace('front');
    setFlipPhase('idle');
    setEditingNote(false);
    setNoteError(null);
    setConflictLatest(null);
    setConfirmDelete(false);
    setNoteAnnouncement('');
    if (memory) {
      setNaturalSize({ w: memory.width || 4, h: memory.height || 3 });
      setNoteDraft(memory.note ?? '');
      setNoteBaseText(memory.note ?? null);
    }
  }, [selectedMemoryId, memory?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track viewport resize & device rotation cleanly
  useLayoutEffect(() => {
    if (!open) return;
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  // Arrow keys navigate between photos when not typing inside note editor
  useEffect(() => {
    if (!open || navigable.length <= 1 || editingNote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.isContentEditable)
      ) {
        return;
      }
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
  }, [open, navigable.length, editingNote, stepSelectedMemory]);

  useEffect(() => {
    return () => {
      if (flipMidTimerRef.current) window.clearTimeout(flipMidTimerRef.current);
      if (flipEndTimerRef.current) window.clearTimeout(flipEndTimerRef.current);
    };
  }, []);

  if (!open || !memory) return null;

  const isSample = isSampleMemory(memory) || isPublicSampleDemo;
  const canEditNote = !isSample && isHost;
  const canSelfDelete = !isSample && Boolean(getMemoryDeleteToken(memory.id));
  const canDelete = !isSample && (isHost || canSelfDelete);
  const visibleCount = memories.filter((m) => !m.hidden).length;
  const positionNumber = currentIdx + 1;
  const totalCount = navigable.length;
  const fallbackTitle = `Memory ${positionNumber}`;
  const displayCaption = memory.caption?.trim() || fallbackTitle;
  const displayDate = isSampleMemory(memory)
    ? memory.displayDateLabel
    : formatMemoryTimestamp(memory.createdAt);
  const noteText = memory.note?.trim() || null;
  const showNoteControl = Boolean(noteText) || canEditNote;

  // Compute exact fit-to-photo paper dimensions from decoded aspect ratio
  const fitRect = computeTargetViewerPrintRect(
    naturalSize.w,
    naturalSize.h,
    viewport.w,
    viewport.h
  );
  const isWideEnoughForSideArrows =
    viewport.w >= 720 && fitRect.width + 132 <= viewport.w;
  const useCrossfadeFlip = fitRect.width > viewport.w - 48;

  const triggerFlip = (nextFace: 'front' | 'back', startEditing = false) => {
    if (flipPhase !== 'idle') return;
    if (flipMidTimerRef.current) window.clearTimeout(flipMidTimerRef.current);
    if (flipEndTimerRef.current) window.clearTimeout(flipEndTimerRef.current);

    if (nextFace === 'back') {
      setNoteDraft(memory.note ?? '');
      setNoteBaseText(memory.note ?? null);
      setNoteError(null);
      setConflictLatest(null);
    } else {
      setEditingNote(false);
    }

    const finalizeFace = () => {
      setFace(nextFace);
      if (nextFace === 'back') {
        setNoteAnnouncement(`Note for ${displayCaption}`);
        if (startEditing) setEditingNote(true);
      } else {
        setNoteAnnouncement('');
      }
      // Keep focus cleanly on persistent toggle unless opening the text editor
      if (!startEditing) {
        window.requestAnimationFrame(() => {
          flipToggleRef.current?.focus({ preventScroll: true });
        });
      }
    };

    if (reducedMotion) {
      finalizeFace();
      return;
    }

    // 330ms vertical-center flip: 0°->90° (150ms), swap face, -90°->0° (180ms)
    setFlipPhase('out');
    flipMidTimerRef.current = window.setTimeout(() => {
      finalizeFace();
      setFlipPhase('in');
      flipEndTimerRef.current = window.setTimeout(() => {
        setFlipPhase('idle');
      }, 180);
    }, 150);
  };

  const handleSaveNote = async (forceOverwrite = false) => {
    const trimmed = noteDraft.replace(/\r\n?/g, '\n').trim();
    if (countGraphemes(trimmed) > KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH) {
      setNoteError(
        `Keep the note under ${KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH} characters.`
      );
      return;
    }

    setNoteSaving(true);
    setNoteError(null);
    try {
      const updated = await updateMemoryNote(
        memory.id,
        trimmed || null,
        forceOverwrite ? undefined : noteBaseText
      );
      setNoteBaseText(updated.note ?? null);
      setNoteDraft(updated.note ?? '');
      setConflictLatest(null);
      setEditingNote(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NOTE_CONFLICT') {
        const currentMem = err.details?.currentMemory as MemoryRecord | undefined;
        setConflictLatest(currentMem?.note ?? '');
        setNoteBaseText(currentMem?.note ?? null);
        setNoteError(
          'Someone else updated this note just now. Review the current text below before saving yours.'
        );
      } else {
        setNoteError(
          err instanceof Error ? err.message : 'Could not save note. Your draft is safe.'
        );
      }
    } finally {
      setNoteSaving(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteMemoryById(memory.id);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  const noteCharCount = countGraphemes(noteDraft);

  return (
    <div
      className={`viewer-backdrop ${reducedMotion ? 'is-reduced' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !noteSaving && !busy) {
          closeReveal();
        }
      }}
    >
      <div
        ref={trapRef}
        className="viewer-shell"
        role="dialog"
        aria-modal="true"
        aria-label={displayCaption}
        data-testid="memory-reveal-modal"
        tabIndex={-1}
      >
        {/* Single plain header line: "Sample photo · 1 of 4" + Close opposite */}
        <div
          className="viewer-header"
          style={{ width: `${Math.max(fitRect.width, 280)}px` }}
        >
          <p className="viewer-counter" data-testid="viewer-header-counter">
            {isSample
              ? `Sample photo · ${positionNumber} of ${totalCount}`
              : `${positionNumber} of ${totalCount}`}
          </p>

          <button
            type="button"
            className="viewer-close-btn"
            onClick={closeReveal}
            aria-label="Close photo viewer"
            data-testid="reveal-close-button"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        {/* Center row: desktop side arrows (when space fits) + physical paper print */}
        <div className="viewer-stage-row">
          {totalCount > 1 && isWideEnoughForSideArrows && (
            <button
              type="button"
              className="viewer-side-arrow"
              onClick={() => stepSelectedMemory(-1)}
              aria-label="Previous photo"
              data-testid="reveal-prev-button"
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
          )}

          <div
            className={`viewer-print-perspective ${useCrossfadeFlip ? 'is-fade-flip' : ''}`}
          >
            <div
              className={`viewer-paper-print is-face-${face} is-flip-${flipPhase}`}
              style={{
                width: `${fitRect.width}px`,
                minHeight: `${fitRect.height}px`,
              }}
              data-testid="viewer-paper-print"
              data-face={face}
            >
              {face === 'front' ? (
                <div className="viewer-print-front">
                  <div
                    className="viewer-photo-box"
                    style={{
                      width: `${fitRect.imgW}px`,
                      height: `${fitRect.imgH}px`,
                    }}
                  >
                    <AuthenticatedImage
                      memory={memory}
                      variant="display"
                      token={activeToken}
                      className="viewer-photo-img"
                      altOverride={
                        isSampleMemory(memory) ? memory.imageAlt : displayCaption
                      }
                      onNaturalDimensions={(w, h) => {
                        setNaturalSize((prev) =>
                          prev.w === w && prev.h === h ? prev : { w, h }
                        );
                      }}
                    />
                    {memory.hidden && isHost && (
                      <span className="album-hidden-badge">Hidden from guests</span>
                    )}
                  </div>

                  <div className="viewer-print-caption-block">
                    <p className="viewer-caption" data-testid="viewer-caption">
                      {displayCaption}
                    </p>
                    <div className="viewer-meta-row">
                      <p className="viewer-date">
                        {!isSample && memory.contributorAlias ? (
                          <>
                            <span>{memory.contributorAlias} · </span>
                            <time dateTime={memory.createdAt}>{displayDate}</time>
                          </>
                        ) : (
                          <span>{displayDate}</span>
                        )}
                      </p>

                      {showNoteControl && (
                        <button
                          ref={flipToggleRef}
                          type="button"
                          className="viewer-flip-btn"
                          onClick={() => triggerFlip('back', !noteText && canEditNote)}
                          data-testid="viewer-flip-button"
                        >
                          <span>{noteText ? 'Read note' : 'Add a note'}</span>
                          <CornerUpRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="viewer-print-back" data-testid="viewer-print-back">
                  <div className="viewer-back-head">
                    <h3 className="viewer-back-caption">{displayCaption}</h3>
                    {canEditNote && !editingNote && (
                      <button
                        type="button"
                        className="viewer-edit-note-btn"
                        onClick={() => {
                          setNoteDraft(memory.note ?? '');
                          setNoteBaseText(memory.note ?? null);
                          setNoteError(null);
                          setConflictLatest(null);
                          setEditingNote(true);
                        }}
                        data-testid="edit-note-button"
                      >
                        <Pencil size={13} aria-hidden="true" />
                        <span>{noteText ? 'Edit note' : 'Add a note'}</span>
                      </button>
                    )}
                  </div>

                  {editingNote ? (
                    <div className="viewer-note-editor">
                      <label htmlFor="print-note-textarea" className="field-label">
                        Note on the back of this photo
                      </label>
                      <textarea
                        id="print-note-textarea"
                        className="paper-textarea"
                        rows={5}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Write a short memory to keep on the back of this print…"
                        disabled={noteSaving}
                        data-testid="print-note-textarea"
                      />
                      <div className="field-counter-row">
                        <span
                          className={`field-counter ${
                            noteCharCount > KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH
                              ? 'is-over'
                              : ''
                          }`}
                        >
                          {noteCharCount} / {KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH}
                        </span>
                      </div>

                      {noteError && (
                        <p className="field-error-text" role="alert">
                          {noteError}
                        </p>
                      )}

                      {conflictLatest !== null && (
                        <div className="note-conflict-box">
                          <p className="note-conflict-label">Current saved note:</p>
                          <p className="note-conflict-text">
                            {conflictLatest || '(Empty)'}
                          </p>
                        </div>
                      )}

                      <div className="viewer-note-editor-actions">
                        <button
                          type="button"
                          className="paper-ghost-btn"
                          onClick={() => {
                            setEditingNote(false);
                            setNoteError(null);
                            setConflictLatest(null);
                          }}
                          disabled={noteSaving}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="cranberry-btn viewer-save-note-btn"
                          onClick={() =>
                            void handleSaveNote(conflictLatest !== null)
                          }
                          disabled={
                            noteSaving ||
                            noteCharCount > KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH
                          }
                          data-testid="save-note-button"
                        >
                          {noteSaving ? (
                            <>
                              <Loader2 size={14} className="spin" aria-hidden="true" />
                              <span>Saving…</span>
                            </>
                          ) : conflictLatest !== null ? (
                            'Save my version'
                          ) : (
                            'Save note'
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="viewer-back-body">
                      {noteText ? (
                        noteText.split('\n').map((line, i) => (
                          <p key={i} className="viewer-back-paragraph">
                            {line || '\u00A0'}
                          </p>
                        ))
                      ) : (
                        <p className="viewer-back-empty">
                          No note written on this print yet.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="viewer-back-footer">
                    <span className="viewer-date">{displayDate}</span>
                    <button
                      ref={flipToggleRef}
                      type="button"
                      className="viewer-flip-btn"
                      onClick={() => triggerFlip('front')}
                      data-testid="viewer-flip-button"
                    >
                      <span>See photo</span>
                      <CornerDownLeft size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {totalCount > 1 && isWideEnoughForSideArrows && (
            <button
              type="button"
              className="viewer-side-arrow"
              onClick={() => stepSelectedMemory(1)}
              aria-label="Next photo"
              data-testid="reveal-next-button"
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Bottom centered action row: Prev · Shake again · Next on ONE 44px row (Section 9) */}
        <div className="viewer-bottom-bar">
          {totalCount > 1 && !isWideEnoughForSideArrows && (
            <button
              type="button"
              className="viewer-bottom-nav-btn"
              onClick={() => stepSelectedMemory(-1)}
              aria-label="Previous photo"
              data-testid="reveal-prev-button"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          )}

          {visibleCount > 1 && (
            <button
              type="button"
              className="viewer-shake-again-btn"
              onClick={() => {
                setConfirmDelete(false);
                onShakeAgain();
              }}
              disabled={busy || noteSaving}
              data-testid="reveal-shuffle-button"
            >
              Shake again
            </button>
          )}

          {totalCount > 1 && !isWideEnoughForSideArrows && (
            <button
              type="button"
              className="viewer-bottom-nav-btn"
              onClick={() => stepSelectedMemory(1)}
              aria-label="Next photo"
              data-testid="reveal-next-button"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Subtle host/owner moderation strip for real globes only */}
        {(isHost || canDelete) && (
          <div className="viewer-owner-strip">
            {isHost && (
              <button
                type="button"
                className="viewer-owner-action"
                onClick={() => void toggleMemoryHidden(memory.id, !memory.hidden)}
                disabled={busy}
              >
                {memory.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                <span>{memory.hidden ? 'Restore to guests' : 'Hide from guests'}</span>
              </button>
            )}

            {canDelete && !confirmDelete && (
              <button
                type="button"
                className="viewer-owner-action is-danger"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                data-testid="reveal-delete-button"
              >
                <Trash2 size={14} />
                <span>Remove photo</span>
              </button>
            )}

            {canDelete && confirmDelete && (
              <div className="viewer-inline-confirm">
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
                  className="viewer-owner-action"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                >
                  Keep
                </button>
              </div>
            )}
          </div>
        )}

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {noteAnnouncement}
        </div>
      </div>
    </div>
  );
}
