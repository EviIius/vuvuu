import {
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
} from '@keepsake/shared';
import { Check, Copy, Eye, Printer, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { useKeepsakeStore } from '../states/store';
import { TableCardPrintModal } from './TableCardPrintModal';

interface ShareCardProps {
  reducedMotion: boolean;
}

type GuestAudience = 'view' | 'contribute' | 'archive';

/**
 * Plain-language Share sheet (Section 18.1):
 * - Starts on the least privileged guest option ("Guests who can look at photos").
 * - Excludes owner/admin secrets from guest copy, QR, print, native share, and preview.
 * - Offers "Copy guest link" (fixed width, 2s "Link copied", selectable fallback),
 *   "Preview as guest" (using the real guest capability URL), and "Make a table card".
 */
export function ShareCard({ reducedMotion }: ShareCardProps) {
  const experienceState = useKeepsakeStore((s) => s.experienceState);
  const event = useKeepsakeStore((s) => s.event);
  const activeToken = useKeepsakeStore((s) => s.activeToken);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const closeShare = useKeepsakeStore((s) => s.closeShare);
  const enterGuestPreview = useKeepsakeStore((s) => s.enterGuestPreview);

  const open = experienceState === 'share';
  const trapRef = useFocusTrap(open);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Start on least privileged supported guest option (Section 18.1 item 1)
  const [audience, setAudience] = useState<GuestAudience>('view');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [tableCardOpen, setTableCardOpen] = useState(false);

  const isHostWithKeys = Boolean(event?.role === 'admin' && hostBundle);

  // Reset cleanly on open or role change (immediately invalidating prior card/copy state)
  useEffect(() => {
    if (!open) {
      setTableCardOpen(false);
      setCopied(false);
      setCopyFailed(false);
      setAudience('view');
    }
  }, [open]);

  useEffect(() => {
    setCopied(false);
    setCopyFailed(false);
    setTableCardOpen(false);
  }, [audience]);

  const resolvedGuest = useMemo(() => {
    if (!event) return { url: '', hash: '', canAdd: false, roleLabel: 'Guest' };
    const base = window.location.href.split('#')[0] ?? window.location.origin;

    if (isHostWithKeys && hostBundle) {
      if (audience === 'archive' && hostBundle.archiveToken) {
        const hash = buildArchiveHash(
          hostBundle.familyPublicId,
          hostBundle.archiveToken
        );
        return {
          url: buildFullCapabilityUrl(base, hash),
          hash,
          canAdd: false,
          roleLabel: 'Yearly archive guest',
        };
      }
      if (audience === 'contribute') {
        const hash = buildEventHash(event.publicId, hostBundle.contributeToken);
        return {
          url: buildFullCapabilityUrl(base, hash),
          hash,
          canAdd: event.uploadsOpen,
          roleLabel: 'Guest who can add photos',
        };
      }
      const hash = buildEventHash(event.publicId, hostBundle.viewToken);
      return {
        url: buildFullCapabilityUrl(base, hash),
        hash,
        canAdd: false,
        roleLabel: 'Guest who can look at photos',
      };
    }

    if (activeToken && event.role !== 'admin') {
      const hash = buildEventHash(event.publicId, activeToken);
      return {
        url: buildFullCapabilityUrl(base, hash),
        hash,
        canAdd: event.role === 'contribute' && event.uploadsOpen,
        roleLabel:
          event.role === 'contribute'
            ? 'Guest who can add photos'
            : 'Guest who can look at photos',
      };
    }

    return { url: '', hash: '', canAdd: false, roleLabel: 'Guest' };
  }, [event, isHostWithKeys, hostBundle, audience, activeToken]);

  if (!open || !event) return null;

  if (tableCardOpen && resolvedGuest.url) {
    return (
      <TableCardPrintModal
        open={tableCardOpen}
        year={event.year}
        gatheringTitle={event.title}
        guestUrl={resolvedGuest.url}
        canGuestAdd={resolvedGuest.canAdd}
        onBack={() => setTableCardOpen(false)}
        onClose={() => {
          setTableCardOpen(false);
          closeShare(reducedMotion);
        }}
      />
    );
  }

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    if (!resolvedGuest.url) return;
    try {
      await navigator.clipboard.writeText(resolvedGuest.url);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  const handleNativeShare = async () => {
    if (!resolvedGuest.url || !canNativeShare) return;
    try {
      await navigator.share({
        title: event.title,
        text: 'Open our snow globe and shake it to find a photo.',
        url: resolvedGuest.url,
      });
    } catch {
      // Dismissed share sheet returns silently to the same selection (Section 18.1 item 5)
    }
  };

  const handlePreviewAsGuest = () => {
    if (!resolvedGuest.hash) return;
    enterGuestPreview(resolvedGuest.hash, resolvedGuest.roleLabel);
  };

  return (
    <div
      className={`paper-backdrop ${reducedMotion ? 'is-reduced' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeShare(reducedMotion);
      }}
    >
      <div
        ref={trapRef}
        className="paper-dialog share-paper-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        data-testid="share-qr-card"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <h2 id="share-dialog-title" className="paper-dialog-title">
            Share {event.title}
          </h2>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={() => closeShare(reducedMotion)}
            aria-label="Close share dialog"
            data-testid="close-share-button"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="share-paper-body">
          {isHostWithKeys ? (
            <fieldset className="share-audience-fieldset">
              <legend className="field-label">Who is this link for?</legend>

              <label
                className={`share-radio-row ${audience === 'view' ? 'is-selected' : ''}`}
                data-testid="share-role-view"
              >
                <input
                  type="radio"
                  name="share-guest-audience"
                  value="view"
                  checked={audience === 'view'}
                  onChange={() => setAudience('view')}
                />
                <span className="share-radio-copy">
                  <span className="share-radio-title">
                    Guests who can look at photos
                  </span>
                  <span className="share-radio-desc">
                    They can browse and shake the globe.
                  </span>
                </span>
              </label>

              <label
                className={`share-radio-row ${
                  audience === 'contribute' ? 'is-selected' : ''
                }`}
                data-testid="share-role-contribute"
              >
                <input
                  type="radio"
                  name="share-guest-audience"
                  value="contribute"
                  checked={audience === 'contribute'}
                  onChange={() => setAudience('contribute')}
                />
                <span className="share-radio-copy">
                  <span className="share-radio-title">
                    Guests who can add photos
                  </span>
                  <span className="share-radio-desc">
                    {event.uploadsOpen
                      ? 'They can also add their own pictures.'
                      : 'Uploads are currently closed, so this link is view-only until reopened.'}
                  </span>
                </span>
              </label>

              {hostBundle?.archiveToken && (
                <label
                  className={`share-radio-row ${
                    audience === 'archive' ? 'is-selected' : ''
                  }`}
                  data-testid="share-role-archive"
                >
                  <input
                    type="radio"
                    name="share-guest-audience"
                    value="archive"
                    checked={audience === 'archive'}
                    onChange={() => setAudience('archive')}
                  />
                  <span className="share-radio-copy">
                    <span className="share-radio-title">Yearly archive</span>
                    <span className="share-radio-desc">
                      Shows {event.year} and any future editions in one view-only shelf.
                    </span>
                  </span>
                </label>
              )}
            </fieldset>
          ) : (
            <p className="share-single-role-copy">
              {event.role === 'contribute' && event.uploadsOpen
                ? 'Anyone with this link can browse, shake the globe, and add their own photos.'
                : event.role === 'admin'
                  ? 'Guest share links are saved on the device that created this globe. Use the guest links you saved at creation.'
                  : 'Anyone with this link can browse and shake the globe.'}
            </p>
          )}

          {resolvedGuest.url && (
            <>
              <div className="share-primary-actions">
                <button
                  type="button"
                  className="cranberry-btn share-copy-btn"
                  onClick={() => void handleCopy()}
                  data-testid="copy-share-link-button"
                >
                  {copied ? (
                    <Check size={15} aria-hidden="true" />
                  ) : (
                    <Copy size={15} aria-hidden="true" />
                  )}
                  <span>{copied ? 'Link copied' : 'Copy guest link'}</span>
                </button>

                {canNativeShare && (
                  <button
                    type="button"
                    className="paper-ghost-btn"
                    onClick={() => void handleNativeShare()}
                  >
                    <Share2 size={15} aria-hidden="true" />
                    <span>Share link</span>
                  </button>
                )}

                {isHostWithKeys && (
                  <button
                    type="button"
                    className="paper-underline-btn"
                    onClick={handlePreviewAsGuest}
                    data-testid="preview-as-guest-button"
                  >
                    <Eye size={15} aria-hidden="true" />
                    <span>Preview as guest</span>
                  </button>
                )}
              </div>

              {copyFailed && (
                <div className="share-manual-fallback">
                  <p className="field-helper-text">
                    Clipboard isn’t available here. Select and copy the link below:
                  </p>
                  <div className="created-link-row">
                    <input
                      ref={fallbackInputRef}
                      type="text"
                      readOnly
                      value={resolvedGuest.url}
                      aria-label="Guest link"
                      className="paper-input created-link-input"
                    />
                    <button
                      type="button"
                      className="paper-ghost-btn"
                      onClick={() => {
                        fallbackInputRef.current?.focus();
                        fallbackInputRef.current?.select();
                      }}
                    >
                      Select link
                    </button>
                  </div>
                </div>
              )}

              <hr className="paper-divider" />

              <div className="share-table-card-row">
                <button
                  type="button"
                  className="paper-underline-btn"
                  onClick={() => setTableCardOpen(true)}
                  data-testid="make-table-card-button"
                >
                  <Printer size={15} aria-hidden="true" />
                  <span>Make a table card</span>
                </button>
                <span className="share-table-card-note">
                  4 × 6 printable card with QR code
                </span>
              </div>
            </>
          )}

          {runtimeMode === 'demo' && (
            <p className="field-helper-text">
              Local Demo Mode stores photos in this browser. Shared Mode lets family
              join from separate devices.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
