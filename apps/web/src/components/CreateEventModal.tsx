import {
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
  buildManageHash,
  DEFAULT_THEME_ID,
  KEEPSAKE_LIMITS,
  type CreateEventResponse,
} from '@keepsake/shared';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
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

interface FieldErrors {
  title?: string;
  year?: string;
  familyName?: string;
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
  const turnstileSlotRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const turnstileSiteKey = getTurnstileSiteKey();
  const requiresVerification = runtimeMode === 'shared' && Boolean(turnstileSiteKey);

  // Preserve draft fields cleanly across verification retries and transient failures
  const [title, setTitle] = useState('Christmas Eve 2026');
  const [year, setYear] = useState('2026');
  const [familyName, setFamilyName] = useState('');
  const [attachToCurrentFamily, setAttachToCurrentFamily] = useState(false);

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
        // Ignore already-removed widget errors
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
      setTurnstileToken(undefined);
      setVerificationStatus('idle');
      setVerificationMessage('');
      setForceReloadNext(false);
    }
  }, [open, cleanupWidget]);

  // Mount Cloudflare Turnstile widget explicitly with loading / verified / expired / unavailable states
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
                'Verification expired. Retry below — your form details are safe.'
              );
            },
            'timeout-callback': () => {
              if (!active) return;
              setTurnstileToken(undefined);
              setVerificationStatus('expired');
              setVerificationMessage(
                'Verification timed out. Retry below to continue.'
              );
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
          setVerificationMessage(
            'Complete the quick verification check above to create your snow globe.'
          );
        } catch {
          if (!active) return;
          setVerificationStatus('unavailable');
          setVerificationMessage(
            'Verification widget could not initialize. Press Retry verification below.'
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setTurnstileToken(undefined);
        setVerificationStatus('unavailable');
        setVerificationMessage(
          'Verification could not load right now. Check your connection or content blocker, then retry.'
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
      errors.title = 'Enter a title for your gathering.';
    } else if (trimmedTitle.length > KEEPSAKE_LIMITS.MAX_TITLE_LENGTH) {
      errors.title = `Keep the title under ${KEEPSAKE_LIMITS.MAX_TITLE_LENGTH} characters.`;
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
      familyName.trim().length > KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH
    ) {
      errors.familyName = `Keep the archive name under ${KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH} characters.`;
    }

    if (requiresVerification && !turnstileToken) {
      errors.verification =
        verificationStatus === 'unavailable'
          ? 'Verification is unavailable. Use Retry verification above before creating.'
          : verificationStatus === 'expired'
            ? 'Your verification expired. Retry verification above to continue.'
            : 'Complete the verification check above before creating your snow globe.';
    }

    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    const nextErrors = validateFields();
    setFieldErrors(nextErrors);
    setSubmitError(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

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
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not create Keepsake. Please check your details and try again.';
      setSubmitError(msg);

      // Turnstile tokens are single-use: reset verification cleanly while keeping all entered draft fields intact
      if (requiresVerification) {
        setTurnstileToken(undefined);
        if (widgetIdRef.current && window.turnstile?.reset) {
          try {
            window.turnstile.reset(widgetIdRef.current);
            setVerificationStatus('ready');
            setVerificationMessage(
              'Verification was reset after that attempt. Complete it again to retry.'
            );
          } catch {
            setVerificationStatus('expired');
            setVerificationMessage('Please retry verification before submitting again.');
          }
        } else {
          setVerificationStatus('expired');
          setVerificationMessage('Please retry verification before submitting again.');
        }
      }
    } finally {
      setBusy(false);
    }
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
      showToast('Clipboard unavailable — select and copy the link below');
    }
  };

  const errorList = Object.values(fieldErrors).filter(Boolean) as string[];
  const submitBlockedByVerification =
    requiresVerification && verificationStatus !== 'verified';

  return (
    <div
      className="sheet-backdrop sheet-backdrop-mobile-bottom"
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
        <div className="sheet-drag-handle" aria-hidden="true" />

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
          <form onSubmit={handleSubmit} className="upload-form" noValidate>
            {errorList.length > 1 && (
              <div
                className="form-error-summary"
                role="alert"
                data-testid="create-error-summary"
              >
                <AlertCircle size={16} aria-hidden="true" />
                <div>
                  <strong>Please resolve {errorList.length} items before creating:</strong>
                  <ul>
                    {errorList.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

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
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }
                }}
                placeholder="Christmas at Nana’s"
                className={`text-input ${fieldErrors.title ? 'is-invalid' : ''}`}
                aria-invalid={Boolean(fieldErrors.title)}
                aria-describedby={fieldErrors.title ? 'event-title-error' : undefined}
              />
              {fieldErrors.title && (
                <p id="event-title-error" className="field-error-text" role="alert">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            <div className="field-row">
              <div className="field-group">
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
                  onChange={(e) => {
                    setYear(e.target.value);
                    if (fieldErrors.year) {
                      setFieldErrors((prev) => ({ ...prev, year: undefined }));
                    }
                  }}
                  className={`text-input ${fieldErrors.year ? 'is-invalid' : ''}`}
                  aria-invalid={Boolean(fieldErrors.year)}
                  aria-describedby={fieldErrors.year ? 'event-year-error' : undefined}
                />
                {fieldErrors.year && (
                  <p id="event-year-error" className="field-error-text" role="alert">
                    {fieldErrors.year}
                  </p>
                )}
              </div>

              <div className="field-group">
                <span className="field-label">Edition</span>
                <div className="static-meta-box" data-testid="edition-metadata">
                  <span className="static-meta-title">Snowglobe Shuffle</span>
                  <span className="static-meta-sub">Blue Hour · {year || '2026'}</span>
                </div>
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
                  onChange={(e) => {
                    setFamilyName(e.target.value);
                    if (fieldErrors.familyName) {
                      setFieldErrors((prev) => ({ ...prev, familyName: undefined }));
                    }
                  }}
                  placeholder="The Rivera Family Holidays"
                  className={`text-input ${fieldErrors.familyName ? 'is-invalid' : ''}`}
                  aria-invalid={Boolean(fieldErrors.familyName)}
                  aria-describedby={
                    fieldErrors.familyName ? 'family-name-error' : undefined
                  }
                />
                {fieldErrors.familyName && (
                  <p id="family-name-error" className="field-error-text" role="alert">
                    {fieldErrors.familyName}
                  </p>
                )}
              </div>
            )}

            {requiresVerification && (
              <div
                className={`turnstile-region is-${verificationStatus}`}
                data-testid="turnstile-region"
                data-status={verificationStatus}
              >
                <div className="turnstile-region-head">
                  <span className="field-label">Human verification</span>
                  <span className={`verification-pill is-${verificationStatus}`}>
                    {verificationStatus === 'loading' && (
                      <>
                        <Loader2 size={12} className="spin" aria-hidden="true" />
                        <span>Loading…</span>
                      </>
                    )}
                    {verificationStatus === 'ready' && <span>Required</span>}
                    {verificationStatus === 'verified' && (
                      <>
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>Verified</span>
                      </>
                    )}
                    {verificationStatus === 'expired' && <span>Expired</span>}
                    {verificationStatus === 'unavailable' && <span>Unavailable</span>}
                  </span>
                </div>

                <div className="turnstile-slot-frame">
                  <div ref={turnstileSlotRef} className="turnstile-slot" />
                  {verificationStatus === 'loading' && (
                    <div className="turnstile-placeholder" role="status">
                      <Loader2 size={18} className="spin" aria-hidden="true" />
                      <span>Preparing Cloudflare verification…</span>
                    </div>
                  )}
                </div>

                <div className="turnstile-status-row">
                  <p
                    className={`turnstile-status-text ${
                      verificationStatus === 'unavailable' ||
                      verificationStatus === 'expired'
                        ? 'is-warning'
                        : ''
                    }`}
                    role={
                      verificationStatus === 'unavailable' ||
                      verificationStatus === 'expired'
                        ? 'alert'
                        : 'status'
                    }
                    aria-live="polite"
                    data-testid="turnstile-status-message"
                  >
                    {verificationMessage}
                  </p>

                  {(verificationStatus === 'expired' ||
                    verificationStatus === 'unavailable') && (
                    <button
                      type="button"
                      className="secondary-btn retry-verify-btn"
                      onClick={handleRetryVerification}
                      data-testid="retry-verification-button"
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Retry verification</span>
                    </button>
                  )}
                </div>

                {fieldErrors.verification && (
                  <p className="field-error-text" role="alert">
                    {fieldErrors.verification}
                  </p>
                )}
              </div>
            )}

            {submitError && (
              <p className="form-error" role="alert" data-testid="create-submit-error">
                {submitError}
              </p>
            )}

            <div className="dialog-actions upload-sticky-actions">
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
                className="primary-btn upload-submit-btn"
                disabled={busy || !title.trim() || submitBlockedByVerification}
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
                  label: 'Guests who can add photos',
                  desc: 'Anyone with this link can view the snow globe and add photos.',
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
                  desc: 'Lets family and friends view and shake the globe without adding photos.',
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
                        label: 'Yearly archive link (view-only)',
                        desc: 'A single shelf showing 2026 and any future editions you attach.',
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
                  desc: 'Lets you rename the gathering, hide or delete photos, close uploads, or delete the globe.',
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
                    onFocus={(e) => e.currentTarget.select()}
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
                {manualCopyKey === item.key && (
                  <p className="field-helper-text">
                    Tap the link field above to select and copy it manually.
                  </p>
                )}
              </div>
            ))}

            <div className="dialog-actions upload-sticky-actions">
              <button
                type="button"
                className="primary-btn upload-submit-btn"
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
