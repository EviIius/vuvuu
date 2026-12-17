import {
  CreateEventRequestSchema,
  KEEPSAKE_LIMITS,
  PatchEventRequestSchema,
  type ArchiveEventEntry,
  type ArchiveResponse,
  type CapabilityRole,
  type CreateEventResponse,
  type EventRecord,
} from '@keepsake/shared';
import {
  extractCapabilityToken,
  requireArchiveAccess,
  requireEventAccess,
} from './auth.js';
import {
  checkRateLimit,
  generateCapabilityToken,
  generateInternalId,
  generatePublicId,
  getClientRateLimitIdentity,
  sha256Hex,
  timingSafeEqualHex,
} from './security.js';
import { defaultVerifyTurnstile } from './turnstile.js';
import { getMediaStorage } from './storage.js';
import {
  HttpError,
  type ApiDependencies,
  type Env,
  type EventRow,
  type FamilyRow,
} from './types.js';

export function formatEventRecord(
  event: EventRow,
  family: FamilyRow | null,
  role: CapabilityRole,
  memoryCount: number
): EventRecord {
  return {
    publicId: event.public_id,
    familyPublicId: family?.public_id ?? null,
    familyDisplayName: family?.display_name ?? null,
    year: event.year,
    title: event.title,
    themeId: event.theme_id,
    giftRecipient: event.gift_recipient ?? null,
    giftMessage: event.gift_message ?? null,
    giftSignature: event.gift_signature ?? null,
    uploadsOpen: event.uploads_open === 1,
    memoryCount,
    memoryCap: event.memory_cap,
    createdAt: event.created_at,
    closedAt: event.closed_at,
    role,
  };
}

export async function countActiveMemories(
  db: D1Database,
  eventId: string,
  includeHidden: boolean
): Promise<number> {
  const sql = includeHidden
    ? "SELECT COUNT(*) as total FROM memories WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL"
    : "SELECT COUNT(*) as total FROM memories WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL AND hidden_at IS NULL";
  const row = await db.prepare(sql).bind(eventId).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function handleCreateEvent(
  request: Request,
  env: Env,
  deps: ApiDependencies
): Promise<CreateEventResponse> {
  const now = (deps.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const clientHash = await getClientRateLimitIdentity(request);

  const rl = await checkRateLimit(
    env.DB,
    `create_event:${clientHash}`,
    KEEPSAKE_LIMITS.EVENT_CREATE_RATE_LIMIT_PER_HOUR,
    3600,
    now.getTime()
  );
  if (!rl.allowed) {
    throw new HttpError(
      429,
      'RATE_LIMITED',
      `Too many Keepsakes created recently. Please try again in ${rl.retryAfterSeconds} seconds.`
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const parsed = CreateEventRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid event parameters.'
    );
  }

  const data = parsed.data;
  const verifyTurnstile = deps.verifyTurnstile ?? defaultVerifyTurnstile;
  const remoteIp = request.headers.get('CF-Connecting-IP');
  const turnstileOk = await verifyTurnstile(data.turnstileToken, remoteIp, env);
  if (!turnstileOk) {
    throw new HttpError(
      403,
      'TURNSTILE_FAILED',
      'Human verification failed. Please complete the check and try again.'
    );
  }

  let familyRow: FamilyRow;
  let newArchiveToken: string | undefined;
  let newFamilyAdminToken: string | undefined;

  if (data.existingFamilyPublicId) {
    if (!data.existingFamilyAdminToken) {
      throw new HttpError(
        401,
        'FAMILY_ADMIN_REQUIRED',
        'A family host key is required to add a new year to an existing archive.'
      );
    }

    const existing = await env.DB.prepare(
      'SELECT * FROM families WHERE public_id = ? AND deleted_at IS NULL'
    )
      .bind(data.existingFamilyPublicId)
      .first<FamilyRow>();

    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'Family archive not found or token invalid.');
    }

    const suppliedHash = await sha256Hex(data.existingFamilyAdminToken);
    if (!timingSafeEqualHex(suppliedHash, existing.admin_token_hash)) {
      throw new HttpError(404, 'NOT_FOUND', 'Family archive not found or token invalid.');
    }

    familyRow = existing;
  } else {
    const familyId = generateInternalId();
    const familyPublicId = generatePublicId('fam');
    newArchiveToken = generateCapabilityToken();
    newFamilyAdminToken = generateCapabilityToken();

    const archiveTokenHash = await sha256Hex(newArchiveToken);
    const familyAdminTokenHash = await sha256Hex(newFamilyAdminToken);

    await env.DB.prepare(
      `INSERT INTO families (id, public_id, archive_token_hash, admin_token_hash, display_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(
        familyId,
        familyPublicId,
        archiveTokenHash,
        familyAdminTokenHash,
        data.familyDisplayName ?? null,
        nowIso
      )
      .run();

    familyRow = {
      id: familyId,
      public_id: familyPublicId,
      archive_token_hash: archiveTokenHash,
      admin_token_hash: familyAdminTokenHash,
      display_name: data.familyDisplayName ?? null,
      created_at: nowIso,
      deleted_at: null,
    };
  }

  const eventId = generateInternalId();
  const eventPublicId = generatePublicId('evt');
  const viewToken = generateCapabilityToken();
  const contributeToken = generateCapabilityToken();
  const adminToken = generateCapabilityToken();

  const [viewTokenHash, contributeTokenHash, adminTokenHash] = await Promise.all([
    sha256Hex(viewToken),
    sha256Hex(contributeToken),
    sha256Hex(adminToken),
  ]);

  const giftRecipient = data.giftRecipient ?? null;
  const giftMessage = data.giftMessage ?? null;
  const giftSignature = data.giftSignature ?? null;

  await env.DB.prepare(
    `INSERT INTO events (
      id, family_id, public_id, year, title, theme_id,
      gift_recipient, gift_message, gift_signature,
      view_token_hash, contribute_token_hash, admin_token_hash,
      uploads_open, memory_cap, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  )
    .bind(
      eventId,
      familyRow.id,
      eventPublicId,
      data.year,
      data.title,
      data.themeId,
      giftRecipient,
      giftMessage,
      giftSignature,
      viewTokenHash,
      contributeTokenHash,
      adminTokenHash,
      KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP,
      nowIso
    )
    .run();

  const eventRow: EventRow = {
    id: eventId,
    family_id: familyRow.id,
    public_id: eventPublicId,
    year: data.year,
    title: data.title,
    theme_id: data.themeId,
    gift_recipient: giftRecipient,
    gift_message: giftMessage,
    gift_signature: giftSignature,
    view_token_hash: viewTokenHash,
    contribute_token_hash: contributeTokenHash,
    admin_token_hash: adminTokenHash,
    uploads_open: 1,
    memory_cap: KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP,
    created_at: nowIso,
    closed_at: null,
    deleted_at: null,
  };

  return {
    event: formatEventRecord(eventRow, familyRow, 'admin', 0),
    familyPublicId: familyRow.public_id,
    tokens: {
      viewToken,
      contributeToken,
      adminToken,
      ...(newArchiveToken ? { archiveToken: newArchiveToken } : {}),
      ...(newFamilyAdminToken ? { familyAdminToken: newFamilyAdminToken } : {}),
    },
  };
}

export async function handleGetEvent(
  request: Request,
  env: Env,
  publicId: string
): Promise<{ event: EventRecord }> {
  const token = extractCapabilityToken(request);
  const { event, family, role } = await requireEventAccess(env.DB, publicId, token, [
    'view',
    'contribute',
    'admin',
    'archive',
  ]);

  const memoryCount = await countActiveMemories(
    env.DB,
    event.id,
    role === 'admin'
  );

  return {
    event: formatEventRecord(event, family, role, memoryCount),
  };
}

export async function handlePatchEvent(
  request: Request,
  env: Env,
  publicId: string,
  deps: ApiDependencies
): Promise<{ event: EventRecord }> {
  const token = extractCapabilityToken(request);
  const { event, family } = await requireEventAccess(env.DB, publicId, token, ['admin']);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const parsed = PatchEventRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid update payload.'
    );
  }

  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const nextTitle = parsed.data.title ?? event.title;
  const nextUploadsOpen =
    parsed.data.uploadsOpen !== undefined
      ? parsed.data.uploadsOpen
        ? 1
        : 0
      : event.uploads_open;
  const nextClosedAt =
    parsed.data.uploadsOpen === false
      ? nowIso
      : parsed.data.uploadsOpen === true
        ? null
        : event.closed_at;
  const nextGiftRecipient =
    parsed.data.giftRecipient !== undefined
      ? parsed.data.giftRecipient
      : (event.gift_recipient ?? null);
  const nextGiftMessage =
    parsed.data.giftMessage !== undefined
      ? parsed.data.giftMessage
      : (event.gift_message ?? null);
  const nextGiftSignature =
    parsed.data.giftSignature !== undefined
      ? parsed.data.giftSignature
      : (event.gift_signature ?? null);

  await env.DB.prepare(
    `UPDATE events
     SET title = ?, uploads_open = ?, closed_at = ?,
         gift_recipient = ?, gift_message = ?, gift_signature = ?
     WHERE id = ?`
  )
    .bind(
      nextTitle,
      nextUploadsOpen,
      nextClosedAt,
      nextGiftRecipient,
      nextGiftMessage,
      nextGiftSignature,
      event.id
    )
    .run();

  const updated: EventRow = {
    ...event,
    title: nextTitle,
    uploads_open: nextUploadsOpen,
    closed_at: nextClosedAt,
    gift_recipient: nextGiftRecipient,
    gift_message: nextGiftMessage,
    gift_signature: nextGiftSignature,
  };

  const memoryCount = await countActiveMemories(env.DB, event.id, true);
  return {
    event: formatEventRecord(updated, family, 'admin', memoryCount),
  };
}

export async function handleDeleteEvent(
  request: Request,
  env: Env,
  publicId: string,
  deps: ApiDependencies
): Promise<{ deleted: true }> {
  const token = extractCapabilityToken(request);
  const { event } = await requireEventAccess(env.DB, publicId, token, ['admin']);

  const nowIso = (deps.now ?? (() => new Date()))().toISOString();

  const memories = await env.DB.prepare(
    'SELECT id, display_object_key, thumb_object_key FROM memories WHERE event_id = ? AND deleted_at IS NULL'
  )
    .bind(event.id)
    .all<{ id: string; display_object_key: string; thumb_object_key: string }>();

  const keysToDelete: string[] = [];
  for (const mem of memories.results) {
    keysToDelete.push(mem.display_object_key, mem.thumb_object_key);
  }

  if (keysToDelete.length > 0) {
    await getMediaStorage(env).delete(keysToDelete);
  }

  await env.DB.prepare(
    'UPDATE memories SET deleted_at = ?, upload_grant_hash = NULL, delete_token_hash = NULL WHERE event_id = ? AND deleted_at IS NULL'
  )
    .bind(nowIso, event.id)
    .run();

  await env.DB.prepare('UPDATE events SET deleted_at = ?, uploads_open = 0 WHERE id = ?')
    .bind(nowIso, event.id)
    .run();

  return { deleted: true };
}

export async function handleGetArchive(
  request: Request,
  env: Env,
  familyPublicId: string
): Promise<ArchiveResponse> {
  const token = extractCapabilityToken(request);
  const { family } = await requireArchiveAccess(env.DB, familyPublicId, token);

  const eventsRes = await env.DB.prepare(
    `SELECT e.id, e.public_id, e.year, e.title, e.theme_id, e.uploads_open, e.created_at
     FROM events e
     WHERE e.family_id = ? AND e.deleted_at IS NULL
     ORDER BY e.year DESC, e.created_at DESC`
  )
    .bind(family.id)
    .all<{
      id: string;
      public_id: string;
      year: number;
      title: string;
      theme_id: EventRow['theme_id'];
      uploads_open: number;
      created_at: string;
    }>();

  const entries: ArchiveEventEntry[] = [];
  for (const row of eventsRes.results) {
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) as total FROM memories WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL AND hidden_at IS NULL"
    )
      .bind(row.id)
      .first<{ total: number }>();

    const previewRow = await env.DB.prepare(
      "SELECT id FROM memories WHERE event_id = ? AND status = 'active' AND deleted_at IS NULL AND hidden_at IS NULL ORDER BY created_at DESC LIMIT 1"
    )
      .bind(row.id)
      .first<{ id: string }>();

    entries.push({
      publicId: row.public_id,
      year: row.year,
      title: row.title,
      themeId: row.theme_id,
      memoryCount: Number(countRow?.total ?? 0),
      uploadsOpen: row.uploads_open === 1,
      createdAt: row.created_at,
      previewMemoryId: previewRow?.id ?? null,
    });
  }

  return {
    familyPublicId: family.public_id,
    displayName: family.display_name,
    createdAt: family.created_at,
    events: entries,
  };
}
