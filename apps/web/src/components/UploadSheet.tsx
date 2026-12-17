import { KEEPSAKE_LIMITS, PRIVACY_UPLOAD_NOTICE } from '@keepsake/shared';
import { Camera, ImagePlus, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { ApiClientError } from '../backend/client';
import { getDataClient, getSavedGuestAlias, saveGuestAlias } from '../backend/runtime';
import { useKeepsakeStore } from '../states/store';
import {
  ImageProcessingError,
  processPhotoForKeepsake,
  type ProcessedImageDerivatives,
} from '../upload/imageProcessor';

interface UploadSheetProps {
  open: boolean;
  reducedMotion: boolean;
}

type QueueItemStatus =
  | 'preparing'
  | 'ready'
  | 'invalid'
  | 'adding'
  | 'added'
  | 'failed';

interface UploadQueueItem {
  localId: string;
  file: File;
  displayName: string;
  caption: string;
  status: QueueItemStatus;
  errorMessage: string | null;
  derivatives: ProcessedImageDerivatives | null;
  serverMemoryId: string | null;
}

let queueIdSeq = 1;

function nextLocalId(): string {
  queueIdSeq += 1;
  return `q_${Date.now()}_${queueIdSeq}`;
}

/** Middle-truncates long filenames while preserving the file extension (Section 15.1). */
function formatMiddleTruncatedFilename(name: string, maxLen = 28): string {
  if (name.length <= maxLen) return name;
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx > 0 && name.length - dotIdx <= 8 ? name.slice(dotIdx) : '';
  const stem = ext ? name.slice(0, dotIdx) : name;
  const keep = Math.max(8, maxLen - ext.length - 1);
  const head = Math.ceil(keep * 0.62);
  const tail = Math.max(2, keep - head);
  return `${stem.slice(0, head)}…${stem.slice(-tail)}${ext}`;
}

function getFriendlyFormatMessage(file: File, err: unknown): string {
  if (err instanceof ImageProcessingError) {
    if (err.code === 'UNSUPPORTED_FORMAT') {
      return 'This file type isn’t supported. Choose a JPEG, PNG, or WebP photo.';
    }
    if (err.code === 'FILE_TOO_LARGE') {
      return `This photo is larger than ${Math.round(
        KEEPSAKE_LIMITS.MAX_SOURCE_FILE_BYTES / (1024 * 1024)
      )} MB.`;
    }
    if (err.code === 'DECODE_FAILED') {
      return 'This file couldn’t be read.';
    }
    return err.message;
  }
  if (file.type && !file.type.startsWith('image/')) {
    return 'This file type isn’t supported. Choose a JPEG, PNG, or WebP photo.';
  }
  return 'This file couldn’t be read.';
}

/**
 * Multi-file Add Photos review sheet (Section 15):
 * - Append-mode multi-select + drag-and-drop + mobile camera capture.
 * - Bounded decode concurrency (2 desktop / 1 compact) & bounded upload concurrency (2).
 * - Keeps valid photos eligible when another file fails; retries ONLY failed rows.
 * - Unsaved discard confirmation on close/Escape without losing already saved photos.
 */
export function UploadSheet({ open, reducedMotion }: UploadSheetProps) {
  const event = useKeepsakeStore((s) => s.event);
  const memories = useKeepsakeStore((s) => s.memories);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const cancelUpload = useKeepsakeStore((s) => s.cancelUpload);
  const confirmUploadedMemory = useKeepsakeStore((s) => s.confirmUploadedMemory);
  const openGallery = useKeepsakeStore((s) => s.openGallery);
  const refreshMemories = useKeepsakeStore((s) => s.refreshMemories);

  const trapRef = useFocusTrap(open);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<UploadQueueItem[]>([]);

  const [items, setItems] = useState<UploadQueueItem[]>([]);
  const [alias, setAlias] = useState(() => getSavedGuestAlias());
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchConfirmed, setBatchConfirmed] = useState(0);
  const [permissionLost, setPermissionLost] = useState(false);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  itemsRef.current = items;

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const revokeAllPreviews = useCallback((list: UploadQueueItem[]) => {
    for (const item of list) {
      if (item.derivatives?.previewObjectUrl) {
        URL.revokeObjectURL(item.derivatives.previewObjectUrl);
      }
    }
  }, []);

  // Clean up object URLs and reset local state whenever the sheet closes
  useEffect(() => {
    if (!open) {
      revokeAllPreviews(itemsRef.current);
      setItems([]);
      setIsDraggingOver(false);
      setSavingBatch(false);
      setBatchTotal(0);
      setBatchConfirmed(0);
      setPermissionLost(false);
      setConfirmDiscardOpen(false);
      setLiveStatus('');
    }
  }, [open, revokeAllPreviews]);

  const hasUnsavedWork = items.some(
    (i) =>
      i.status === 'preparing' ||
      i.status === 'ready' ||
      i.status === 'failed' ||
      i.status === 'adding'
  );

  const requestClose = useCallback(() => {
    if (savingBatch) return;
    if (hasUnsavedWork) {
      setConfirmDiscardOpen(true);
      return;
    }
    cancelUpload();
  }, [savingBatch, hasUnsavedWork, cancelUpload]);

  // Consistent Escape behavior with unsaved-changes confirmation (Section 20.1 item 4)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, confirmDiscardOpen, requestClose]);

  const enqueueFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const picked = Array.from(fileList);
      if (picked.length === 0) return;

      const cap = event?.memoryCap ?? KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP;
      const existingServerCount = memories.length;
      const alreadyPendingValid = itemsRef.current.filter(
        (i) => i.status === 'preparing' || i.status === 'ready' || i.status === 'failed'
      ).length;
      let remainingCapacity = Math.max(0, cap - existingServerCount - alreadyPendingValid);

      const created: UploadQueueItem[] = picked.map((file) => {
        const localId = nextLocalId();
        if (remainingCapacity <= 0) {
          return {
            localId,
            file,
            displayName: file.name || 'Photo',
            caption: '',
            status: 'invalid',
            errorMessage: `This globe has reached its limit of ${cap} photos.`,
            derivatives: null,
            serverMemoryId: null,
          };
        }
        remainingCapacity -= 1;
        return {
          localId,
          file,
          displayName: file.name || 'Photo',
          caption: '',
          status: 'preparing',
          errorMessage: null,
          derivatives: null,
          serverMemoryId: null,
        };
      });

      setItems((prev) => [...prev, ...created]);
      setConfirmDiscardOpen(false);

      // Bounded decode concurrency: 1 on compact/low-memory devices, 2 on desktop (Section 15.2)
      const toDecode = created.filter((c) => c.status === 'preparing');
      const decodeConcurrency =
        typeof window !== 'undefined' && window.innerWidth < 640 ? 1 : 2;

      let cursor = 0;
      const worker = async () => {
        while (cursor < toDecode.length) {
          const idx = cursor;
          cursor += 1;
          const entry = toDecode[idx]!;
          try {
            const processed = await processPhotoForKeepsake(entry.file);
            // Only update if row wasn't removed while decoding
            setItems((prev) => {
              const exists = prev.some((p) => p.localId === entry.localId);
              if (!exists) {
                URL.revokeObjectURL(processed.previewObjectUrl);
                return prev;
              }
              return prev.map((p) =>
                p.localId === entry.localId
                  ? {
                      ...p,
                      status: 'ready',
                      errorMessage: null,
                      derivatives: processed,
                    }
                  : p
              );
            });
          } catch (err) {
            const msg = getFriendlyFormatMessage(entry.file, err);
            setItems((prev) =>
              prev.map((p) =>
                p.localId === entry.localId
                  ? { ...p, status: 'invalid', errorMessage: msg, derivatives: null }
                  : p
              )
            );
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(decodeConcurrency, toDecode.length) }, () => worker())
      );
    },
    [event?.memoryCap, memories.length]
  );

  const removeRow = (localId: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target?.derivatives?.previewObjectUrl) {
        URL.revokeObjectURL(target.derivatives.previewObjectUrl);
      }
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const updateRowCaption = (localId: string, value: string) => {
    setItems((prev) =>
      prev.map((i) => (i.localId === localId ? { ...i, caption: value } : i))
    );
  };

  const runBatchSave = async (onlyFailed: boolean) => {
    if (!event || !activeToken || savingBatch || permissionLost) return;
    if (isOffline) {
      setLiveStatus('You’re offline. Reconnect to add these photos.');
      return;
    }

    const targets = itemsRef.current.filter((i) =>
      onlyFailed
        ? i.status === 'failed' && Boolean(i.derivatives)
        : (i.status === 'ready' || i.status === 'failed') && Boolean(i.derivatives)
    );
    if (targets.length === 0) return;

    saveGuestAlias(alias);
    setSavingBatch(true);
    setBatchTotal(targets.length);
    setBatchConfirmed(0);
    setLiveStatus(
      targets.length === 1 ? 'Adding 1 photo…' : `Adding ${targets.length} photos…`
    );

    const client = getDataClient();
    const targetIds = new Set(targets.map((t) => t.localId));
    setItems((prev) =>
      prev.map((i) =>
        targetIds.has(i.localId) ? { ...i, status: 'adding', errorMessage: null } : i
      )
    );

    let cursor = 0;
    let confirmed = 0;
    let failedCount = 0;
    let lostAccess = false;

    const uploadWorker = async () => {
      while (cursor < targets.length && !lostAccess) {
        const idx = cursor;
        cursor += 1;
        const row = targets[idx]!;
        if (!row.derivatives) continue;

        try {
          const result = await client.uploadMemory(event.publicId, activeToken, {
            derivatives: row.derivatives,
            caption: row.caption.trim() || null,
            contributorAlias: alias.trim() || null,
          });
          confirmUploadedMemory(result);
          confirmed += 1;
          setBatchConfirmed(confirmed);
          setLiveStatus(`${confirmed} of ${targets.length} added`);
          setItems((prev) =>
            prev.map((i) =>
              i.localId === row.localId
                ? {
                    ...i,
                    status: 'added',
                    errorMessage: null,
                    serverMemoryId: result.memory.id,
                  }
                : i
            )
          );
        } catch (err) {
          failedCount += 1;
          if (
            err instanceof ApiClientError &&
            (err.status === 403 || err.code === 'UPLOADS_CLOSED')
          ) {
            lostAccess = true;
            setPermissionLost(true);
            setLiveStatus('This link can no longer add photos.');
            void refreshMemories();
            setItems((prev) =>
              prev.map((i) =>
                i.status === 'adding'
                  ? {
                      ...i,
                      status: 'failed',
                      errorMessage: 'This link can no longer add photos.',
                    }
                  : i
              )
            );
            return;
          }

          const message =
            err instanceof Error
              ? err.message
              : 'Could not add this photo. Check your connection and try again.';
          setItems((prev) =>
            prev.map((i) =>
              i.localId === row.localId
                ? { ...i, status: 'failed', errorMessage: message }
                : i
            )
          );
        }
      }
    };

    // Bounded upload concurrency: max 2 simultaneous saves (Section 15.2)
    await Promise.all(
      Array.from({ length: Math.min(2, targets.length) }, () => uploadWorker())
    );

    setSavingBatch(false);
    if (!lostAccess) {
      if (failedCount === 0 && confirmed > 0) {
        setLiveStatus(
          confirmed === 1 ? '1 photo added.' : `${confirmed} photos added.`
        );
      } else if (confirmed > 0 && failedCount > 0) {
        setLiveStatus(
          `${confirmed} ${confirmed === 1 ? 'photo' : 'photos'} added. ${failedCount} couldn’t be added.`
        );
      } else if (failedCount > 0) {
        setLiveStatus(
          `${failedCount} ${failedCount === 1 ? 'photo' : 'photos'} couldn’t be added.`
        );
      }
    }
  };

  if (!open) return null;

  const readyCount = items.filter((i) => i.status === 'ready').length;
  const preparingCount = items.filter((i) => i.status === 'preparing').length;
  const invalidCount = items.filter((i) => i.status === 'invalid').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;
  const addedCount = items.filter((i) => i.status === 'added').length;

  const allDone =
    addedCount > 0 &&
    readyCount === 0 &&
    preparingCount === 0 &&
    failedCount === 0 &&
    !savingBatch;

  const summaryText = (() => {
    if (permissionLost) return 'This link can no longer add photos.';
    if (isOffline && (readyCount > 0 || failedCount > 0)) {
      return 'You’re offline. Reconnect to add these photos.';
    }
    if (savingBatch) return `${batchConfirmed} of ${batchTotal} added`;
    if (allDone) {
      return addedCount === 1 ? '1 photo added.' : `${addedCount} photos added.`;
    }
    if (addedCount > 0 && failedCount > 0) {
      return `${addedCount} ${addedCount === 1 ? 'photo' : 'photos'} added. ${failedCount} couldn’t be added.`;
    }
    if (failedCount > 0 && readyCount === 0) {
      return `${failedCount} ${failedCount === 1 ? 'photo' : 'photos'} couldn’t be added.`;
    }
    const parts: string[] = [];
    if (preparingCount > 0) parts.push(`${preparingCount} preparing`);
    if (readyCount > 0) parts.push(`${readyCount} ready`);
    if (invalidCount > 0) parts.push(`${invalidCount} needs attention`);
    return parts.join(' · ');
  })();

  const statusBadgeLabel = (status: QueueItemStatus) => {
    switch (status) {
      case 'preparing':
        return 'Preparing';
      case 'ready':
        return 'Ready';
      case 'invalid':
        return 'Needs attention';
      case 'adding':
        return 'Adding';
      case 'added':
        return 'Added';
      case 'failed':
        return 'Needs attention';
    }
  };

  return (
    <div
      className="paper-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={trapRef}
        className="paper-dialog upload-paper-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
        data-testid="upload-sheet-dialog"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <div>
            <h2 id="upload-dialog-title" className="paper-dialog-title">
              Add photos
            </h2>
            {event && <p className="paper-dialog-subtitle">{event.title}</p>}
          </div>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={requestClose}
            disabled={savingBatch}
            aria-label="Close add photos sheet"
            data-testid="close-upload-sheet-button"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Unsaved discard confirmation overlay inside sheet (Section 15.2 item 8) */}
        {confirmDiscardOpen && (
          <div
            className="discard-confirm-banner"
            role="alertdialog"
            aria-labelledby="discard-title"
            data-testid="upload-discard-confirm"
          >
            <p id="discard-title" className="discard-confirm-title">
              Discard unsaved photos?
            </p>
            <p className="discard-confirm-copy">
              {readyCount + failedCount + preparingCount}{' '}
              {readyCount + failedCount + preparingCount === 1
                ? 'selected photo and its caption have'
                : 'selected photos and their captions have'}{' '}
              not been added yet.
              {addedCount > 0 && ' Photos already added will stay in the album.'}
            </p>
            <div className="discard-confirm-actions">
              <button
                type="button"
                className="paper-ghost-btn"
                onClick={() => setConfirmDiscardOpen(false)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="danger-btn-sm"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  cancelUpload();
                }}
                data-testid="confirm-discard-uploads-button"
              >
                Discard unsaved photos
              </button>
            </div>
          </div>
        )}

        <div className="upload-sheet-scroll">
          {/* Hidden native pickers (append multiple photos or snap with phone camera) */}
          <input
            ref={libraryInputRef}
            id="keepsake-photo-input"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/*"
            className="sr-only"
            onChange={(e) => {
              if (e.target.files) {
                void enqueueFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            id="keepsake-camera-input"
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              if (e.target.files) {
                void enqueueFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          {/* Dropzone + Choose photos button (Section 15.1) */}
          {!permissionLost && (
            <div
              className={`upload-dropzone ${isDraggingOver ? 'is-dragover' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!savingBatch) setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                if (!savingBatch && e.dataTransfer.files?.length) {
                  void enqueueFiles(e.dataTransfer.files);
                }
              }}
            >
              <div className="upload-dropzone-actions">
                <button
                  type="button"
                  className="paper-outline-btn"
                  onClick={() => libraryInputRef.current?.click()}
                  disabled={savingBatch}
                  data-testid="choose-photo-button"
                >
                  <ImagePlus size={16} aria-hidden="true" />
                  <span>Choose photos</span>
                </button>

                <button
                  type="button"
                  className="paper-ghost-btn upload-camera-btn"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={savingBatch}
                  data-testid="take-photo-button"
                >
                  <Camera size={16} aria-hidden="true" />
                  <span>Take photo</span>
                </button>

                <span className="upload-drop-hint">or drop them here</span>
              </div>

              <p className="upload-constraints-hint">
                JPEG, PNG, or WebP · up to{' '}
                {Math.round(KEEPSAKE_LIMITS.MAX_SOURCE_FILE_BYTES / (1024 * 1024))} MB each ·{' '}
                {Math.max(
                  0,
                  (event?.memoryCap ?? KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP) -
                    memories.length
                )}{' '}
                spots left
              </p>
            </div>
          )}

          {/* Review rows (72×72 thumbs, middle-truncated filename, status, caption, 44px Remove) */}
          {items.length > 0 && (
            <ul className="upload-review-list" role="list" data-testid="upload-review-list">
              {items.map((item) => {
                const locked =
                  item.status === 'adding' ||
                  item.status === 'added' ||
                  savingBatch;
                const canCaption =
                  item.status === 'ready' ||
                  item.status === 'failed' ||
                  item.status === 'preparing';

                return (
                  <li
                    key={item.localId}
                    className={`upload-review-row is-${item.status}`}
                    data-testid="upload-review-row"
                    data-status={item.status}
                  >
                    <div className="upload-row-thumb">
                      {item.derivatives?.previewObjectUrl ? (
                        <img
                          src={item.derivatives.previewObjectUrl}
                          alt={`Preview of ${item.displayName}`}
                        />
                      ) : item.status === 'preparing' ? (
                        <Loader2 size={18} className="spin" aria-hidden="true" />
                      ) : (
                        <span className="upload-row-thumb-empty" aria-hidden="true">
                          !
                        </span>
                      )}
                    </div>

                    <div className="upload-row-body">
                      <div className="upload-row-head">
                        <span
                          className="upload-row-filename"
                          title={item.displayName}
                          aria-label={item.displayName}
                        >
                          {formatMiddleTruncatedFilename(item.displayName)}
                        </span>
                        <span className={`upload-row-status is-${item.status}`}>
                          {statusBadgeLabel(item.status)}
                        </span>
                      </div>

                      {item.errorMessage && (
                        <p className="upload-row-error" role="alert">
                          {item.errorMessage}
                        </p>
                      )}

                      {canCaption && (
                        <input
                          type="text"
                          value={item.caption}
                          onChange={(e) => updateRowCaption(item.localId, e.target.value)}
                          maxLength={KEEPSAKE_LIMITS.MAX_CAPTION_LENGTH}
                          placeholder="Caption (optional)"
                          aria-label={`Caption for ${item.displayName}`}
                          className="paper-input upload-row-caption"
                          disabled={locked}
                        />
                      )}

                      {item.status === 'added' && item.caption.trim() && (
                        <p className="upload-row-saved-caption">{item.caption.trim()}</p>
                      )}
                    </div>

                    {item.status !== 'added' && (
                      <button
                        type="button"
                        className="paper-icon-btn upload-row-remove"
                        onClick={() => removeRow(item.localId)}
                        disabled={item.status === 'adding' || savingBatch}
                        aria-label={`Remove ${item.caption.trim() || item.displayName}`}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Optional contributor name + privacy line */}
          {items.length > 0 && !allDone && !permissionLost && (
            <div className="upload-contributor-row">
              <label htmlFor="memory-alias" className="field-label">
                Your name <span className="field-optional">(optional)</span>
              </label>
              <input
                id="memory-alias"
                type="text"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                maxLength={KEEPSAKE_LIMITS.MAX_ALIAS_LENGTH}
                placeholder="Aunt Clara"
                className="paper-input"
                disabled={savingBatch}
              />
            </div>
          )}

          <p className="upload-privacy-line">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              {PRIVACY_UPLOAD_NOTICE} Original files and EXIF location metadata stay on
              your device.
            </span>
          </p>
        </div>

        {/* Opaque sticky footer (Section 15.1–15.3) */}
        <div className="upload-sheet-footer">
          <p className="upload-footer-summary" role="status" aria-live="polite">
            {summaryText || 'Select one or more photos to review before adding.'}
          </p>

          <div className="upload-footer-actions">
            {permissionLost ? (
              <button
                type="button"
                className="cranberry-btn"
                onClick={cancelUpload}
              >
                Back to globe
              </button>
            ) : allDone ? (
              <>
                <button
                  type="button"
                  className="paper-ghost-btn"
                  onClick={cancelUpload}
                  data-testid="upload-back-to-globe-button"
                >
                  Back to globe
                </button>
                <button
                  type="button"
                  className="cranberry-btn"
                  onClick={() => {
                    cancelUpload();
                    openGallery(reducedMotion);
                  }}
                  data-testid="upload-view-photos-button"
                >
                  View photos
                </button>
              </>
            ) : failedCount > 0 && readyCount === 0 ? (
              <>
                {addedCount > 0 && (
                  <button
                    type="button"
                    className="paper-ghost-btn"
                    onClick={() => {
                      cancelUpload();
                      openGallery(reducedMotion);
                    }}
                    disabled={savingBatch}
                  >
                    Check album
                  </button>
                )}
                <button
                  type="button"
                  className="cranberry-btn"
                  onClick={() => void runBatchSave(true)}
                  disabled={savingBatch || isOffline}
                  data-testid="retry-failed-uploads-button"
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>
                    Retry {failedCount} {failedCount === 1 ? 'photo' : 'photos'}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="cranberry-btn"
                onClick={() => void runBatchSave(false)}
                disabled={
                  savingBatch ||
                  isOffline ||
                  preparingCount > 0 ||
                  readyCount + failedCount === 0
                }
                data-testid="submit-memory-button"
              >
                {savingBatch ? (
                  <>
                    <Loader2 size={15} className="spin" aria-hidden="true" />
                    <span>Adding…</span>
                  </>
                ) : (
                  <span>
                    Add {readyCount + failedCount}{' '}
                    {readyCount + failedCount === 1 ? 'photo' : 'photos'}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </div>
      </div>
    </div>
  );
}

/** Kept as no-op export for clean compatibility; new uploads animate the cabin eave bulbs directly. */
export function MemoryArrivalOverlay(_props: { reducedMotion: boolean }) {
  return null;
}
