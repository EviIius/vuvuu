import type { Env } from './types.js';

const CHUNK_RAW_BYTES = 48 * 1024; // 48 KB raw -> ~64 KB base64 (safely within D1 limits)

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface StoredMediaObject {
  size: number;
  body: ReadableStream<Uint8Array> | Uint8Array;
}

export interface MediaStorage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  head(key: string): Promise<{ size: number } | null>;
  get(key: string): Promise<StoredMediaObject | null>;
  delete(keys: string[]): Promise<void>;
}

/**
 * Resolves private media storage:
 * - Uses private R2 bucket (`env.MEDIA_BUCKET`) when bound.
 * - Falls back automatically to chunked D1 storage (`media_objects` + `media_chunks`)
 *   for 100% card-free $0 deployments within Cloudflare D1's 5 GB free tier.
 */
export function getMediaStorage(env: Env): MediaStorage {
  if (env.MEDIA_BUCKET) {
    const bucket = env.MEDIA_BUCKET;
    return {
      async put(key, bytes, contentType) {
        await bucket.put(key, bytes, {
          httpMetadata: {
            contentType,
            cacheControl: 'private, max-age=31536000, immutable',
          },
        });
      },
      async head(key) {
        const meta = await bucket.head(key);
        return meta ? { size: meta.size } : null;
      },
      async get(key) {
        const obj = await bucket.get(key);
        if (!obj) return null;
        return { size: obj.size, body: obj.body };
      },
      async delete(keys) {
        if (keys.length === 0) return;
        const batchSize = 100;
        for (let i = 0; i < keys.length; i += batchSize) {
          await bucket.delete(keys.slice(i, i + batchSize));
        }
      },
    };
  }

  const db = env.DB;
  return {
    async put(key, bytes, contentType) {
      const chunkCount = Math.max(1, Math.ceil(bytes.byteLength / CHUNK_RAW_BYTES));
      const nowIso = new Date().toISOString();

      await db.prepare('DELETE FROM media_chunks WHERE object_key = ?').bind(key).run();
      await db.prepare('DELETE FROM media_objects WHERE object_key = ?').bind(key).run();

      await db
        .prepare(
          `INSERT INTO media_objects (object_key, content_type, byte_size, chunk_count, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(key, contentType, bytes.byteLength, chunkCount, nowIso)
        .run();

      for (let idx = 0; idx < chunkCount; idx += 1) {
        const start = idx * CHUNK_RAW_BYTES;
        const end = Math.min(bytes.byteLength, start + CHUNK_RAW_BYTES);
        const slice = bytes.subarray(start, end);
        await db
          .prepare(
            'INSERT INTO media_chunks (object_key, chunk_index, data_b64) VALUES (?, ?, ?)'
          )
          .bind(key, idx, uint8ToBase64(slice))
          .run();
      }
    },

    async head(key) {
      const row = await db
        .prepare('SELECT byte_size FROM media_objects WHERE object_key = ?')
        .bind(key)
        .first<{ byte_size: number }>();
      return row ? { size: Number(row.byte_size) } : null;
    },

    async get(key) {
      const meta = await db
        .prepare('SELECT byte_size, chunk_count FROM media_objects WHERE object_key = ?')
        .bind(key)
        .first<{ byte_size: number; chunk_count: number }>();
      if (!meta) return null;

      const chunksRes = await db
        .prepare(
          'SELECT chunk_index, data_b64 FROM media_chunks WHERE object_key = ? ORDER BY chunk_index ASC'
        )
        .bind(key)
        .all<{ chunk_index: number; data_b64: string }>();

      if (chunksRes.results.length !== meta.chunk_count) {
        return null;
      }

      const combined = new Uint8Array(Number(meta.byte_size));
      let offset = 0;
      for (const row of chunksRes.results) {
        const decoded = base64ToUint8(row.data_b64);
        combined.set(decoded, offset);
        offset += decoded.byteLength;
      }

      return { size: combined.byteLength, body: combined };
    },

    async delete(keys) {
      for (const key of keys) {
        await db.prepare('DELETE FROM media_chunks WHERE object_key = ?').bind(key).run();
        await db.prepare('DELETE FROM media_objects WHERE object_key = ?').bind(key).run();
      }
    },
  };
}
