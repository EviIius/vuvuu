import type { Env } from './types.js';

interface TurnstileVerifyResponse {
  success: boolean;
  'error-codes'?: string[];
}

/**
 * Validates a Cloudflare Turnstile response token server-side.
 *
 * Production ALWAYS requires TURNSTILE_SECRET and a valid server-verified token.
 * Only in explicit non-production development with ALLOW_UNVERIFIED_DEV_TURNSTILE="true"
 * and no TURNSTILE_SECRET configured is local development permitted to proceed without Turnstile.
 */
export async function defaultVerifyTurnstile(
  token: string | undefined,
  remoteIp: string | null,
  env: Env
): Promise<boolean> {
  const isProd = (env.APP_ENV ?? 'production') === 'production';

  if (!env.TURNSTILE_SECRET) {
    if (!isProd && env.ALLOW_UNVERIFIED_DEV_TURNSTILE === 'true') {
      return true;
    }
    return false;
  }

  if (!token || token.trim().length < 10) {
    return false;
  }

  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET);
  form.set('response', token.trim());
  if (remoteIp) {
    form.set('remoteip', remoteIp);
  }

  try {
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );

    if (!response.ok) {
      return false;
    }

    const payload = (await response.json()) as TurnstileVerifyResponse;
    return payload.success === true;
  } catch {
    return false;
  }
}
