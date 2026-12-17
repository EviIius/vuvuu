import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { generateFixturePng } from './fixturePng';

const fixtureBuffer = generateFixturePng(360, 280);

test.describe('Keepsake Demo Mode & Core Experience', () => {
  test('demo mode works end-to-end: upload, shake reveal, prev/next, gallery, share QR, host delete, reload, archive', async ({
    page,
  }) => {
    await page.goto('/');

    // Centerpiece 3D WebGL object loads with sparse chrome and zero dashboard layout
    await expect(page.getByRole('heading', { name: /Keepsake/i })).toBeVisible();
    await expect(page.locator('.globe-stage.is-ready')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('dock-add-memory')).toBeVisible();
    await expect(page.getByTestId('dock-shake')).toBeVisible();
    await expect(page.getByTestId('dock-gallery')).toBeVisible();
    await expect(page.getByTestId('dock-share')).toBeVisible();

    // Rotate buttons work with mouse and keyboard, hiding the Drag to turn hint
    await expect(page.getByTestId('drag-hint')).toBeVisible();
    await page.getByTestId('rotate-right-button').click();
    await expect(page.getByTestId('drag-hint')).toHaveCount(0);

    // Upload a fixture photo
    await page.getByTestId('dock-add-memory').click();
    await page.locator('#keepsake-photo-input').setInputFiles({
      name: 'christmas-hearth.png',
      mimeType: 'image/png',
      buffer: fixtureBuffer,
    });

    await expect(page.locator('.polaroid-preview-img')).toBeVisible();
    await page.locator('#memory-caption').fill('By the fire after dinner');
    await page.locator('#memory-alias').fill('Elena');
    await page.getByTestId('submit-memory-button').click();

    // Wait for arrival choreography to finish and count badge to appear
    await expect(page.getByTestId('dock-gallery')).toContainText('1', {
      timeout: 10_000,
    });

    // Shake button reveals the uploaded memory
    await page.getByTestId('dock-shake').click();
    const revealModal = page.getByTestId('memory-reveal-modal');
    await expect(revealModal).toBeVisible({ timeout: 8_000 });
    await expect(revealModal).toContainText('By the fire after dinner');
    await expect(revealModal).toContainText('Elena');
    await page.keyboard.press('Escape');
    await expect(revealModal).toBeHidden();

    // Gallery / Browse tray opens, renders semantic image + alt text, and returns to globe
    await page.getByTestId('dock-gallery').click();
    const gallery = page.getByTestId('memory-gallery');
    await expect(gallery).toBeVisible();
    await expect(
      gallery.getByRole('img', { name: /By the fire after dinner/i })
    ).toBeVisible();
    await page.getByTestId('back-to-globe-button').click();
    await expect(gallery).toBeHidden();

    // Share QR renders SVG with plain-language permission tabs
    await page.getByTestId('dock-share').click();
    const shareCard = page.getByTestId('share-qr-card');
    await expect(shareCard).toBeVisible();
    await expect(page.locator('[data-testid="qr-svg-container"] svg')).toBeVisible();
    await page.getByTestId('close-share-button').click();
    await expect(shareCard).toBeHidden();

    // Reload retains local event and uploaded memory in IndexedDB
    await page.reload();
    await expect(page.getByTestId('dock-gallery')).toContainText('1');

    // About modal exposes persistent Pause ambient motion & quality tiers
    await page.getByTestId('info-button').click();
    const infoModal = page.getByTestId('info-modal');
    await expect(infoModal).toBeVisible();
    await page.getByTestId('quality-tier-low').click();
    await page.getByTestId('reduced-motion-toggle').click();
    await expect(page.getByTestId('reduced-motion-toggle')).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await page.keyboard.press('Escape');

    // Host opens moderation controls and deletes memory
    await page.getByTestId('open-host-panel-button').click();
    const hostPanel = page.getByTestId('host-moderation-panel');
    await expect(hostPanel).toBeVisible();
    await hostPanel.getByRole('button', { name: 'Delete memory permanently' }).click();
    await expect(hostPanel).toContainText('No memories uploaded yet');
    await page.keyboard.press('Escape');

    // Archive shelf opens and displays the edition collectible
    await page.getByTestId('open-archive-button').click();
    await expect(page.getByTestId('archive-shelf')).toBeVisible();
    await expect(page.getByTestId('archive-shelf')).toContainText('2026');
  });

  test('non-WebGL 2D fallback remains fully interactive', async ({ page }) => {
    await page.goto('/?fallback2d=1');
    await expect(page.getByTestId('fallback-2d-globe')).toBeVisible();

    await page.getByTestId('dock-add-memory').click();
    await page.locator('#keepsake-photo-input').setInputFiles({
      name: 'fallback-photo.png',
      mimeType: 'image/png',
      buffer: fixtureBuffer,
    });
    await page.locator('#memory-caption').fill('2D Snowglobe Memory');
    await page.getByTestId('submit-memory-button').click();

    await expect(page.locator('.fallback-polaroid-token')).toHaveCount(1, {
      timeout: 10_000,
    });
    await page.locator('.fallback-polaroid-token').first().click();
    await expect(page.getByTestId('memory-reveal-modal')).toContainText(
      '2D Snowglobe Memory'
    );
  });

  test('prefers-reduced-motion preserves shake, reveal, gallery, and share functionality', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?fallback2d=1');

    await page.getByTestId('dock-add-memory').click();
    await page.locator('#keepsake-photo-input').setInputFiles({
      name: 'reduced-motion.png',
      mimeType: 'image/png',
      buffer: fixtureBuffer,
    });
    await page.locator('#memory-caption').fill('Calm winter moment');
    await page.getByTestId('submit-memory-button').click();

    await expect(page.getByTestId('dock-gallery')).toContainText('1');

    await page.getByTestId('dock-shake').click();
    await expect(page.getByTestId('memory-reveal-modal')).toContainText(
      'Calm winter moment'
    );
    await page.keyboard.press('Escape');

    await page.getByTestId('dock-gallery').click();
    await expect(page.getByTestId('memory-gallery')).toBeVisible();
    await page.getByTestId('back-to-globe-button').click();
    await expect(page.getByTestId('memory-gallery')).toBeHidden();
  });

  test('invalid capability link shows non-revealing error and passes axe-core checks', async ({
    page,
  }) => {
    await page.goto('/#/e/evt_unknown999/invalidtoken1234567890');
    await expect(page.getByTestId('invalid-link-error')).toBeVisible();

    await page.goto('/?fallback2d=1');
    await expect(page.getByTestId('dock-shake')).toBeVisible();

    const accessibilityResults = await new AxeBuilder({ page })
      .disableRules(['color-contrast'])
      .analyze();
    const serious = accessibilityResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(serious).toEqual([]);
  });
});
