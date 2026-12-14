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
    'share-transition',
    'archive-transition',
    'error',
    'boot',
  ],
  'upload-select': ['globe-idle', 'upload-processing', 'error'],
  'upload-processing': ['uploading', 'upload-select', 'globe-idle', 'error'],
  uploading: ['memory-arrival', 'upload-select', 'globe-idle', 'error'],
  'memory-arrival': ['globe-idle', 'memory-reveal'],
  shuffling: ['memory-reveal', 'globe-idle'],
  'memory-reveal': ['globe-idle', 'gallery', 'shuffling'],
  'gallery-transition': ['gallery', 'globe-idle'],
  gallery: ['gallery-transition', 'globe-idle', 'memory-reveal', 'upload-select', 'share-transition', 'archive-transition'],
  'share-transition': ['share', 'globe-idle'],
  share: ['share-transition', 'globe-idle', 'gallery-transition'],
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
