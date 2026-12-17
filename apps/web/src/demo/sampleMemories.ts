import type { MemoryRecord } from '@keepsake/shared';

export const SAMPLE_EVENT_PUBLIC_ID = 'demo_public_2026';
export const SAMPLE_DEMO_TOKEN = '__keepsake_public_demo__';

/**
 * Resolves a public static asset path cleanly under both `/` (dev/custom domain)
 * and `/vuvuu/` (GitHub Pages subpath).
 */
export function resolvePublicAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.replace(/^\/+/, '');
  return `${cleanBase}${cleanRel}`;
}

export interface SampleMemoryRecord extends MemoryRecord {
  isSample: true;
  /** Short friendly date label shown in the viewer for bundled examples. */
  displayDateLabel: string;
}

/**
 * Four original winter sample photographs bundled for the zero-setup public demo.
 * Strictly isolated from API requests and real shared events.
 * First item is revealed deterministically on the visitor's first demo shake.
 */
export const PUBLIC_SAMPLE_MEMORIES: readonly SampleMemoryRecord[] = [
  {
    id: 'sample_gift_wrapping',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'Wrapping gifts with twine and fresh pine',
    width: 1152,
    height: 864,
    mimeType: 'image/webp',
    byteSize: 106_000,
    createdAt: '2026-12-23T20:15:00.000Z',
    hidden: false,
    displayPath: 'samples/gift-wrapping-display.webp',
    thumbPath: 'samples/gift-wrapping-thumb.webp',
    isSample: true,
    displayDateLabel: 'Dec 23, 2026',
  },
  {
    id: 'sample_baking_recipe',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'Gingerbread dough by the frosted kitchen window',
    width: 864,
    height: 1152,
    mimeType: 'image/webp',
    byteSize: 91_000,
    createdAt: '2026-12-22T16:40:00.000Z',
    hidden: false,
    displayPath: 'samples/baking-recipe-display.webp',
    thumbPath: 'samples/baking-recipe-thumb.webp',
    isSample: true,
    displayDateLabel: 'Dec 22, 2026',
  },
  {
    id: 'sample_snowy_porch',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'Lantern light on the snow-covered front steps',
    width: 1152,
    height: 864,
    mimeType: 'image/webp',
    byteSize: 114_000,
    createdAt: '2026-12-24T17:30:00.000Z',
    hidden: false,
    displayPath: 'samples/snowy-porch-display.webp',
    thumbPath: 'samples/snowy-porch-thumb.webp',
    isSample: true,
    displayDateLabel: 'Dec 24, 2026',
  },
  {
    id: 'sample_tree_ornaments',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'Heirloom glass and brass ornaments at dusk',
    width: 1024,
    height: 1024,
    mimeType: 'image/webp',
    byteSize: 161_000,
    createdAt: '2026-12-24T21:05:00.000Z',
    hidden: false,
    displayPath: 'samples/tree-ornaments-display.webp',
    thumbPath: 'samples/tree-ornaments-thumb.webp',
    isSample: true,
    displayDateLabel: 'Dec 24, 2026',
  },
] as const;

export function isSampleMemory(
  memory: MemoryRecord | null | undefined
): memory is SampleMemoryRecord {
  return Boolean(
    memory &&
      (memory.eventPublicId === SAMPLE_EVENT_PUBLIC_ID ||
        memory.id.startsWith('sample_'))
  );
}

/** Preloads the first deterministic demo sample thumbnail right away so shake #1 never shows a blank card. */
export function preloadFirstSampleThumbnail(): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const first = PUBLIC_SAMPLE_MEMORIES[0];
  if (!first) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = resolvePublicAssetUrl(first.thumbPath);
}
