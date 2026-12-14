import type { CapabilityRole } from '@keepsake/shared';
import { sha256Hex, timingSafeEqualHex } from './security.js';
import { HttpError, type EventRow, type FamilyRow } from './types.js';

/**
 * Extracts a capability token from HTTP headers ONLY (never URL query strings).
 */
export function extractCapabilityToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 16) return token;
  }

  const customHeader = request.headers.get('X-Keepsake-Token')?.trim();
  if (customHeader && customHeader.length >= 16) {
    return customHeader;
  }

  return null;
}

export function extractUploadGrant(request: Request): string | null {
  const grantHeader = request.headers.get('X-Keepsake-Upload-Grant')?.trim();
  if (grantHeader && grantHeader.length >= 16) return grantHeader;
  return extractCapabilityToken(request);
}

export function extractDeleteToken(request: Request): string | null {
  const delHeader = request.headers.get('X-Keepsake-Delete-Token')?.trim();
  if (delHeader && delHeader.length >= 16) return delHeader;
  return null;
}

export interface ResolvedEventAccess {
  event: EventRow;
  family: FamilyRow | null;
  role: CapabilityRole;
}

/**
 * Resolves capability token permissions for an event.
 *
 * Intentionally throws the same non-revealing 404 error whether the publicId does not exist
 * or the token is invalid, so guessing public IDs cannot enumerate or probe private events.
 */
export async function requireEventAccess(
  db: D1Database,
  publicId: string,
  token: string | null,
  allowedRoles: CapabilityRole[]
): Promise<ResolvedEventAccess> {
  if (!token) {
    throw new HttpError(401, 'UNAUTHORIZED', 'A valid Keepsake link token is required.');
  }

  const event = await db
    .prepare('SELECT * FROM events WHERE public_id = ? AND deleted_at IS NULL')
    .bind(publicId)
    .first<EventRow>();

  if (!event) {
    throw new HttpError(404, 'NOT_FOUND', 'Keepsake event not found or link is invalid.');
  }

  const family = event.family_id
    ? await db
        .prepare('SELECT * FROM families WHERE id = ? AND deleted_at IS NULL')
        .bind(event.family_id)
        .first<FamilyRow>()
    : null;

  const tokenHash = await sha256Hex(token);
  let matchedRole: CapabilityRole | null = null;

  if (timingSafeEqualHex(tokenHash, event.admin_token_hash)) {
    matchedRole = 'admin';
  } else if (timingSafeEqualHex(tokenHash, event.contribute_token_hash)) {
    matchedRole = 'contribute';
  } else if (timingSafeEqualHex(tokenHash, event.view_token_hash)) {
    matchedRole = 'view';
  } else if (
    family &&
    (timingSafeEqualHex(tokenHash, family.archive_token_hash) ||
      timingSafeEqualHex(tokenHash, family.admin_token_hash))
  ) {
    // Stable family archive link grants view-only access to each year in the archive.
    matchedRole = 'archive';
  }

  if (!matchedRole) {
    throw new HttpError(404, 'NOT_FOUND', 'Keepsake event not found or link is invalid.');
  }

  if (!allowedRoles.includes(matchedRole)) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'This link does not have permission for that action.'
    );
  }

  return { event, family, role: matchedRole };
}

export interface ResolvedArchiveAccess {
  family: FamilyRow;
  role: 'archive' | 'admin';
}

export async function requireArchiveAccess(
  db: D1Database,
  familyPublicId: string,
  token: string | null
): Promise<ResolvedArchiveAccess> {
  if (!token) {
    throw new HttpError(401, 'UNAUTHORIZED', 'A valid archive link token is required.');
  }

  const family = await db
    .prepare('SELECT * FROM families WHERE public_id = ? AND deleted_at IS NULL')
    .bind(familyPublicId)
    .first<FamilyRow>();

  if (!family) {
    throw new HttpError(404, 'NOT_FOUND', 'Archive not found or link is invalid.');
  }

  const tokenHash = await sha256Hex(token);
  if (timingSafeEqualHex(tokenHash, family.admin_token_hash)) {
    return { family, role: 'admin' };
  }
  if (timingSafeEqualHex(tokenHash, family.archive_token_hash)) {
    return { family, role: 'archive' };
  }

  throw new HttpError(404, 'NOT_FOUND', 'Archive not found or link is invalid.');
}
