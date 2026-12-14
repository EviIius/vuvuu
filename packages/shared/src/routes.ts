/**
 * Hash-based capability route parser & builders.
 *
 * URL tokens live intentionally inside the URL hash fragment (`#/...`) so that:
 * 1. GitHub Pages static hosting needs zero SPA server rewrites.
 * 2. Capability secrets are never transmitted to GitHub Pages in HTTP request paths or query strings.
 */

export type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'create' }
  | { kind: 'event'; publicId: string; token: string }
  | { kind: 'manage'; publicId: string; token: string }
  | { kind: 'archive'; familyPublicId: string; token: string }
  | {
      kind: 'archive-event';
      familyPublicId: string;
      token: string;
      eventPublicId: string;
    }
  | { kind: 'invalid'; raw: string };

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{4,128}$/;

export function parseHashRoute(hashInput: string): ParsedRoute {
  const cleaned = hashInput.replace(/^#/, '').trim();
  if (!cleaned || cleaned === '/') {
    return { kind: 'home' };
  }

  // Strip query string if any accidentally attached after hash path
  const pathOnly = cleaned.split('?')[0] ?? '';
  const segments = pathOnly.split('/').filter(Boolean);

  if (segments.length === 0) {
    return { kind: 'home' };
  }

  if (segments[0] === 'create' && segments.length === 1) {
    return { kind: 'create' };
  }

  if (segments[0] === 'e' && segments.length === 3) {
    const publicId = segments[1] ?? '';
    const token = segments[2] ?? '';
    if (SAFE_SEGMENT.test(publicId) && SAFE_SEGMENT.test(token)) {
      return { kind: 'event', publicId, token };
    }
  }

  if (segments[0] === 'manage' && segments.length === 3) {
    const publicId = segments[1] ?? '';
    const token = segments[2] ?? '';
    if (SAFE_SEGMENT.test(publicId) && SAFE_SEGMENT.test(token)) {
      return { kind: 'manage', publicId, token };
    }
  }

  if (segments[0] === 'archive' && segments.length === 3) {
    const familyPublicId = segments[1] ?? '';
    const token = segments[2] ?? '';
    if (SAFE_SEGMENT.test(familyPublicId) && SAFE_SEGMENT.test(token)) {
      return { kind: 'archive', familyPublicId, token };
    }
  }

  if (
    segments[0] === 'archive' &&
    segments.length === 5 &&
    segments[3] === 'e'
  ) {
    const familyPublicId = segments[1] ?? '';
    const token = segments[2] ?? '';
    const eventPublicId = segments[4] ?? '';
    if (
      SAFE_SEGMENT.test(familyPublicId) &&
      SAFE_SEGMENT.test(token) &&
      SAFE_SEGMENT.test(eventPublicId)
    ) {
      return { kind: 'archive-event', familyPublicId, token, eventPublicId };
    }
  }

  return { kind: 'invalid', raw: cleaned };
}

export function buildEventHash(publicId: string, token: string): string {
  return `#/e/${encodeURIComponent(publicId)}/${encodeURIComponent(token)}`;
}

export function buildManageHash(publicId: string, adminToken: string): string {
  return `#/manage/${encodeURIComponent(publicId)}/${encodeURIComponent(adminToken)}`;
}

export function buildArchiveHash(
  familyPublicId: string,
  archiveToken: string
): string {
  return `#/archive/${encodeURIComponent(familyPublicId)}/${encodeURIComponent(archiveToken)}`;
}

export function buildArchiveEventHash(
  familyPublicId: string,
  archiveToken: string,
  eventPublicId: string
): string {
  return `#/archive/${encodeURIComponent(familyPublicId)}/${encodeURIComponent(archiveToken)}/e/${encodeURIComponent(eventPublicId)}`;
}

export function buildFullCapabilityUrl(baseOriginAndPath: string, hash: string): string {
  const cleanBase = baseOriginAndPath.split('#')[0]?.split('?')[0] ?? baseOriginAndPath;
  const normalizedHash = hash.startsWith('#') ? hash : `#${hash}`;
  return `${cleanBase}${normalizedHash}`;
}
