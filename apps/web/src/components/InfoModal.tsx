import { Archive, Plus, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useFocusTrap } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';
import type { VisualQuality } from '../themes/registry';

interface InfoModalProps {
  reducedMotion: boolean;
}

export function InfoModal({ reducedMotion }: InfoModalProps) {
  const open = useKeepsakeStore((s) => s.infoModalOpen);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const quality = useKeepsakeStore((s) => s.quality);
  const archiveContext = useKeepsakeStore((s) => s.archiveContext);
  const setInfoModalOpen = useKeepsakeStore((s) => s.setInfoModalOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const openArchive = useKeepsakeStore((s) => s.openArchive);
  const setQuality = useKeepsakeStore((s) => s.setQuality);

  const trapRef = useFocusTrap(open);

  if (!open) return null;

  return (
    <div
      className="sheet-backdrop"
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
        tabIndex={-1}
      >
        <div className="dialog-header">
          <div>
            <h2 id="keepsake-info-title" className="dialog-title">
              About Keepsake
            </h2>
            <p className="dialog-subtitle">
              {runtimeMode === 'demo'
                ? 'Local Demo Mode · stored privately on this device'
                : 'Shared Keepsake · private capability links'}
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
            Keepsake is an annual digital holiday collectible. Drag to turn the
            globe, tap any floating Polaroid to view it up close, or press Shake
            to stir the snow and reveal a surprise memory.
          </p>

          <div className="privacy-notice">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              No accounts, ads, AI face recognition, or public listings. Photos
              are compressed on your device and original camera EXIF metadata is
              stripped before saving.
            </span>
          </div>

          <div className="quality-row">
            <span className="field-label">3D Visual Detail</span>
            <div className="share-mode-tabs" role="group" aria-label="Visual quality tier">
              {(['low', 'medium', 'high'] as VisualQuality[]).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={`share-tab ${quality === tier ? 'is-active' : ''}`}
                  onClick={() => setQuality(tier)}
                >
                  {tier[0]!.toUpperCase() + tier.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="info-actions">
            {archiveContext && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setInfoModalOpen(false);
                  void openArchive(reducedMotion);
                }}
              >
                <Archive size={15} />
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
              <Plus size={15} />
              <span>Create New Keepsake</span>
            </button>
          </div>

          <p className="info-footnote">
            <Sparkles size={12} aria-hidden="true" /> Edition 2026 · Snowglobe
            Shuffle
          </p>
        </div>
      </div>
    </div>
  );
}
