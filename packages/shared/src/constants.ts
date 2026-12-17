/**
 * Product-level limits and defaults for Keepsake.
 * Note: These are product guardrails, not Cloudflare platform quotas.
 */
export const KEEPSAKE_LIMITS = {
  /** Max size of user-selected source photo before client-side resizing/re-encoding (accommodates 48MP phone photos). */
  MAX_SOURCE_FILE_BYTES: 25 * 1024 * 1024, // 25 MB
  /** Server-enforced ceiling for compressed display derivative (<= 1600px long edge). */
  MAX_DISPLAY_BYTES: 2 * 1024 * 1024, // 2 MB
  /** Server-enforced ceiling for compressed thumbnail derivative (<= 512px long edge). */
  MAX_THUMB_BYTES: 300 * 1024, // 300 KB
  /** Max pixel dimension for display derivative. */
  DISPLAY_MAX_LONG_EDGE: 1600,
  /** Max pixel dimension for 3D & grid thumbnail derivative. */
  THUMB_MAX_LONG_EDGE: 512,
  /** Default WebP encoding quality for display image. */
  DISPLAY_WEBP_QUALITY: 0.78,
  /** Fallback JPEG encoding quality for display image. */
  DISPLAY_JPEG_QUALITY: 0.82,
  /** Default WebP encoding quality for thumbnail. */
  THUMB_WEBP_QUALITY: 0.72,
  /** Fallback JPEG encoding quality for thumbnail. */
  THUMB_JPEG_QUALITY: 0.78,
  /** Default maximum memories per event. */
  DEFAULT_EVENT_MEMORY_CAP: 250,
  /** Hard ceiling per event unless operator overrides config. */
  HARD_EVENT_MEMORY_CAP: 500,
  /** Maximum caption characters. */
  MAX_CAPTION_LENGTH: 140,
  /** Maximum guest display alias characters. */
  MAX_ALIAS_LENGTH: 32,
  /** Maximum event title characters. */
  MAX_TITLE_LENGTH: 80,
  /** Maximum family display name characters. */
  MAX_FAMILY_NAME_LENGTH: 60,
  /** Maximum gift dedication recipient characters (graphemes). */
  MAX_GIFT_RECIPIENT_LENGTH: 48,
  /** Maximum gift dedication message characters (graphemes). */
  MAX_GIFT_MESSAGE_LENGTH: 240,
  /** Maximum gift dedication signature characters (graphemes). */
  MAX_GIFT_SIGNATURE_LENGTH: 48,
  /** Maximum back-of-print photo note characters (graphemes). */
  MAX_MEMORY_NOTE_LENGTH: 360,
  /** Rate limit: event creations per IP per hour. */
  EVENT_CREATE_RATE_LIMIT_PER_HOUR: 5,
  /** Rate limit: upload inits per event per 10 minutes. */
  UPLOAD_INIT_PER_EVENT_10M: 30,
  /** Rate limit: upload inits per client IP per 10 minutes. */
  UPLOAD_INIT_PER_CLIENT_10M: 15,
  /** Upload grant validity window in milliseconds (10 minutes). */
  UPLOAD_GRANT_TTL_MS: 10 * 60 * 1000,
  /** Minimum byte entropy for capability tokens (128 bits = 16 bytes; we use 24 bytes = 192 bits). */
  CAPABILITY_TOKEN_BYTES: 24,
  /** Minimum year accepted for an event edition. */
  MIN_EVENT_YEAR: 2000,
  /** Maximum year accepted for an event edition. */
  MAX_EVENT_YEAR: 2100,
} as const;

/** Progressive photo-count thresholds that illuminate the 8 eave lights on a shared globe. */
export const EAVE_LIGHT_THRESHOLDS = [1, 2, 3, 5, 8, 12, 18, 24] as const;

/** Computes how many of the 8 eave bulbs should be illuminated for a given visible photo count. */
export function computeLitEaveBulbCount(
  visiblePhotoCount: number,
  maxCap: number = KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP
): number {
  if (!Number.isFinite(visiblePhotoCount) || visiblePhotoCount <= 0) return 0;
  const count = Math.floor(visiblePhotoCount);
  if (maxCap >= 24) {
    let lit = 0;
    for (const threshold of EAVE_LIGHT_THRESHOLDS) {
      if (count >= threshold) lit += 1;
    }
    return lit;
  }
  // If a globe's cap is below 24, rescale thresholds to unique reachable counts.
  const cap = Math.max(1, Math.floor(maxCap));
  const scaled = new Set<number>();
  for (let i = 0; i < EAVE_LIGHT_THRESHOLDS.length; i += 1) {
    const t = Math.min(cap, Math.max(1, Math.round((EAVE_LIGHT_THRESHOLDS[i]! / 24) * cap)));
    scaled.add(t);
  }
  const sorted = Array.from(scaled).sort((a, b) => a - b);
  let lit = 0;
  for (const threshold of sorted) {
    if (count >= threshold) lit += 1;
  }
  return Math.min(EAVE_LIGHT_THRESHOLDS.length, lit);
}

/** Counts user-perceived characters (grapheme clusters) consistently across client and API. */
export function countGraphemes(input: string): number {
  if (!input) return 0;
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    let count = 0;
    for (const _ of segmenter.segment(input)) {
      count += 1;
    }
    return count;
  }
  return Array.from(input).length;
}

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const THEME_IDS = [
  'snowglobe',
  'ornament-tree',
  'wreath',
  'gift-box',
  'winter-village',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME_ID: ThemeId = 'snowglobe';

export const PRIVACY_UPLOAD_NOTICE =
  'This photo will be shared with everyone who has this Keepsake link.';
