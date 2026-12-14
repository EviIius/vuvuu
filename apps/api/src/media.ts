import { extractCapabilityToken, requireEventAccess } from './auth.js';
import { applySecurityHeaders } from './security.js';
import { getMediaStorage } from './storage.js';
import { HttpError, type Env, type EventRow, type MemoryRow } from './types.js';

export async function handleGetMedia(
  request: Request,
  env: Env,
  memoryId: string,
  variant: string,
  corsHeaders: Headers
): Promise<Response> {
  if (variant !== 'display' && variant !== 'thumb') {
    throw new HttpError(400, 'INVALID_VARIANT', 'Media variant must be display or thumb.');
  }

  const token = extractCapabilityToken(request);
  if (!token) {
    throw new HttpError(401, 'UNAUTHORIZED', 'A valid Keepsake link token is required.');
  }

  const memory = await env.DB.prepare(
    "SELECT * FROM memories WHERE id = ? AND status = 'active' AND deleted_at IS NULL"
  )
    .bind(memoryId)
    .first<MemoryRow>();

  if (!memory) {
    throw new HttpError(404, 'NOT_FOUND', 'Media not found.');
  }

  const event = await env.DB.prepare(
    'SELECT * FROM events WHERE id = ? AND deleted_at IS NULL'
  )
    .bind(memory.event_id)
    .first<EventRow>();

  if (!event) {
    throw new HttpError(404, 'NOT_FOUND', 'Media not found.');
  }

  const { role } = await requireEventAccess(env.DB, event.public_id, token, [
    'view',
    'contribute',
    'admin',
    'archive',
  ]);

  if (memory.hidden_at !== null && role !== 'admin') {
    throw new HttpError(404, 'NOT_FOUND', 'Media not found.');
  }

  const key =
    variant === 'display' ? memory.display_object_key : memory.thumb_object_key;
  const object = await getMediaStorage(env).get(key);

  if (!object) {
    throw new HttpError(404, 'NOT_FOUND', 'Media object is unavailable.');
  }

  const headers = new Headers(corsHeaders);
  applySecurityHeaders(headers);
  headers.set('Content-Type', memory.mime_type);
  headers.set('Cache-Control', 'private, max-age=3600');
  headers.set('Content-Security-Policy', "default-src 'none'");
  if (object.size !== undefined) {
    headers.set('Content-Length', String(object.size));
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
}
