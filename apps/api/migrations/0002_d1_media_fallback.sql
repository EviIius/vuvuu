-- Optional card-free D1 media storage fallback when R2 is not attached.
-- Stores compressed display & thumbnail image derivatives in 48 KB raw (64 KB base64) chunks.

CREATE TABLE IF NOT EXISTS media_objects (
  object_key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_chunks (
  object_key TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data_b64 TEXT NOT NULL,
  PRIMARY KEY (object_key, chunk_index),
  FOREIGN KEY (object_key) REFERENCES media_objects(object_key) ON DELETE CASCADE
);
