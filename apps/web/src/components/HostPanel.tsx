import {
  buildFullCapabilityUrl,
  buildManageHash,
  countGraphemes,
  KEEPSAKE_LIMITS,
  type PortableKeepsakePackage,
} from '@keepsake/shared';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import { useKeepsakeStore } from '../states/store';

/**
 * Host moderation drawer. Strictly rendered ONLY when `event.role === 'admin'`.
 * Keeps the owner's private management link strictly here (excluded from guest ShareCard/table cards),
 * lets the owner rename the gathering, edit or clear the gift note, moderate photos, or close uploads.
 */
export function HostPanel() {
  const open = useKeepsakeStore((s) => s.hostPanelOpen);
  const event = useKeepsakeStore((s) => s.event);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const memories = useKeepsakeStore((s) => s.memories);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const setHostPanelOpen = useKeepsakeStore((s) => s.setHostPanelOpen);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const updateEventSettings = useKeepsakeStore((s) => s.updateEventSettings);
  const toggleMemoryHidden = useKeepsakeStore((s) => s.toggleMemoryHidden);
  const deleteMemoryById = useKeepsakeStore((s) => s.deleteMemoryById);
  const deleteCurrentEvent = useKeepsakeStore((s) => s.deleteCurrentEvent);
  const showToast = useKeepsakeStore((s) => s.showToast);

  const trapRef = useFocusTrap(open);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [titleDraft, setTitleDraft] = useState(event?.title ?? '');
  const [recipientDraft, setRecipientDraft] = useState(event?.giftRecipient ?? '');
  const [messageDraft, setMessageDraft] = useState(event?.giftMessage ?? '');
  const [signatureDraft, setSignatureDraft] = useState(event?.giftSignature ?? '');
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [copiedHostLink, setCopiedHostLink] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTitleDraft(event?.title ?? '');
    setRecipientDraft(event?.giftRecipient ?? '');
    setMessageDraft(event?.giftMessage ?? '');
    setSignatureDraft(event?.giftSignature ?? '');
    setConfirmDeleteEvent(false);
    setCopiedHostLink(false);
  }, [
    event?.title,
    event?.giftRecipient,
    event?.giftMessage,
    event?.giftSignature,
    open,
  ]);

  if (!open || !event || event.role !== 'admin') return null;

  const base = window.location.href.split('#')[0] ?? window.location.origin;
  const hostRecoveryUrl = hostBundle
    ? buildFullCapabilityUrl(base, buildManageHash(event.publicId, hostBundle.adminToken))
    : window.location.href;

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === event.title) return;
    setBusy(true);
    try {
      await updateEventSettings({ title: trimmed });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGiftNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      countGraphemes(recipientDraft.trim()) > KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH ||
      countGraphemes(messageDraft.trim()) > KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH ||
      countGraphemes(signatureDraft.trim()) > KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH
    ) {
      return;
    }
    setBusy(true);
    try {
      await updateEventSettings({
        giftRecipient: recipientDraft.trim() || null,
        giftMessage: messageDraft.replace(/\r\n?/g, '\n').trim() || null,
        giftSignature: signatureDraft.trim() || null,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearGiftNote = async () => {
    setBusy(true);
    try {
      await updateEventSettings({
        giftRecipient: null,
        giftMessage: null,
        giftSignature: null,
      });
      setRecipientDraft('');
      setMessageDraft('');
      setSignatureDraft('');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUploads = async () => {
    setBusy(true);
    try {
      await updateEventSettings({ uploadsOpen: !event.uploadsOpen });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyHostLink = async () => {
    try {
      await navigator.clipboard.writeText(hostRecoveryUrl);
      setCopiedHostLink(true);
      showToast('Private host link copied');
      window.setTimeout(() => setCopiedHostLink(false), 2000);
    } catch {
      showToast('Select the private host link below to copy manually.');
    }
  };

  const handleExportLocal = async () => {
    const client = getDataClient();
    if (!client.exportLocalPackage) return;
    const pkg = await client.exportLocalPackage(event.publicId);
    const blob = new Blob([JSON.stringify(pkg, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `keepsake-${event.year}-${event.publicId}.keepsake.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported portable keepsake bundle');
  };

  const handleImportLocal = async (file: File | undefined) => {
    if (!file) return;
    const client = getDataClient();
    if (!client.importLocalPackage) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PortableKeepsakePackage;
      const imported = await client.importLocalPackage(parsed);
      setHostPanelOpen(false);
      window.location.hash = buildManageHash(
        imported.eventPublicId,
        imported.token
      );
      showToast('Imported local keepsake bundle');
    } catch {
      showToast('Invalid keepsake package file');
    }
  };

  const hasSavedGift = Boolean(
    event.giftRecipient || event.giftMessage || event.giftSignature
  );

  return (
    <div
      className="paper-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) setHostPanelOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="paper-dialog host-paper-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="host-panel-title"
        data-testid="host-moderation-panel"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <div>
            <h2 id="host-panel-title" className="paper-dialog-title">
              Host controls
            </h2>
            <p className="paper-dialog-subtitle">
              {event.year} · {memories.length} / {event.memoryCap} photos
            </p>
          </div>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={() => setHostPanelOpen(false)}
            aria-label="Close host controls"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="host-paper-sections">
          <form onSubmit={handleRename} className="field-group">
            <label htmlFor="host-title-input" className="field-label">
              Gathering name
            </label>
            <div className="created-link-row">
              <input
                id="host-title-input"
                type="text"
                maxLength={KEEPSAKE_LIMITS.MAX_TITLE_LENGTH}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="paper-input"
                disabled={busy}
              />
              <button
                type="submit"
                className="paper-ghost-btn"
                disabled={busy || !titleDraft.trim() || titleDraft.trim() === event.title}
              >
                Save
              </button>
            </div>
          </form>

          <hr className="paper-divider" />

          {/* Gift note editing & clearing (Section 14.2) */}
          <form onSubmit={handleSaveGiftNote} className="host-gift-form">
            <span className="field-label">Gift note</span>
            <input
              type="text"
              value={recipientDraft}
              onChange={(e) => setRecipientDraft(e.target.value)}
              placeholder="Recipient (optional)"
              aria-label="Gift recipient"
              className="paper-input"
              disabled={busy}
            />
            <textarea
              rows={2}
              value={messageDraft}
              onChange={(e) => setMessageDraft(e.target.value)}
              placeholder="Short dedication message"
              aria-label="Gift message"
              className="paper-textarea"
              disabled={busy}
            />
            <input
              type="text"
              value={signatureDraft}
              onChange={(e) => setSignatureDraft(e.target.value)}
              placeholder="Signature (optional)"
              aria-label="Gift signature"
              className="paper-input"
              disabled={busy}
            />
            <div className="host-gift-actions">
              <button type="submit" className="paper-ghost-btn" disabled={busy}>
                Save gift note
              </button>
              {hasSavedGift && (
                <button
                  type="button"
                  className="paper-underline-btn"
                  onClick={() => void handleClearGiftNote()}
                  disabled={busy}
                >
                  Clear gift note
                </button>
              )}
            </div>
          </form>

          <hr className="paper-divider" />

          <div className="host-toggle-row">
            <div>
              <strong className="field-label">Guest photo uploads</strong>
              <p className="setting-helper">
                {event.uploadsOpen
                  ? 'Guests with the add-photos link can contribute.'
                  : 'Uploads are closed. Everyone can still look at and shake the globe.'}
              </p>
            </div>
            <button
              type="button"
              className="paper-ghost-btn"
              onClick={() => void handleToggleUploads()}
              disabled={busy}
              data-testid="toggle-uploads-open-button"
            >
              {event.uploadsOpen ? <Lock size={14} /> : <Unlock size={14} />}
              <span>{event.uploadsOpen ? 'Close uploads' : 'Reopen uploads'}</span>
            </button>
          </div>

          <hr className="paper-divider" />

          {/* Private host management link kept strictly inside HostPanel (Section 18.1 item 2) */}
          <div className="field-group">
            <label htmlFor="host-recovery-link" className="field-label">
              Private host management link (keep secret)
            </label>
            <div className="created-link-row">
              <input
                id="host-recovery-link"
                type="text"
                readOnly
                value={hostRecoveryUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="paper-input created-link-input"
              />
              <button
                type="button"
                className="paper-ghost-btn"
                onClick={() => void handleCopyHostLink()}
              >
                {copiedHostLink ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedHostLink ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <hr className="paper-divider" />

          <div className="host-memory-list-wrap">
            <strong className="field-label">Photos ({memories.length})</strong>
            {memories.length === 0 ? (
              <p className="setting-helper">No photos added yet.</p>
            ) : (
              <ul className="host-memory-list">
                {memories.map((mem) => (
                  <li key={mem.id} className="host-memory-row">
                    <div className="host-memory-info">
                      <span className="host-memory-caption">
                        {mem.caption || 'Untitled photo'}
                        {mem.hidden && <em> (Hidden)</em>}
                      </span>
                      <span className="host-memory-sub">
                        {mem.contributorAlias ?? 'Guest'}
                      </span>
                    </div>
                    <div className="host-memory-actions">
                      <button
                        type="button"
                        className="paper-icon-btn"
                        onClick={() => void toggleMemoryHidden(mem.id, !mem.hidden)}
                        aria-label={mem.hidden ? 'Restore photo' : 'Hide photo'}
                        title={mem.hidden ? 'Restore photo' : 'Hide photo'}
                      >
                        {mem.hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        type="button"
                        className="paper-icon-btn is-danger"
                        onClick={() => void deleteMemoryById(mem.id)}
                        aria-label="Delete photo permanently"
                        title="Delete photo permanently"
                        data-testid={`host-delete-memory-${mem.id}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="host-utility-row">
            <button
              type="button"
              className="paper-ghost-btn"
              onClick={() => {
                setHostPanelOpen(false);
                setCreateModalOpen(true);
              }}
            >
              <Plus size={14} />
              <span>Create another year</span>
            </button>

            {runtimeMode === 'demo' && (
              <>
                <button
                  type="button"
                  className="paper-ghost-btn"
                  onClick={() => void handleExportLocal()}
                >
                  <Download size={14} />
                  <span>Export backup</span>
                </button>
                <button
                  type="button"
                  className="paper-ghost-btn"
                  onClick={() => importInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>Import backup</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={(e) => {
                    void handleImportLocal(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </>
            )}
          </div>

          <div className="host-danger-zone">
            {!confirmDeleteEvent ? (
              <button
                type="button"
                className="paper-ghost-btn is-danger"
                onClick={() => setConfirmDeleteEvent(true)}
                data-testid="delete-event-button"
              >
                <Trash2 size={14} />
                <span>Delete entire Keepsake globe</span>
              </button>
            ) : (
              <div className="viewer-inline-confirm">
                <span className="setting-helper">
                  Permanently removes all photos and links.
                </span>
                <button
                  type="button"
                  className="danger-btn-sm"
                  onClick={() => void deleteCurrentEvent()}
                  disabled={busy}
                >
                  Yes, delete forever
                </button>
                <button
                  type="button"
                  className="paper-ghost-btn"
                  onClick={() => setConfirmDeleteEvent(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
