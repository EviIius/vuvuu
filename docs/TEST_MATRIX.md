# Manual Device Test Matrix & Screenshot Capture Guide

Automated unit, Worker API, and Playwright smoke tests cover core logic and Chromium flows. Before sharing a production Christmas link with family, complete this manual physical-device matrix:

## Cross-Device Verification Matrix

| Environment | Required Checks |
|---|---|
| **iPhone Safari (current stable)** | Camera capture & photo library upload (confirm HEIC converts or shows helpful guidance); tap `Enable phone shake` permission prompt; physical shake triggers swirl + reveal; denying permission still allows manual `Shake`; single-finger drag rotates globe without page bounce/scroll; QR share card renders cleanly above safe-area; `Reduce Motion` enabled works smoothly |
| **Android Chrome (current stable)** | Camera/library upload; tune physical shake noise floor (normal walking does not trigger, deliberate 2-peak shake does); 30+ fps stability; bottom dock does not overlap pedestal |
| **Second Android Browser (Samsung Internet / Firefox Mobile)** | Baseline 3D render, photo upload, gallery transform, QR copy |
| **macOS Safari** | WebGL Fresnel glass & walnut base render, drag rotation, photo upload, gallery constellation return |
| **Desktop Chrome** | 60 fps idle & shake, full host/contributor flow, memory reveal, keyboard navigation |
| **Desktop Firefox** | WebGL render, `OrbitControls` zoom/drag, upload, gallery, Escape key behavior |
| **No-WebGL fallback (`?fallback2d=1`)** | 2D illustrated snow globe & Canvas snowfall render cleanly; clicking Polaroids opens full modal; upload, shake, gallery, and share all work |
| **Throttled 3G network (DevTools)** | Shell renders immediately; 2D placeholder appears smoothly while lazy 3D chunk loads; thumbnails load cleanly in gallery |
| **Accessibility (Keyboard + VoiceOver / NVDA)** | Tab reaches top corner controls & dock buttons with visible focus rings; modal traps focus and returns focus on Escape; Gallery exposes semantic `<button>` + `<img>` with meaningful `alt` text |
| **Security & Edge States** | Invalid/expired hash link shows non-revealing error; closing uploads blocks guest upload while keeping viewing intact; deleted memory returns 404 on `/v1/media` |

## Capturing Reference Screenshots Locally

You can capture clean desktop and mobile screenshots of the live app using Playwright:

```bash
npm run dev
# In a second terminal:
npx --workspace @keepsake/web playwright screenshot --viewport-size="1440,900" http://localhost:5173 desktop-globe.png
npx --workspace @keepsake/web playwright screenshot --viewport-size="390,844" http://localhost:5173 mobile-globe.png
npx --workspace @keepsake/web playwright screenshot --viewport-size="1440,900" "http://localhost:5173/?fallback2d=1" fallback-2d.png
```
