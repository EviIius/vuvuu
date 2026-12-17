import type { MemoryRecord } from '@keepsake/shared';

export const SAMPLE_EVENT_PUBLIC_ID = 'demo_public_2026';
export const SAMPLE_DEMO_TOKEN = '__keepsake_public_demo__';

export type DemoPropAnchorId = 'gift' | 'window' | 'lantern' | 'ornament';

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
  /** Short friendly date label shown in the album and viewer for bundled examples. */
  displayDateLabel: string;
  /** Physical miniature prop inside the snow globe that owns this memory. */
  propAnchorId: DemoPropAnchorId;
  /** Accessible description of the actual image for screen readers. */
  imageAlt: string;
  /** Accessible hint connecting the album tile to its matching physical prop inside the globe. */
  propHint: string;
  /** Subject-centered CSS object-position for square album thumbnails. */
  thumbObjectPosition: string;
}

/**
 * Four original winter sample photographs bundled for the zero-setup public demo.
 * Strictly isolated from API requests and real shared events.
 * Each photo maps stably by ID to one physical miniature prop inside the globe.
 */
export const PUBLIC_SAMPLE_MEMORIES: readonly SampleMemoryRecord[] = [
  {
    id: 'sample_gift_wrapping',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'The last present',
    note: 'We ran out of ribbon before midnight. A sprig from the tree did the trick.',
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
    propAnchorId: 'gift',
    imageAlt: 'Hands wrapping a holiday gift in brown paper with twine and a fresh sprig of pine',
    propHint: 'Also found in the parcel under the tree.',
    thumbObjectPosition: '50% 52%',
  },
  {
    id: 'sample_baking_recipe',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'Gingerbread afternoon',
    note: 'The first tray came out a little dark. We ate those ourselves and saved the stars for everyone else.',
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
    propAnchorId: 'window',
    imageAlt: 'Rolled gingerbread dough, star cookie cutters, and flour on a wooden table by a winter kitchen window',
    propHint: 'Also found in the lit kitchen window.',
    thumbObjectPosition: '50% 56%',
  },
  {
    id: 'sample_snowy_porch',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'The light we left on',
    note: 'We left the lantern on so you’d know which steps to take. Your footprints were still there in the morning.',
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
    propAnchorId: 'lantern',
    imageAlt: 'Warm lantern light glowing across snow-covered wooden porch steps at dusk',
    propHint: 'Also found by the lantern beside the path.',
    thumbObjectPosition: '50% 50%',
  },
  {
    id: 'sample_tree_ornaments',
    eventPublicId: SAMPLE_EVENT_PUBLIC_ID,
    contributorAlias: null,
    caption: 'The old ornaments',
    note: 'Every December we unwrap this one first. It still has a little piece of last year’s tissue caught in the cap.',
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
    propAnchorId: 'ornament',
    imageAlt: 'Heirloom blown-glass and brass holiday ornaments resting on evergreen branches',
    propHint: 'Also found in the brass ornament on the tall fir.',
    thumbObjectPosition: '50% 48%',
  },
] as const;

export const DEMO_PROP_MEMORY_MAP: Readonly<Record<DemoPropAnchorId, string>> = {
  gift: 'sample_gift_wrapping',
  window: 'sample_baking_recipe',
  lantern: 'sample_snowy_porch',
  ornament: 'sample_tree_ornaments',
};

export function getPropAnchorForMemory(memoryId: string | null | undefined): DemoPropAnchorId | null {
  if (!memoryId) return null;
  const match = PUBLIC_SAMPLE_MEMORIES.find((m) => m.id === memoryId);
  return match ? match.propAnchorId : null;
}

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
