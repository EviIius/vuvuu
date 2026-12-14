import {
  buildManageHash,
  KEEPSAKE_LIMITS,
  type PortableKeepsakePackage,
} from '@keepsake/shared';
import {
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
 * Guests viewing or contributing never see host controls or admin secrets.
 */
export function HostPanel() {
  const open = useKeepsakeStore((s) => s.hostPanelOpen);
  const event = useKeepsakeStore((s) => s.event);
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
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTitleDraft(event?.title ?? '');
    setConfirmDeleteEvent(false);
  }, [event?.title, open]);

  if (!open || !event || event.role !== 'admin') return null;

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

  const handleToggleUploads = async () => {
    setBusy(true);
    try {
      await updateEventSettings({ uploadsOpen: !event.uploadsOpen });
    } finally {
      setBusy(false);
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

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) setHostPanelOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="frosted-dialog host-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="host-panel-title"
        data-testid="host-moderation-panel"
        tabIndex={-1}
      >
        <div className="dialog-header">
          <div>
            <h2 id="host-panel-title" className="dialog-title">
              Host Controls
            </h2>
            <p className="dialog-subtitle">
              {event.year} · {memories.length} / {event.memoryCap} memories
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setHostPanelOpen(false)}
            aria-label="Close host controls"
          >
            <X size={18} />
          </button>
        </div>

        <div className="host-sections">
          <form onSubmit={handleRename} className="host-row-form">
            <label htmlFor="host-title-input" className="field-label">
              Event title
            </label>
            <div className="capability-link-row">
              <input
                id="host-title-input"
                type="text"
                maxLength={KEEPSAKE_LIMITS.MAX_TITLE_LENGTH}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="text-input"
                disabled={busy}
              />
              <button
                type="submit"
                className="secondary-btn"
                disabled={busy || !titleDraft.trim() || titleDraft.trim() === event.title}
              >
                Save
              </button>
            </div>
          </form>

          <div className="host-toggle-card">
            <div>
              <strong>Guest uploads</strong>
              <p className="capability-link-desc">
                {event.uploadsOpen
                  ? 'Guests with the contributor QR can add photos.'
                  : 'Uploads are sealed. Everyone can still view the snow globe.'}
              </p>
            </div>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void handleToggleUploads()}
              disabled={busy}
              data-testid="toggle-uploads-open-button"
            >
              {event.uploadsOpen ? <Lock size={14} /> : <Unlock size={14} />}
              <span>{event.uploadsOpen ? 'Close uploads' : 'Reopen uploads'}</span>
            </button>
          </div>

          <div className="host-memory-list-wrap">
            <strong className="field-label">Memories ({memories.length})</strong>
            {memories.length === 0 ? (
              <p className="capability-link-desc">No memories uploaded yet.</p>
            ) : (
              <ul className="host-memory-list">
                {memories.map((mem) => (
                  <li key={mem.id} className="host-memory-row">
                    <div className="host-memory-info">
                      <span className="host-memory-caption">
                        {mem.caption || 'Untitled memory'}
                        {mem.hidden && <em> (Hidden)</em>}
                      </span>
                      <span className="host-memory-sub">
                        {mem.contributorAlias ?? 'Guest'}
                      </span>
                    </div>
                    <div className="host-memory-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void toggleMemoryHidden(mem.id, !mem.hidden)}
                        aria-label={mem.hidden ? 'Restore memory' : 'Hide memory'}
                        title={mem.hidden ? 'Restore memory' : 'Hide memory'}
                      >
                        {mem.hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        onClick={() => void deleteMemoryById(mem.id)}
                        aria-label="Delete memory permanently"
                        title="Delete memory permanently"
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
              className="secondary-btn"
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
                  className="secondary-btn"
                  onClick={() => void handleExportLocal()}
                >
                  <Download size={14} />
                  <span>Export backup</span>
                </button>
                <button
                  type="button"
                  className="secondary-btn"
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
                className="ghost-pill-btn danger"
                onClick={() => setConfirmDeleteEvent(true)}
                data-testid="delete-event-button"
              >
                <Trash2 size={14} />
                <span>Delete entire Keepsake event</span>
              </button>
            ) : (
              <div className="inline-confirm">
                <span className="capability-link-desc">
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
                  className="ghost-pill-btn"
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
