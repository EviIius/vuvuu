import {
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
} from '@keepsake/shared';
import { ArrowLeft, Check, Copy, Link2, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';

interface ShareCardProps {
  reducedMotion: boolean;
}

type ShareMode = 'contribute' | 'view' | 'archive';

/**
 * Emerging QR card that appears beneath the raised snow globe pedestal.
 * Uses plain-language permission labels and provides a selectable fallback if clipboard fails.
 * NEVER renders or encodes the Host Admin link inside guest-facing share cards.
 */
export function ShareCard({ reducedMotion }: ShareCardProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const closeShare = useKeepsakeStore((s) => s.closeShare);
  const showToast = useKeepsakeStore((s) => s.showToast);

  const [shareMode, setShareMode] = useState<ShareMode>('contribute');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const open = experienceState === 'share';
  const trapRef = useFocusTrap(open);

  const isHostWithKeys = Boolean(event?.role === 'admin' && hostBundle);

  const shareUrl = useMemo(() => {
    if (!event) return '';
    const base = window.location.href.split('#')[0] ?? window.location.origin;

    if (isHostWithKeys && hostBundle) {
      if (shareMode === 'archive' && hostBundle.archiveToken) {
        return buildFullCapabilityUrl(
          base,
          buildArchiveHash(hostBundle.familyPublicId, hostBundle.archiveToken)
        );
      }
      if (shareMode === 'view') {
        return buildFullCapabilityUrl(
          base,
          buildEventHash(event.publicId, hostBundle.viewToken)
        );
      }
      return buildFullCapabilityUrl(
        base,
        buildEventHash(event.publicId, hostBundle.contributeToken)
      );
    }

    if (activeToken && event.role !== 'admin') {
      return buildFullCapabilityUrl(
        base,
        buildEventHash(event.publicId, activeToken)
      );
    }

    return '';
  }, [event, isHostWithKeys, hostBundle, shareMode, activeToken]);

  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
  }, [shareMode, open]);

  useEffect(() => {
    if (!open || !shareUrl) {
      setQrSvg('');
      return;
    }
    let active = true;
    QRCode.toString(shareUrl, {
      type: 'svg',
      margin: 2,
      color: {
        dark: '#1D1815',
        light: '#F6F0E5',
      },
      errorCorrectionLevel: 'M',
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });

    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  if (!open || !event) return null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setCopyFailed(false);
      showToast('Keepsake link copied');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyFailed(true);
      showToast('Clipboard unavailable — select the link below to copy');
    }
  };

  const activeLabel = isHostWithKeys
    ? shareMode === 'contribute'
      ? 'Guests can view the globe, shake it, and add photos.'
      : shareMode === 'view'
        ? 'Guests can view and shake the globe without adding photos.'
        : 'View-only shelf showing 2026 and future holiday globes.'
    : event.role === 'contribute'
      ? 'Anyone with this link can view the globe and add photos.'
      : 'Anyone with this link can view and shake this keepsake.';

  return (
    <section
      className={`share-overlay ${reducedMotion ? 'reduced' : ''}`}
      aria-label="Share Keepsake"
      data-testid="share-qr-card"
    >
      <div ref={trapRef} className="share-card" tabIndex={-1}>
        <div className="share-card-top">
          <div className="share-title-group">
            <QrCode size={18} className="share-icon" aria-hidden="true" />
            <div>
              <h2 className="share-heading">{event.title}</h2>
              <p className="share-subheading">{activeLabel}</p>
            </div>
          </div>

          <button
            type="button"
            className="ghost-pill-btn"
            onClick={() => closeShare(reducedMotion)}
            data-testid="close-share-button"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Globe</span>
          </button>
        </div>

        {isHostWithKeys && (
          <div
            className="share-mode-tabs"
            role="tablist"
            aria-label="Choose what this link allows"
          >
            <button
              type="button"
              role="tab"
              aria-selected={shareMode === 'contribute'}
              className={`share-tab ${shareMode === 'contribute' ? 'is-active' : ''}`}
              onClick={() => setShareMode('contribute')}
            >
              Add &amp; view
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shareMode === 'view'}
              className={`share-tab ${shareMode === 'view' ? 'is-active' : ''}`}
              onClick={() => setShareMode('view')}
            >
              View only
            </button>
            {hostBundle?.archiveToken && (
              <button
                type="button"
                role="tab"
                aria-selected={shareMode === 'archive'}
                className={`share-tab ${shareMode === 'archive' ? 'is-active' : ''}`}
                onClick={() => setShareMode('archive')}
              >
                Yearly archive
              </button>
            )}
          </div>
        )}

        <div className="share-qr-body">
          {qrSvg ? (
            <div
              className="qr-frame"
              role="img"
              aria-label={`QR code: ${activeLabel}`}
              data-testid="qr-svg-container"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <div className="qr-frame qr-empty">
              <p>
                {event.role === 'admin'
                  ? 'Guest share links are issued when you create a globe on this device. Use the invite links saved at creation to share with guests.'
                  : 'Generating QR code…'}
              </p>
            </div>
          )}

          {shareUrl && (
            <div className="share-link-stack">
              <div className="share-link-row">
                <div className="share-link-preview">
                  <Link2 size={14} aria-hidden="true" />
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="Shareable keepsake link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="share-link-input"
                  />
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => void handleCopy()}
                  data-testid="copy-share-link-button"
                >
                  {copied ? (
                    <Check size={15} aria-hidden="true" />
                  ) : (
                    <Copy size={15} aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy link'}</span>
                </button>
              </div>
              {copyFailed && (
                <p className="field-helper-text">
                  Select the link above to copy it manually.
                </p>
              )}
            </div>
          )}

          {runtimeMode === 'demo' && (
            <p className="share-demo-note">
              Local Demo Mode stores photos inside this browser. Shared Mode lets
              guests contribute from separate phones.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
