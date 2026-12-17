# Third-Party Notices & Asset Provenance

## Visual & Audio Asset Policy

All visual assets, 3D geometries, procedural textures (satin walnut wood grain, micro-brushed engraved brass plaque, painted chalet timber, stucco plaster, river-stone masonry, radial ambient occlusion/light spill discs, snowflake sprites, and window reflection highlights), SVG illustrations, and procedural Web Audio Christmas music-box arrangements in Keepsake are **100% original to this repository**.

Generated original imagery bundled in `apps/web/public/`:
- `art/blue-hour-desktop.webp` & `art/blue-hour-mobile.webp`: Original generated Blue Hour interior walnut windowsill art plates.
- `samples/gift-wrapping-*.webp`, `samples/baking-recipe-*.webp`, `samples/snowy-porch-*.webp`, `samples/tree-ornaments-*.webp`: Four original generated fictional winter photographs for the isolated public demo.
- `posters/poster-desktop.webp` & `posters/poster-mobile.webp`: Static first-frame stills captured directly from Keepsake's own 3D WebGL snow globe renderer.

No models, textures, logos, QR graphics, photographs, audio files, or code were copied or extracted from `tree.icqr.com` or any proprietary source.

## Open-Source Dependencies

Keepsake uses permissively licensed open-source packages:

| Package | License | Role |
|---|---|---|
| `react`, `react-dom` | MIT | UI library |
| `three` | MIT | WebGL 3D engine |
| `@react-three/fiber` | MIT | React renderer for Three.js |
| `@react-three/drei` | MIT | R3F helpers (`OrbitControls`, `Environment`, `ContactShadows`, `PerformanceMonitor`) |
| `zustand` | MIT | Lightweight frontend state store |
| `zod` | MIT | Shared request/response & export bundle validation |
| `qrcode` | MIT | Client-side SVG QR code generation |
| `idb` | ISC | Lightweight IndexedDB wrapper for Local Demo Mode |
| `lucide-react` | ISC | Minimalist UI icons |
| `vite`, `@vitejs/plugin-react` | MIT | Frontend build & dev toolchain |
| `vitest` | MIT | Unit & Worker API test runner |
| `@playwright/test`, `@axe-core/playwright` | Apache-2.0 / MPL-2.0 | End-to-end browser & accessibility testing |
| `wrangler`, `@cloudflare/workers-types` | Apache-2.0 / MIT | Cloudflare Worker build, migration, and deployment CLI |

## Typography

`apps/web/index.html` links `Cormorant Garamond` and `Plus Jakarta Sans` from Google Fonts (SIL Open Font License 1.1), with refined local system serif/sans-serif fallbacks when offline.
