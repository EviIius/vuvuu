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
const fixtureBuffer = generateFixturePng(320, 240);

let apiServer: Server;
let viteServer: ViteDevServer;

test.describe('Keepsake Shared Mode Multi-Context E2E (Host + Contributor)', () => {
  test.beforeAll(async () => {
    const { env } = createTestEnv({
      ALLOWED_ORIGINS: `http://127.0.0.1:${WEB_SHARED_PORT}`,
    });
    const worker = createWorkerApp({
      verifyTurnstile: async () => true,
    });

    // Bridge Node HTTP server -> real Cloudflare Worker fetch() handler
    apiServer = createServer(async (req, res) => {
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

    // Launch a dedicated Vite dev server configured for Shared Mode pointing to our local Worker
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
  });

  test.afterAll(async () => {
    await viteServer?.close();
    await new Promise<void>((resolveClose) => apiServer?.close(() => resolveClose()));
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

      // 2. Guest opens contributor link in second isolated browser context (no account, no host controls!)
      const guestUrlWithFallback = contributorUrl.replace(
        '/#/',
        '/?fallback2d=1#/'
      );
      await guestPage.goto(guestUrlWithFallback);
      await expect(guestPage.getByTestId('event-title-display')).toContainText(
        'Shared Family Christmas'
      );
      await expect(guestPage.getByTestId('open-host-panel-button')).toHaveCount(0);

      // 3. Guest uploads fixture photo
      await guestPage.getByTestId('dock-add-memory').click();
      await guestPage.locator('#keepsake-photo-input').setInputFiles({
        name: 'shared-tree.png',
        mimeType: 'image/png',
        buffer: fixtureBuffer,
      });
      await guestPage.locator('#memory-caption').fill('Lighting the star');
      await guestPage.locator('#memory-alias').fill('Uncle Leo');
      await guestPage.getByTestId('submit-memory-button').click();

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

      // 6. Gallery opens and closes
      await guestPage.getByTestId('dock-gallery').click();
      await expect(guestPage.getByTestId('memory-gallery')).toContainText(
        'Lighting the star'
      );
      await guestPage.getByTestId('back-to-globe-button').click();

      // 7. Share QR renders for contributor (and never leaks admin token)
      await guestPage.getByTestId('dock-share').click();
      await expect(
        guestPage.locator('[data-testid="qr-svg-container"] svg')
      ).toBeVisible();
      const guestHtml = await guestPage.content();
      const adminSecret = adminUrl.split('/').pop()!;
      expect(guestHtml).not.toContain(adminSecret);
      await guestPage.getByTestId('close-share-button').click();

      // 8. Host refreshes and deletes memory
      await hostPage.reload();
      await expect(hostPage.getByTestId('dock-gallery')).toContainText('1');
      await hostPage.getByTestId('open-host-panel-button').click();
      await hostPage
        .getByTestId('host-moderation-panel')
        .getByRole('button', { name: 'Delete memory permanently' })
        .click();
      await expect(hostPage.getByTestId('host-moderation-panel')).toContainText(
        'No memories uploaded yet'
      );

      // 9. Guest reloads -> memory is gone; event is retained
      await guestPage.reload();
      await expect(guestPage.getByTestId('event-title-display')).toContainText(
        'Shared Family Christmas'
      );
      await guestPage.getByTestId('dock-gallery').click();
      await expect(guestPage.getByTestId('memory-gallery')).toContainText(
        'No memories placed yet'
      );
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });
});
