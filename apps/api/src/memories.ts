import {
  InitMemoryRequestSchema,
  KEEPSAKE_LIMITS,
  PatchMemoryRequestSchema,
  type AllowedImageMimeType,
  type CompleteMemoryResponse,
  type InitMemoryResponse,
  type MemoryRecord,
} from '@keepsake/shared';
import {
  extractCapabilityToken,
  extractDeleteToken,
  extractUploadGrant,
  requireEventAccess,
} from './auth.js';
import {
  checkRateLimit,
  extensionForMime,
  generateCapabilityToken,
  generatePublicId,
  getClientRateLimitIdentity,
  sha256Hex,
  timingSafeEqualHex,
  validateImageMagicBytes,
} from './security.js';
import { getMediaStorage } from './storage.js';
import {
  HttpError,
  type ApiDependencies,
  type Env,
  type EventRow,
  type MemoryRow,
} from './types.js';

export function formatMemoryRecord(
  row: MemoryRow,
  eventPublicId: string
): MemoryRecord {
  return {
    id: row.id,
    eventPublicId,
    contributorAlias: row.contributor_alias,
    caption: row.caption,
    note: row.note ?? null,
    width: row.width,
    height: row.height,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    createdAt: row.created_at,
    hidden: row.hidden_at !== null,
    displayPath: `/v1/media/${encodeURIComponent(row.id)}/display`,
    thumbPath: `/v1/media/${encodeURIComponent(row.id)}/thumb`,
  };
}

export async function handleListMemories(
  request: Request,
  env: Env,
  publicId: string
): Promise<{ memories: MemoryRecord[] }> {
  const token = extractCapabilityToken(request);
  const { event, role } = await requireEventAccess(env.DB, publicId, token, [
    'view',
    'contribute',
    'admin',
    'archive',
  ]);

  const sql =
    role === 'admin'
      ? `SELECT * FROM memories
         WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL
         ORDER BY created_at DESC`
      : `SELECT * FROM memories
         WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL AND hidden_at IS NULL
         ORDER BY created_at DESC`;

  const result = await env.DB.prepare(sql).bind(event.id).all<MemoryRow>();

  return {
    memories: result.results.map((row) => formatMemoryRecord(row, event.public_id)),
  };
}

export async function handleInitMemory(
  request: Request,
  env: Env,
  publicId: string,
  deps: ApiDependencies
): Promise<InitMemoryResponse> {
  const token = extractCapabilityToken(request);
  const { event, role } = await requireEventAccess(env.DB, publicId, token, [
    'contribute',
    'admin',
  ]);

  if (role === 'contribute' && event.uploads_open !== 1) {
    throw new HttpError(
      403,
      'UPLOADS_CLOSED',
      'Uploads for this Keepsake are currently closed.'
    );
  }

  const now = (deps.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const clientHash = await getClientRateLimitIdentity(request);

  const [eventRl, clientRl] = await Promise.all([
    checkRateLimit(
      env.DB,
      `upload_event:${event.id}`,
      KEEPSAKE_LIMITS.UPLOAD_INIT_PER_EVENT_10M,
      600,
      now.getTime()
    ),
    checkRateLimit(
      env.DB,
      `upload_client:${clientHash}`,
      KEEPSAKE_LIMITS.UPLOAD_INIT_PER_CLIENT_10M,
      600,
      now.getTime()
    ),
  ]);

  if (!eventRl.allowed || !clientRl.allowed) {
    const retry = Math.max(eventRl.retryAfterSeconds, clientRl.retryAfterSeconds);
    throw new HttpError(
      429,
      'RATE_LIMITED',
      `Uploads are arriving quickly. Please wait ${retry} seconds and try again.`
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const parsed = InitMemoryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid memory metadata.'
    );
  }

  const effectiveCap = Math.min(
    event.memory_cap,
    KEEPSAKE_LIMITS.HARD_EVENT_MEMORY_CAP
  );

  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM memories
     WHERE event_id = ? AND deleted_at IS NULL
       AND (status = 'active' OR (status = 'pending' AND upload_grant_expires_at > ?))`
  )
    .bind(event.id, nowIso)
    .first<{ total: number }>();

  if (Number(countRow?.total ?? 0) >= effectiveCap) {
    throw new HttpError(
      409,
      'EVENT_MEMORY_CAP_REACHED',
      `This Keepsake has reached its limit of ${effectiveCap} memories.`
    );
  }

  const memoryId = generatePublicId('mem');
  const ext = extensionForMime(parsed.data.mimeType);
  const displayKey = `events/${event.id}/${memoryId}/display.${ext}`;
  const thumbKey = `events/${event.id}/${memoryId}/thumb.${ext}`;

  const uploadGrant = generateCapabilityToken();
  const deleteToken = generateCapabilityToken();
  const [uploadGrantHash, deleteTokenHash] = await Promise.all([
    sha256Hex(uploadGrant),
    sha256Hex(deleteToken),
  ]);

  const expiresAt = new Date(
    now.getTime() + KEEPSAKE_LIMITS.UPLOAD_GRANT_TTL_MS
  ).toISOString();

  await env.DB.prepare(
    `INSERT INTO memories (
      id, event_id, display_object_key, thumb_object_key,
      contributor_alias, caption, note, width, height, mime_type, byte_size,
      status, upload_grant_hash, upload_grant_expires_at, delete_token_hash,
      display_uploaded, thumb_uploaded, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 0, 0, ?)`
  )
    .bind(
      memoryId,
      event.id,
      displayKey,
      thumbKey,
      parsed.data.contributorAlias ?? null,
      parsed.data.caption ?? null,
      parsed.data.note ?? null,
      parsed.data.width,
      parsed.data.height,
      parsed.data.mimeType,
      parsed.data.displayByteSize,
      uploadGrantHash,
      expiresAt,
      deleteTokenHash,
      nowIso
    )
    .run();

  return {
    memoryId,
    uploadGrant,
    expiresAt,
    deleteToken,
  };
}

async function requireValidPendingGrant(
  db: D1Database,
  publicId: string,
  memoryId: string,
  grantToken: string | null,
  nowIso: string
): Promise<{ event: EventRow; memory: MemoryRow }> {
  if (!grantToken) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Upload grant is required.');
  }

  const event = await db
    .prepare('SELECT * FROM events WHERE public_id = ? AND deleted_at IS NULL')
    .bind(publicId)
    .first<EventRow>();

  if (!event) {
    throw new HttpError(404, 'NOT_FOUND', 'Upload target not found.');
  }

  const memory = await db
    .prepare(
      'SELECT * FROM memories WHERE id = ? AND event_id = ? AND deleted_at IS NULL'
    )
    .bind(memoryId, event.id)
    .first<MemoryRow>();

  if (!memory || memory.status !== 'pending' || !memory.upload_grant_hash) {
    throw new HttpError(404, 'NOT_FOUND', 'Upload target not found or already finalized.');
  }

  if (!memory.upload_grant_expires_at || memory.upload_grant_expires_at < nowIso) {
    throw new HttpError(410, 'UPLOAD_GRANT_EXPIRED', 'Upload window expired. Please try again.');
  }

  const grantHash = await sha256Hex(grantToken);
  if (!timingSafeEqualHex(grantHash, memory.upload_grant_hash)) {
    throw new HttpError(403, 'FORBIDDEN', 'Invalid upload grant.');
  }

  return { event, memory };
}

export async function handleUploadDerivative(
  request: Request,
  env: Env,
  publicId: string,
  memoryId: string,
  variant: 'display' | 'thumb',
  deps: ApiDependencies
): Promise<{ uploaded: true; variant: 'display' | 'thumb'; byteSize: number }> {
  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const grant = extractUploadGrant(request);
  const { memory } = await requireValidPendingGrant(
    env.DB,
    publicId,
    memoryId,
    grant,
    nowIso
  );

  const rawContentType = (request.headers.get('Content-Type') ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();

  if (rawContentType !== memory.mime_type) {
    throw new HttpError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      `Expected Content-Type ${memory.mime_type}.`
    );
  }

  const maxBytes =
    variant === 'display'
      ? KEEPSAKE_LIMITS.MAX_DISPLAY_BYTES
      : KEEPSAKE_LIMITS.MAX_THUMB_BYTES;

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declaredLen = Number(contentLengthHeader);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      throw new HttpError(
        413,
        'PAYLOAD_TOO_LARGE',
        `${variant} image exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KB).`
      );
    }
  }

  const arrayBuffer = await request.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (bytes.byteLength < 64) {
    throw new HttpError(400, 'EMPTY_IMAGE', 'Uploaded image payload is too small.');
  }

  if (bytes.byteLength > maxBytes) {
    throw new HttpError(
      413,
      'PAYLOAD_TOO_LARGE',
      `${variant} image exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KB).`
    );
  }

  if (!validateImageMagicBytes(bytes, memory.mime_type as AllowedImageMimeType)) {
    throw new HttpError(
      415,
      'INVALID_IMAGE_SIGNATURE',
      'File bytes do not match the declared image format.'
    );
  }

  const objectKey =
    variant === 'display' ? memory.display_object_key : memory.thumb_object_key;

  await getMediaStorage(env).put(objectKey, bytes, memory.mime_type);

  if (variant === 'display') {
    await env.DB.prepare(
      'UPDATE memories SET display_uploaded = 1, byte_size = ? WHERE id = ?'
    )
      .bind(bytes.byteLength, memory.id)
      .run();
  } else {
    await env.DB.prepare('UPDATE memories SET thumb_uploaded = 1 WHERE id = ?')
      .bind(memory.id)
      .run();
  }

  return { uploaded: true, variant, byteSize: bytes.byteLength };
}

export async function handleCompleteMemory(
  request: Request,
  env: Env,
  publicId: string,
  memoryId: string,
  deps: ApiDependencies
): Promise<CompleteMemoryResponse> {
  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const grant = extractUploadGrant(request);
  const { event, memory } = await requireValidPendingGrant(
    env.DB,
    publicId,
    memoryId,
    grant,
    nowIso
  );

  const storage = getMediaStorage(env);
  const [displayHead, thumbHead] = await Promise.all([
    storage.head(memory.display_object_key),
    storage.head(memory.thumb_object_key),
  ]);

  if (!displayHead || !thumbHead) {
    throw new HttpError(
      400,
      'INCOMPLETE_UPLOAD',
      'Both display and thumbnail images must be uploaded before completing.'
    );
  }

  await env.DB.prepare(
    `UPDATE memories
     SET status = 'active',
         display_uploaded = 1,
         thumb_uploaded = 1,
         byte_size = ?,
         upload_grant_hash = NULL,
         upload_grant_expires_at = NULL
     WHERE id = ?`
  )
    .bind(displayHead.size, memory.id)
    .run();

  const updated: MemoryRow = {
    ...memory,
    status: 'active',
    byte_size: displayHead.size,
    display_uploaded: 1,
    thumb_uploaded: 1,
    upload_grant_hash: null,
    upload_grant_expires_at: null,
  };

  return { memory: formatMemoryRecord(updated, event.public_id) };
}

export async function handlePatchMemory(
  request: Request,
  env: Env,
  publicId: string,
  memoryId: string,
  deps: ApiDependencies
): Promise<{ memory: MemoryRecord }> {
  const token = extractCapabilityToken(request);
  const { event } = await requireEventAccess(env.DB, publicId, token, ['admin']);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const parsed = PatchMemoryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid memory update.'
    );
  }

  const memory = await env.DB.prepare(
    "SELECT * FROM memories WHERE id = ? AND event_id = ? AND status = 'active' AND deleted_at IS NULL"
  )
    .bind(memoryId, event.id)
    .first<MemoryRow>();

  if (!memory) {
    throw new HttpError(404, 'NOT_FOUND', 'Memory not found.');
  }

  const currentNote = memory.note ?? null;
  if (
    parsed.data.note !== undefined &&
    parsed.data.expectedNote !== undefined
  ) {
    const expectedNormalized =
      parsed.data.expectedNote === null
        ? null
        : parsed.data.expectedNote.replace(/\r\n?/g, '\n').trim() || null;
    if (expectedNormalized !== currentNote) {
      throw new HttpError(
        409,
        'NOTE_CONFLICT',
        'Someone else updated this note just now. Review the latest text before saving.',
        { currentMemory: formatMemoryRecord(memory, event.public_id) }
      );
    }
  }

  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const nextHiddenAt =
    parsed.data.hidden !== undefined
      ? parsed.data.hidden
        ? nowIso
        : null
      : memory.hidden_at;
  const nextNote =
    parsed.data.note !== undefined ? parsed.data.note : currentNote;

  await env.DB.prepare('UPDATE memories SET hidden_at = ?, note = ? WHERE id = ?')
    .bind(nextHiddenAt, nextNote, memory.id)
    .run();

  return {
    memory: formatMemoryRecord(
      { ...memory, hidden_at: nextHiddenAt, note: nextNote },
      event.public_id
    ),
  };
}

export async function handleDeleteMemory(
  request: Request,
  env: Env,
  publicId: string,
  memoryId: string,
  deps: ApiDependencies
): Promise<{ deleted: true }> {
  const event = await env.DB.prepare(
    'SELECT * FROM events WHERE public_id = ? AND deleted_at IS NULL'
  )
    .bind(publicId)
    .first<EventRow>();

  if (!event) {
    throw new HttpError(404, 'NOT_FOUND', 'Keepsake event not found or link is invalid.');
  }

  const memory = await env.DB.prepare(
    'SELECT * FROM memories WHERE id = ? AND event_id = ? AND deleted_at IS NULL'
  )
    .bind(memoryId, event.id)
    .first<MemoryRow>();

  const capabilityToken = extractCapabilityToken(request);
  const deleteToken = extractDeleteToken(request);

  if (!capabilityToken && !deleteToken) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authorization is required to delete a memory.');
  }

  let authorized = false;

  if (capabilityToken) {
    const capHash = await sha256Hex(capabilityToken);
    if (timingSafeEqualHex(capHash, event.admin_token_hash)) {
      authorized = true;
    } else if (
      memory?.delete_token_hash &&
      timingSafeEqualHex(capHash, memory.delete_token_hash)
    ) {
      authorized = true;
    }
  }

  if (!authorized && deleteToken && memory?.delete_token_hash) {
    const delHash = await sha256Hex(deleteToken);
    if (timingSafeEqualHex(delHash, memory.delete_token_hash)) {
      authorized = true;
    }
  }

  if (!authorized) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'You do not have permission to delete this memory.'
    );
  }

  if (!memory) {
    throw new HttpError(404, 'NOT_FOUND', 'Memory not found.');
  }

  await getMediaStorage(env).delete([
    memory.display_object_key,
    memory.thumb_object_key,
  ]);

  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  await env.DB.prepare(
    'UPDATE memories SET deleted_at = ?, upload_grant_hash = NULL, delete_token_hash = NULL WHERE id = ?'
  )
    .bind(nowIso, memory.id)
    .run();

  return { deleted: true };
}
