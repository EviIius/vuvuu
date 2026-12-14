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
 * Encodes the Contributor URL by default; hosts may toggle View-only or Archive links.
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

  const open = experienceState === 'share';
  const trapRef = useFocusTrap(open);

  const isHostWithKeys = Boolean(event?.role === 'admin' && hostBundle);

  // Determine the safe shareable URL based on role (never exposes admin token!)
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

    // Non-host contributor or viewer shares their own safe current link
    if (activeToken && event.role !== 'admin') {
      return buildFullCapabilityUrl(
        base,
        buildEventHash(event.publicId, activeToken)
      );
    }

    return '';
  }, [event, isHostWithKeys, hostBundle, shareMode, activeToken]);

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
        dark: '#26211E',
        light: '#FAF7F1',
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
      showToast('Keepsake link copied');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      showToast('Copy failed — select the link manually');
    }
  };

  const activeLabel = isHostWithKeys
    ? shareMode === 'contribute'
      ? 'Contributor QR · View & add photos'
      : shareMode === 'view'
        ? 'Viewer QR · View-only keepsake'
        : 'Family Archive · View all past years'
    : event.role === 'contribute'
      ? 'Contributor QR · Scan to add photos'
      : 'Viewer QR · Scan to view keepsake';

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
            <ArrowLeft size={15} />
            <span>Globe</span>
          </button>
        </div>

        {isHostWithKeys && (
          <div className="share-mode-tabs" role="tablist" aria-label="Link permission type">
            <button
              type="button"
              role="tab"
              aria-selected={shareMode === 'contribute'}
              className={`share-tab ${shareMode === 'contribute' ? 'is-active' : ''}`}
              onClick={() => setShareMode('contribute')}
            >
              Contributor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shareMode === 'view'}
              className={`share-tab ${shareMode === 'view' ? 'is-active' : ''}`}
              onClick={() => setShareMode('view')}
            >
              View-only
            </button>
            {hostBundle?.archiveToken && (
              <button
                type="button"
                role="tab"
                aria-selected={shareMode === 'archive'}
                className={`share-tab ${shareMode === 'archive' ? 'is-active' : ''}`}
                onClick={() => setShareMode('archive')}
              >
                Archive
              </button>
            )}
          </div>
        )}

        <div className="share-qr-body">
          {qrSvg ? (
            <div
              className="qr-frame"
              role="img"
              aria-label={`QR code for ${activeLabel}`}
              data-testid="qr-svg-container"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <div className="qr-frame qr-empty">
              <p>
                {event.role === 'admin'
                  ? 'Guest share links are issued when you create an event on this device. Save your contributor link from creation to share with guests.'
                  : 'Generating QR code…'}
              </p>
            </div>
          )}

          {shareUrl && (
            <div className="share-link-row">
              <div className="share-link-preview" title={shareUrl}>
                <Link2 size={14} aria-hidden="true" />
                <span>{shareUrl}</span>
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void handleCopy()}
                data-testid="copy-share-link-button"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? 'Copied' : 'Copy link'}</span>
              </button>
            </div>
          )}

          {runtimeMode === 'demo' && (
            <p className="share-demo-note">
              Local Demo Mode stores photos inside this browser. Connect the
              Cloudflare Worker API to let guests contribute from separate phones.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
