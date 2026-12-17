import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { generateFixturePng } from './fixturePng';

const landscapeFixture = generateFixturePng(360, 270);
const portraitFixture = generateFixturePng(270, 360);
const corruptedFixture = Buffer.from('not-a-valid-png-image-payload');

test.describe('Keepsake Warm Daylight Redesign — Full E2E Suite', () => {
  test('live 3D WebGL snow globe renders cleanly and supports turn arrows + Front view reset', async ({
    page,
  }) => {
    await page.goto('/');

    // Centerpiece 3D WebGL snow globe loads with Warm Daylight styling
    await expect(page.getByTestId('event-title-display')).toBeVisible();
    await expect(page.locator('.globe-stage.is-ready')).toBeVisible({
      timeout: 30_000,
    });

    // Turn arrows switch "Drag to turn" -> functional "Front view" reset and restore cleanly
    await expect(page.getByTestId('drag-hint')).toBeVisible();
    await page.getByTestId('rotate-right-button').click();
    await expect(page.getByTestId('front-view-button')).toBeVisible();
    await page.getByTestId('front-view-button').click();
    await expect(page.getByTestId('drag-hint')).toBeVisible({ timeout: 8_000 });
  });

  test('complete local gathering workflow: mixed multi-file upload, shake, back-of-print note edit, album, slideshow, share table card, guest preview, and host controls', async ({
    page,
  }) => {
    await page.goto('/?fallback2d=1');
    await expect(page.getByTestId('event-title-display')).toBeVisible();

    // Multi-file batch upload with 1 landscape, 1 portrait, and 1 corrupted file (Section 15)
    await page.getByTestId('dock-add-memory').click();
    await expect(page.getByTestId('upload-sheet-dialog')).toBeVisible();
    await page.locator('#keepsake-photo-input').setInputFiles([
      {
        name: 'front-steps-landscape.png',
        mimeType: 'image/png',
        buffer: landscapeFixture,
      },
      {
        name: 'kitchen-portrait.png',
        mimeType: 'image/png',
        buffer: portraitFixture,
      },
      {
        name: 'corrupted-file.png',
        mimeType: 'image/png',
        buffer: corruptedFixture,
      },
    ]);

    await expect(page.getByTestId('upload-review-row')).toHaveCount(3);
    // Two valid rows become Ready while corrupted row stays flagged Needs attention
    await expect(
      page.locator('[data-testid="upload-review-row"][data-status="ready"]')
    ).toHaveCount(2, { timeout: 10_000 });
    await expect(
      page.locator('[data-testid="upload-review-row"][data-status="invalid"]')
    ).toHaveCount(1);

    // Fill individual captions on the 2 valid rows
    await page
      .getByLabel('Caption for front-steps-landscape.png')
      .fill('By the fire after dinner');
    await page
      .getByLabel('Caption for kitchen-portrait.png')
      .fill('Gingerbread on the counter');
    await page.locator('#memory-alias').fill('Elena');

    // Submit adds the 2 valid photos cleanly
    await page.getByTestId('submit-memory-button').click();
    await expect(page.getByTestId('upload-view-photos-button')).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId('upload-back-to-globe-button').click();

    await expect(page.getByTestId('dock-gallery')).toContainText('See 2 photos');

    // Shake reveals a photo inside the fit-to-photo paper print viewer (no black letterbox bars!)
    await page.getByTestId('dock-shake').click();
    const revealModal = page.getByTestId('memory-reveal-modal');
    await expect(revealModal).toBeVisible({ timeout: 8_000 });

    // Flip to back of print & save a personal note (Section 17)
    await page.getByTestId('viewer-flip-button').click();
    await expect(page.getByTestId('viewer-print-back')).toBeVisible();
    await page
      .getByTestId('print-note-textarea')
      .fill('We stayed up wrapping presents until midnight.');
    await page.getByTestId('save-note-button').click();
    await expect(page.getByTestId('viewer-print-back')).toContainText(
      'We stayed up wrapping presents until midnight.'
    );
    // Flip back to photo front
    await page.getByTestId('viewer-flip-button').click();
    await expect(page.getByTestId('viewer-paper-print')).toHaveAttribute(
      'data-face',
      'front'
    );
    await page.keyboard.press('Escape');
    await expect(revealModal).toBeHidden();

    // Open warm paper album & start Gathering Slideshow (Section 19)
    await page.getByTestId('dock-gallery').click();
    const gallery = page.getByTestId('memory-gallery');
    await expect(gallery).toBeVisible();
    await expect(gallery).toContainText('By the fire after dinner');
    await expect(gallery).toContainText('Gingerbread on the counter');

    await page.getByTestId('play-slideshow-button').click();
    const slideshow = page.getByTestId('slideshow-overlay');
    await expect(slideshow).toBeVisible();
    await expect(slideshow).toContainText('1 of 2');
    // Private back-of-print note must NEVER appear in public gathering slideshow!
    await expect(slideshow).not.toContainText(
      'We stayed up wrapping presents until midnight.'
    );
    await page.getByTestId('slideshow-play-pause-button').click();
    await page.getByTestId('slideshow-next-button').click();
    await expect(slideshow).toContainText('2 of 2');
    await page.getByTestId('end-slideshow-button').click();
    await expect(slideshow).toBeHidden();
    await expect(gallery).toBeVisible();
    await page.getByTestId('back-to-globe-button').click();

    // Share dialog: starts on least-privileged view-only role, opens 4×6 Table Card QR, and Preview as guest (Section 18)
    await page.getByTestId('dock-share').click();
    const shareCard = page.getByTestId('share-qr-card');
    await expect(shareCard).toBeVisible();
    await expect(
      page.locator('[data-testid="share-role-view"] input')
    ).toBeChecked();

    // Open printable 4×6 table card proof with locally rendered QR
    await page.getByTestId('make-table-card-button').click();
    await expect(page.getByTestId('table-card-proof')).toBeVisible();
    await expect(page.getByTestId('table-card-qr-img')).toBeVisible();
    await page.getByRole('button', { name: 'Back to share', exact: true }).click();

    // Preview as guest hides owner controls and shows Guest preview exit banner
    await page.getByTestId('preview-as-guest-button').click();
    await expect(page.getByTestId('guest-preview-banner')).toBeVisible();
    await expect(page.getByTestId('open-host-panel-button')).toHaveCount(0);
    await page.getByTestId('exit-guest-preview-button').click();
    await expect(page.getByTestId('open-host-panel-button')).toBeVisible();

    // Reload retains IndexedDB photos and notes
    await page.reload();
    await expect(page.getByTestId('dock-gallery')).toContainText('See 2 photos');

    // About Keepsake: Visual detail native radio group + positive Ambient motion On/Off switch (Section 10)
    await page.getByTestId('info-button').click();
    await expect(page.getByTestId('info-modal')).toBeVisible();
    await page.getByTestId('quality-tier-low').click();
    await expect(page.getByTestId('reduced-motion-toggle')).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await page.getByTestId('reduced-motion-toggle').click();
    await expect(page.getByTestId('reduced-motion-toggle')).toHaveAttribute(
      'aria-checked',
      'false'
    );
    await page.keyboard.press('Escape');

    // Create a new globe with a gift message + folded paper preview (Section 14)
    await page.getByTestId('open-host-panel-button').click();
    await expect(page.getByTestId('host-moderation-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Create another year' }).click();
    await expect(page.getByTestId('create-event-modal')).toBeVisible();
    await page.locator('#event-title-input').fill("Christmas Eve at Nana's");
    await page.getByTestId('gift-message-disclosure').click();
    await page.getByTestId('gift-recipient-input').fill('Nana');
    await page
      .getByTestId('gift-message-input')
      .fill('For every snowy walk home.');
    await page.getByTestId('gift-signature-input').fill('Love, Liv and Sam');
    await page.getByTestId('preview-gift-message-button').click();
    await expect(page.getByTestId('gift-tag-paper')).toContainText('Nana');
    await page.getByTestId('back-to-editing-gift-button').click();
    await page.getByTestId('submit-create-event').click();
    await page.getByTestId('done-creating-event').click();

    // Newly created globe shows gathering title & "Read the gift note" folded paper trigger
    await expect(page.getByTestId('event-title-display')).toContainText(
      "Christmas Eve at Nana's"
    );
    await page.getByTestId('read-gift-note-button').click();
    await expect(page.getByTestId('gift-note-modal')).toContainText(
      'For every snowy walk home.'
    );
    await page.keyboard.press('Escape');
  });

  test('static non-WebGL fallback and reduced motion remain fully accessible and pass axe-core', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?fallback2d=1');
    await expect(page.getByTestId('fallback-2d-globe')).toBeVisible();
    // Inactive rotation arrows are suppressed in static mode (Section 6)
    await expect(page.getByTestId('rotate-left-button')).toHaveCount(0);

    await page.getByTestId('dock-add-memory').click();
    await page.locator('#keepsake-photo-input').setInputFiles({
      name: 'calm-moment.png',
      mimeType: 'image/png',
      buffer: landscapeFixture,
    });
    await expect(
      page.locator('[data-testid="upload-review-row"][data-status="ready"]')
    ).toHaveCount(1, { timeout: 8_000 });
    await page
      .getByLabel('Caption for calm-moment.png')
      .fill('Calm winter moment');
    await page.getByTestId('submit-memory-button').click();
    await page.getByTestId('upload-back-to-globe-button').click();

    await page.getByTestId('dock-shake').click();
    await expect(page.getByTestId('memory-reveal-modal')).toContainText(
      'Calm winter moment'
    );
    await page.keyboard.press('Escape');

    // Run axe-core including full color-contrast audit on the warm daylight surface!
    const accessibilityResults = await new AxeBuilder({ page }).analyze();
    const serious = accessibilityResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(serious).toEqual([]);
  });

  test('invalid capability link shows concise non-revealing recovery screen', async ({
    page,
  }) => {
    await page.goto('/#/e/evt_unknown999/invalidtoken1234567890');
    await expect(page.getByTestId('invalid-link-error')).toBeVisible();
    await expect(page.getByTestId('invalid-link-error')).toContainText(
      'Return to Keepsake'
    );
  });
});
