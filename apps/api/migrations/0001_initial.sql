-- Keepsake initial D1 schema
-- Capability tokens are NEVER stored in plaintext; only SHA-256 hex hashes are persisted.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  public_id TEXT UNIQUE NOT NULL,
  archive_token_hash TEXT NOT NULL,
  admin_token_hash TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  family_id TEXT,
  public_id TEXT UNIQUE NOT NULL,
  year INTEGER NOT NULL,
  title TEXT NOT NULL,
  theme_id TEXT NOT NULL DEFAULT 'snowglobe',
  view_token_hash TEXT NOT NULL,
  contribute_token_hash TEXT NOT NULL,
  admin_token_hash TEXT NOT NULL,
  uploads_open INTEGER NOT NULL DEFAULT 1,
  memory_cap INTEGER NOT NULL DEFAULT 250,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  deleted_at TEXT,
  FOREIGN KEY (family_id) REFERENCES families(id)
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  display_object_key TEXT NOT NULL,
  thumb_object_key TEXT NOT NULL,
  contributor_alias TEXT,
  caption TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  upload_grant_hash TEXT,
  upload_grant_expires_at TEXT,
  delete_token_hash TEXT,
  display_uploaded INTEGER NOT NULL DEFAULT 0,
  thumb_uploaded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  hidden_at TEXT,
  deleted_at TEXT,
  FOREIGN KEY (event_id) REFERENCES events(id)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_family_year
  ON events(family_id, year DESC);

CREATE INDEX IF NOT EXISTS idx_memories_event_created
  ON memories(event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_memories_event_status
  ON memories(event_id, status, deleted_at);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window
  ON rate_limits(window_start);
