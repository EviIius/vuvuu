import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { Env } from '../src/types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INITIAL_MIGRATION = readFileSync(
  resolve(__dirname, '../migrations/0001_initial.sql'),
  'utf8'
);
const D1_MEDIA_MIGRATION = readFileSync(
  resolve(__dirname, '../migrations/0002_d1_media_fallback.sql'),
  'utf8'
);
const DEDICATION_NOTES_MIGRATION = readFileSync(
  resolve(__dirname, '../migrations/0003_dedication_and_notes.sql'),
  'utf8'
);

class SqliteD1Statement {
  private readonly db: DatabaseSync;
  private readonly sql: string;
  private params: unknown[] = [];

  constructor(db: DatabaseSync, sql: string) {
    this.db = db;
    this.sql = sql;
  }

  bind(...values: unknown[]): SqliteD1Statement {
    this.params = values;
    return this;
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...(this.params as never[]));
    return (row as T | undefined) ?? null;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true }> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...(this.params as never[]));
    return { results: rows as T[], success: true };
  }

  async run(): Promise<{ success: true }> {
    const stmt = this.db.prepare(this.sql);
    stmt.run(...(this.params as never[]));
    return { success: true };
  }
}

export class MemoryR2Bucket {
  readonly store = new Map<
    string,
    { bytes: Uint8Array; httpMetadata?: { contentType?: string } }
  >();

  async put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<void> {
    let bytes: Uint8Array;
    if (value instanceof Uint8Array) {
      bytes = new Uint8Array(value);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else {
      bytes = new TextEncoder().encode(value);
    }
    this.store.set(key, { bytes, httpMetadata: options?.httpMetadata });
  }

  async head(key: string): Promise<{ key: string; size: number } | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    return { key, size: entry.bytes.byteLength };
  }

  async get(
    key: string
  ): Promise<{ key: string; size: number; body: ReadableStream<Uint8Array> } | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    const copy = new Uint8Array(entry.bytes);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(copy);
        controller.close();
      },
    });
    return { key, size: copy.byteLength, body: stream };
  }

  async delete(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      this.store.delete(k);
    }
  }
}

export function createTestEnv(overrides: Partial<Env> = {}): {
  env: Env;
  sqlite: DatabaseSync;
  bucket: MemoryR2Bucket;
} {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(INITIAL_MIGRATION);
  sqlite.exec(D1_MEDIA_MIGRATION);
  sqlite.exec(DEDICATION_NOTES_MIGRATION);

  const dbAdapter = {
    prepare(sql: string) {
      return new SqliteD1Statement(sqlite, sql);
    },
  } as unknown as D1Database;

  const bucket = new MemoryR2Bucket();

  const env: Env = {
    DB: dbAdapter,
    MEDIA_BUCKET: bucket as unknown as R2Bucket,
    APP_ENV: 'production',
    TURNSTILE_SECRET: 'test-turnstile-secret',
    ALLOWED_ORIGINS: 'https://eviiius.github.io,http://localhost:5173',
    ...overrides,
  };

  return { env, sqlite, bucket };
}

/**
 * Generates a minimal valid binary buffer with genuine WebP magic bytes (RIFF....WEBP).
 */
export function makeFakeWebp(size: number = 128): Uint8Array {
  const buf = new Uint8Array(Math.max(size, 64));
  // "RIFF"
  buf[0] = 0x52;
  buf[1] = 0x49;
  buf[2] = 0x46;
  buf[3] = 0x46;
  // size field
  buf[4] = 0x24;
  // "WEBP"
  buf[8] = 0x57;
  buf[9] = 0x45;
  buf[10] = 0x42;
  buf[11] = 0x50;
  return buf;
}

export function makeFakePng(size: number = 128): Uint8Array {
  const buf = new Uint8Array(Math.max(size, 64));
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  sig.forEach((b, idx) => {
    buf[idx] = b;
  });
  return buf;
}
