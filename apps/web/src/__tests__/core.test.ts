import type { MemoryRecord } from '@keepsake/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMemoryAltText } from '../accessibility/hooks';
import {
  loadTurnstileApi,
  resetTurnstileLoaderForTests,
} from '../backend/turnstile';
import {
  isSampleMemory,
  PUBLIC_SAMPLE_MEMORIES,
  resolvePublicAssetUrl,
} from '../demo/sampleMemories';
import {
  classifyPointerGesture,
  computeGlobeCameraFit,
} from '../experience/framing';
import { ShakeHeuristic } from '../motion/shakeDetector';
import {
  canTransition,
  drawFromShuffleBag,
  isTransitionLocked,
  selectRandomMemory,
} from '../states/machine';
import { getDprCapForQuality } from '../themes/registry';
import {
  calculateScaledDimensions,
  ImageProcessingError,
  validateSourceFile,
} from '../upload/imageProcessor';

const makeMemory = (
  id: string,
  overrides: Partial<MemoryRecord> = {}
): MemoryRecord => ({
  id,
  eventPublicId: 'evt_test1234',
  contributorAlias: null,
  caption: null,
  note: null,
  width: 1200,
  height: 900,
  mimeType: 'image/webp',
  byteSize: 120_000,
  createdAt: '2026-12-24T20:14:00.000Z',
  hidden: false,
  displayPath: `/v1/media/${id}/display`,
  thumbPath: `/v1/media/${id}/thumb`,
  ...overrides,
});

describe('experience state machine', () => {
  it('allows valid choreography transitions and blocks conflicting ones', () => {
    expect(canTransition('globe-idle', 'shuffling')).toBe(true);
    expect(canTransition('shuffling', 'memory-reveal')).toBe(true);
    expect(canTransition('globe-idle', 'gallery')).toBe(true);
    expect(canTransition('gallery', 'slideshow')).toBe(true);
    expect(canTransition('slideshow', 'gallery')).toBe(true);

    expect(canTransition('uploading', 'shuffling')).toBe(false);
    expect(canTransition('gallery-transition', 'upload-select')).toBe(false);
    expect(canTransition('memory-arrival', 'share-transition')).toBe(false);
  });

  it('locks high-motion transitions while animating or uploading', () => {
    expect(isTransitionLocked('uploading')).toBe(true);
    expect(isTransitionLocked('shuffling')).toBe(true);
    expect(isTransitionLocked('memory-arrival')).toBe(true);
    expect(isTransitionLocked('gallery-transition')).toBe(true);
    expect(isTransitionLocked('globe-idle')).toBe(false);
    expect(isTransitionLocked('gallery')).toBe(false);
  });
});

describe('selectRandomMemory', () => {
  it('returns null when no visible memories exist', () => {
    expect(selectRandomMemory([])).toBeNull();
    expect(selectRandomMemory([makeMemory('m1', { hidden: true })])).toBeNull();
  });

  it('avoids immediate repeat when multiple visible memories exist', () => {
    const list = [makeMemory('m1'), makeMemory('m2')];
    for (let i = 0; i < 10; i += 1) {
      const picked = selectRandomMemory(list, 'm1', () => i / 10);
      expect(picked?.id).toBe('m2');
    }
  });

  it('returns the sole visible memory if only one exists', () => {
    const list = [makeMemory('m1'), makeMemory('m2', { hidden: true })];
    expect(selectRandomMemory(list, 'm1')?.id).toBe('m1');
  });
});

describe('drawFromShuffleBag', () => {
  it('supports deterministic first pick and exhausts all remaining items without consecutive repeats', () => {
    const list = [
      makeMemory('m1'),
      makeMemory('m2'),
      makeMemory('m3'),
      makeMemory('m4'),
    ];

    let bag: string[] = [];
    let lastId: string | null = null;
    const seenFirstRound: string[] = [];

    for (let round = 0; round < 12; round += 1) {
      const res = drawFromShuffleBag(list, bag, {
        lastId,
        deterministicFirstId: round === 0 ? 'm1' : null,
        rng: () => ((round * 37) % 100) / 100,
      });
      expect(res.chosen).not.toBeNull();
      if (round === 0) {
        expect(res.chosen!.id).toBe('m1');
      } else {
        expect(res.chosen!.id).not.toBe(lastId);
      }
      if (round < 4) {
        seenFirstRound.push(res.chosen!.id);
      }
      lastId = res.chosen!.id;
      bag = res.nextBag;
    }

    expect(new Set(seenFirstRound).size).toBe(4);
  });

  it('rebalances cleanly when memories are deleted or hidden and handles 1-photo / 0-photo cases', () => {
    const remaining = [makeMemory('m3')];
    const res = drawFromShuffleBag(remaining, ['m1', 'm2'], { lastId: 'm3' });
    expect(res.chosen?.id).toBe('m3');
    expect(res.nextBag).toEqual([]);

    const empty = drawFromShuffleBag([makeMemory('m1', { hidden: true })], ['m1']);
    expect(empty.chosen).toBeNull();
    expect(empty.nextBag).toEqual([]);
  });
});

describe('responsive camera framing & pointer gesture math', () => {
  it('fits the complete snow globe and walnut foot with ~1.16D ratio and bottom shadow room across all 6 calibration viewports', () => {
    const cases: Array<[number, number]> = [
      [640, 680], // 1440x900 stage
      [560, 560], // 1280x720 stage
      [560, 586], // 768x1024 stage
      [360, 410], // 390x844 stage
      [292, 286], // 320x568 stage
      [320, 284], // 844x390 landscape stage
    ];

    for (const [w, h] of cases) {
      const fit = computeGlobeCameraFit(w, h);
      expect(fit.defaultYaw).toBe(0);
      expect(fit.distance).toBeGreaterThan(4.5);
      expect(fit.heightToDiameterRatio).toBeGreaterThan(1.13);
      expect(fit.heightToDiameterRatio).toBeLessThan(1.19);
      // Guaranteed bottom shadow clearance below lowest solid walnut foot curve
      expect(h - fit.footBottomPx).toBeGreaterThanOrEqual(20);
      expect(fit.glassTopPx).toBeGreaterThanOrEqual(7);
      expect(fit.projectedWidthFraction).toBeLessThanOrEqual(0.95);
    }
  });

  it('requires 8px travel before dragging and yields vertical touch swipes to page scrolling', () => {
    expect(classifyPointerGesture(4, 3, 'touch')).toBe('undecided');
    expect(classifyPointerGesture(5, 2, 'mouse')).toBe('undecided');
    expect(classifyPointerGesture(24, 6, 'touch')).toBe('rotate');
    expect(classifyPointerGesture(4, 24, 'touch')).toBe('scroll');
    expect(classifyPointerGesture(2, 16, 'mouse')).toBe('rotate');
  });
});

describe('public demo sample memories & DPR quality budgets', () => {
  it('bundles isolated multi-aspect winter samples with safe public asset URLs', () => {
    expect(PUBLIC_SAMPLE_MEMORIES.length).toBeGreaterThanOrEqual(3);
    expect(PUBLIC_SAMPLE_MEMORIES.length).toBeLessThanOrEqual(5);

    const shapes = new Set(
      PUBLIC_SAMPLE_MEMORIES.map((m) =>
        m.width > m.height ? 'landscape' : m.height > m.width ? 'portrait' : 'square'
      )
    );
    expect(shapes.has('landscape')).toBe(true);
    expect(shapes.has('portrait')).toBe(true);
    expect(shapes.has('square')).toBe(true);

    for (const sample of PUBLIC_SAMPLE_MEMORIES) {
      expect(isSampleMemory(sample)).toBe(true);
      expect(resolvePublicAssetUrl(sample.thumbPath)).toContain('samples/');
    }
    expect(isSampleMemory(makeMemory('real_mem'))).toBe(false);
  });

  it('caps DPR conservatively per quality tier', () => {
    expect(getDprCapForQuality('high')).toBeLessThanOrEqual(1.75);
    expect(getDprCapForQuality('medium')).toBeLessThanOrEqual(1.4);
    expect(getDprCapForQuality('low')).toBeLessThanOrEqual(1.0);
  });
});

describe('Turnstile loader resilience', () => {
  afterEach(() => {
    resetTurnstileLoaderForTests();
    delete window.turnstile;
    document
      .querySelectorAll('script[data-keepsake-turnstile="true"]')
      .forEach((n) => n.remove());
  });

  it('resolves immediately when window.turnstile is already ready', async () => {
    const fakeRender = vi.fn(() => 'w_1');
    window.turnstile = {
      render: fakeRender,
      ready: (cb) => cb(),
    };

    const api = await loadTurnstileApi();
    expect(api.render).toBe(fakeRender);
  });

  it('rejects cleanly on timeout so the UI shows Retry verification without hanging', async () => {
    await expect(loadTurnstileApi({ timeoutMs: 40 })).rejects.toThrow(
      /timed out/i
    );
  });
});

describe('image processor dimensions & validation', () => {
  it('scales landscape and portrait photos preserving aspect ratio without upscaling', () => {
    expect(calculateScaledDimensions(4000, 3000, 1600)).toEqual({
      width: 1600,
      height: 1200,
    });
    expect(calculateScaledDimensions(1500, 3000, 512)).toEqual({
      width: 256,
      height: 512,
    });
    expect(calculateScaledDimensions(800, 600, 1600)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('rejects oversized or empty files before decode', () => {
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
    expect(() => validateSourceFile(empty)).toThrow(ImageProcessingError);

    const bigBytes = new Uint8Array(26 * 1024 * 1024);
    const huge = new File([bigBytes], 'huge.jpg', { type: 'image/jpeg' });
    expect(() => validateSourceFile(huge)).toThrow(ImageProcessingError);
  });
});

describe('ShakeHeuristic', () => {
  it('ignores resting gravity and single bumps, fires on two peaks in window, respects cooldown', () => {
    const h = new ShakeHeuristic({
      peakThreshold: 14,
      requiredPeaks: 2,
      windowMs: 650,
      minPeakGapMs: 110,
      cooldownMs: 1500,
    });

    expect(h.sample(0, 0, 9.81, true, 100)).toBe(false);
    expect(h.sample(2, 1, 11.5, true, 200)).toBe(false);
    expect(h.sample(16, 0, 0, false, 1000)).toBe(false);
    expect(h.sample(17, 0, 0, false, 1050)).toBe(false);
    expect(h.sample(18, 2, 0, false, 1250)).toBe(true);
    expect(h.sample(20, 0, 0, false, 1600)).toBe(false);
    expect(h.sample(20, 0, 0, false, 1800)).toBe(false);
    expect(h.sample(18, 0, 0, false, 3000)).toBe(false);
    expect(h.sample(18, 0, 0, false, 3250)).toBe(true);
  });
});

describe('formatMemoryAltText', () => {
  it('uses caption + alias when present and falls back to timestamped description', () => {
    expect(
      formatMemoryAltText(
        makeMemory('m1', { caption: 'Tree lighting', contributorAlias: 'Sam' })
      )
    ).toBe('Tree lighting — shared by Sam');

    const fallback = formatMemoryAltText(makeMemory('m2'));
    expect(fallback.startsWith('Memory added ')).toBe(true);
  });
});
