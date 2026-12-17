import { Archive, PauseCircle, Plus, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useFocusTrap } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';
import type { VisualQuality } from '../themes/registry';

interface InfoModalProps {
  systemReducedMotion: boolean;
  effectiveReducedMotion: boolean;
}

export function InfoModal({
  systemReducedMotion,
  effectiveReducedMotion,
}: InfoModalProps) {
  const open = useKeepsakeStore((s) => s.infoModalOpen);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const isPublicSampleDemo = useKeepsakeStore((s) => s.isPublicSampleDemo);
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

  return (
    <div
      className="sheet-backdrop sheet-backdrop-mobile-bottom"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setInfoModalOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="frosted-dialog info-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="keepsake-info-title"
        data-testid="info-modal"
        tabIndex={-1}
      >
        <div className="sheet-drag-handle" aria-hidden="true" />

        <div className="dialog-header">
          <div>
            <h2 id="keepsake-info-title" className="dialog-title">
              About Keepsake
            </h2>
            <p className="dialog-subtitle">
              {isPublicSampleDemo
                ? 'Public Demo · bundled winter examples'
                : runtimeMode === 'demo'
                  ? 'Local Demo Mode · stored privately on this device'
                  : 'Shared Keepsake · private invite links'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setInfoModalOpen(false)}
            aria-label="Close about Keepsake"
          >
            <X size={18} />
          </button>
        </div>

        <div className="info-body">
          <p className="info-copy">
            Keepsake is an annual digital holiday snow globe for gathering your
            favorite photos. Drag or use the turn buttons to explore the alpine
            cabin, open any floating memory, or press Shake to stir the snow and
            reveal one photo.
          </p>

          <div className="privacy-notice">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              No accounts, ads, AI face recognition, or public listings. Photos
              are compressed on your device and camera EXIF location metadata is
              stripped before saving.
            </span>
          </div>

          <div className="setting-card">
            <div className="quality-row">
              <div>
                <span className="field-label">3D Visual Detail</span>
                <p className="setting-desc">
                  Adjusts render sharpness, reflections, and snowfall density.
                </p>
              </div>
              <div
                className="share-mode-tabs"
                role="group"
                aria-label="Visual quality tier"
              >
                {(['low', 'medium', 'high'] as VisualQuality[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    aria-pressed={quality === tier}
                    className={`share-tab ${quality === tier ? 'is-active' : ''}`}
                    onClick={() => setQuality(tier)}
                    data-testid={`quality-tier-${tier}`}
                  >
                    {tier[0]!.toUpperCase() + tier.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="setting-card">
            <div className="quality-row">
              <div>
                <span className="field-label">Pause ambient motion</span>
                <p className="setting-desc">
                  {systemReducedMotion
                    ? 'Your system reduced-motion setting is active. Snow, smoke, and rocking stay paused.'
                    : 'Pauses falling snow, chimney smoke, and globe rocking while keeping manual turns and direct photo reveals. Music is controlled separately.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={userReducedMotion || systemReducedMotion}
                disabled={systemReducedMotion}
                className={`motion-switch-btn ${
                  userReducedMotion || systemReducedMotion ? 'is-on' : ''
                }`}
                onClick={() => setUserReducedMotion(!userReducedMotion)}
                data-testid="reduced-motion-toggle"
              >
                <PauseCircle size={15} aria-hidden="true" />
                <span>
                  {userReducedMotion || systemReducedMotion ? 'Paused' : 'Active'}
                </span>
              </button>
            </div>
          </div>

          <div className="info-actions">
            {archiveContext && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setInfoModalOpen(false);
                  void openArchive(effectiveReducedMotion);
                }}
              >
                <Archive size={15} aria-hidden="true" />
                <span>Open Year Archive</span>
              </button>
            )}
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                setInfoModalOpen(false);
                setCreateModalOpen(true);
              }}
              data-testid="info-create-keepsake-button"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Create a 2026 Keepsake</span>
            </button>
          </div>

          <p className="info-footnote">
            <Sparkles size={12} aria-hidden="true" /> Edition 2026 · Blue Hour ·
            Snowglobe Shuffle
          </p>
        </div>
      </div>
    </div>
  );
}
