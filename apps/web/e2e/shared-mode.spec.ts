import { createServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { createWorkerApp } from '../../api/src/index.js';
import { createTestEnv } from '../../api/test/harness.js';
import { generateFixturePng } from './fixturePng';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(__dirname, '..');
const API_PORT = 4185;
const WEB_SHARED_PORT = 4186;
const WEB_TURNSTILE_PORT = 4187;
const fixtureBuffer = generateFixturePng(320, 240);

let apiServer: Server;
let viteServer: ViteDevServer;
let turnstileViteServer: ViteDevServer;
let apiRequestCount = 0;

test.describe('Keepsake Shared Mode, Public Sample Demo & Turnstile Recovery E2E', () => {
  test.beforeAll(async () => {
    const { env } = createTestEnv({
      ALLOWED_ORIGINS: `http://127.0.0.1:${WEB_SHARED_PORT},http://127.0.0.1:${WEB_TURNSTILE_PORT}`,
    });
    const worker = createWorkerApp({
      verifyTurnstile: async () => true,
    });

    apiServer = createServer(async (req, res) => {
      apiRequestCount += 1;
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const bodyBuf = Buffer.concat(chunks);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) headers.set(k, v.join(', '));
          else if (v !== undefined) headers.set(k, v);
        }

        const method = req.method ?? 'GET';
        const url = `http://127.0.0.1:${API_PORT}${req.url ?? '/'}`;
        const webReq = new Request(url, {
          method,
          headers,
          body:
            method === 'GET' || method === 'HEAD' || bodyBuf.length === 0
              ? undefined
              : bodyBuf,
        });

        const webRes = await worker.fetch(webReq, env);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const out = Buffer.from(await webRes.arrayBuffer());
        res.end(out);
      } catch (err) {
        res.statusCode = 500;
        res.end(String(err));
      }
    });

    await new Promise<void>((resolveListen) =>
      apiServer.listen(API_PORT, '127.0.0.1', () => resolveListen())
    );

    viteServer = await createViteServer({
      root: WEB_ROOT,
      configFile: resolve(WEB_ROOT, 'vite.config.ts'),
      server: { host: '127.0.0.1', port: WEB_SHARED_PORT, strictPort: true },
      define: {
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
          `http://127.0.0.1:${API_PORT}`
        ),
        'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(''),
      },
    });
    await viteServer.listen();

    turnstileViteServer = await createViteServer({
      root: WEB_ROOT,
      configFile: resolve(WEB_ROOT, 'vite.config.ts'),
      server: { host: '127.0.0.1', port: WEB_TURNSTILE_PORT, strictPort: true },
      define: {
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
          `http://127.0.0.1:${API_PORT}`
        ),
        'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(
          '0x4AAAAAAGumnkBk40_T4zY4'
        ),
      },
    });
    await turnstileViteServer.listen();
  });

  test.afterAll(async () => {
    await turnstileViteServer?.close();
    await viteServer?.close();
    await new Promise<void>((resolveClose) => apiServer?.close(() => resolveClose()));
  });

  test('public arrival demo works with zero API calls: deterministic first shake, prev/next, browse tray, and mobile fit', async ({
    browser,
  }) => {
    const startCount = apiRequestCount;
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    try {
      await page.goto(`http://127.0.0.1:${WEB_SHARED_PORT}/?fallback2d=1`);

      await expect(page.getByTestId('welcome-create-button')).toBeVisible();
      await expect(page.getByTestId('demo-shake-button')).toBeVisible();
      await expect(page.getByTestId('browse-memories-button')).toContainText('4');

      // Ensure zero horizontal overflow at 390px phone width
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasOverflow).toBe(false);

      // Shake #1 deterministically reveals first winter sample with Sample photo header & back-of-print note
      await page.getByTestId('demo-shake-button').click();
      const viewer = page.getByTestId('memory-reveal-modal');
      await expect(viewer).toBeVisible({ timeout: 6_000 });
      await expect(page.getByTestId('viewer-header-counter')).toContainText(
        'Sample photo · 1 of 4'
      );
      await expect(viewer).toContainText('The last present');

      // Keyboard Right arrow advances to next sample cleanly
      await page.keyboard.press('ArrowRight');
      await expect(viewer).toContainText('Gingerbread afternoon');
      await page.keyboard.press('Escape');
      await expect(viewer).toBeHidden();

      // Browse sample photos warm paper album lists all 4 bundled examples
      await page.getByTestId('browse-memories-button').click();
      const album = page.getByTestId('memory-gallery');
      await expect(album).toBeVisible();
      await expect(album.locator('.album-item')).toHaveCount(4);
      await page.getByTestId('back-to-globe-button').click();

      // Demo MUST remain strictly isolated (zero API calls made!)
      expect(apiRequestCount).toBe(startCount);
    } finally {
      await context.close();
    }
  });

  test('Create dialog shows explicit Turnstile unavailable/retry state while preserving form inputs', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      // Simulate blocked/unreachable Cloudflare Turnstile script
      await page.route('https://challenges.cloudflare.com/**', (route) =>
        route.abort()
      );
      await page.goto(`http://127.0.0.1:${WEB_TURNSTILE_PORT}/?fallback2d=1`);

      await page.getByTestId('welcome-create-button').click();
      await expect(page.getByTestId('create-event-modal')).toBeVisible();

      // Fill draft details before verification finishes/fails
      await page.locator('#event-title-input').fill('Solstice Cabin 2026');
      await page.locator('#family-name-input').fill('The Lin Family');

      // Unavailable status and Retry verification button appear cleanly
      await expect(page.getByTestId('turnstile-region')).toHaveAttribute(
        'data-status',
        'unavailable',
        { timeout: 10_000 }
      );
      await expect(page.getByTestId('retry-verification-button')).toBeVisible();
      await expect(page.getByTestId('submit-create-event')).toBeDisabled();

      // Inject mock Turnstile runtime and click Retry -> transitions to verified & preserves form fields!
      await page.evaluate(() => {
        (window as unknown as { turnstile?: unknown }).turnstile = {
          ready: (cb: () => void) => cb(),
          render: (_el: HTMLElement, opts: { callback: (tok: string) => void }) => {
            window.setTimeout(() => opts.callback('mock_verified_turnstile_token_12345'), 30);
            return 'widget_mock_1';
          },
          remove: () => undefined,
        };
      });

      await page.getByTestId('retry-verification-button').click();
      await expect(page.getByTestId('turnstile-region')).toHaveAttribute(
        'data-status',
        'verified',
        { timeout: 6_000 }
      );
      await expect(page.locator('#event-title-input')).toHaveValue(
        'Solstice Cabin 2026'
      );
      await expect(page.locator('#family-name-input')).toHaveValue(
        'The Lin Family'
      );
      await expect(page.getByTestId('submit-create-event')).toBeEnabled();
    } finally {
      await context.close();
    }
  });

  test('host creates event -> guest uploads in separate context -> shake/gallery/share -> host deletes -> guest denied', async ({
    browser,
  }) => {
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    try {
      // 1. Host creates event
      await hostPage.goto(`http://127.0.0.1:${WEB_SHARED_PORT}/?fallback2d=1`);
      await hostPage.getByTestId('welcome-create-button').click();
      await hostPage.locator('#event-title-input').fill('Shared Family Christmas');
      await hostPage.locator('#family-name-input').fill('The Park Family');
      await hostPage.getByTestId('submit-create-event').click();

      const contributorUrl = await hostPage
        .getByTestId('created-link-contribute')
        .inputValue();
      const adminUrl = await hostPage
        .getByTestId('created-link-admin')
        .inputValue();
      expect(contributorUrl).toContain('#/e/evt_');
      expect(adminUrl).toContain('#/manage/evt_');

      await hostPage.getByTestId('done-creating-event').click();
      await expect(hostPage.getByTestId('event-title-display')).toContainText(
        'Shared Family Christmas'
      );

      // 2. Guest opens contributor link in second isolated browser context
      const guestUrlWithFallback = contributorUrl.replace(
        '/#/',
        '/?fallback2d=1#/'
      );
      await guestPage.goto(guestUrlWithFallback);
      await expect(guestPage.getByTestId('event-title-display')).toContainText(
        'Shared Family Christmas'
      );
      await expect(guestPage.getByTestId('open-host-panel-button')).toHaveCount(0);

      // 3. Guest uploads fixture photo via multi-file UploadSheet
      await guestPage.getByTestId('dock-add-memory').click();
      await guestPage.locator('#keepsake-photo-input').setInputFiles({
        name: 'shared-tree.png',
        mimeType: 'image/png',
        buffer: fixtureBuffer,
      });
      await expect(
        guestPage.locator('[data-testid="upload-review-row"][data-status="ready"]')
      ).toHaveCount(1, { timeout: 10_000 });
      await guestPage
        .getByLabel('Caption for shared-tree.png')
        .fill('Lighting the star');
      await guestPage.locator('#memory-alias').fill('Uncle Leo');
      await guestPage.getByTestId('submit-memory-button').click();
      await expect(guestPage.getByTestId('upload-back-to-globe-button')).toBeVisible({
        timeout: 10_000,
      });
      await guestPage.getByTestId('upload-back-to-globe-button').click();

      // 4. Memory appears for guest
      await expect(guestPage.getByTestId('dock-gallery')).toContainText('1', {
        timeout: 10_000,
      });

      // 5. Shake button reveals it
      await guestPage.getByTestId('dock-shake').click();
      await expect(guestPage.getByTestId('memory-reveal-modal')).toContainText(
        'Lighting the star'
      );
      await guestPage.keyboard.press('Escape');

      // 6. Album opens and closes
      await guestPage.getByTestId('dock-gallery').click();
      await expect(guestPage.getByTestId('memory-gallery')).toContainText(
        'Lighting the star'
      );
      await guestPage.getByTestId('back-to-globe-button').click();

      // 7. Share dialog & 4×6 table card QR render for contributor and never leak admin token
      await guestPage.getByTestId('dock-share').click();
      await guestPage.getByTestId('make-table-card-button').click();
      await expect(guestPage.getByTestId('table-card-qr-img')).toBeVisible();
      const guestHtml = await guestPage.content();
      const adminSecret = adminUrl.split('/').pop()!;
      expect(guestHtml).not.toContain(adminSecret);
      await guestPage.keyboard.press('Escape');
      await expect(guestPage.getByTestId('table-card-proof')).toBeHidden();

      // 8. Host refreshes and deletes photo permanently
      await hostPage.reload();
      await expect(hostPage.getByTestId('dock-gallery')).toContainText('1');
      await hostPage.getByTestId('open-host-panel-button').click();
      await hostPage
        .getByTestId('host-moderation-panel')
        .getByRole('button', { name: 'Delete photo permanently' })
        .click();
      await expect(hostPage.getByTestId('host-moderation-panel')).toContainText(
        'No photos added yet'
      );

      // 9. Guest reloads -> memory is gone; event is retained
      await guestPage.reload();
      await expect(guestPage.getByTestId('event-title-display')).toContainText(
        'Shared Family Christmas'
      );
      await expect(guestPage.getByTestId('dock-gallery')).toHaveCount(0);
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });
});
