import {
  DEFAULT_THEME_ID,
  KEEPSAKE_LIMITS,
  PortableKeepsakePackageSchema,
  type AllowedImageMimeType,
  type ArchiveResponse,
  type CapabilityRole,
  type CreateEventRequest,
  type CreateEventResponse,
  type EventRecord,
  type MemoryRecord,
  type PatchEventRequest,
  type PatchMemoryRequest,
  type PortableKeepsakePackage,
  type RuntimeMode,
  type ThemeId,
} from '@keepsake/shared';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  ApiClientError,
  MediaBlobCache,
  type KeepsakeDataClient,
  type UploadMemoryPayload,
  type UploadedMemoryResult,
} from '../backend/client';

interface LocalFamilyRow {
  publicId: string;
  displayName: string | null;
  archiveToken: string;
  adminToken: string;
  createdAt: string;
}

interface LocalEventRow {
  publicId: string;
  familyPublicId: string;
  year: number;
  title: string;
  themeId: ThemeId;
  giftRecipient?: string | null;
  giftMessage?: string | null;
  giftSignature?: string | null;
  viewToken: string;
  contributeToken: string;
  adminToken: string;
  uploadsOpen: boolean;
  memoryCap: number;
  createdAt: string;
  closedAt: string | null;
  deletedAt: string | null;
}

interface LocalMemoryRow {
  id: string;
  eventPublicId: string;
  contributorAlias: string | null;
  caption: string | null;
  note?: string | null;
  width: number;
  height: number;
  mimeType: AllowedImageMimeType;
  byteSize: number;
  createdAt: string;
  hidden: boolean;
  deletedAt: string | null;
  deleteToken: string;
  displayBlob: Blob;
  thumbBlob: Blob;
}

interface KeepsakeLocalDbSchema extends DBSchema {
  families: {
    key: string;
    value: LocalFamilyRow;
  };
  events: {
    key: string;
    value: LocalEventRow;
    indexes: { 'by-family': string };
  };
  memories: {
    key: string;
    value: LocalMemoryRow;
    indexes: { 'by-event': string };
  };
  meta: {
    key: string;
    value: { key: string; value: string };
  };
}

function randomBase64Url(bytes = 18): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  let bin = '';
  for (let i = 0; i < arr.length; i += 1) {
    bin += String.fromCharCode(arr[i]!);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function makeId(prefix: 'fam' | 'evt' | 'mem'): string {
  return `${prefix}_${randomBase64Url(10)}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode local image.'));
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export class DemoIndexedDbClient implements KeepsakeDataClient {
  readonly mode: RuntimeMode = 'demo';
  private dbPromise: Promise<IDBPDatabase<KeepsakeLocalDbSchema>> | null = null;
  private readonly mediaCache = new MediaBlobCache(96);

  private getDb(): Promise<IDBPDatabase<KeepsakeLocalDbSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<KeepsakeLocalDbSchema>('keepsake-demo-v1', 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('families')) {
            db.createObjectStore('families', { keyPath: 'publicId' });
          }
          if (!db.objectStoreNames.contains('events')) {
            const eventStore = db.createObjectStore('events', {
              keyPath: 'publicId',
            });
            eventStore.createIndex('by-family', 'familyPublicId');
          }
          if (!db.objectStoreNames.contains('memories')) {
            const memStore = db.createObjectStore('memories', {
              keyPath: 'id',
            });
            memStore.createIndex('by-event', 'eventPublicId');
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' });
          }
        },
      });
    }
    return this.dbPromise;
  }

  private resolveRole(
    event: LocalEventRow,
    family: LocalFamilyRow | undefined,
    token: string
  ): CapabilityRole | null {
    if (token === event.adminToken) return 'admin';
    if (token === event.contributeToken) return 'contribute';
    if (token === event.viewToken) return 'view';
    if (family && (token === family.archiveToken || token === family.adminToken)) {
      return 'archive';
    }
    return null;
  }

  private async toEventRecord(
    db: IDBPDatabase<KeepsakeLocalDbSchema>,
    event: LocalEventRow,
    family: LocalFamilyRow | undefined,
    role: CapabilityRole
  ): Promise<EventRecord> {
    const allMems = await db.getAllFromIndex('memories', 'by-event', event.publicId);
    const activeCount = allMems.filter(
      (m) => !m.deletedAt && (role === 'admin' || !m.hidden)
    ).length;

    return {
      publicId: event.publicId,
      familyPublicId: event.familyPublicId,
      familyDisplayName: family?.displayName ?? null,
      year: event.year,
      title: event.title,
      themeId: event.themeId,
      giftRecipient: event.giftRecipient ?? null,
      giftMessage: event.giftMessage ?? null,
      giftSignature: event.giftSignature ?? null,
      uploadsOpen: event.uploadsOpen,
      memoryCount: activeCount,
      memoryCap: event.memoryCap,
      createdAt: event.createdAt,
      closedAt: event.closedAt,
      role,
    };
  }

  private toMemoryRecord(row: LocalMemoryRow): MemoryRecord {
    return {
      id: row.id,
      eventPublicId: row.eventPublicId,
      contributorAlias: row.contributorAlias,
      caption: row.caption,
      note: row.note ?? null,
      width: row.width,
      height: row.height,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      createdAt: row.createdAt,
      hidden: row.hidden,
      displayPath: `local://${row.id}/display`,
      thumbPath: `local://${row.id}/thumb`,
    };
  }

  async ensureDefaultLocalEvent(): Promise<{
    eventPublicId: string;
    token: string;
    tokens: CreateEventResponse['tokens'];
    familyPublicId: string;
  }> {
    const db = await this.getDb();
    const defaultMeta = await db.get('meta', 'defaultEventPublicId');
    if (defaultMeta) {
      const existing = await db.get('events', defaultMeta.value);
      if (existing && !existing.deletedAt) {
        const family = await db.get('families', existing.familyPublicId);
        return {
          eventPublicId: existing.publicId,
          token: existing.adminToken,
          familyPublicId: existing.familyPublicId,
          tokens: {
            viewToken: existing.viewToken,
            contributeToken: existing.contributeToken,
            adminToken: existing.adminToken,
            archiveToken: family?.archiveToken,
            familyAdminToken: family?.adminToken,
          },
        };
      }
    }

    const created = await this.createEvent({
      title: 'Winter Hearth 2026',
      year: 2026,
      themeId: DEFAULT_THEME_ID,
      familyDisplayName: 'Keepsake Local Studio',
    });

    await db.put('meta', {
      key: 'defaultEventPublicId',
      value: created.event.publicId,
    });

    return {
      eventPublicId: created.event.publicId,
      token: created.tokens.adminToken,
      tokens: created.tokens,
      familyPublicId: created.familyPublicId,
    };
  }

  async createEvent(req: CreateEventRequest): Promise<CreateEventResponse> {
    const db = await this.getDb();
    const nowIso = new Date().toISOString();

    let family: LocalFamilyRow;
    let newArchiveToken: string | undefined;
    let newFamilyAdminToken: string | undefined;

    if (req.existingFamilyPublicId) {
      const existing = await db.get('families', req.existingFamilyPublicId);
      if (
        !existing ||
        !req.existingFamilyAdminToken ||
        existing.adminToken !== req.existingFamilyAdminToken
      ) {
        throw new ApiClientError(404, 'NOT_FOUND', 'Family archive not found.');
      }
      family = existing;
    } else {
      family = {
        publicId: makeId('fam'),
        displayName: req.familyDisplayName?.trim() || null,
        archiveToken: randomBase64Url(24),
        adminToken: randomBase64Url(24),
        createdAt: nowIso,
      };
      await db.put('families', family);
      newArchiveToken = family.archiveToken;
      newFamilyAdminToken = family.adminToken;
    }

    const eventRow: LocalEventRow = {
      publicId: makeId('evt'),
      familyPublicId: family.publicId,
      year: req.year,
      title: req.title.trim(),
      themeId: req.themeId ?? DEFAULT_THEME_ID,
      giftRecipient: req.giftRecipient?.trim() || null,
      giftMessage: req.giftMessage?.replace(/\r\n?/g, '\n').trim() || null,
      giftSignature: req.giftSignature?.trim() || null,
      viewToken: randomBase64Url(24),
      contributeToken: randomBase64Url(24),
      adminToken: randomBase64Url(24),
      uploadsOpen: true,
      memoryCap: KEEPSAKE_LIMITS.DEFAULT_EVENT_MEMORY_CAP,
      createdAt: nowIso,
      closedAt: null,
      deletedAt: null,
    };

    await db.put('events', eventRow);

    return {
      event: await this.toEventRecord(db, eventRow, family, 'admin'),
      familyPublicId: family.publicId,
      tokens: {
        viewToken: eventRow.viewToken,
        contributeToken: eventRow.contributeToken,
        adminToken: eventRow.adminToken,
        ...(newArchiveToken ? { archiveToken: newArchiveToken } : {}),
        ...(newFamilyAdminToken ? { familyAdminToken: newFamilyAdminToken } : {}),
      },
    };
  }

  async getEvent(publicId: string, token: string): Promise<EventRecord> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Keepsake event not found or link is invalid.'
      );
    }

    const family = await db.get('families', event.familyPublicId);
    const role = this.resolveRole(event, family, token);
    if (!role) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Keepsake event not found or link is invalid.'
      );
    }

    return this.toEventRecord(db, event, family, role);
  }

  async listMemories(publicId: string, token: string): Promise<MemoryRecord[]> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Keepsake event not found.');
    }
    const family = await db.get('families', event.familyPublicId);
    const role = this.resolveRole(event, family, token);
    if (!role) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Keepsake event not found.');
    }

    const rows = await db.getAllFromIndex('memories', 'by-event', publicId);
    return rows
      .filter((r) => !r.deletedAt && (role === 'admin' || !r.hidden))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.toMemoryRecord(r));
  }

  async uploadMemory(
    publicId: string,
    token: string,
    payload: UploadMemoryPayload
  ): Promise<UploadedMemoryResult> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Keepsake event not found.');
    }
    const family = await db.get('families', event.familyPublicId);
    const role = this.resolveRole(event, family, token);
    if (role !== 'contribute' && role !== 'admin') {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'This link can view memories but cannot add new ones.'
      );
    }
    if (role === 'contribute' && !event.uploadsOpen) {
      throw new ApiClientError(
        403,
        'UPLOADS_CLOSED',
        'Uploads for this Keepsake are currently closed.'
      );
    }

    const existingMems = await db.getAllFromIndex('memories', 'by-event', publicId);
    const activeCount = existingMems.filter((m) => !m.deletedAt).length;
    if (activeCount >= event.memoryCap) {
      throw new ApiClientError(
        409,
        'EVENT_MEMORY_CAP_REACHED',
        `This Keepsake has reached its limit of ${event.memoryCap} memories.`
      );
    }

    const row: LocalMemoryRow = {
      id: makeId('mem'),
      eventPublicId: publicId,
      contributorAlias: payload.contributorAlias?.trim() || null,
      caption: payload.caption?.trim() || null,
      note: payload.note?.replace(/\r\n?/g, '\n').trim() || null,
      width: payload.derivatives.displayWidth,
      height: payload.derivatives.displayHeight,
      mimeType: payload.derivatives.mimeType,
      byteSize: payload.derivatives.displayBlob.size,
      createdAt: new Date().toISOString(),
      hidden: false,
      deletedAt: null,
      deleteToken: randomBase64Url(24),
      displayBlob: payload.derivatives.displayBlob,
      thumbBlob: payload.derivatives.thumbBlob,
    };

    await db.put('memories', row);

    return {
      memory: this.toMemoryRecord(row),
      deleteToken: row.deleteToken,
    };
  }

  async patchEvent(
    publicId: string,
    adminToken: string,
    patch: PatchEventRequest
  ): Promise<EventRecord> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt || event.adminToken !== adminToken) {
      throw new ApiClientError(403, 'FORBIDDEN', 'Host permission required.');
    }

    const updated: LocalEventRow = {
      ...event,
      title: patch.title !== undefined ? patch.title.trim() : event.title,
      giftRecipient:
        patch.giftRecipient !== undefined
          ? patch.giftRecipient?.trim() || null
          : (event.giftRecipient ?? null),
      giftMessage:
        patch.giftMessage !== undefined
          ? patch.giftMessage?.replace(/\r\n?/g, '\n').trim() || null
          : (event.giftMessage ?? null),
      giftSignature:
        patch.giftSignature !== undefined
          ? patch.giftSignature?.trim() || null
          : (event.giftSignature ?? null),
      uploadsOpen:
        patch.uploadsOpen !== undefined ? patch.uploadsOpen : event.uploadsOpen,
      closedAt:
        patch.uploadsOpen === false
          ? new Date().toISOString()
          : patch.uploadsOpen === true
            ? null
            : event.closedAt,
    };

    await db.put('events', updated);
    const family = await db.get('families', updated.familyPublicId);
    return this.toEventRecord(db, updated, family, 'admin');
  }

  async deleteEvent(publicId: string, adminToken: string): Promise<void> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt || event.adminToken !== adminToken) {
      throw new ApiClientError(403, 'FORBIDDEN', 'Host permission required.');
    }
    const nowIso = new Date().toISOString();
    const mems = await db.getAllFromIndex('memories', 'by-event', publicId);
    for (const m of mems) {
      await db.delete('memories', m.id);
      this.revokeMediaUrl(m.id);
    }
    await db.put('events', { ...event, deletedAt: nowIso, uploadsOpen: false });
  }

  async patchMemory(
    publicId: string,
    memoryId: string,
    adminToken: string,
    patch: PatchMemoryRequest
  ): Promise<MemoryRecord> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt || event.adminToken !== adminToken) {
      throw new ApiClientError(403, 'FORBIDDEN', 'Host permission required.');
    }
    const mem = await db.get('memories', memoryId);
    if (!mem || mem.eventPublicId !== publicId || mem.deletedAt) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Memory not found.');
    }
    const currentNote = mem.note ?? null;
    if (patch.note !== undefined && patch.expectedNote !== undefined) {
      const expectedNormalized =
        patch.expectedNote === null
          ? null
          : patch.expectedNote.replace(/\r\n?/g, '\n').trim() || null;
      if (expectedNormalized !== currentNote) {
        throw new ApiClientError(
          409,
          'NOTE_CONFLICT',
          'Someone else updated this note just now. Review the latest text before saving.',
          { currentMemory: this.toMemoryRecord(mem) }
        );
      }
    }
    const updated: LocalMemoryRow = {
      ...mem,
      hidden: patch.hidden !== undefined ? patch.hidden : mem.hidden,
      note:
        patch.note !== undefined
          ? patch.note?.replace(/\r\n?/g, '\n').trim() || null
          : currentNote,
    };
    await db.put('memories', updated);
    return this.toMemoryRecord(updated);
  }

  async deleteMemory(
    publicId: string,
    memoryId: string,
    token: string,
    options?: { isPerMemoryDeleteToken?: boolean }
  ): Promise<void> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    const mem = await db.get('memories', memoryId);
    if (!event || !mem || mem.eventPublicId !== publicId || mem.deletedAt) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Memory not found.');
    }

    const allowed = options?.isPerMemoryDeleteToken
      ? token === mem.deleteToken
      : token === event.adminToken || token === mem.deleteToken;

    if (!allowed) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'You do not have permission to delete this memory.'
      );
    }

    await db.delete('memories', memoryId);
    this.revokeMediaUrl(memoryId);
  }

  async getArchive(
    familyPublicId: string,
    token: string
  ): Promise<ArchiveResponse> {
    const db = await this.getDb();
    const family = await db.get('families', familyPublicId);
    if (!family || (token !== family.archiveToken && token !== family.adminToken)) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Archive not found or link is invalid.');
    }

    const events = (
      await db.getAllFromIndex('events', 'by-family', familyPublicId)
    )
      .filter((e) => !e.deletedAt)
      .sort((a, b) => b.year - a.year || b.createdAt.localeCompare(a.createdAt));

    const entries = await Promise.all(
      events.map(async (evt) => {
        const mems = (
          await db.getAllFromIndex('memories', 'by-event', evt.publicId)
        )
          .filter((m) => !m.deletedAt && !m.hidden)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        return {
          publicId: evt.publicId,
          year: evt.year,
          title: evt.title,
          themeId: evt.themeId,
          memoryCount: mems.length,
          uploadsOpen: evt.uploadsOpen,
          createdAt: evt.createdAt,
          previewMemoryId: mems[0]?.id ?? null,
        };
      })
    );

    return {
      familyPublicId: family.publicId,
      displayName: family.displayName,
      createdAt: family.createdAt,
      events: entries,
    };
  }

  async resolveMediaUrl(
    memory: MemoryRecord,
    variant: 'display' | 'thumb',
    token: string
  ): Promise<string> {
    const cacheKey = `${memory.id}:${variant}`;
    return this.mediaCache.getOrLoad(cacheKey, async () => {
      const db = await this.getDb();
      const row = await db.get('memories', memory.id);
      if (!row || row.deletedAt) {
        throw new ApiClientError(404, 'NOT_FOUND', 'Local photo not found.');
      }
      const event = await db.get('events', row.eventPublicId);
      if (!event || event.deletedAt) {
        throw new ApiClientError(404, 'NOT_FOUND', 'Event not found.');
      }
      const family = await db.get('families', event.familyPublicId);
      const role = this.resolveRole(event, family, token);
      if (!role || (row.hidden && role !== 'admin')) {
        throw new ApiClientError(404, 'NOT_FOUND', 'Photo unavailable.');
      }
      return variant === 'display' ? row.displayBlob : row.thumbBlob;
    });
  }

  revokeMediaUrl(memoryId: string): void {
    this.mediaCache.revokeByPrefix(`${memoryId}:`);
  }

  async exportLocalPackage(publicId: string): Promise<PortableKeepsakePackage> {
    const db = await this.getDb();
    const event = await db.get('events', publicId);
    if (!event || event.deletedAt) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Local keepsake not found.');
    }
    const family = await db.get('families', event.familyPublicId);
    const mems = (await db.getAllFromIndex('memories', 'by-event', publicId))
      .filter((m) => !m.deletedAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const encodedMems = await Promise.all(
      mems.map(async (m) => ({
        id: m.id,
        contributorAlias: m.contributorAlias,
        caption: m.caption,
        note: m.note ?? null,
        width: m.width,
        height: m.height,
        mimeType: m.mimeType,
        createdAt: m.createdAt,
        hidden: m.hidden,
        displayDataUrl: await blobToDataUrl(m.displayBlob),
        thumbDataUrl: await blobToDataUrl(m.thumbBlob),
      }))
    );

    return {
      format: 'keepsake-local-v1',
      exportedAt: new Date().toISOString(),
      family: {
        publicId: family?.publicId ?? event.familyPublicId,
        displayName: family?.displayName ?? null,
      },
      event: {
        publicId: event.publicId,
        year: event.year,
        title: event.title,
        themeId: event.themeId,
        giftRecipient: event.giftRecipient ?? null,
        giftMessage: event.giftMessage ?? null,
        giftSignature: event.giftSignature ?? null,
        uploadsOpen: event.uploadsOpen,
        createdAt: event.createdAt,
      },
      memories: encodedMems,
    };
  }

  async importLocalPackage(
    rawPkg: PortableKeepsakePackage
  ): Promise<{ eventPublicId: string; token: string; familyPublicId: string }> {
    const parsed = PortableKeepsakePackageSchema.parse(rawPkg);
    const db = await this.getDb();

    const created = await this.createEvent({
      title: parsed.event.title,
      year: parsed.event.year,
      themeId: parsed.event.themeId,
      familyDisplayName: parsed.family.displayName ?? undefined,
      giftRecipient: parsed.event.giftRecipient ?? null,
      giftMessage: parsed.event.giftMessage ?? null,
      giftSignature: parsed.event.giftSignature ?? null,
    });

    for (const item of parsed.memories) {
      const [displayBlob, thumbBlob] = await Promise.all([
        dataUrlToBlob(item.displayDataUrl),
        dataUrlToBlob(item.thumbDataUrl),
      ]);
      const row: LocalMemoryRow = {
        id: makeId('mem'),
        eventPublicId: created.event.publicId,
        contributorAlias: item.contributorAlias,
        caption: item.caption,
        note: item.note ?? null,
        width: item.width,
        height: item.height,
        mimeType: item.mimeType,
        byteSize: displayBlob.size,
        createdAt: item.createdAt,
        hidden: item.hidden,
        deletedAt: null,
        deleteToken: randomBase64Url(24),
        displayBlob,
        thumbBlob,
      };
      await db.put('memories', row);
    }

    return {
      eventPublicId: created.event.publicId,
      token: created.tokens.adminToken,
      familyPublicId: created.familyPublicId,
    };
  }
}
