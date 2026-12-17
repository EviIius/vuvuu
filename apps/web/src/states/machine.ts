import type { MemoryRecord } from '@keepsake/shared';

export type ExperienceState =
  | 'boot'
  | 'globe-idle'
  | 'upload-select'
  | 'upload-processing'
  | 'uploading'
  | 'memory-arrival'
  | 'shuffling'
  | 'memory-reveal'
  | 'gallery-transition'
  | 'gallery'
  | 'slideshow'
  | 'share-transition'
  | 'share'
  | 'archive-transition'
  | 'archive'
  | 'error';

const ALLOWED_TRANSITIONS: Record<ExperienceState, readonly ExperienceState[]> = {
  boot: ['globe-idle', 'archive', 'error'],
  'globe-idle': [
    'upload-select',
    'shuffling',
    'memory-reveal',
    'gallery-transition',
    'gallery',
    'share-transition',
    'share',
    'archive-transition',
    'archive',
    'error',
    'boot',
  ],
  'upload-select': ['globe-idle', 'upload-processing', 'gallery', 'error'],
  'upload-processing': ['uploading', 'upload-select', 'globe-idle', 'error'],
  uploading: ['memory-arrival', 'upload-select', 'globe-idle', 'gallery', 'error'],
  'memory-arrival': ['globe-idle', 'memory-reveal', 'gallery'],
  shuffling: ['memory-reveal', 'globe-idle'],
  'memory-reveal': ['globe-idle', 'gallery', 'shuffling'],
  'gallery-transition': ['gallery', 'globe-idle'],
  gallery: [
    'gallery-transition',
    'globe-idle',
    'memory-reveal',
    'slideshow',
    'upload-select',
    'share-transition',
    'share',
    'archive-transition',
    'archive',
  ],
  slideshow: ['gallery', 'globe-idle'],
  'share-transition': ['share', 'globe-idle'],
  share: ['share-transition', 'globe-idle', 'gallery-transition', 'gallery'],
  'archive-transition': ['archive', 'globe-idle'],
  archive: ['archive-transition', 'globe-idle', 'boot', 'error'],
  error: ['boot', 'globe-idle', 'archive'],
};

export function canTransition(
  from: ExperienceState,
  to: ExperienceState
): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * States during which conflicting high-motion transitions (like shake) are locked.
 */
export function isTransitionLocked(state: ExperienceState): boolean {
  return (
    state === 'boot' ||
    state === 'upload-processing' ||
    state === 'uploading' ||
    state === 'memory-arrival' ||
    state === 'shuffling' ||
    state === 'gallery-transition' ||
    state === 'share-transition' ||
    state === 'archive-transition'
  );
}

/**
 * Selects a random visible active memory, avoiding immediate repeats when multiple exist.
 */
export function selectRandomMemory(
  memories: readonly MemoryRecord[],
  previousId?: string | null,
  rng: () => number = Math.random
): MemoryRecord | null {
  const visible = memories.filter((m) => !m.hidden);
  if (visible.length === 0) return null;
  if (visible.length === 1) return visible[0]!;

  const candidates = previousId
    ? visible.filter((m) => m.id !== previousId)
    : visible;
  const pool = candidates.length > 0 ? candidates : visible;
  const clampedRng = Math.min(0.999999999, Math.max(0, rng()));
  const idx = Math.floor(clampedRng * pool.length);
  return pool[idx] ?? pool[0]!;
}

export interface ShuffleBagResult {
  chosen: MemoryRecord | null;
  nextBag: string[];
}

function fisherYatesShuffle(ids: string[], rng: () => number): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const clamped = Math.min(0.999999999, Math.max(0, rng()));
    const j = Math.floor(clamped * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Session shuffle bag for Shake reveals:
 * - Rebalances cleanly whenever visible memories are added, hidden, or deleted.
 * - Supports deterministic first pick (e.g. first public demo shake).
 * - Guarantees zero consecutive repeats across refills when 2+ eligible memories exist.
 * - Handles the 0-photo and 1-photo cases gracefully.
 */
export function drawFromShuffleBag(
  memories: readonly MemoryRecord[],
  currentBag: readonly string[],
  options?: {
    lastId?: string | null;
    deterministicFirstId?: string | null;
    rng?: () => number;
  }
): ShuffleBagResult {
  const rng = options?.rng ?? Math.random;
  const visible = memories.filter((m) => !m.hidden);
  if (visible.length === 0) {
    return { chosen: null, nextBag: [] };
  }
  if (visible.length === 1) {
    return { chosen: visible[0]!, nextBag: [] };
  }

  const byId = new Map(visible.map((m) => [m.id, m]));
  const visibleIds = visible.map((m) => m.id);

  // Deterministic first demo pick so first impression is always reviewable and consistent
  if (options?.deterministicFirstId && byId.has(options.deterministicFirstId)) {
    const chosen = byId.get(options.deterministicFirstId)!;
    const remaining = fisherYatesShuffle(
      visibleIds.filter((id) => id !== chosen.id),
      rng
    );
    return { chosen, nextBag: remaining };
  }

  // Keep only still-eligible IDs in the bag
  let bag = currentBag.filter((id) => byId.has(id));

  // Refill & shuffle when exhausted
  if (bag.length === 0) {
    bag = fisherYatesShuffle(visibleIds, rng);
    // Avoid immediate consecutive repeat across bag boundary
    if (options?.lastId && bag.length > 1 && bag[0] === options.lastId) {
      const swapIdx = 1 + Math.floor(Math.min(0.999999, Math.max(0, rng())) * (bag.length - 1));
      const tmp = bag[0]!;
      bag[0] = bag[swapIdx]!;
      bag[swapIdx] = tmp;
    }
  } else if (options?.lastId && bag.length > 1 && bag[0] === options.lastId) {
    // If deletions caused top of bag to match last shown photo, rotate it back
    const first = bag.shift()!;
    bag.push(first);
  }

  const nextId = bag.shift()!;
  return {
    chosen: byId.get(nextId) ?? visible[0]!,
    nextBag: bag,
  };
}
