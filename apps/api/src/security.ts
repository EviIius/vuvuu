import { KEEPSAKE_LIMITS, type AllowedImageMimeType } from '@keepsake/shared';
import type { Env } from './types.js';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generates a cryptographically strong capability secret (default 192 bits >= 128-bit requirement).
 */
export function generateCapabilityToken(
  byteLength: number = KEEPSAKE_LIMITS.CAPABILITY_TOKEN_BYTES
): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/**
 * Generates a non-sequential, non-secret public identifier with prefix (e.g., evt_..., fam_..., mem_...).
 */
export function generatePublicId(prefix: 'evt' | 'fam' | 'mem'): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `${prefix}_${bytesToBase64Url(bytes)}`;
}

/**
 * Generates an internal database primary key UUID.
 */
export function generateInternalId(): string {
  return crypto.randomUUID();
}

/**
 * Computes lowercase hex SHA-256 digest via Web Crypto.
 */
export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Constant-time string comparison for fixed-length hex hashes.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Validates that raw binary bytes match the declared image MIME type signature (magic bytes).
 * Blocks spoofed Content-Types such as HTML, SVG, or script files uploaded as images.
 */
export function validateImageMagicBytes(
  bytes: Uint8Array,
  declaredMime: AllowedImageMimeType
): boolean {
  if (bytes.length < 12) return false;

  switch (declaredMime) {
    case 'image/webp': {
      // RIFF....WEBP
      return (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    }
    case 'image/jpeg': {
      // FF D8 FF
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    case 'image/png': {
      // 89 50 4E 47 0D 0A 1A 0A
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    }
  }
}

export function extensionForMime(mime: AllowedImageMimeType): 'webp' | 'jpg' | 'png' {
  switch (mime) {
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
  }
}

/**
 * Extracts client IP for rate limiting without retaining raw IP permanently.
 * We hash the IP before storing it in the rate-limit bucket key.
 */
export async function getClientRateLimitIdentity(request: Request): Promise<string> {
  const cfIp = request.headers.get('CF-Connecting-IP');
  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  const rawIp = cfIp || forwarded || 'unknown-client';
  const hashed = await sha256Hex(`ip:${rawIp}`);
  return hashed.slice(0, 24);
}

/**
 * D1-backed fixed-window rate limiter.
 * Returns { allowed, remaining, retryAfterSeconds }.
 */
export async function checkRateLimit(
  db: D1Database,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowMs: number = Date.now()
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const windowStart = Math.floor(nowMs / 1000 / windowSeconds) * windowSeconds;
  const scopedKey = `${bucketKey}:${windowStart}`;

  const existing = await db
    .prepare('SELECT count FROM rate_limits WHERE bucket_key = ?')
    .bind(scopedKey)
    .first<{ count: number }>();

  const currentCount = existing?.count ?? 0;
  if (currentCount >= limit) {
    const windowEndSec = windowStart + windowSeconds;
    const retryAfterSeconds = Math.max(1, windowEndSec - Math.floor(nowMs / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  if (existing) {
    await db
      .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
      .bind(scopedKey)
      .run();
  } else {
    await db
      .prepare(
        'INSERT INTO rate_limits (bucket_key, window_start, count) VALUES (?, ?, 1)'
      )
      .bind(scopedKey, windowStart)
      .run();

    // Opportunistic pruning of stale buckets older than 2 hours
    const pruneBefore = Math.floor(nowMs / 1000) - 7200;
    await db
      .prepare('DELETE FROM rate_limits WHERE window_start < ?')
      .bind(pruneBefore)
      .run();
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - (currentCount + 1)),
    retryAfterSeconds: 0,
  };
}

/**
 * Strict allowlist CORS headers — NEVER uses wildcard '*' on authenticated private endpoints.
 */
export function buildCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  const rawAllowed = env.ALLOWED_ORIGINS ?? '';
  const allowedList = rawAllowed
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (origin && allowedList.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Keepsake-Token, X-Keepsake-Upload-Grant, X-Keepsake-Delete-Token'
    );
    headers.set('Access-Control-Max-Age', '86400');
  }

  return headers;
}

export function applySecurityHeaders(headers: Headers): Headers {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return headers;
}
