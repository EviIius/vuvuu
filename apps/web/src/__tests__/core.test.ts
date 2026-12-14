import type { MemoryRecord } from '@keepsake/shared';
import { describe, expect, it } from 'vitest';
import { formatMemoryAltText } from '../accessibility/hooks';
import { ShakeHeuristic } from '../motion/shakeDetector';
import {
  canTransition,
  isTransitionLocked,
  selectRandomMemory,
} from '../states/machine';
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
    expect(canTransition('globe-idle', 'gallery-transition')).toBe(true);
    expect(canTransition('gallery-transition', 'gallery')).toBe(true);

    // Conflicting transitions blocked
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

    // Resting phone (gravity ~9.81 m/s^2)
    expect(h.sample(0, 0, 9.81, true, 100)).toBe(false);
    // Gentle walking motion
    expect(h.sample(2, 1, 11.5, true, 200)).toBe(false);
    // First strong peak (delta ~16 m/s^2)
    expect(h.sample(16, 0, 0, false, 1000)).toBe(false);
    // Too close to first peak (same oscillation)
    expect(h.sample(17, 0, 0, false, 1050)).toBe(false);
    // Second distinct peak inside 650ms window -> triggers!
    expect(h.sample(18, 2, 0, false, 1250)).toBe(true);
    // Inside 1500ms cooldown -> suppressed
    expect(h.sample(20, 0, 0, false, 1600)).toBe(false);
    expect(h.sample(20, 0, 0, false, 1800)).toBe(false);
    // After cooldown -> can trigger again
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
