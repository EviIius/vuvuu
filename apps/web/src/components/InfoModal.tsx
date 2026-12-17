import { Archive, ChevronRight, X } from 'lucide-react';
import { useFocusTrap } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';
import type { VisualQuality } from '../themes/registry';

interface InfoModalProps {
  systemReducedMotion: boolean;
  effectiveReducedMotion: boolean;
}

/**
 * About Keepsake & preferences dialog (Section 10 & 13.1):
 * - Warm paper surface with thin dividers (no nested borders).
 * - Public demo instructions include direct prop discovery hint.
 * - Native radio group for Visual detail (Low / Medium / High).
 * - Positively worded Ambient motion switch (On / Off) mapped cleanly to userReducedMotion.
 * - Omits redundant Create button when already open above the public home screen.
 */
export function InfoModal({
  systemReducedMotion,
  effectiveReducedMotion,
}: InfoModalProps) {
  const open = useKeepsakeStore((s) => s.infoModalOpen);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
  const event = useKeepsakeStore((s) => s.event);
  const quality = useKeepsakeStore((s) => s.quality);
  const userReducedMotion = useKeepsakeStore((s) => s.userReducedMotion);
  const archiveContext = useKeepsakeStore((s) => s.archiveContext);
  const setInfoModalOpen = useKeepsakeStore((s) => s.setInfoModalOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const openArchive = useKeepsakeStore((s) => s.openArchive);
  const setQuality = useKeepsakeStore((s) => s.setQuality);
  const setUserReducedMotion = useKeepsakeStore((s) => s.setUserReducedMotion);

  const trapRef = useFocusTrap(open);

  if (!open) return null;

  const ambientMotionOn = !effectiveReducedMotion;
  const yearDisplay = event?.year ?? 2026;

  return (
    <div
      className="paper-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setInfoModalOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="paper-dialog info-paper-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="keepsake-info-title"
        data-testid="info-modal"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <h2 id="keepsake-info-title" className="paper-dialog-title">
            About Keepsake
          </h2>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={() => setInfoModalOpen(false)}
            aria-label="Close about Keepsake"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="info-paper-body">
          <p className="info-paper-copy">
            Keepsake gathers a year’s favorite photos inside one quiet holiday snow
            globe. Drag or use the arrows to look around all four sides, or open the
            album to browse every print.
          </p>
          <p className="info-paper-copy">
            {isPublicSampleDemo
              ? 'Tap the present, window, lantern or ornament to find a photo. Shake for a surprise.'
              : 'Press Shake to stir the snow and reveal a memory, or browse every shared photo in the album.'}
          </p>

          <details className="privacy-disclosure">
            <summary className="privacy-disclosure-summary">
              <ChevronRight size={15} className="disclosure-chevron" aria-hidden="true" />
              <span>How photos are handled</span>
            </summary>
            <p className="privacy-disclosure-body">
              No accounts, ads, AI face recognition, or public listings. Photos are
              resized on your device and camera EXIF location metadata is stripped
              before saving. Only people with your private link can view this globe.
            </p>
          </details>

          <hr className="paper-divider" />

          {/* Native radio group for Visual detail (Low / Medium / High) */}
          <fieldset className="setting-fieldset">
            <div className="setting-row-head">
              <legend className="field-label">Visual detail</legend>
              <p className="setting-helper">
                Adjusts render sharpness, reflections, and falling snow.
              </p>
            </div>
            <div className="radio-segment-group">
              {(['low', 'medium', 'high'] as VisualQuality[]).map((tier) => (
                <label
                  key={tier}
                  className={`radio-segment-option ${quality === tier ? 'is-selected' : ''}`}
                  data-testid={`quality-tier-${tier}`}
                >
                  <input
                    type="radio"
                    name="keepsake-visual-detail"
                    value={tier}
                    checked={quality === tier}
                    onChange={() => setQuality(tier)}
                    className="sr-only"
                  />
                  <span>{tier[0]!.toUpperCase() + tier.slice(1)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <hr className="paper-divider" />

          {/* Positively worded Ambient motion switch: On = active, Off = paused */}
          <div className="setting-switch-row">
            <div>
              <span className="field-label" id="ambient-motion-label">
                Ambient motion
              </span>
              <p className="setting-helper">
                {systemReducedMotion
                  ? 'Off because your device’s Reduce Motion setting is turned on. Manual turns and direct photo opens stay available.'
                  : 'Falling snow, chimney smoke, and gentle globe motion. Music is controlled separately.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-labelledby="ambient-motion-label"
              aria-checked={ambientMotionOn}
              disabled={systemReducedMotion}
              className={`ambient-switch-btn ${ambientMotionOn ? 'is-on' : 'is-off'}`}
              onClick={() => setUserReducedMotion(!userReducedMotion)}
              data-testid="reduced-motion-toggle"
            >
              <span className="ambient-switch-track" aria-hidden="true">
                <span className="ambient-switch-thumb" />
              </span>
              <span className="ambient-switch-state">
                {ambientMotionOn ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {!isPublicSampleDemo && (
            <>
              <hr className="paper-divider" />
              <div className="info-secondary-links">
                {archiveContext && (
                  <button
                    type="button"
                    className="paper-ghost-btn"
                    onClick={() => {
                      setInfoModalOpen(false);
                      void openArchive(effectiveReducedMotion);
                    }}
                  >
                    <Archive size={15} aria-hidden="true" />
                    <span>Open yearly archive</span>
                  </button>
                )}
                <button
                  type="button"
                  className="paper-underline-btn"
                  onClick={() => {
                    setInfoModalOpen(false);
                    setCreateModalOpen(true);
                  }}
                  data-testid="info-create-keepsake-button"
                >
                  Create a new globe
                </button>
              </div>
            </>
          )}

          <p className="info-edition-footnote">
            Keepsake {yearDisplay} · Snowglobe Shuffle
          </p>
        </div>
      </div>
    </div>
  );
}
