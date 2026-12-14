import {
  KEEPSAKE_LIMITS,
  PRIVACY_UPLOAD_NOTICE,
} from '@keepsake/shared';
import { Camera, ImagePlus, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { getSavedGuestAlias, saveGuestAlias } from '../backend/runtime';
import {
  ImageProcessingError,
  processPhotoForKeepsake,
  type ProcessedImageDerivatives,
} from '../upload/imageProcessor';
import { useKeepsakeStore } from '../states/store';

interface UploadSheetProps {
  open: boolean;
  reducedMotion: boolean;
}

export function UploadSheet({ open, reducedMotion }: UploadSheetProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const cancelUpload = useKeepsakeStore((s) => s.cancelUpload);
  const submitUpload = useKeepsakeStore((s) => s.submitUpload);

  const trapRef = useFocusTrap(open);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [derivatives, setDerivatives] = useState<ProcessedImageDerivatives | null>(
    null
  );
  const [processing, setProcessing] = useState(false);
  const [caption, setCaption] = useState('');
  const [alias, setAlias] = useState(() => getSavedGuestAlias());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Clean up preview blob URL when sheet closes without submitting
  useEffect(() => {
    if (!open) {
      setDerivatives((prev) => {
        if (prev && experienceState !== 'memory-arrival') {
          URL.revokeObjectURL(prev.previewObjectUrl);
        }
        return null;
      });
      setCaption('');
      setError(null);
      setProcessing(false);
      setSubmitting(false);
    }
  }, [open, experienceState]);

  if (!open) return null;

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProcessing(true);

    try {
      const processed = await processPhotoForKeepsake(file);
      setDerivatives((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewObjectUrl);
        return processed;
      });
    } catch (err) {
      if (err instanceof ImageProcessingError) {
        setError(err.message);
      } else {
        setError('Could not prepare that photo. Please try a JPEG, PNG, or WebP file.');
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!derivatives || submitting) return;
    setError(null);
    setSubmitting(true);
    saveGuestAlias(alias);

    try {
      await submitUpload(
        {
          derivatives,
          caption: caption.trim() || null,
          contributorAlias: alias.trim() || null,
        },
        reducedMotion
      );
      setDerivatives(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Upload did not complete. Please check your connection and try again.'
      );
      setSubmitting(false);
    }
  };

  const isBusy = processing || submitting || experienceState === 'uploading';

  return (
    <div
      className="sheet-backdrop sheet-backdrop-mobile-bottom"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) cancelUpload();
      }}
    >
      <div
        ref={trapRef}
        className="frosted-dialog upload-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
        tabIndex={-1}
      >
        <div className="sheet-drag-handle" aria-hidden="true" />

        <div className="dialog-header">
          <div>
            <h2 id="upload-dialog-title" className="dialog-title">
              Add a memory
            </h2>
            <p className="dialog-subtitle">
              Snap a moment or pick a photo — it lands right inside the snow globe
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={cancelUpload}
            disabled={isBusy}
            aria-label="Close add memory sheet"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="upload-form">
          {/* Direct camera capture input (1-tap rear camera on mobile phones) */}
          <input
            ref={cameraInputRef}
            id="keepsake-camera-input"
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleFilePicked(file);
              e.target.value = '';
            }}
          />

          {/* Standard photo library / file picker input */}
          <input
            ref={libraryInputRef}
            id="keepsake-photo-input"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleFilePicked(file);
              e.target.value = '';
            }}
          />

          {!derivatives ? (
            <div className="upload-capture-grid">
              {processing ? (
                <div className="upload-processing-box" role="status">
                  <Loader2 size={24} className="spin" />
                  <span>Preparing privacy-safe Polaroid…</span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="capture-choice-btn is-camera"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={isBusy}
                    data-testid="take-photo-button"
                  >
                    <span className="capture-choice-icon" aria-hidden="true">
                      <Camera size={24} />
                    </span>
                    <span className="capture-choice-title">Take Photo</span>
                    <span className="capture-choice-hint">Open camera</span>
                  </button>

                  <button
                    type="button"
                    className="capture-choice-btn"
                    onClick={() => libraryInputRef.current?.click()}
                    disabled={isBusy}
                    data-testid="choose-photo-button"
                  >
                    <span className="capture-choice-icon" aria-hidden="true">
                      <ImagePlus size={24} />
                    </span>
                    <span className="capture-choice-title">Photo Library</span>
                    <span className="capture-choice-hint">Choose existing</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="upload-preview-wrap">
              <div className="polaroid-preview-card">
                <img
                  src={derivatives.previewObjectUrl}
                  alt="Prepared memory preview"
                  className="polaroid-preview-img"
                />
                <div className="polaroid-preview-meta">
                  <span>
                    Ready · {Math.round(derivatives.displayBlob.size / 1024)} KB
                  </span>
                  <div className="preview-retake-links">
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isBusy}
                    >
                      Retake
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => libraryInputRef.current?.click()}
                      disabled={isBusy}
                    >
                      Library
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="field-group">
            <label htmlFor="memory-caption" className="field-label">
              Caption <span className="field-optional">(optional)</span>
            </label>
            <input
              id="memory-caption"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={KEEPSAKE_LIMITS.MAX_CAPTION_LENGTH}
              placeholder="Warm cocoa by the tree…"
              className="text-input"
              disabled={isBusy}
            />
          </div>

          <div className="field-group">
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
              className="text-input"
              disabled={isBusy}
            />
          </div>

          <p className="privacy-notice">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              {PRIVACY_UPLOAD_NOTICE} Original files & EXIF location data stay on your
              device.
            </span>
          </p>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="dialog-actions upload-sticky-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={cancelUpload}
              disabled={isBusy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn upload-submit-btn"
              disabled={!derivatives || isBusy}
              data-testid="submit-memory-button"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="spin" />
                  <span>Placing in globe…</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  <span>Place in Globe</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Dramatic frost-white arriving Polaroid overlay that glides right into the snow globe
 * during the `memory-arrival` choreography.
 */
export function MemoryArrivalOverlay({ reducedMotion }: { reducedMotion: boolean }) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const previewUrl = useKeepsakeStore((s) => s.arrivingPreviewUrl);

  if (experienceState !== 'memory-arrival' || !previewUrl) return null;

  return (
    <div
      className={`arrival-overlay ${reducedMotion ? 'reduced' : ''}`}
      aria-hidden="true"
    >
      <div className="arrival-frost-card">
        <img src={previewUrl} alt="" />
        <span className="arrival-sparkle" />
      </div>
    </div>
  );
}
