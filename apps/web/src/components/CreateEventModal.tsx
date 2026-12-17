import {
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
  buildManageHash,
  countGraphemes,
  DEFAULT_THEME_ID,
  KEEPSAKE_LIMITS,
  type CreateEventResponse,
} from '@keepsake/shared';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../accessibility/hooks';
import { getTurnstileSiteKey } from '../backend/runtime';
import {
  loadTurnstileApi,
  type TurnstileStatus,
} from '../backend/turnstile';
import { useKeepsakeStore } from '../states/store';
import { GiftTagPaper, hasGiftNote } from './GiftNoteCard';

interface FieldErrors {
  title?: string;
  year?: string;
  familyName?: string;
  giftRecipient?: string;
  giftMessage?: string;
  giftSignature?: string;
  verification?: string;
}

export function CreateEventModal() {
  const open = useKeepsakeStore((s) => s.createModalOpen);
  const runtimeMode = useKeepsakeStore((s) => s.runtimeMode);
  const hostBundle = useKeepsakeStore((s) => s.hostBundle);
  const setCreateModalOpen = useKeepsakeStore((s) => s.setCreateModalOpen);
  const createNewEvent = useKeepsakeStore((s) => s.createNewEvent);
  const showToast = useKeepsakeStore((s) => s.showToast);

  const trapRef = useFocusTrap(open);
  const dialogScrollRef = useRef<HTMLDivElement | null>(null);
  const previewBtnRef = useRef<HTMLButtonElement | null>(null);
  const savedScrollTopRef = useRef(0);
  const turnstileSlotRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const turnstileSiteKey = getTurnstileSiteKey();
  const requiresVerification = runtimeMode === 'shared' && Boolean(turnstileSiteKey);

  // Draft fields preserved across verification retries, preview toggle, and server errors
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('2026');
  const [lastValidYear, setLastValidYear] = useState(2026);
  const [familyName, setFamilyName] = useState('');
  const [attachToCurrentFamily, setAttachToCurrentFamily] = useState(false);

  // Collapsible optional gift dedication (Section 14.1)
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftRecipient, setGiftRecipient] = useState('');
  const [giftMessage, setGiftMessage] = useState('');
  const [giftSignature, setGiftSignature] = useState('');
  const [previewingGift, setPreviewingGift] = useState(false);

  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const [verificationStatus, setVerificationStatus] =
    useState<TurnstileStatus>('idle');
  const [verificationMessage, setVerificationMessage] = useState<string>('');
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const [forceReloadNext, setForceReloadNext] = useState(false);

  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateEventResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [manualCopyKey, setManualCopyKey] = useState<string | null>(null);

  const cleanupWidget = useCallback(() => {
    if (widgetIdRef.current && window.turnstile?.remove) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        // ignore
      }
    }
    widgetIdRef.current = null;
    if (turnstileSlotRef.current) {
      turnstileSlotRef.current.innerHTML = '';
    }
  }, []);

  useEffect(() => {
    if (!open) {
      cleanupWidget();
      setCreated(null);
      setSubmitError(null);
      setFieldErrors({});
      setBusy(false);
      setCopiedKey(null);
      setManualCopyKey(null);
      setPreviewingGift(false);
      setTurnstileToken(undefined);
      setVerificationStatus('idle');
      setVerificationMessage('');
      setForceReloadNext(false);
    }
  }, [open, cleanupWidget]);

  // Keep Turnstile mounted while toggling Gift Message Preview (hide via CSS rather than unmounting!)
  useEffect(() => {
    if (!open || created || !requiresVerification || !turnstileSiteKey) {
      return;
    }

    let active = true;
    cleanupWidget();
    setTurnstileToken(undefined);
    setVerificationStatus('loading');
    setVerificationMessage('Loading verification check…');

    loadTurnstileApi({ forceReload: forceReloadNext, timeoutMs: 10_000 })
      .then((api) => {
        if (!active || !turnstileSlotRef.current) return;
        setForceReloadNext(false);
        try {
          const widgetId = api.render(turnstileSlotRef.current, {
            sitekey: turnstileSiteKey,
            theme: 'light',
            size: 'flexible',
            callback: (tok) => {
              if (!active) return;
              setTurnstileToken(tok);
              setVerificationStatus('verified');
              setVerificationMessage('Verification complete.');
              setFieldErrors((prev) =>
                prev.verification ? { ...prev, verification: undefined } : prev
              );
            },
            'expired-callback': () => {
              if (!active) return;
              setTurnstileToken(undefined);
              setVerificationStatus('expired');
              setVerificationMessage(
                'Verification expired. Retry below — your details are preserved.'
              );
            },
            'timeout-callback': () => {
              if (!active) return;
              setTurnstileToken(undefined);
              setVerificationStatus('expired');
              setVerificationMessage('Verification timed out. Retry below to continue.');
            },
            'error-callback': () => {
              if (!active) return;
              setTurnstileToken(undefined);
              setVerificationStatus('unavailable');
              setVerificationMessage(
                'Verification could not complete. Check your connection or content blocker, then retry.'
              );
            },
          });
          widgetIdRef.current = widgetId;
          setVerificationStatus('ready');
          setVerificationMessage('Complete the quick check above to create your globe.');
        } catch {
          if (!active) return;
          setVerificationStatus('unavailable');
          setVerificationMessage(
            'Verification widget could not start. Press Retry verification below.'
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setTurnstileToken(undefined);
        setVerificationStatus('unavailable');
        setVerificationMessage(
          'Verification could not load right now. Check your connection, then retry.'
        );
      });

    return () => {
      active = false;
      cleanupWidget();
    };
  }, [
    open,
    created,
    requiresVerification,
    turnstileSiteKey,
    verificationAttempt,
    forceReloadNext,
    cleanupWidget,
  ]);

  if (!open) return null;

  const canAttachFamily = Boolean(
    hostBundle?.familyPublicId && hostBundle?.familyAdminToken
  );

  const handleYearChange = (val: string) => {
    setYear(val);
    if (fieldErrors.year) {
      setFieldErrors((prev) => ({ ...prev, year: undefined }));
    }
    const parsed = Number(val);
    if (
      val.length === 4 &&
      Number.isInteger(parsed) &&
      parsed >= KEEPSAKE_LIMITS.MIN_EVENT_YEAR &&
      parsed <= KEEPSAKE_LIMITS.MAX_EVENT_YEAR
    ) {
      setLastValidYear(parsed);
    }
  };

  const handleRetryVerification = () => {
    setSubmitError(null);
    setFieldErrors((prev) => ({ ...prev, verification: undefined }));
    setTurnstileToken(undefined);
    setForceReloadNext(verificationStatus === 'unavailable');
    setVerificationAttempt((n) => n + 1);
  };

  const validateFields = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      errors.title = 'Enter a gathering name for your globe.';
    } else if (countGraphemes(trimmedTitle) > KEEPSAKE_LIMITS.MAX_TITLE_LENGTH) {
      errors.title = `Keep the name under ${KEEPSAKE_LIMITS.MAX_TITLE_LENGTH} characters.`;
    }

    const parsedYear = Number(year);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < KEEPSAKE_LIMITS.MIN_EVENT_YEAR ||
      parsedYear > KEEPSAKE_LIMITS.MAX_EVENT_YEAR
    ) {
      errors.year = `Choose a year between ${KEEPSAKE_LIMITS.MIN_EVENT_YEAR} and ${KEEPSAKE_LIMITS.MAX_EVENT_YEAR}.`;
    }

    if (
      !attachToCurrentFamily &&
      countGraphemes(familyName.trim()) > KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH
    ) {
      errors.familyName = `Keep the archive name under ${KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH} characters.`;
    }

    if (
      countGraphemes(giftRecipient.trim()) > KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH
    ) {
      errors.giftRecipient = `Keep recipient under ${KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH} characters.`;
    }
    if (
      countGraphemes(giftMessage.replace(/\r\n?/g, '\n').trim()) >
      KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH
    ) {
      errors.giftMessage = `Keep message under ${KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH} characters.`;
    }
    if (
      countGraphemes(giftSignature.trim()) > KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH
    ) {
      errors.giftSignature = `Keep signature under ${KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH} characters.`;
    }

    if (requiresVerification && !turnstileToken) {
      errors.verification =
        verificationStatus === 'unavailable'
          ? 'Verification is unavailable. Use Retry verification above.'
          : verificationStatus === 'expired'
            ? 'Your verification expired. Retry verification above.'
            : 'Complete the verification check above before creating.';
    }

    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const nextErrors = validateFields();
    setFieldErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      const response = await createNewEvent({
        title: title.trim(),
        year: Number(year),
        themeId: DEFAULT_THEME_ID,
        familyDisplayName: attachToCurrentFamily
          ? undefined
          : familyName.trim() || undefined,
        giftRecipient: giftRecipient.trim() || null,
        giftMessage: giftMessage.replace(/\r\n?/g, '\n').trim() || null,
        giftSignature: giftSignature.trim() || null,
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
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not create your globe. Your details are still here — please try again.';
      setSubmitError(msg);

      if (requiresVerification) {
        setTurnstileToken(undefined);
        if (widgetIdRef.current && window.turnstile?.reset) {
          try {
            window.turnstile.reset(widgetIdRef.current);
            setVerificationStatus('ready');
            setVerificationMessage('Complete verification again to retry.');
          } catch {
            setVerificationStatus('expired');
            setVerificationMessage('Retry verification before submitting again.');
          }
        } else {
          setVerificationStatus('expired');
          setVerificationMessage('Retry verification before submitting again.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const openGiftPreview = () => {
    savedScrollTopRef.current = dialogScrollRef.current?.scrollTop ?? 0;
    setPreviewingGift(true);
  };

  const exitGiftPreview = () => {
    setPreviewingGift(false);
    window.requestAnimationFrame(() => {
      if (dialogScrollRef.current) {
        dialogScrollRef.current.scrollTop = savedScrollTopRef.current;
      }
      previewBtnRef.current?.focus({ preventScroll: true });
    });
  };

  const base = window.location.href.split('#')[0] ?? window.location.origin;

  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setManualCopyKey(null);
      showToast('Link copied');
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setManualCopyKey(key);
    }
  };

  const canPreviewGift = hasGiftNote({
    recipient: giftRecipient,
    message: giftMessage,
    signature: giftSignature,
  });

  const submitBlockedByVerification =
    requiresVerification && verificationStatus !== 'verified';

  return (
    <div
      className="paper-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) setCreateModalOpen(false);
      }}
    >
      <div
        ref={(el) => {
          (trapRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          dialogScrollRef.current = el;
        }}
        className="paper-dialog create-paper-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-keepsake-title"
        data-testid="create-event-modal"
        tabIndex={-1}
      >
        <div className="paper-dialog-header">
          <div>
            <h2 id="create-keepsake-title" className="paper-dialog-title">
              {created
                ? 'Your globe is ready'
                : previewingGift
                  ? 'Gift note preview'
                  : 'Create a globe'}
            </h2>
            {!previewingGift && (
              <p className="paper-dialog-subtitle">
                {created
                  ? 'Save your private host link now — plaintext secrets are never stored on the server.'
                  : 'Give your gathering a name. You can add photos next.'}
              </p>
            )}
          </div>
          <button
            type="button"
            className="paper-icon-btn"
            onClick={() => setCreateModalOpen(false)}
            disabled={busy}
            aria-label="Close create globe dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Folded paper gift message preview inside the same dialog */}
        {!created && previewingGift && (
          <div className="create-gift-preview-pane">
            <GiftTagPaper
              recipient={giftRecipient}
              message={giftMessage}
              signature={giftSignature}
            />
            <div className="paper-dialog-footer">
              <button
                type="button"
                className="paper-ghost-btn"
                onClick={exitGiftPreview}
                data-testid="back-to-editing-gift-button"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Back to editing</span>
              </button>
            </div>
          </div>
        )}

        {/* Main form (kept mounted when previewingGift so Cloudflare Turnstile stays verified!) */}
        {!created && (
          <form
            onSubmit={handleSubmit}
            className={`paper-form ${previewingGift ? 'is-hidden-keep-mounted' : ''}`}
            noValidate
          >
            <div className="field-group">
              <label htmlFor="event-title-input" className="field-label">
                Gathering name
              </label>
              <input
                id="event-title-input"
                type="text"
                required
                maxLength={KEEPSAKE_LIMITS.MAX_TITLE_LENGTH}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }
                }}
                placeholder="Christmas Eve at Nana’s"
                className={`paper-input ${fieldErrors.title ? 'is-invalid' : ''}`}
                aria-invalid={Boolean(fieldErrors.title)}
                aria-describedby={fieldErrors.title ? 'event-title-error' : undefined}
              />
              {fieldErrors.title && (
                <p id="event-title-error" className="field-error-text" role="alert">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            <div className="create-year-edition-row">
              <div className="field-group create-year-field">
                <label htmlFor="event-year-input" className="field-label">
                  Year
                </label>
                <input
                  id="event-year-input"
                  type="number"
                  inputMode="numeric"
                  required
                  min={KEEPSAKE_LIMITS.MIN_EVENT_YEAR}
                  max={KEEPSAKE_LIMITS.MAX_EVENT_YEAR}
                  value={year}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className={`paper-input ${fieldErrors.year ? 'is-invalid' : ''}`}
                  aria-invalid={Boolean(fieldErrors.year)}
                  aria-describedby={fieldErrors.year ? 'event-year-error' : undefined}
                />
                {fieldErrors.year && (
                  <p id="event-year-error" className="field-error-text" role="alert">
                    {fieldErrors.year}
                  </p>
                )}
              </div>

              <div className="create-edition-plain" data-testid="edition-metadata">
                <span className="field-label">Edition</span>
                <div className="create-edition-line">
                  <span className="mini-brass-plate" aria-hidden="true">
                    {lastValidYear}
                  </span>
                  <span className="create-edition-name">Snowglobe Shuffle</span>
                </div>
              </div>
            </div>

            {canAttachFamily && (
              <label className="paper-checkbox-row">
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
                  onChange={(e) => {
                    setFamilyName(e.target.value);
                    if (fieldErrors.familyName) {
                      setFieldErrors((prev) => ({ ...prev, familyName: undefined }));
                    }
                  }}
                  placeholder="Family holidays"
                  className={`paper-input ${fieldErrors.familyName ? 'is-invalid' : ''}`}
                  aria-invalid={Boolean(fieldErrors.familyName)}
                />
                {fieldErrors.familyName && (
                  <p className="field-error-text" role="alert">
                    {fieldErrors.familyName}
                  </p>
                )}
              </div>
            )}

            {/* Collapsed optional Gift Message disclosure (Section 14.1) */}
            <div className="gift-disclosure">
              <button
                type="button"
                className="gift-disclosure-trigger"
                aria-expanded={giftOpen}
                onClick={() => setGiftOpen((v) => !v)}
                data-testid="gift-message-disclosure"
              >
                {giftOpen ? (
                  <ChevronDown size={16} aria-hidden="true" />
                ) : (
                  <ChevronRight size={16} aria-hidden="true" />
                )}
                <span>Add a gift message</span>
              </button>

              {giftOpen && (
                <div className="gift-disclosure-body">
                  <div className="field-group">
                    <div className="field-label-row">
                      <label htmlFor="gift-recipient-input" className="field-label">
                        Recipient <span className="field-optional">(optional)</span>
                      </label>
                      <span className="field-counter">
                        {countGraphemes(giftRecipient)}/{KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH}
                      </span>
                    </div>
                    <input
                      id="gift-recipient-input"
                      type="text"
                      value={giftRecipient}
                      onChange={(e) => setGiftRecipient(e.target.value)}
                      placeholder="Nana"
                      className={`paper-input ${fieldErrors.giftRecipient ? 'is-invalid' : ''}`}
                      data-testid="gift-recipient-input"
                    />
                    {fieldErrors.giftRecipient && (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.giftRecipient}
                      </p>
                    )}
                  </div>

                  <div className="field-group">
                    <div className="field-label-row">
                      <label htmlFor="gift-message-input" className="field-label">
                        Message
                      </label>
                      <span className="field-counter">
                        {countGraphemes(giftMessage)}/{KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="gift-message-input"
                      rows={3}
                      value={giftMessage}
                      onChange={(e) => setGiftMessage(e.target.value)}
                      placeholder="For every snowy walk home and every cookie you saved for us."
                      className={`paper-textarea ${fieldErrors.giftMessage ? 'is-invalid' : ''}`}
                      data-testid="gift-message-input"
                    />
                    {fieldErrors.giftMessage && (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.giftMessage}
                      </p>
                    )}
                  </div>

                  <div className="field-group">
                    <div className="field-label-row">
                      <label htmlFor="gift-signature-input" className="field-label">
                        Signature <span className="field-optional">(optional)</span>
                      </label>
                      <span className="field-counter">
                        {countGraphemes(giftSignature)}/{KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH}
                      </span>
                    </div>
                    <input
                      id="gift-signature-input"
                      type="text"
                      value={giftSignature}
                      onChange={(e) => setGiftSignature(e.target.value)}
                      placeholder="Love, Liv and Sam"
                      className={`paper-input ${fieldErrors.giftSignature ? 'is-invalid' : ''}`}
                      data-testid="gift-signature-input"
                    />
                    {fieldErrors.giftSignature && (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.giftSignature}
                      </p>
                    )}
                  </div>

                  {canPreviewGift && (
                    <button
                      ref={previewBtnRef}
                      type="button"
                      className="paper-underline-btn"
                      onClick={openGiftPreview}
                      data-testid="preview-gift-message-button"
                    >
                      Preview message
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Existing Turnstile widget — let its visible success speak once (no duplicate Verified pill/sentence!) */}
            {requiresVerification && (
              <div
                className={`turnstile-clean-region is-${verificationStatus}`}
                data-testid="turnstile-region"
                data-status={verificationStatus}
              >
                <div className="turnstile-slot-frame">
                  <div ref={turnstileSlotRef} className="turnstile-slot" />
                  {verificationStatus === 'loading' && (
                    <div className="turnstile-placeholder" role="status">
                      <Loader2 size={16} className="spin" aria-hidden="true" />
                      <span>Loading verification…</span>
                    </div>
                  )}
                </div>

                {/* Visually announce live status to assistive tech; show visible text only when user action is needed */}
                <div className="sr-only" role="status" aria-live="polite">
                  {verificationMessage}
                </div>

                {(verificationStatus === 'expired' ||
                  verificationStatus === 'unavailable') && (
                  <div className="turnstile-action-row">
                    <p
                      className="field-error-text"
                      role="alert"
                      data-testid="turnstile-status-message"
                    >
                      {verificationMessage}
                    </p>
                    <button
                      type="button"
                      className="paper-ghost-btn retry-verify-btn"
                      onClick={handleRetryVerification}
                      data-testid="retry-verification-button"
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Retry verification</span>
                    </button>
                  </div>
                )}

                {fieldErrors.verification && (
                  <p className="field-error-text" role="alert">
                    {fieldErrors.verification}
                  </p>
                )}
              </div>
            )}

            {submitError && (
              <p className="field-error-text" role="alert" data-testid="create-submit-error">
                {submitError}
              </p>
            )}

            <div className="paper-dialog-footer">
              <button
                type="button"
                className="paper-ghost-btn"
                onClick={() => setCreateModalOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="cranberry-btn create-submit-btn"
                disabled={busy || !title.trim() || submitBlockedByVerification}
                data-testid="submit-create-event"
              >
                {busy ? 'Creating…' : 'Create globe'}
              </button>
            </div>
            <div className="sr-only" aria-live="polite">
              {busy ? 'Creating your globe…' : ''}
            </div>
          </form>
        )}

        {/* One-time display of private owner & guest links after creation */}
        {created && (
          <div className="created-links-stack">
            {(
              [
                {
                  key: 'view',
                  label: 'Guests who can look at photos',
                  desc: 'They can browse and shake the globe.',
                  url: buildFullCapabilityUrl(
                    base,
                    buildEventHash(
                      created.event.publicId,
                      created.tokens.viewToken
                    )
                  ),
                },
                {
                  key: 'contribute',
                  label: 'Guests who can add photos',
                  desc: 'They can also add their own pictures.',
                  url: buildFullCapabilityUrl(
                    base,
                    buildEventHash(
                      created.event.publicId,
                      created.tokens.contributeToken
                    )
                  ),
                },
                ...(created.tokens.archiveToken
                  ? [
                      {
                        key: 'archive',
                        label: 'Yearly archive (view-only)',
                        desc: 'Shows this edition and future years you attach.',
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
                  desc: 'For managing photos, editing notes, or closing uploads.',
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
                className={`created-link-item ${item.isSecret ? 'is-secret' : ''}`}
              >
                <div className="created-link-head">
                  <strong>{item.label}</strong>
                  {item.isSecret && <ShieldAlert size={14} aria-hidden="true" />}
                </div>
                <p className="created-link-desc">{item.desc}</p>
                <div className="created-link-row">
                  <input
                    type="text"
                    readOnly
                    value={item.url}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label={item.label}
                    className="paper-input created-link-input"
                    data-testid={`created-link-${item.key}`}
                  />
                  <button
                    type="button"
                    className="paper-ghost-btn"
                    onClick={() => void copyLink(item.key, item.url)}
                  >
                    {copiedKey === item.key ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                    <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {manualCopyKey === item.key && (
                  <p className="field-helper-text">
                    Select the link field above to copy it manually.
                  </p>
                )}
              </div>
            ))}

            <div className="paper-dialog-footer">
              <button
                type="button"
                className="cranberry-btn"
                onClick={() => setCreateModalOpen(false)}
                data-testid="done-creating-event"
              >
                Enter your globe
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
