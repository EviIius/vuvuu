# Keepsake · Snowglobe Shuffle

**Keepsake** is an annual shared digital Christmas collectible built as a static **GitHub Pages** frontend (`apps/web`) paired with a lightweight, capability-secured **Cloudflare Worker + D1 + private R2** backend (`apps/api`).

Guests scan a QR code or open a link—with **no accounts required**—add photos from their phones, watch privacy-safe Polaroid memories sweep into a cozy 3D snow globe, shake to stir the snow and reveal a surprise memory, transform the globe into a gallery or QR share card, and collect each holiday edition in a permanent annual archive.

---

## Highlights

- **Blue Hour 3D collectible**: Full-viewport winter blue-hour windowsill (`#101E2D` / `#31495D`), satin walnut pedestal with micro-brushed engraved `2026` brass plaque, glowing alpine chalet with painted timber/stucco/stone textures and stacked firewood, asymmetric evergreens, depth-banded snowfall, and view-dependent Fresnel crystal glass dome.
- **Instant public demo**: Visiting the root URL lets anyone immediately drag or turn the globe, shake to reveal bundled winter sample photos, or browse the sample memory tray with zero accounts or external setup.
- **Zero-account capability links**: Cryptographic 192-bit random links (hashed via SHA-256 at rest in D1) kept inside URL hash fragments (`#/...`) for View-only, Contributor, Host, and multi-year Archive roles, paired with resilient Cloudflare Turnstile verification and inline recovery states.
- **Privacy-first media pipeline**: Original camera photos never leave the browser. Photos are decoded, orientation-normalized, EXIF-stripped via canvas re-encode, and stored only as compressed `<= 1600px` display images and `<= 512px` 3D thumbnails.
- **Signature choreography & accessibility**: Tactile pedestal-foot shake reveal storyboard with session shuffle bag, accessible Rotate Left/Right controls, neutral-mat `object-fit: contain` photo viewer with keyboard navigation, persistent in-app ambient motion pause, and matching first-frame static posters + 2D fallback.
- **Dual runtime modes**: Works immediately out-of-the-box in **Demo / Local Mode** (IndexedDB + portable JSON backup export/import) when `VITE_API_BASE_URL` is unset, and switches seamlessly to **Shared Production Mode** when configured.

---

## Monorepo Layout

```text
.
├─ .github/workflows/
│  ├─ ci.yml               # Typecheck, unit tests, API tests, build, Playwright smoke tests
│  └─ deploy-pages.yml     # Build & deploy apps/web to GitHub Pages
├─ apps/
│  ├─ web/                 # Vite + React + TypeScript + React Three Fiber + Three.js + Zustand
│  └─ api/                 # Cloudflare Worker + D1 migrations + private R2 + Turnstile
├─ packages/
│  └─ shared/              # Shared TypeScript types, Zod schemas, route parser, permissions
├─ docs/
│  ├─ ARCHITECTURE.md      # Architectural decisions, state machine, and API specification
│  └─ TEST_MATRIX.md       # Device/browser manual test matrix & screenshot capture guide
├─ PRIVACY.md
├─ SECURITY.md
└─ THIRD_PARTY_NOTICES.md
```

---

## Quick Start — Demo / Local Mode (No Cloud Credentials Needed)

Demo Mode runs automatically whenever `VITE_API_BASE_URL` is not set. It creates a local snow globe in IndexedDB, supports photo uploads, shake reveal, gallery/share transforms, host moderation, multi-year archive shelves, and portable `.keepsake.json` export/import.

```bash
npm install
npm run dev
```

Open the local Vite URL printed in your terminal (usually `http://localhost:5173`).

> Tip: Append `?fallback2d=1` to test the illustrated non-WebGL 2D snow globe fallback directly in any browser.

---

## Production Setup — Shared Mode (GitHub Pages + Cloudflare)

Follow these 12 steps to deploy the full multi-device shared experience:

### 1. Create a Cloudflare account & authenticate Wrangler
```bash
npx --workspace @keepsake/api wrangler login
```

### 2. Create the Cloudflare D1 database
```bash
npx --workspace @keepsake/api wrangler d1 create keepsake
```
Copy the printed `database_id` into `apps/api/wrangler.jsonc` under `d1_databases[0].database_id`.

### 3. Create the private Cloudflare R2 bucket
```bash
npx --workspace @keepsake/api wrangler r2 bucket create keepsake-media-private
```
**Important**: Keep this bucket **private**. Do NOT attach an `r2.dev` public URL or public custom bucket domain.

### 4. Apply D1 SQL migrations
```bash
npm --workspace @keepsake/api run db:migrate:remote
```

### 5. Create a Cloudflare Turnstile widget
In the Cloudflare Dashboard under **Turnstile**, create a widget for your GitHub Pages hostname (e.g., `eviiius.github.io`) or custom domain. Note both the **Site Key** (public) and **Secret Key** (private).

### 6. Add the Turnstile secret to the Worker
```bash
npx --workspace @keepsake/api wrangler secret put TURNSTILE_SECRET
```
Also verify `ALLOWED_ORIGINS` in `apps/api/wrangler.jsonc` lists your exact production frontend origin (e.g., `https://eviiius.github.io` or `https://keepsake.yourdomain.com`). Never use `*`.

### 7. Deploy the Cloudflare Worker API
```bash
npm --workspace @keepsake/api run test
npm --workspace @keepsake/api run deploy
```
Note the deployed API origin (e.g., `https://keepsake-api.<subdomain>.workers.dev`).

### 8. Configure public frontend environment variables
In your GitHub repository under **Settings → Secrets and variables → Actions → Variables** (public repository variables—never secrets), set:
- `VITE_API_BASE_URL` = `https://keepsake-api.<subdomain>.workers.dev`
- `VITE_TURNSTILE_SITE_KEY` = your public Turnstile site key
- *(Optional)* `CUSTOM_DOMAIN` = `true` if using a custom domain at root `/` instead of `/<repo>/`

For local shared builds, copy `.env.example` to `apps/web/.env.local`. Never place `TURNSTILE_SECRET` or any private key in `VITE_*` variables.

### 9. Verify the production frontend build locally
```bash
npm run build:shared
npm run build:web
```

### 10. Enable GitHub Pages via GitHub Actions
In your GitHub repository under **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.

### 11. Deploy
Push to `main` (or trigger **Actions → Deploy web to GitHub Pages → Run workflow**).

### 12. Optional: Configure a custom domain + HTTPS
Point your custom domain to GitHub Pages per GitHub's custom domain guide, set `CUSTOM_DOMAIN=true` in GitHub Actions variables so Vite builds with `base: '/'`, enforce HTTPS in GitHub Pages settings (required for mobile `DeviceMotionEvent`), and add the custom origin to `ALLOWED_ORIGINS` in `apps/api/wrangler.jsonc`.

---

## Testing

```bash
# Typecheck all workspaces
npm run typecheck

# Run shared, Worker API (real SQLite D1 migration harness), and frontend unit tests
npm test

# Run Playwright end-to-end smoke + accessibility tests
npm run test:e2e
```

See [docs/TEST_MATRIX.md](docs/TEST_MATRIX.md) for the manual cross-device testing checklist and screenshot capture guide.

---

## Cost Profile (Verified December 2026)

Platform quotas and pricing can change over time—verify current provider pricing before scaling beyond private family gatherings.

- **GitHub Pages**: Free for non-commercial personal/family static sites (soft 100 GB/month bandwidth, 1 GB repo/published site limits).
- **Cloudflare Workers Free (verified Dec 2026)**: 100,000 requests/day.
- **Cloudflare D1 Free (verified Dec 2026)**: 5 GB total storage, 5M rows read/day, 100k rows written/day.
- **Cloudflare R2 Free (verified Dec 2026)**: 10 GB-month Standard storage, 1M Class A ops, 10M Class B ops, \$0 Internet egress. At ~420 KB assumed per compressed display + thumbnail pair, 20 events × 100 memories uses ~840 MB/year.

---

## Documentation

- [Architecture Notes](docs/ARCHITECTURE.md)
- [Privacy Policy & Defaults](PRIVACY.md)
- [Security Architecture](SECURITY.md)
- [Manual Test Matrix & Screenshots](docs/TEST_MATRIX.md)
- [Third-Party Notices & Asset Policy](THIRD_PARTY_NOTICES.md)