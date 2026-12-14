# Security Architecture — Keepsake

Keepsake secures private holiday gatherings without forcing relatives to create passwords by using **cryptographically unguessable capability tokens** and strict server-side authorization boundaries.

## Capability Token Model

| Link Type | Hash Route | Permissions | Storage |
|---|---|---|---|
| **Viewer** | `#/e/{publicEventId}/{viewToken}` | View globe, gallery, and photos | SHA-256 hash only in D1 |
| **Contributor** | `#/e/{publicEventId}/{contributeToken}` | View + upload photos while uploads are open | SHA-256 hash only in D1 |
| **Host (Admin)** | `#/manage/{publicEventId}/{adminToken}` | All permissions + rename, hide/delete photos, close uploads, delete event | SHA-256 hash only in D1 |
| **Annual Archive** | `#/archive/{publicFamilyId}/{archiveToken}` | View-only access across all years in a family archive | SHA-256 hash only in D1 |
| **Per-memory Delete** | Stored in uploader's browser `localStorage` | Delete only that specific uploaded photo | SHA-256 hash only in D1 |

### Cryptographic Hygiene

- Tokens are generated via Web Crypto `crypto.getRandomValues()` with **192 bits of entropy** (24 random bytes base64url-encoded, exceeding the 128-bit baseline).
- Only **SHA-256 hex digests** are persisted in Cloudflare D1 — plaintext tokens are returned once at creation and never written to the database.
- Hash checks use constant-time comparison (`timingSafeEqualHex`).
- Capability tokens live inside the URL **hash fragment** (`#/...`), which browsers never transmit in HTTP request paths or query strings to GitHub Pages.
- The frontend sends capability tokens to the Worker strictly in HTTP headers (`Authorization: Bearer <token>` or `X-Keepsake-Token`), never in query strings. Authenticated images are fetched via `fetch()` with headers and rendered through revocable `blob:` object URLs.
- Invalid tokens and nonexistent `public_id` values return identical `404` responses to prevent event enumeration.

## Upload & Storage Controls

- **Transactional uploads**: `POST /memories/init` creates a `status = 'pending'` row and issues a 10-minute single-use upload grant (stored hashed). Both `display` and `thumb` blobs must be uploaded and confirmed via R2 `.head()` before `POST /complete` transitions the row to `status = 'active'`. Pending, failed, hidden (for non-admins), and deleted rows are never returned to viewers or served by `/v1/media`.
- **Content validation**: Server validates declared `Content-Type`, maximum byte sizes (`<= 2 MB` display, `<= 300 KB` thumbnail), and **binary magic bytes** (WebP `RIFF....WEBP`, JPEG `FF D8 FF`, PNG `89 50 4E 47`) to block spoofed HTML/SVG uploads.
- **Private R2**: The R2 bucket has no public URL. Media responses include `Cache-Control: private, max-age=3600`, `Content-Security-Policy: default-src 'none'`, and `X-Content-Type-Options: nosniff`.

## Abuse & Secret Controls

- **Turnstile**: Server-side Cloudflare Turnstile verification (`siteverify`) protects `POST /v1/events`. `TURNSTILE_SECRET` lives exclusively as an encrypted Cloudflare Worker secret (`wrangler secret put TURNSTILE_SECRET`), never in `VITE_*` variables or frontend bundles.
- **Rate limits (product defaults)**:
  - Event creation: <= 5 / IP / hour (IPs are SHA-256 hashed before storing in rate-limit buckets)
  - Upload init: <= 30 / event / 10 min and <= 15 / client / 10 min
  - Event memory cap: 250 default (500 hard cap)
- **Strict CORS**: Explicit `ALLOWED_ORIGINS` allowlist — no `*` wildcard origin is ever returned for authenticated endpoints.
- **Host isolation**: Guest Share cards default to the Contributor URL and never render or leak the Host Admin token.
