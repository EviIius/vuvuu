import {
  buildArchiveEventHash,
  buildArchiveHash,
  buildManageHash,
  parseHashRoute,
  type ArchiveResponse,
  type CreateEventRequest,
  type CreateEventResponse,
  type EventRecord,
  type MemoryRecord,
  type ParsedRoute,
  type PatchEventRequest,
  type RuntimeMode,
} from '@keepsake/shared';
import { create } from 'zustand';
import { soundscape } from '../audio/soundscape';
import type { UploadMemoryPayload } from '../backend/client';
import {
  getDataClient,
  getHostBundle,
  getMemoryDeleteToken,
  getRuntimeMode,
  removeHostBundle,
  removeMemoryDeleteToken,
  saveHostBundle,
  saveMemoryDeleteToken,
  type StoredHostBundle,
} from '../backend/runtime';
import {
  preloadFirstSampleThumbnail,
  PUBLIC_SAMPLE_MEMORIES,
  SAMPLE_DEMO_TOKEN,
} from '../demo/sampleMemories';
import {
  detectMotionSupport,
  requestMotionPermission,
  triggerSubtleHaptic,
  type MotionSupportStatus,
} from '../motion/shakeDetector';
import { resolveTheme, type VisualQuality } from '../themes/registry';
import {
  canTransition,
  drawFromShuffleBag,
  isTransitionLocked,
  type ExperienceState,
} from './machine';

const REDUCED_MOTION_PREF_KEY = 'keepsake:reduced-motion';

function readStoredReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(REDUCED_MOTION_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function detectInitialQuality(): VisualQuality {
  if (typeof window === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency ?? 4;
  const isSmallMobile = window.innerWidth < 640;
  if (cores <= 2) return 'low';
  if (isSmallMobile || cores <= 4) return 'medium';
  return 'high';
}

export interface KeepsakeStoreState {
  runtimeMode: RuntimeMode;
  /** True on Shared Mode bare root `/` where bundled winter sample memories power the interactive demo. */
  isPublicSampleDemo: boolean;
  route: ParsedRoute;
  activeToken: string | null;
  archiveContext: { familyPublicId: string; token: string } | null;

  experienceState: ExperienceState;
  returnStateAfterReveal: 'globe-idle' | 'gallery';

  event: EventRecord | null;
  memories: MemoryRecord[];
  archive: ArchiveResponse | null;
  hostBundle: StoredHostBundle | null;

  selectedMemoryId: string | null;
  arrivingMemoryId: string | null;
  arrivingPreviewUrl: string | null;
  latestAddedMemoryId: string | null;
  /** Memory currently rising inside the globe during a Shake burst (600-1100ms). */
  shufflingMemoryId: string | null;
  shakeStartTime: number | null;
  lastShuffledMemoryId: string | null;
  shuffleBagIds: string[];
  demoShakeCount: number;

  shakePulse: number;
  arrivalPulse: number;
  quality: VisualQuality;
  /** In-app persistent ambient motion pause / reduced motion setting (separate from sound). */
  userReducedMotion: boolean;
  hasRotatedGlobe: boolean;
  audioEnabled: boolean;
  currentCarol: string;
  motionStatus: MotionSupportStatus;

  hostPanelOpen: boolean;
  createModalOpen: boolean;
  infoModalOpen: boolean;

  errorMessage: string | null;
  toastMessage: string | null;
  toastActionMemoryId: string | null;
  liveAnnouncement: string;

  // Actions
  transitionTo: (next: ExperienceState, force?: boolean) => boolean;
  loadFromHash: (hash: string) => Promise<void>;
  refreshMemories: () => Promise<void>;

  openUpload: () => void;
  cancelUpload: () => void;
  submitUpload: (payload: UploadMemoryPayload, reducedMotion: boolean) => Promise<void>;

  triggerShake: (reducedMotion: boolean, options?: { directFallback?: boolean }) => void;
  cancelActiveShake: () => void;
  selectMemory: (memoryId: string) => void;
  stepSelectedMemory: (delta: -1 | 1) => void;
  closeReveal: () => void;

  openGallery: (reducedMotion: boolean) => void;
  closeGallery: (reducedMotion: boolean) => void;

  openShare: (reducedMotion: boolean) => void;
  closeShare: (reducedMotion: boolean) => void;

  openArchive: (reducedMotion: boolean) => Promise<void>;
  closeArchive: (reducedMotion: boolean) => void;
  openArchiveYear: (eventPublicId: string) => void;

  createNewEvent: (req: CreateEventRequest) => Promise<CreateEventResponse>;
  updateEventSettings: (patch: PatchEventRequest) => Promise<void>;
  toggleMemoryHidden: (memoryId: string, hidden: boolean) => Promise<void>;
  deleteMemoryById: (memoryId: string) => Promise<void>;
  deleteCurrentEvent: () => Promise<void>;

  toggleAudio: () => void;
  nextCarol: () => void;
  setUserReducedMotion: (reduced: boolean) => void;
  markGlobeRotated: () => void;
  enablePhysicalShake: () => Promise<boolean>;
  setQuality: (q: VisualQuality) => void;
  degradeQuality: () => void;
  setHostPanelOpen: (open: boolean) => void;
  setCreateModalOpen: (open: boolean) => void;
  setInfoModalOpen: (open: boolean) => void;
  showToast: (msg: string, actionMemoryId?: string | null) => void;
  clearToast: () => void;
  handleEscape: (reducedMotion: boolean) => void;
}

let transitionTimer: number | null = null;
let toastTimer: number | null = null;

function clearTransitionTimer() {
  if (transitionTimer !== null) {
    window.clearTimeout(transitionTimer);
    transitionTimer = null;
  }
}

export const useKeepsakeStore = create<KeepsakeStoreState>((set, get) => ({
  runtimeMode: getRuntimeMode(),
  isPublicSampleDemo: false,
  route: { kind: 'home' },
  activeToken: null,
  archiveContext: null,

  experienceState: 'boot',
  returnStateAfterReveal: 'globe-idle',

  event: null,
  memories: [],
  archive: null,
  hostBundle: null,

  selectedMemoryId: null,
  arrivingMemoryId: null,
  arrivingPreviewUrl: null,
  latestAddedMemoryId: null,
  shufflingMemoryId: null,
  shakeStartTime: null,
  lastShuffledMemoryId: null,
  shuffleBagIds: [],
  demoShakeCount: 0,

  shakePulse: 0,
  arrivalPulse: 0,
  quality: detectInitialQuality(),
  userReducedMotion: readStoredReducedMotion(),
  hasRotatedGlobe: false,
  audioEnabled: soundscape.isEnabled(),
  currentCarol: soundscape.getCurrentSongTitle(),
  motionStatus: detectMotionSupport(),

  hostPanelOpen: false,
  createModalOpen: false,
  infoModalOpen: false,

  errorMessage: null,
  toastMessage: null,
  toastActionMemoryId: null,
  liveAnnouncement: '',

  transitionTo(next, force = false) {
    const current = get().experienceState;
    if (!force && !canTransition(current, next)) {
      return false;
    }
    set({ experienceState: next });
    return true;
  },

  async loadFromHash(hash: string) {
    clearTransitionTimer();
    const parsed = parseHashRoute(hash);
    const client = getDataClient();
    const mode = getRuntimeMode();

    set({
      route: parsed,
      runtimeMode: mode,
      isPublicSampleDemo: false,
      errorMessage: null,
      selectedMemoryId: null,
      shufflingMemoryId: null,
      shakeStartTime: null,
      shuffleBagIds: [],
      lastShuffledMemoryId: null,
      hostPanelOpen: false,
      infoModalOpen: false,
      experienceState: 'boot',
    });

    try {
      if (parsed.kind === 'invalid') {
        set({
          event: null,
          memories: [],
          activeToken: null,
          isPublicSampleDemo: false,
          experienceState: 'error',
          errorMessage:
            'This Keepsake link is invalid or incomplete. Please check the QR code or ask your host for a fresh link.',
        });
        return;
      }

      if (parsed.kind === 'create') {
        if (mode === 'demo' && client.ensureDefaultLocalEvent) {
          const def = await client.ensureDefaultLocalEvent();
          saveHostBundle(def.eventPublicId, def.familyPublicId, def.tokens);
          const [evt, mems] = await Promise.all([
            client.getEvent(def.eventPublicId, def.token),
            client.listMemories(def.eventPublicId, def.token),
          ]);
          set({
            event: evt,
            memories: mems,
            activeToken: def.token,
            isPublicSampleDemo: false,
            hostBundle: getHostBundle(def.eventPublicId),
            createModalOpen: true,
            experienceState: 'globe-idle',
          });
        } else {
          preloadFirstSampleThumbnail();
          set({
            event: null,
            memories: [...PUBLIC_SAMPLE_MEMORIES],
            activeToken: SAMPLE_DEMO_TOKEN,
            isPublicSampleDemo: true,
            demoShakeCount: 0,
            createModalOpen: true,
            experienceState: 'globe-idle',
          });
        }
        return;
      }

      if (parsed.kind === 'home') {
        if (mode === 'demo' && client.ensureDefaultLocalEvent) {
          const def = await client.ensureDefaultLocalEvent();
          saveHostBundle(def.eventPublicId, def.familyPublicId, def.tokens);
          const [evt, mems] = await Promise.all([
            client.getEvent(def.eventPublicId, def.token),
            client.listMemories(def.eventPublicId, def.token),
          ]);
          const hostBundle = getHostBundle(def.eventPublicId);
          set({
            event: evt,
            memories: mems,
            activeToken: def.token,
            isPublicSampleDemo: false,
            hostBundle,
            archiveContext: hostBundle?.archiveToken
              ? {
                  familyPublicId: def.familyPublicId,
                  token: hostBundle.archiveToken,
                }
              : null,
            experienceState: 'globe-idle',
            liveAnnouncement: `${evt.title} snow globe ready.`,
          });
        } else {
          // Shared production mode arrival: interactive public demo powered by isolated bundled winter samples
          preloadFirstSampleThumbnail();
          set({
            event: null,
            memories: [...PUBLIC_SAMPLE_MEMORIES],
            activeToken: SAMPLE_DEMO_TOKEN,
            isPublicSampleDemo: true,
            demoShakeCount: 0,
            hostBundle: null,
            archiveContext: null,
            experienceState: 'globe-idle',
            liveAnnouncement:
              'Keepsake 2026 snow globe demo ready. Shake the demo or create your own.',
          });
        }
        return;
      }

      if (parsed.kind === 'archive') {
        const archive = await client.getArchive(parsed.familyPublicId, parsed.token);
        set({
          archive,
          archiveContext: {
            familyPublicId: parsed.familyPublicId,
            token: parsed.token,
          },
          activeToken: parsed.token,
          isPublicSampleDemo: false,
          event: null,
          memories: [],
          hostBundle: null,
          experienceState: 'archive',
          liveAnnouncement: `Opened ${archive.displayName ?? 'Keepsake'} archive with ${archive.events.length} editions.`,
        });
        return;
      }

      if (parsed.kind === 'archive-event') {
        const [archive, evt, mems] = await Promise.all([
          client.getArchive(parsed.familyPublicId, parsed.token),
          client.getEvent(parsed.eventPublicId, parsed.token),
          client.listMemories(parsed.eventPublicId, parsed.token),
        ]);
        set({
          archive,
          archiveContext: {
            familyPublicId: parsed.familyPublicId,
            token: parsed.token,
          },
          event: evt,
          memories: mems,
          activeToken: parsed.token,
          isPublicSampleDemo: false,
          hostBundle: null,
          experienceState: 'globe-idle',
          liveAnnouncement: `Viewing ${evt.title} (${evt.year}) from the archive.`,
        });
        return;
      }

      // 'event' or 'manage'
      const [evt, mems] = await Promise.all([
        client.getEvent(parsed.publicId, parsed.token),
        client.listMemories(parsed.publicId, parsed.token),
      ]);

      const storedHost =
        evt.role === 'admin' ? getHostBundle(evt.publicId) : null;

      set({
        event: evt,
        memories: mems,
        activeToken: parsed.token,
        isPublicSampleDemo: false,
        hostBundle: storedHost,
        archiveContext:
          storedHost?.archiveToken && evt.familyPublicId
            ? {
                familyPublicId: evt.familyPublicId,
                token: storedHost.archiveToken,
              }
            : null,
        hostPanelOpen: false,
        experienceState: 'globe-idle',
        liveAnnouncement: `${evt.title} loaded with ${mems.length} ${mems.length === 1 ? 'memory' : 'memories'}.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'This Keepsake could not be opened. The link may be expired or invalid.';
      set({
        event: null,
        memories: [],
        isPublicSampleDemo: false,
        experienceState: 'error',
        errorMessage: msg,
      });
    }
  },

  async refreshMemories() {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken) return;
    try {
      const client = getDataClient();
      const [freshEvent, freshMemories] = await Promise.all([
        client.getEvent(event.publicId, activeToken),
        client.listMemories(event.publicId, activeToken),
      ]);
      set({ event: freshEvent, memories: freshMemories });
    } catch {
      // Quietly ignore transient background poll errors
    }
  },

  openUpload() {
    const state = get();
    if (state.isPublicSampleDemo || !state.event) {
      set({ createModalOpen: true });
      return;
    }
    if (isTransitionLocked(state.experienceState)) return;
    if (
      state.event.role !== 'admin' &&
      (state.event.role !== 'contribute' || !state.event.uploadsOpen)
    ) {
      state.showToast(
        state.event.uploadsOpen
          ? 'This is a view-only link. Ask your host for the contributor link to add photos.'
          : 'Uploads are currently closed for this Keepsake.'
      );
      return;
    }
    set({ experienceState: 'upload-select', selectedMemoryId: null });
  },

  cancelUpload() {
    const current = get().experienceState;
    if (current === 'upload-select' || current === 'upload-processing') {
      set({ experienceState: 'globe-idle' });
    }
  },

  async submitUpload(payload, reducedMotion) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken) return;

    set({ experienceState: 'uploading' });
    const client = getDataClient();

    try {
      const result = await client.uploadMemory(event.publicId, activeToken, payload);
      if (result.deleteToken) {
        saveMemoryDeleteToken(result.memory.id, result.deleteToken);
      }

      const freshMemories = await client.listMemories(event.publicId, activeToken);
      const freshEvent = await client.getEvent(event.publicId, activeToken);
      const theme = resolveTheme(freshEvent.themeId);

      soundscape.playMemoryArrival();
      triggerSubtleHaptic();

      set((s) => ({
        event: freshEvent,
        memories: freshMemories,
        arrivingMemoryId: result.memory.id,
        latestAddedMemoryId: result.memory.id,
        arrivingPreviewUrl: payload.derivatives.previewObjectUrl,
        arrivalPulse: s.arrivalPulse + 1,
        shakePulse: reducedMotion ? s.shakePulse : s.shakePulse + 1,
        experienceState: 'memory-arrival',
        liveAnnouncement: 'Memory added to the snow globe.',
      }));

      clearTransitionTimer();
      const duration = reducedMotion ? 320 : theme.transitions.arrivalMs;
      transitionTimer = window.setTimeout(() => {
        const previewUrl = get().arrivingPreviewUrl;
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
        }
        set({
          arrivingMemoryId: null,
          arrivingPreviewUrl: null,
          experienceState: 'globe-idle',
        });
        get().showToast('Your memory is inside the snow globe', result.memory.id);
      }, duration);
    } catch (err) {
      set({ experienceState: 'upload-select' });
      throw err;
    }
  },

  cancelActiveShake() {
    const state = get();
    if (state.experienceState !== 'shuffling') return;
    clearTransitionTimer();
    set({
      experienceState: 'globe-idle',
      shufflingMemoryId: null,
      shakeStartTime: null,
      liveAnnouncement: 'Shake canceled.',
    });
  },

  triggerShake(reducedMotion, options) {
    const state = get();
    // Deduplicate fast repeated presses while an active shake or transition is running
    if (isTransitionLocked(state.experienceState)) return;
    if (
      state.experienceState === 'gallery' ||
      state.experienceState === 'share' ||
      state.experienceState === 'archive' ||
      state.experienceState === 'upload-select' ||
      state.createModalOpen ||
      state.infoModalOpen ||
      state.hostPanelOpen
    ) {
      return;
    }

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    const directReveal = effectiveReduced || Boolean(options?.directFallback);

    soundscape.unlockIfPreferred();
    soundscape.playShakeSwirl();
    triggerSubtleHaptic();

    // Deterministic first pick on public demo shake #1, then session shuffle bag
    const deterministicFirstId =
      state.isPublicSampleDemo && state.demoShakeCount === 0
        ? PUBLIC_SAMPLE_MEMORIES[0]?.id ?? null
        : null;

    const { chosen, nextBag } = drawFromShuffleBag(state.memories, state.shuffleBagIds, {
      lastId: state.lastShuffledMemoryId,
      deterministicFirstId,
    });

    const theme = resolveTheme(state.event?.themeId);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (!chosen) {
      set((s) => ({
        shakePulse: s.shakePulse + 1,
        selectedMemoryId: null,
        shufflingMemoryId: null,
        shakeStartTime: now,
        experienceState: 'shuffling',
        liveAnnouncement: 'Shaking the snow globe.',
      }));
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({
          experienceState: 'globe-idle',
          shufflingMemoryId: null,
          shakeStartTime: null,
        });
        get().showToast(
          state.event?.role === 'view'
            ? 'No memories have been added to this globe yet.'
            : 'Add a photo to reveal memories when you shake'
        );
      }, directReveal ? 220 : 880);
      return;
    }

    set((s) => ({
      shakePulse: s.shakePulse + 1,
      selectedMemoryId: null,
      shufflingMemoryId: chosen.id,
      shakeStartTime: now,
      shuffleBagIds: nextBag,
      demoShakeCount: s.isPublicSampleDemo ? s.demoShakeCount + 1 : s.demoShakeCount,
      experienceState: 'shuffling',
      liveAnnouncement: s.isPublicSampleDemo
        ? 'Shaking the demo snow globe to reveal a sample memory.'
        : 'Shaking the snow globe to reveal a memory.',
    }));

    clearTransitionTimer();
    // Signature Shake storyboard: 1,100–1,200ms in full motion; immediate/short fade in reduced motion or static fallback
    const waitMs = directReveal ? 120 : theme.transitions.shuffleMs;

    transitionTimer = window.setTimeout(() => {
      const latest = get();
      if (latest.experienceState !== 'shuffling') return;

      // Guard against the chosen photo having been deleted or hidden mid-shake
      const stillEligible = latest.memories.find(
        (m) => m.id === chosen.id && !m.hidden
      );
      let finalChoice = stillEligible ?? null;
      let updatedBag = latest.shuffleBagIds;

      if (!finalChoice) {
        const replacement = drawFromShuffleBag(latest.memories, latest.shuffleBagIds, {
          lastId: latest.lastShuffledMemoryId,
        });
        finalChoice = replacement.chosen;
        updatedBag = replacement.nextBag;
      }

      if (finalChoice) {
        soundscape.playReveal();
        const visibleList = latest.memories.filter((m) => !m.hidden);
        const pos = Math.max(1, visibleList.findIndex((m) => m.id === finalChoice!.id) + 1);
        set({
          selectedMemoryId: finalChoice.id,
          lastShuffledMemoryId: finalChoice.id,
          shufflingMemoryId: null,
          shakeStartTime: null,
          shuffleBagIds: updatedBag,
          returnStateAfterReveal: 'globe-idle',
          experienceState: 'memory-reveal',
          liveAnnouncement: finalChoice.caption
            ? `Revealed ${latest.isPublicSampleDemo ? 'sample memory' : 'memory'}: ${finalChoice.caption}`
            : `Revealed Memory ${pos} of ${visibleList.length}.`,
        });
      } else {
        set({
          experienceState: 'globe-idle',
          shufflingMemoryId: null,
          shakeStartTime: null,
          shuffleBagIds: [],
        });
      }
    }, waitMs);
  },

  selectMemory(memoryId) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    const mem = state.memories.find((m) => m.id === memoryId);
    if (!mem) return;

    soundscape.unlockIfPreferred();
    soundscape.playReveal();

    set({
      selectedMemoryId: memoryId,
      lastShuffledMemoryId: memoryId,
      returnStateAfterReveal:
        state.experienceState === 'gallery' ? 'gallery' : 'globe-idle',
      experienceState: 'memory-reveal',
      liveAnnouncement: mem.caption
        ? `Opened memory: ${mem.caption}`
        : 'Opened memory.',
    });
  },

  stepSelectedMemory(delta) {
    const state = get();
    if (state.experienceState !== 'memory-reveal' || !state.selectedMemoryId) return;
    const isHost = state.event?.role === 'admin';
    const navigable = isHost
      ? state.memories
      : state.memories.filter((m) => !m.hidden);
    if (navigable.length <= 1) return;

    const currentIdx = navigable.findIndex((m) => m.id === state.selectedMemoryId);
    const nextIdx =
      currentIdx < 0
        ? 0
        : (currentIdx + delta + navigable.length) % navigable.length;
    const nextMem = navigable[nextIdx]!;
    set({
      selectedMemoryId: nextMem.id,
      lastShuffledMemoryId: nextMem.id,
      liveAnnouncement: nextMem.caption
        ? `${nextMem.caption} (${nextIdx + 1} of ${navigable.length})`
        : `Memory ${nextIdx + 1} of ${navigable.length}`,
    });
  },

  closeReveal() {
    const { experienceState, returnStateAfterReveal } = get();
    if (experienceState !== 'memory-reveal') return;
    set({
      selectedMemoryId: null,
      experienceState: returnStateAfterReveal,
    });
  },

  openGallery(reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (state.experienceState === 'gallery') return;

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);

    const theme = resolveTheme(state.event?.themeId);
    set({
      selectedMemoryId: null,
      experienceState: effectiveReduced ? 'gallery' : 'gallery-transition',
      liveAnnouncement: 'Opened memory tray.',
    });

    if (!effectiveReduced) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'gallery' });
      }, theme.transitions.galleryMs);
    }
  },

  closeGallery(reducedMotion) {
    const state = get();
    if (state.experienceState !== 'gallery') return;

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.playTransition(false);
    const theme = resolveTheme(state.event?.themeId);
    set({
      experienceState: effectiveReduced ? 'globe-idle' : 'gallery-transition',
      liveAnnouncement: 'Returned to snow globe.',
    });

    if (!effectiveReduced) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'globe-idle' });
      }, Math.round(theme.transitions.galleryMs * 0.8));
    }
  },

  openShare(reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (state.isPublicSampleDemo || !state.event) {
      set({ createModalOpen: true });
      return;
    }

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);
    const theme = resolveTheme(state.event.themeId);

    set({
      selectedMemoryId: null,
      experienceState: effectiveReduced ? 'share' : 'share-transition',
      liveAnnouncement: 'Opening Keepsake share QR card.',
    });

    if (!effectiveReduced) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'share' });
      }, theme.transitions.shareMs);
    }
  },

  closeShare(reducedMotion) {
    const state = get();
    if (state.experienceState !== 'share') return;

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.playTransition(false);
    const theme = resolveTheme(state.event?.themeId);
    set({
      experienceState: effectiveReduced ? 'globe-idle' : 'share-transition',
      liveAnnouncement: 'Returning to snow globe.',
    });

    if (!effectiveReduced) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'globe-idle' });
      }, Math.round(theme.transitions.shareMs * 0.8));
    }
  },

  async openArchive(reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    const ctx = state.archiveContext;
    if (!ctx) {
      state.showToast('Create or open a Keepsake archive link to browse past years.');
      return;
    }

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    try {
      const client = getDataClient();
      const archive = await client.getArchive(ctx.familyPublicId, ctx.token);
      soundscape.playTransition(true);
      const theme = resolveTheme(state.event?.themeId);
      set({
        archive,
        selectedMemoryId: null,
        experienceState: effectiveReduced ? 'archive' : 'archive-transition',
        liveAnnouncement: `Opened ${archive.displayName ?? 'Keepsake'} archive.`,
      });

      if (!effectiveReduced) {
        clearTransitionTimer();
        transitionTimer = window.setTimeout(() => {
          set({ experienceState: 'archive' });
        }, theme.transitions.archiveMs);
      }
    } catch (err) {
      state.showToast(
        err instanceof Error ? err.message : 'Unable to open archive.'
      );
    }
  },

  closeArchive(reducedMotion) {
    const state = get();
    if (state.experienceState !== 'archive') return;
    if (!state.event) return;

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.playTransition(false);
    const theme = resolveTheme(state.event.themeId);
    set({
      experienceState: effectiveReduced ? 'globe-idle' : 'archive-transition',
    });
    if (!effectiveReduced) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'globe-idle' });
      }, Math.round(theme.transitions.archiveMs * 0.8));
    }
  },

  openArchiveYear(eventPublicId) {
    const { archiveContext } = get();
    if (!archiveContext) return;
    const owned = getHostBundle(eventPublicId);
    if (owned && get().hostBundle) {
      window.location.hash = buildManageHash(owned.eventPublicId, owned.adminToken);
      return;
    }
    window.location.hash = buildArchiveEventHash(
      archiveContext.familyPublicId,
      archiveContext.token,
      eventPublicId
    );
  },

  async createNewEvent(req) {
    const client = getDataClient();
    const created = await client.createEvent(req);
    saveHostBundle(created.event.publicId, created.familyPublicId, created.tokens);

    const stored = getHostBundle(created.event.publicId);
    set({
      event: created.event,
      memories: [],
      activeToken: created.tokens.adminToken,
      isPublicSampleDemo: false,
      shuffleBagIds: [],
      lastShuffledMemoryId: null,
      hostBundle: stored,
      archiveContext: stored?.archiveToken
        ? {
            familyPublicId: created.familyPublicId,
            token: stored.archiveToken,
          }
        : null,
      experienceState: 'globe-idle',
      liveAnnouncement: `Created ${created.event.title}.`,
    });

    window.location.hash = buildManageHash(
      created.event.publicId,
      created.tokens.adminToken
    );

    return created;
  },

  async updateEventSettings(patch) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken || event.role !== 'admin') return;
    const client = getDataClient();
    const updated = await client.patchEvent(event.publicId, activeToken, patch);
    set({ event: updated });
    get().showToast('Keepsake settings updated');
  },

  async toggleMemoryHidden(memoryId, hidden) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken || event.role !== 'admin') return;
    const client = getDataClient();
    const updated = await client.patchMemory(
      event.publicId,
      memoryId,
      activeToken,
      { hidden }
    );
    set((s) => ({
      memories: s.memories.map((m) => (m.id === memoryId ? updated : m)),
    }));
    get().showToast(hidden ? 'Memory hidden from guests' : 'Memory restored to guests');
  },

  async deleteMemoryById(memoryId) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event) return;
    const client = getDataClient();
    const perMemoryToken = getMemoryDeleteToken(memoryId);

    if (event.role === 'admin' && activeToken) {
      await client.deleteMemory(event.publicId, memoryId, activeToken);
    } else if (perMemoryToken) {
      await client.deleteMemory(event.publicId, memoryId, perMemoryToken, {
        isPerMemoryDeleteToken: true,
      });
    } else {
      throw new Error('You do not have permission to delete this memory.');
    }

    removeMemoryDeleteToken(memoryId);

    set((s) => ({
      memories: s.memories.filter((m) => m.id !== memoryId),
      shuffleBagIds: s.shuffleBagIds.filter((id) => id !== memoryId),
      selectedMemoryId: s.selectedMemoryId === memoryId ? null : s.selectedMemoryId,
      experienceState:
        s.selectedMemoryId === memoryId && s.experienceState === 'memory-reveal'
          ? s.returnStateAfterReveal
          : s.experienceState,
      event: s.event
        ? { ...s.event, memoryCount: Math.max(0, s.event.memoryCount - 1) }
        : null,
    }));

    get().showToast('Memory removed permanently');
  },

  async deleteCurrentEvent() {
    const { event, activeToken, archiveContext, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken || event.role !== 'admin') return;
    const client = getDataClient();
    await client.deleteEvent(event.publicId, activeToken);
    removeHostBundle(event.publicId);

    set({
      event: null,
      memories: [],
      hostBundle: null,
      hostPanelOpen: false,
      selectedMemoryId: null,
    });

    if (archiveContext) {
      window.location.hash = buildArchiveHash(
        archiveContext.familyPublicId,
        archiveContext.token
      );
    } else {
      window.location.hash = '#/';
    }
    get().showToast('Keepsake event deleted');
  },

  toggleAudio() {
    const next = !get().audioEnabled;
    const actual = soundscape.setEnabled(next);
    const title = soundscape.getCurrentSongTitle();
    set({ audioEnabled: actual, currentCarol: title });
    if (actual) {
      get().showToast(`♪ Music box: ${title}`);
    }
  },

  nextCarol() {
    const title = soundscape.nextCarol();
    set({ currentCarol: title });
    get().showToast(`♪ Playing: ${title}`);
  },

  setUserReducedMotion(reduced) {
    try {
      window.localStorage.setItem(
        REDUCED_MOTION_PREF_KEY,
        reduced ? 'true' : 'false'
      );
    } catch {
      // ignore storage errors
    }
    set({
      userReducedMotion: reduced,
      liveAnnouncement: reduced
        ? 'Ambient motion paused.'
        : 'Ambient motion resumed.',
    });
  },

  markGlobeRotated() {
    if (!get().hasRotatedGlobe) {
      set({ hasRotatedGlobe: true });
    }
  },

  async enablePhysicalShake() {
    const granted = await requestMotionPermission();
    set({ motionStatus: granted ? 'granted' : 'denied' });
    if (granted) {
      get().showToast('Phone shake enabled — give it a gentle shake!');
    } else {
      get().showToast('Motion permission unavailable — use the Shake button anytime.');
    }
    return granted;
  },

  setQuality(q) {
    set({ quality: q });
  },

  degradeQuality() {
    const current = get().quality;
    if (current === 'high') set({ quality: 'medium' });
    else if (current === 'medium') set({ quality: 'low' });
  },

  setHostPanelOpen(open) {
    set({ hostPanelOpen: open });
  },

  setCreateModalOpen(open) {
    set({ createModalOpen: open });
  },

  setInfoModalOpen(open) {
    set({ infoModalOpen: open });
  },

  showToast(msg, actionMemoryId = null) {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    set({
      toastMessage: msg,
      toastActionMemoryId: actionMemoryId,
      liveAnnouncement: msg,
    });
    toastTimer = window.setTimeout(() => {
      set({ toastMessage: null, toastActionMemoryId: null });
      toastTimer = null;
    }, actionMemoryId ? 5200 : 3600);
  },

  clearToast() {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    set({ toastMessage: null, toastActionMemoryId: null });
  },

  handleEscape(reducedMotion) {
    const s = get();
    if (s.createModalOpen) {
      set({ createModalOpen: false });
      return;
    }
    if (s.infoModalOpen) {
      set({ infoModalOpen: false });
      return;
    }
    if (s.hostPanelOpen) {
      set({ hostPanelOpen: false });
      return;
    }
    if (s.experienceState === 'shuffling') {
      s.cancelActiveShake();
      return;
    }
    if (s.experienceState === 'memory-reveal') {
      s.closeReveal();
      return;
    }
    if (s.experienceState === 'upload-select') {
      s.cancelUpload();
      return;
    }
    if (s.experienceState === 'gallery') {
      s.closeGallery(reducedMotion);
      return;
    }
    if (s.experienceState === 'share') {
      s.closeShare(reducedMotion);
      return;
    }
    if (s.experienceState === 'archive' && s.event) {
      s.closeArchive(reducedMotion);
    }
  },
}));
