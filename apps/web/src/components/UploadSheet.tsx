import {
  KEEPSAKE_LIMITS,
  PRIVACY_UPLOAD_NOTICE,
} from '@keepsake/shared';
import { Camera, ImagePlus, Loader2, ShieldCheck, X } from 'lucide-react';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      // Hand off preview URL ownership to store's arrival animation
      setDerivatives(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Upload did not complete. Please try again.'
      );
      setSubmitting(false);
    }
  };

  const isBusy = processing || submitting || experienceState === 'uploading';

  return (
    <div
      className="sheet-backdrop"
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
        <div className="dialog-header">
          <div>
            <h2 id="upload-dialog-title" className="dialog-title">
              Add a memory
            </h2>
            <p className="dialog-subtitle">
              Place a photo inside the snow globe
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
          <input
            ref={fileInputRef}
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
            <div className="upload-dropzone">
              <button
                type="button"
                className="upload-pick-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBusy}
                data-testid="choose-photo-button"
              >
                {processing ? (
                  <>
                    <Loader2 size={24} className="spin" />
                    <span>Preparing privacy-safe copy…</span>
                  </>
                ) : (
                  <>
                    <span className="upload-icon-cluster" aria-hidden="true">
                      <Camera size={22} />
                      <ImagePlus size={22} />
                    </span>
                    <span className="upload-pick-title">
                      Take or choose a photo
                    </span>
                    <span className="upload-pick-hint">
                      JPEG, PNG, or WebP · resized on your device
                    </span>
                  </>
                )}
              </button>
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
                    {derivatives.displayWidth}×{derivatives.displayHeight} ·{' '}
                    {Math.round(derivatives.displayBlob.size / 1024)} KB
                  </span>
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isBusy}
                  >
                    Change photo
                  </button>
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
              placeholder="Warm cocoa after midnight mass…"
              className="text-input"
              disabled={isBusy}
            />
          </div>

          <div className="field-group">
            <label htmlFor="memory-alias" className="field-label">
              Your name or nickname <span className="field-optional">(optional)</span>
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
              {PRIVACY_UPLOAD_NOTICE} Original camera files and EXIF location metadata
              never leave your device.
            </span>
          </p>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="dialog-actions">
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
              className="primary-btn"
              disabled={!derivatives || isBusy}
              data-testid="submit-memory-button"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="spin" />
                  <span>Placing in globe…</span>
                </>
              ) : (
                'Place in Globe'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Frost-white arriving Polaroid overlay that glides toward the snow globe canvas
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
