/**
 * Resilient Cloudflare Turnstile script loader & explicit widget helper.
 *
 * Fixes React StrictMode / reopen race conditions, wires Turnstile's official
 * `?render=explicit&onload=...` callback, enforces a bounded load timeout, and
 * supports clean force-reloads when the visitor presses "Retry verification".
 */

export interface TurnstileRenderOptions {
  sitekey: string;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
  callback: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: (errorCode?: string | number) => void;
  'timeout-callback'?: () => void;
}

export interface TurnstileApi {
  render: (el: HTMLElement, opts: TurnstileRenderOptions) => string;
  reset?: (widgetId?: string) => void;
  remove?: (widgetId: string) => void;
  ready?: (cb: () => void) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    __keepsakeTurnstileOnLoad?: () => void;
  }
}

export type TurnstileStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'verified'
  | 'expired'
  | 'unavailable';

const TURNSTILE_SCRIPT_ATTR = 'data-keepsake-turnstile';
const TURNSTILE_CALLBACK_NAME = '__keepsakeTurnstileOnLoad';
const TURNSTILE_SRC = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=${TURNSTILE_CALLBACK_NAME}`;

let inflightPromise: Promise<TurnstileApi> | null = null;

function waitForTurnstileReady(api: TurnstileApi): Promise<TurnstileApi> {
  if (typeof api.ready === 'function') {
    return new Promise((resolve) => {
      try {
        api.ready!(() => resolve(api));
      } catch {
        resolve(api);
      }
    });
  }
  return Promise.resolve(api);
}

export function resetTurnstileLoaderForTests(): void {
  inflightPromise = null;
}

/**
 * Loads Cloudflare Turnstile explicitly and resolves once `window.turnstile` is ready to render.
 * Rejects cleanly on network error, CSP/blocker interference, or timeout.
 */
export function loadTurnstileApi(options?: {
  forceReload?: boolean;
  timeoutMs?: number;
}): Promise<TurnstileApi> {
  const forceReload = options?.forceReload ?? false;
  const timeoutMs = options?.timeoutMs ?? 10_000;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Verification is unavailable in this environment.'));
  }

  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return waitForTurnstileReady(window.turnstile);
  }

  if (forceReload) {
    inflightPromise = null;
    const staleScripts = document.querySelectorAll(
      `script[${TURNSTILE_SCRIPT_ATTR}="true"], script[data-turnstile="true"]`
    );
    staleScripts.forEach((node) => node.remove());
  }

  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = new Promise<TurnstileApi>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    };

    const finishSuccess = (api: TurnstileApi) => {
      if (settled) return;
      settled = true;
      cleanup();
      void waitForTurnstileReady(api).then(resolve);
    };

    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      inflightPromise = null;
      reject(new Error(message));
    };

    window[TURNSTILE_CALLBACK_NAME] = () => {
      if (window.turnstile && typeof window.turnstile.render === 'function') {
        finishSuccess(window.turnstile);
      }
    };

    timeoutTimer = window.setTimeout(() => {
      finishError('Verification timed out before loading.');
    }, timeoutMs);

    // Fallback poll in case api.js was already cached/loaded before callback attached
    pollTimer = window.setInterval(() => {
      if (window.turnstile && typeof window.turnstile.render === 'function') {
        finishSuccess(window.turnstile);
      }
    }, 150);

    const existing = document.querySelector<HTMLScriptElement>(
      `script[${TURNSTILE_SCRIPT_ATTR}="true"]`
    );

    if (existing && !forceReload) {
      if (existing.dataset.loadState === 'error') {
        existing.remove();
      } else {
        existing.addEventListener(
          'error',
          () => finishError('Verification script could not be reached.'),
          { once: true }
        );
        return;
      }
    }

    const script = document.createElement('script');
    script.src = forceReload ? `${TURNSTILE_SRC}&retry=${Date.now()}` : TURNSTILE_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute(TURNSTILE_SCRIPT_ATTR, 'true');
    script.dataset.loadState = 'loading';

    script.onload = () => {
      script.dataset.loadState = 'loaded';
      if (window.turnstile && typeof window.turnstile.render === 'function') {
        finishSuccess(window.turnstile);
      }
    };

    script.onerror = () => {
      script.dataset.loadState = 'error';
      finishError('Verification script could not be reached.');
    };

    document.head.appendChild(script);
  });

  return inflightPromise;
}
