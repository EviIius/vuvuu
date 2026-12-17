import type {
  ArchiveResponse,
  CreateEventRequest,
  CreateEventResponse,
  EventRecord,
  MemoryRecord,
  PatchEventRequest,
  PatchMemoryRequest,
  PortableKeepsakePackage,
  RuntimeMode,
} from '@keepsake/shared';
import type { ProcessedImageDerivatives } from '../upload/imageProcessor';

export interface UploadMemoryPayload {
  derivatives: ProcessedImageDerivatives;
  contributorAlias?: string | null;
  caption?: string | null;
  note?: string | null;
}

export interface UploadedMemoryResult {
  memory: MemoryRecord;
  deleteToken?: string;
}

/**
 * Unified data adapter implemented by both:
 * 1. DemoIndexedDbClient (local/offline IndexedDB mode when VITE_API_BASE_URL is unset)
 * 2. CloudflareApiClient (production shared Cloudflare Worker + D1 + private R2 mode)
 */
export interface KeepsakeDataClient {
  readonly mode: RuntimeMode;

  /** Demo mode helper: ensures a default local event exists for the landing screen. */
  ensureDefaultLocalEvent?(): Promise<{
    eventPublicId: string;
    token: string;
    tokens: CreateEventResponse['tokens'];
    familyPublicId: string;
  }>;

  createEvent(req: CreateEventRequest): Promise<CreateEventResponse>;

  getEvent(publicId: string, token: string): Promise<EventRecord>;

  listMemories(publicId: string, token: string): Promise<MemoryRecord[]>;

  uploadMemory(
    publicId: string,
    token: string,
    payload: UploadMemoryPayload
  ): Promise<UploadedMemoryResult>;

  patchEvent(
    publicId: string,
    adminToken: string,
    patch: PatchEventRequest
  ): Promise<EventRecord>;

  deleteEvent(publicId: string, adminToken: string): Promise<void>;

  patchMemory(
    publicId: string,
    memoryId: string,
    adminToken: string,
    patch: PatchMemoryRequest
  ): Promise<MemoryRecord>;

  deleteMemory(
    publicId: string,
    memoryId: string,
    token: string,
    options?: { isPerMemoryDeleteToken?: boolean }
  ): Promise<void>;

  getArchive(familyPublicId: string, token: string): Promise<ArchiveResponse>;

  /** Resolves an authenticated blob object URL for a memory derivative (`thumb` or `display`). */
  resolveMediaUrl(
    memory: MemoryRecord,
    variant: 'display' | 'thumb',
    token: string
  ): Promise<string>;

  /** Releases cached blob URLs when navigating away or deleting memories. */
  revokeMediaUrl(memoryId: string): void;

  /** Demo-mode portable backup export/import. */
  exportLocalPackage?(publicId: string): Promise<PortableKeepsakePackage>;
  importLocalPackage?(
    pkg: PortableKeepsakePackage
  ): Promise<{ eventPublicId: string; token: string; familyPublicId: string }>;
}

/**
 * Reference-managed LRU object-URL cache for authenticated media blobs.
 * Prevents capability tokens from ever appearing in <img> src query strings or URL logs.
 */
export class MediaBlobCache {
  private readonly maxEntries: number;
  private readonly map = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(maxEntries = 64) {
    this.maxEntries = maxEntries;
  }

  async getOrLoad(key: string, loader: () => Promise<Blob>): Promise<string> {
    const existing = this.map.get(key);
    if (existing) {
      // Refresh LRU position
      this.map.delete(key);
      this.map.set(key, existing);
      return existing;
    }

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const promise = loader()
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        this.map.set(key, url);
        this.evictIfNeeded();
        return url;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  revokeByPrefix(prefix: string): void {
    for (const [k, url] of Array.from(this.map.entries())) {
      if (k.startsWith(prefix)) {
        URL.revokeObjectURL(url);
        this.map.delete(k);
      }
    }
  }

  clear(): void {
    for (const url of this.map.values()) {
      URL.revokeObjectURL(url);
    }
    this.map.clear();
  }

  private evictIfNeeded(): void {
    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = this.map.get(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
      this.map.delete(oldestKey);
    }
  }
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function fetchWithRetry(
  input: string,
  init: RequestInit = {},
  maxAttempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(input, init);
      const isTransient =
        res.status === 408 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504;
      if (!isTransient || attempt === maxAttempts) {
        return res;
      }
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts) {
        throw new ApiClientError(
          0,
          'NETWORK_ERROR',
          'Connection interrupted. Please check your signal and try again.'
        );
      }
    }
    await new Promise((r) => setTimeout(r, 350 * 2 ** (attempt - 1)));
  }
  throw lastError;
}

export class CloudflareApiClient implements KeepsakeDataClient {
  readonly mode: RuntimeMode = 'shared';
  private readonly baseUrl: string;
  private readonly mediaCache = new MediaBlobCache(96);

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {}
  ): Promise<T> {
    const res = await fetchWithRetry(`${this.baseUrl}${path}`, init);
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const errObj = (
        data as {
          error?: {
            code?: string;
            message?: string;
            details?: Record<string, unknown>;
          };
        } | null
      )?.error;
      throw new ApiClientError(
        res.status,
        errObj?.code ?? 'API_ERROR',
        errObj?.message ?? `Request failed (${res.status}).`,
        errObj?.details
      );
    }

    return data as T;
  }

  async createEvent(req: CreateEventRequest): Promise<CreateEventResponse> {
    return this.requestJson<CreateEventResponse>('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
  }

  async getEvent(publicId: string, token: string): Promise<EventRecord> {
    const res = await this.requestJson<{ event: EventRecord }>(
      `/v1/events/${encodeURIComponent(publicId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.event;
  }

  async listMemories(publicId: string, token: string): Promise<MemoryRecord[]> {
    const res = await this.requestJson<{ memories: MemoryRecord[] }>(
      `/v1/events/${encodeURIComponent(publicId)}/memories`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.memories;
  }

  async uploadMemory(
    publicId: string,
    token: string,
    payload: UploadMemoryPayload
  ): Promise<UploadedMemoryResult> {
    const { derivatives, contributorAlias, caption, note } = payload;

    const init = await this.requestJson<{
      memoryId: string;
      uploadGrant: string;
      expiresAt: string;
      deleteToken: string;
    }>(`/v1/events/${encodeURIComponent(publicId)}/memories/init`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        contributorAlias: contributorAlias ?? null,
        caption: caption ?? null,
        note: note ?? null,
        width: derivatives.displayWidth,
        height: derivatives.displayHeight,
        mimeType: derivatives.mimeType,
        displayByteSize: derivatives.displayBlob.size,
        thumbByteSize: derivatives.thumbBlob.size,
      }),
    });

    const uploadPart = async (variant: 'display' | 'thumb', blob: Blob) => {
      const res = await fetchWithRetry(
        `${this.baseUrl}/v1/events/${encodeURIComponent(publicId)}/memories/${encodeURIComponent(init.memoryId)}/${variant}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': derivatives.mimeType,
            'X-Keepsake-Upload-Grant': init.uploadGrant,
          },
          body: blob,
        }
      );
      if (!res.ok) {
        let msg = `Failed to upload ${variant} image.`;
        try {
          const json = (await res.json()) as { error?: { message?: string } };
          if (json.error?.message) msg = json.error.message;
        } catch {
          // ignore
        }
        throw new ApiClientError(res.status, 'UPLOAD_FAILED', msg);
      }
    };

    await Promise.all([
      uploadPart('display', derivatives.displayBlob),
      uploadPart('thumb', derivatives.thumbBlob),
    ]);

    const completed = await this.requestJson<{ memory: MemoryRecord }>(
      `/v1/events/${encodeURIComponent(publicId)}/memories/${encodeURIComponent(init.memoryId)}/complete`,
      {
        method: 'POST',
        headers: {
          'X-Keepsake-Upload-Grant': init.uploadGrant,
        },
      }
    );

    return {
      memory: completed.memory,
      deleteToken: init.deleteToken,
    };
  }

  async patchEvent(
    publicId: string,
    adminToken: string,
    patch: PatchEventRequest
  ): Promise<EventRecord> {
    const res = await this.requestJson<{ event: EventRecord }>(
      `/v1/events/${encodeURIComponent(publicId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      }
    );
    return res.event;
  }

  async deleteEvent(publicId: string, adminToken: string): Promise<void> {
    await this.requestJson<{ deleted: true }>(
      `/v1/events/${encodeURIComponent(publicId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    this.mediaCache.clear();
  }

  async patchMemory(
    publicId: string,
    memoryId: string,
    adminToken: string,
    patch: PatchMemoryRequest
  ): Promise<MemoryRecord> {
    const res = await this.requestJson<{ memory: MemoryRecord }>(
      `/v1/events/${encodeURIComponent(publicId)}/memories/${encodeURIComponent(memoryId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      }
    );
    return res.memory;
  }

  async deleteMemory(
    publicId: string,
    memoryId: string,
    token: string,
    options?: { isPerMemoryDeleteToken?: boolean }
  ): Promise<void> {
    const headers: Record<string, string> = options?.isPerMemoryDeleteToken
      ? { 'X-Keepsake-Delete-Token': token }
      : { Authorization: `Bearer ${token}` };

    await this.requestJson<{ deleted: true }>(
      `/v1/events/${encodeURIComponent(publicId)}/memories/${encodeURIComponent(memoryId)}`,
      {
        method: 'DELETE',
        headers,
      }
    );
    this.revokeMediaUrl(memoryId);
  }

  async getArchive(
    familyPublicId: string,
    token: string
  ): Promise<ArchiveResponse> {
    return this.requestJson<ArchiveResponse>(
      `/v1/archive/${encodeURIComponent(familyPublicId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  }

  async resolveMediaUrl(
    memory: MemoryRecord,
    variant: 'display' | 'thumb',
    token: string
  ): Promise<string> {
    const cacheKey = `${memory.id}:${variant}`;
    return this.mediaCache.getOrLoad(cacheKey, async () => {
      const path = variant === 'display' ? memory.displayPath : memory.thumbPath;
      const res = await fetchWithRetry(`${this.baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new ApiClientError(res.status, 'MEDIA_FETCH_FAILED', 'Could not load photo.');
      }
      return res.blob();
    });
  }

  revokeMediaUrl(memoryId: string): void {
    this.mediaCache.revokeByPrefix(`${memoryId}:`);
  }
}
