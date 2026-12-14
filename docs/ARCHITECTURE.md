# Keepsake Architecture Notes

## System Overview

Keepsake separates the visual interactive frontend (hosted statically on **GitHub Pages**) from private shared persistence (a small **Cloudflare Worker** bound to **D1** for metadata and a private **R2** bucket for compressed image derivatives).

```text
Browser (GitHub Pages / Vite + React + R3F)
  ├── Local Demo Mode (no VITE_API_BASE_URL)
  │     └── DemoIndexedDbClient (IndexedDB + portable .keepsake.json backup)
  └── Shared Production Mode (VITE_API_BASE_URL set)
        └── CloudflareApiClient (Authorization: Bearer <token>, 12s visibility-aware polling)
              └── Cloudflare Worker (apps/api)
                    ├── D1 (families, events, memories, rate_limits — SHA-256 token hashes only)
                    ├── Private R2 (events/{eventId}/{memoryId}/display.webp & thumb.webp)
                    └── Turnstile siteverify (event creation protection)
```

## Key Engineering Decisions

1. **Hash capability routing (`#/...`)**: Keeps GitHub Pages 100% static without SPA server rewrites and keeps capability secrets inside the URL fragment (never sent to GitHub Pages in HTTP request paths or query strings).
2. **Header-authenticated private media (`MediaBlobCache`)**: Standard `<img src>` tags cannot attach `Authorization` headers without leaking secrets in query strings. `CloudflareApiClient` fetches private `/v1/media/:memoryId/:variant` blobs with `Authorization: Bearer <token>`, caches revocable `blob:` URLs in a bounded LRU map, and revokes them on eviction or deletion.
3. **Archive read-only delegation without plaintext tokens**: Because `events` stores only `view_token_hash`, `requireEventAccess()` accepts either an event's own token OR its parent family's `archive_token_hash` (strictly scoped to read-only `archive` role). Adding a new year to an existing family archive requires the separate `familyAdminToken`.
4. **Transactional two-derivative upload with magic-byte checks**:
   - `POST /v1/events/:publicId/memories/init` creates a `pending` row with a hashed 10-minute upload grant and a hashed per-memory delete token.
   - `PUT .../display` (`<= 2 MB`) and `PUT .../thumb` (`<= 300 KB`) verify both `Content-Type` and binary magic bytes (WebP/JPEG/PNG) before storing in private R2.
   - `POST .../complete` verifies both objects exist via R2 `.head()` before marking the row `active` and clearing the upload grant.
5. **Procedural 3D craftsmanship + annual `ThemeConfig` registry**:
   - `apps/web/src/themes/registry.ts` decouples annual editions (`snowglobe`, plus future `ornament-tree`, `wreath`, `gift-box`, `winter-village`) from storage, auth, upload, gallery, and archive code.
   - `SnowGlobe` uses a custom GLSL Fresnel glass rim shader + studio specular decals rather than expensive ray-traced transmission by default, keeping mobile frame rates high while rendering a tactile crystal dome.
   - 3D memory tokens strictly consume 512px thumbnails, capped at 8 / 12 / 16 resident GPU textures by visual quality tier, and dispose Three.js `Texture` resources on unmount. Full 1600px images appear only in the HTML reveal modal.

## API Endpoint Reference

| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/v1/health` | Public | Health check |
| `POST` | `/v1/events` | Turnstile + IP rate limit | Creates event (+ family archive) and returns plaintext tokens once |
| `GET` | `/v1/events/:publicId` | view / contribute / admin / archive | Returns event metadata & caller role |
| `PATCH` | `/v1/events/:publicId` | admin | Update `title` or `uploadsOpen` |
| `DELETE` | `/v1/events/:publicId` | admin | Deletes R2 objects & soft-deletes event + memories |
| `GET` | `/v1/events/:publicId/memories` | view / contribute / admin / archive | Active non-deleted memories (admin also sees hidden flag) |
| `POST` | `/v1/events/:publicId/memories/init` | contribute (when open) / admin | Creates `pending` memory + 10m upload grant + per-memory delete token |
| `PUT` | `/v1/events/:publicId/memories/:id/display` | upload grant | Stores `<= 2 MB` display derivative in private R2 |
| `PUT` | `/v1/events/:publicId/memories/:id/thumb` | upload grant | Stores `<= 300 KB` thumbnail in private R2 |
| `POST` | `/v1/events/:publicId/memories/:id/complete` | upload grant | Confirms both R2 objects exist & activates memory |
| `PATCH` | `/v1/events/:publicId/memories/:id` | admin | Hide/unhide a memory from guests |
| `DELETE` | `/v1/events/:publicId/memories/:id` | admin OR per-memory delete token | Permanently removes R2 objects & marks memory deleted |
| `GET` | `/v1/media/:memoryId/:variant` | view / contribute / admin / archive | Streams private R2 object (`display` or `thumb`) |
| `GET` | `/v1/archive/:familyPublicId` | archive / family admin | Lists all yearly editions in a family archive |

*(Note: `PATCH /v1/events/:publicId/memories/:id` was added alongside `DELETE` to cleanly support the spec's host hide/restore moderation control.)*
