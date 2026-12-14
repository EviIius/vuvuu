import {
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
  buildManageHash,
  DEFAULT_THEME_ID,
  KEEPSAKE_LIMITS,
  type CreateEventResponse,
} from '@keepsake/shared';
import { Check, Copy, Loader2, ShieldAlert, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { getTurnstileSiteKey } from '../backend/runtime';
import { useKeepsakeStore } from '../states/store';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
        }
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

export function CreateEventModal() {
  const open = useKeepsakeStore((s) => s.createModalOpen);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const createNewEvent = useKeepsakeStore((s) => s.createNewEvent);
  const showToast = useKeepsakeStore((s) => s.showToast);

  const trapRef = useFocusTrap(open);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileSiteKey = getTurnstileSiteKey();

  const [title, setTitle] = useState('Christmas Eve 2026');
  const [year, setYear] = useState(2026);
  const [familyName, setFamilyName] = useState('');
  const [attachToCurrentFamily, setAttachToCurrentFamily] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(
    undefined
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateEventResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCreated(null);
      setError(null);
      setBusy(false);
      setCopiedKey(null);
      setTurnstileToken(undefined);
    }
  }, [open]);

  // Mount Cloudflare Turnstile widget automatically when VITE_TURNSTILE_SITE_KEY is configured
  useEffect(() => {
    if (!open || created || runtimeMode !== 'shared' || !turnstileSiteKey) {
      return;
    }

    let widgetId: string | null = null;
    const renderWidget = () => {
      if (!turnstileRef.current || !window.turnstile) return;
      widgetId = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'light',
        callback: (tok) => setTurnstileToken(tok),
        'expired-callback': () => setTurnstileToken(undefined),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existingScript = document.querySelector(
        'script[data-turnstile="true"]'
      );
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = 'true';
        script.onload = renderWidget;
        document.head.appendChild(script);
      }
    }

    return () => {
      if (widgetId && window.turnstile?.remove) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [open, created, runtimeMode, turnstileSiteKey]);

  if (!open) return null;

  const canAttachFamily = Boolean(
    hostBundle?.familyPublicId && hostBundle?.familyAdminToken
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);

    try {
      const response = await createNewEvent({
        title: title.trim(),
        year: Number(year),
        themeId: DEFAULT_THEME_ID,
        familyDisplayName: attachToCurrentFamily
          ? undefined
          : familyName.trim() || undefined,
        existingFamilyPublicId:
          attachToCurrentFamily && hostBundle
            ? hostBundle.familyPublicId
            : undefined,
        existingFamilyAdminToken:
          attachToCurrentFamily && hostBundle
            ? hostBundle.familyAdminToken
            : undefined,
        turnstileToken,
      });
      setCreated(response);
      showToast('Your new Keepsake snow globe is ready');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create Keepsake. Please check your details.'
      );
    } finally {
      setBusy(false);
    }
  };

  const base = window.location.href.split('#')[0] ?? window.location.origin;

  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      showToast('Link copied');
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('Copy failed');
    }
  };

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) setCreateModalOpen(false);
      }}
    >
      <div
        ref={trapRef}
        className="frosted-dialog create-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-keepsake-title"
        data-testid="create-event-modal"
        tabIndex={-1}
      >
        <div className="dialog-header">
          <div>
            <h2 id="create-keepsake-title" className="dialog-title">
              {created ? 'Your Keepsake links' : 'Create a Keepsake'}
            </h2>
            <p className="dialog-subtitle">
              {created
                ? 'Save these private links now — plaintext secrets are never stored on the server.'
                : 'Start a private shared snow globe with no guest accounts.'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCreateModalOpen(false)}
            disabled={busy}
            aria-label="Close create keepsake modal"
          >
            <X size={18} />
          </button>
        </div>

        {!created ? (
          <form onSubmit={handleSubmit} className="upload-form">
            <div className="field-group">
              <label htmlFor="event-title-input" className="field-label">
                Gathering title
              </label>
              <input
                id="event-title-input"
                type="text"
                required
                maxLength={KEEPSAKE_LIMITS.MAX_TITLE_LENGTH}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Christmas at Nana’s"
                className="text-input"
              />
            </div>

            <div className="field-row">
              <div className="field-group">
                <label htmlFor="event-year-input" className="field-label">
                  Year
                </label>
                <input
                  id="event-year-input"
                  type="number"
                  required
                  min={KEEPSAKE_LIMITS.MIN_EVENT_YEAR}
                  max={KEEPSAKE_LIMITS.MAX_EVENT_YEAR}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="text-input"
                />
              </div>

              <div className="field-group">
                <label htmlFor="event-edition-display" className="field-label">
                  Edition
                </label>
                <input
                  id="event-edition-display"
                  type="text"
                  value="Snowglobe Shuffle"
                  disabled
                  className="text-input"
                />
              </div>
            </div>

            {canAttachFamily && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={attachToCurrentFamily}
                  onChange={(e) => setAttachToCurrentFamily(e.target.checked)}
                />
                <span>Add as another year inside my current family archive</span>
              </label>
            )}

            {!attachToCurrentFamily && (
              <div className="field-group">
                <label htmlFor="family-name-input" className="field-label">
                  Archive name <span className="field-optional">(optional)</span>
                </label>
                <input
                  id="family-name-input"
                  type="text"
                  maxLength={KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="The Rivera Family Holidays"
                  className="text-input"
                />
              </div>
            )}

            {runtimeMode === 'shared' && turnstileSiteKey && (
              <div className="turnstile-wrap">
                <div ref={turnstileRef} className="turnstile-slot" />
                {!turnstileToken && (
                  <p className="capability-link-desc">
                    Complete the quick verification check above to enable creation.
                  </p>
                )}
              </div>
            )}

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <div className="dialog-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setCreateModalOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={
                  busy ||
                  !title.trim() ||
                  (runtimeMode === 'shared' &&
                    Boolean(turnstileSiteKey) &&
                    !turnstileToken)
                }
                data-testid="submit-create-event"
              >
                {busy ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>Creating…</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    <span>Create Snow Globe</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="created-links-stack">
            {(
              [
                {
                  key: 'contribute',
                  label: 'Contributor link (share with guests)',
                  desc: 'Lets attendees view the globe and add photos.',
                  url: buildFullCapabilityUrl(
                    base,
                    buildEventHash(
                      created.event.publicId,
                      created.tokens.contributeToken
                    )
                  ),
                },
                {
                  key: 'view',
                  label: 'View-only keepsake link',
                  desc: 'Safe to share with relatives who only need to browse.',
                  url: buildFullCapabilityUrl(
                    base,
                    buildEventHash(
                      created.event.publicId,
                      created.tokens.viewToken
                    )
                  ),
                },
                ...(created.tokens.archiveToken
                  ? [
                      {
                        key: 'archive',
                        label: 'Annual archive link (view-only)',
                        desc: 'Stable multi-year shelf covering 2026 and future holidays.',
                        url: buildFullCapabilityUrl(
                          base,
                          buildArchiveHash(
                            created.familyPublicId,
                            created.tokens.archiveToken
                          )
                        ),
                      },
                    ]
                  : []),
                {
                  key: 'admin',
                  label: 'Private host link (keep secret)',
                  desc: 'Rename, hide/delete photos, close uploads, or delete the event.',
                  url: buildFullCapabilityUrl(
                    base,
                    buildManageHash(
                      created.event.publicId,
                      created.tokens.adminToken
                    )
                  ),
                  isSecret: true,
                },
              ] as Array<{
                key: string;
                label: string;
                desc: string;
                url: string;
                isSecret?: boolean;
              }>
            ).map((item) => (
              <div
                key={item.key}
                className={`capability-link-box ${item.isSecret ? 'is-secret' : ''}`}
              >
                <div className="capability-link-head">
                  <strong>{item.label}</strong>
                  {item.isSecret && <ShieldAlert size={14} aria-hidden="true" />}
                </div>
                <p className="capability-link-desc">{item.desc}</p>
                <div className="capability-link-row">
                  <input
                    type="text"
                    readOnly
                    value={item.url}
                    aria-label={item.label}
                    className="capability-input"
                    data-testid={`created-link-${item.key}`}
                  />
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void copyLink(item.key, item.url)}
                  >
                    {copiedKey === item.key ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                    <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            ))}

            <div className="dialog-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => setCreateModalOpen(false)}
                data-testid="done-creating-event"
              >
                Enter Snow Globe
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
