import { X } from 'lucide-react';
import { useFocusTrap } from '../accessibility/hooks';

export interface GiftNoteContent {
  recipient?: string | null;
  message?: string | null;
  signature?: string | null;
}

export function hasGiftNote(note: GiftNoteContent | null | undefined): boolean {
  if (!note) return false;
  return Boolean(
    note.recipient?.trim() || note.message?.trim() || note.signature?.trim()
  );
}

/**
 * Shared folded paper gift tag layout used identically in both
 * Create's "Preview message" and a recipient's "Read the gift note" view (Section 14.2).
 */
export function GiftTagPaper({
  recipient,
  message,
  signature,
}: GiftNoteContent) {
  const cleanRecipient = recipient?.trim() || null;
  const cleanMessage = message?.replace(/\r\n?/g, '\n').trim() || null;
  const cleanSignature = signature?.trim() || null;

  return (
    <div className="gift-tag-paper" data-testid="gift-tag-paper">
      <div className="gift-tag-inset">
        {/* Quiet single printed cranberry bow mark at top center */}
        <svg
          className="gift-tag-bow"
          viewBox="0 0 44 20"
          width="36"
          height="16"
          aria-hidden="true"
        >
          <path
            d="M22 10 C15 3, 6 4, 7 10 C8 15, 16 14, 22 10 Z M22 10 C29 3, 38 4, 37 10 C36 15, 28 14, 22 10 Z"
            fill="none"
            stroke="#822F37"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M20 11 L15 18 M24 11 L29 18"
            fill="none"
            stroke="#822F37"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="22" cy="10" r="2" fill="#822F37" />
        </svg>

        {cleanRecipient && (
          <p className="gift-tag-recipient">{cleanRecipient}</p>
        )}

        {cleanMessage && (
          <div className="gift-tag-message">
            {cleanMessage.split('\n').map((line, i) => (
              <p key={i}>{line || '\u00A0'}</p>
            ))}
          </div>
        )}

        {cleanSignature && (
          <p className="gift-tag-signature">{cleanSignature}</p>
        )}
      </div>
    </div>
  );
}

export function GiftNoteModal({
  open,
  title,
  note,
  reducedMotion,
  onClose,
}: {
  open: boolean;
  title: string;
  note: GiftNoteContent;
  reducedMotion: boolean;
  onClose: () => void;
}) {
  const trapRef = useFocusTrap(open);

  if (!open || !hasGiftNote(note)) return null;

  return (
    <div
      className={`paper-backdrop ${reducedMotion ? 'is-reduced' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={trapRef}
        className="gift-note-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gift-note-dialog-title"
        data-testid="gift-note-modal"
        tabIndex={-1}
      >
        <div className="gift-note-dialog-bar">
          <h2 id="gift-note-dialog-title" className="gift-note-dialog-heading">
            Gift note · {title}
          </h2>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={onClose}
            aria-label="Close gift note"
            data-testid="close-gift-note-button"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <GiftTagPaper
          recipient={note.recipient}
          message={note.message}
          signature={note.signature}
        />
      </div>
    </div>
  );
}
