import { ArrowLeft, Printer, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { resolvePublicAssetUrl } from '../demo/sampleMemories';

interface TableCardPrintModalProps {
  open: boolean;
  year: number;
  gatheringTitle: string;
  guestUrl: string;
  canGuestAdd: boolean;
  onBack: () => void;
  onClose: () => void;
}

/**
 * 4 × 6 inch (102 × 152 mm) printable dinner-table invitation card (Section 18.2).
 *
 * - Encodes ONLY the chosen guest URL locally with crisp square corners & 4-module quiet zone.
 * - Uses static globe illustration + gathering title + plain instruction + fallback line.
 * - Keeps personal photos, notes, capability secrets, and owner management links strictly OFF the card.
 * - Prints through a self-contained guest-safe document so owner URLs never leak into browser print headers.
 */
export function TableCardPrintModal({
  open,
  year,
  gatheringTitle,
  guestUrl,
  canGuestAdd,
  onBack,
  onClose,
}: TableCardPrintModalProps) {
  const trapRef = useFocusTrap(open);
  const [displayTitle, setDisplayTitle] = useState(gatheringTitle);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrFailed, setQrFailed] = useState(false);
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    setDisplayTitle(gatheringTitle);
  }, [gatheringTitle, open]);

  // Generate high-DPI crisp QR with strict 4-module quiet zone on solid white (Section 18.2)
  useEffect(() => {
    if (!open || !guestUrl) {
      setQrDataUrl('');
      setQrFailed(false);
      return;
    }
    let active = true;
    setQrDataUrl('');
    setQrFailed(false);

    QRCode.toDataURL(guestUrl, {
      width: 600,
      margin: 4, // 4-module quiet zone per Section 18.2
      color: {
        dark: '#183B32',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrFailed(true);
      });

    return () => {
      active = false;
    };
  }, [open, guestUrl]);

  if (!open) return null;

  const posterUrl = resolvePublicAssetUrl('posters/poster-desktop.webp');
  const instructionText = canGuestAdd
    ? 'Scan to add your photos.'
    : 'Scan to open our snow globe.';
  const fallbackLine = 'You can also ask the host for the link.';
  const finalTitle = displayTitle.trim() || gatheringTitle;
  const isVeryLongTitle = finalTitle.length > 34;

  const handlePrint = () => {
    if (!qrDataUrl) return;
    // Open a clean self-contained guest-safe document so owner URLs never appear in browser headers/footers!
    const win = window.open('', '_blank', 'width=640,height=840');
    if (!win) {
      // Fallback: print current page with @media print hiding app chrome
      window.print();
      return;
    }

    const absPosterUrl = new URL(posterUrl, window.location.href).href;
    const escapedTitle = finalTitle
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    win.document.open();
    win.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Keepsake Table Card</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    @page { size: 4in 6in; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .card {
      width: 4in;
      height: 6in;
      padding: 0.30in;
      background: #FAF6EE;
      color: #183B32;
      border: 0.75pt solid #D9D0C1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
    }
    .brand {
      font-family: 'Cormorant Garamond', Georgia, serif;
      font-size: 13pt;
      font-weight: 600;
      letter-spacing: 0.01em;
    }
    .brand em {
      font-weight: 500;
      font-style: italic;
      margin-left: 4pt;
      color: #836438;
    }
    .globe-img {
      height: ${isVeryLongTitle ? '1.05in' : '1.26in'};
      width: auto;
      object-fit: contain;
    }
    .title {
      font-family: 'Cormorant Garamond', Georgia, serif;
      font-size: ${isVeryLongTitle ? '18pt' : '22pt'};
      line-height: 1.08;
      font-weight: 600;
      color: #183B32;
      max-width: 3.3in;
      overflow-wrap: anywhere;
    }
    .instruction {
      font-size: 12.5pt;
      line-height: 1.35;
      color: #183B32;
      font-weight: 500;
    }
    .qr-box {
      width: 1.5in;
      height: 1.5in;
      background: #FFFFFF;
      border: 0.75pt solid #D9D0C1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-box img {
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
    }
    .fallback {
      font-size: 10pt;
      line-height: 1.35;
      color: #545A50;
    }
  </style>
</head>
<body>
  <article class="card">
    <p class="brand">Keepsake <em>${year}</em></p>
    <img class="globe-img" src="${absPosterUrl}" alt="" />
    <h1 class="title">${escapedTitle}</h1>
    <p class="instruction">${instructionText}</p>
    <div class="qr-box"><img src="${qrDataUrl}" alt="QR code to open Keepsake" /></div>
    <p class="fallback">${fallbackLine}</p>
  </article>
  <script>
    window.addEventListener('load', () => {
      Promise.all([document.fonts ? document.fonts.ready : Promise.resolve()])
        .finally(() => { setTimeout(() => window.print(), 180); });
    });
  </script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div
      className="paper-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={trapRef}
        className="paper-dialog table-card-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="table-card-title"
        data-testid="table-card-modal"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <div className="table-card-header-left">
            <button
              type="button"
              className="paper-icon-btn"
              onClick={onBack}
              aria-label="Back to share options"
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <div>
              <h2 id="table-card-title" className="paper-dialog-title">
                Table card
              </h2>
              <p className="paper-dialog-subtitle">
                4 × 6 in printable card for your dinner table
              </p>
            </div>
          </div>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={onClose}
            aria-label="Close table card"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Live 4×6 portrait proof */}
        <div className="table-card-proof-wrap">
          <article
            className={`table-card-proof ${isVeryLongTitle ? 'is-compact-globe' : ''}`}
            data-testid="table-card-proof"
          >
            <p className="table-card-brand">
              Keepsake <em>{year}</em>
            </p>
            <img
              src={posterUrl}
              alt=""
              className="table-card-globe-still"
              onLoad={() => setImageReady(true)}
              onError={() => setImageReady(true)}
            />
            <h3 className="table-card-gathering">{finalTitle}</h3>
            <p className="table-card-instruction">{instructionText}</p>
            <div className="table-card-qr-frame">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code: ${instructionText}`}
                  className="table-card-qr-img"
                  data-testid="table-card-qr-img"
                />
              ) : qrFailed ? (
                <span className="table-card-qr-error">QR unavailable</span>
              ) : (
                <span className="table-card-qr-loading">Preparing…</span>
              )}
            </div>
            <p className="table-card-fallback">{fallbackLine}</p>
          </article>
        </div>

        {/* Optional shorter card display title without altering saved gathering name (Section 18.2) */}
        <div className="field-group table-card-title-field">
          <label htmlFor="table-card-display-title" className="field-label">
            Card heading <span className="field-optional">(optional shorter label)</span>
          </label>
          <input
            id="table-card-display-title"
            type="text"
            value={displayTitle}
            onChange={(e) => setDisplayTitle(e.target.value)}
            maxLength={80}
            className="paper-input"
          />
        </div>

        <div className="paper-dialog-footer">
          <button type="button" className="paper-ghost-btn" onClick={onBack}>
            Back to share
          </button>
          <button
            type="button"
            className="cranberry-btn"
            onClick={handlePrint}
            disabled={!qrDataUrl || qrFailed || !imageReady}
            data-testid="print-table-card-button"
          >
            <Printer size={15} aria-hidden="true" />
            <span>Print 4 × 6 card</span>
          </button>
        </div>
      </div>
    </div>
  );
}
