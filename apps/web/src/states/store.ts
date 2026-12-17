import {
  buildArchiveEventHash,
  buildArchiveHash,
  buildManageHash,
  computeLitEaveBulbCount,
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
import type { UploadMemoryPayload, UploadedMemoryResult } from '../backend/client';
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
import type { EmergingPrintSpec } from '../components/EmergingPrintOverlay';
import {
  getPropAnchorForMemory,
  preloadFirstSampleThumbnail,
  PUBLIC_SAMPLE_MEMORIES,
  SAMPLE_DEMO_TOKEN,
  type DemoPropAnchorId,
} from '../demo/sampleMemories';
import type { OriginProjector } from '../experience/CameraDirector';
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
  isPublicSampleDemo: boolean;
  route: ParsedRoute;
  activeToken: string | null;
  archiveContext: { familyPublicId: string; token: string } | null;

  /** When owner uses "Preview as guest", holds their exact return hash & share role. */
  guestPreviewOrigin: {
    ownerHash: string;
    roleLabel: string;
  } | null;

  experienceState: ExperienceState;
  returnStateAfterReveal: 'globe-idle' | 'gallery';

  event: EventRecord | null;
  memories: MemoryRecord[];
  archive: ArchiveResponse | null;
  hostBundle: StoredHostBundle | null;

  selectedMemoryId: string | null;
  lastAlbumFocusId: string | null;
  arrivingMemoryId: string | null;
  arrivingPreviewUrl: string | null;
  latestAddedMemoryId: string | null;
  shufflingMemoryId: string | null;
  shakeStartTime: number | null;
  lastShuffledMemoryId: string | null;
  shuffleBagIds: string[];
  demoShakeCount: number;

  /** Active prop cue inside 3D miniature during Shake (380-680ms) or direct prop tap (0-180ms). */
  activeCueProp: DemoPropAnchorId | null;
  /** Single emerging paper print animating from projected 3D anchor to measured viewer bounds. */
  emergingPrintSpec: EmergingPrintSpec | null;

  shakePulse: number;
  arrivalPulse: number;
  plaqueGlintPulse: number;
  quality: VisualQuality;
  userReducedMotion: boolean;
  hasRotatedGlobe: boolean;
  audioEnabled: boolean;
  currentCarol: string;
  motionStatus: MotionSupportStatus;

  hostPanelOpen: boolean;
  createModalOpen: boolean;
  infoModalOpen: boolean;
  giftNoteOpen: boolean;

  /** Brief 4s notice shown right under album link when new photos arrive while resting on globe. */
  newArrivalsNotice: string | null;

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
  confirmUploadedMemory: (result: UploadedMemoryResult) => void;

  triggerShake: (
    reducedMotion: boolean,
    options?: {
      directFallback?: boolean;
      originProjector?: OriginProjector | null;
    }
  ) => void;
  triggerDirectPropReveal: (options: {
    memoryId: string;
    anchorId: DemoPropAnchorId;
    originX: number;
    originY: number;
    reducedMotion: boolean;
  }) => void;
  cancelActiveShake: () => void;
  selectMemory: (memoryId: string) => void;
  stepSelectedMemory: (delta: -1 | 1) => void;
  closeReveal: () => void;

  openGallery: (reducedMotion: boolean) => void;
  closeGallery: (reducedMotion: boolean) => void;

  openSlideshow: (startMemoryId?: string | null) => void;
  closeSlideshow: (lastShownMemoryId?: string | null) => void;

  openShare: (reducedMotion: boolean) => void;
  closeShare: (reducedMotion: boolean) => void;

  enterGuestPreview: (guestHash: string, roleLabel: string) => void;
  exitGuestPreview: () => void;

  openArchive: (reducedMotion: boolean) => Promise<void>;
  closeArchive: (reducedMotion: boolean) => void;
  openArchiveYear: (eventPublicId: string) => void;

  createNewEvent: (req: CreateEventRequest) => Promise<CreateEventResponse>;
  updateEventSettings: (patch: PatchEventRequest) => Promise<void>;
  toggleMemoryHidden: (memoryId: string, hidden: boolean) => Promise<void>;
  updateMemoryNote: (
    memoryId: string,
    note: string | null,
    expectedNote?: string | null
  ) => Promise<MemoryRecord>;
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
  setGiftNoteOpen: (open: boolean) => void;
  showToast: (msg: string, actionMemoryId?: string | null) => void;
  clearToast: () => void;
  handleEscape: (reducedMotion: boolean) => void;
}

let transitionTimer: number | null = null;
let cueTimer: number | null = null;
let toastTimer: number | null = null;
let arrivalNoticeTimer: number | null = null;
let activeRouteGeneration = 0;

function clearAllActionTimers() {
  if (transitionTimer !== null) {
    window.clearTimeout(transitionTimer);
    transitionTimer = null;
  }
  if (cueTimer !== null) {
    window.clearTimeout(cueTimer);
    cueTimer = null;
  }
}

export const useKeepsakeStore = create<KeepsakeStoreState>((set, get) => ({
  runtimeMode: getRuntimeMode(),
  isPublicSampleDemo: false,
  route: { kind: 'home' },
  activeToken: null,
  archiveContext: null,
  guestPreviewOrigin: null,

  experienceState: 'boot',
  returnStateAfterReveal: 'globe-idle',

  event: null,
  memories: [],
  archive: null,
  hostBundle: null,

  selectedMemoryId: null,
  lastAlbumFocusId: null,
  arrivingMemoryId: null,
  arrivingPreviewUrl: null,
  latestAddedMemoryId: null,
  shufflingMemoryId: null,
  shakeStartTime: null,
  lastShuffledMemoryId: null,
  shuffleBagIds: [],
  demoShakeCount: 0,

  activeCueProp: null,
  emergingPrintSpec: null,

  shakePulse: 0,
  arrivalPulse: 0,
  plaqueGlintPulse: 0,
  quality: detectInitialQuality(),
  userReducedMotion: readStoredReducedMotion(),
  hasRotatedGlobe: false,
  audioEnabled: soundscape.isEnabled(),
  currentCarol: soundscape.getCurrentSongTitle(),
  motionStatus: detectMotionSupport(),

  hostPanelOpen: false,
  createModalOpen: false,
  infoModalOpen: false,
  giftNoteOpen: false,

  newArrivalsNotice: null,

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
    clearAllActionTimers();
    activeRouteGeneration += 1;
    const myGen = activeRouteGeneration;
    const parsed = parseHashRoute(hash);
    const client = getDataClient();
    const mode = getRuntimeMode();

    // Immediately clear previous gathering's photos & selection before resolving new link (Section 20.1 item 3)
    const prevMemories = get().memories;
    for (const m of prevMemories) {
      if (!m.id.startsWith('sample_')) {
        client.revokeMediaUrl(m.id);
      }
    }

    set({
      route: parsed,
      runtimeMode: mode,
      isPublicSampleDemo: false,
      event: null,
      memories: [],
      errorMessage: null,
      selectedMemoryId: null,
      lastAlbumFocusId: null,
      shufflingMemoryId: null,
      shakeStartTime: null,
      activeCueProp: null,
      emergingPrintSpec: null,
      shuffleBagIds: [],
      lastShuffledMemoryId: null,
      hostPanelOpen: false,
      infoModalOpen: false,
      giftNoteOpen: false,
      newArrivalsNotice: null,
      experienceState: 'boot',
    });

    try {
      if (parsed.kind === 'invalid') {
        if (myGen !== activeRouteGeneration) return;
        set({
          event: null,
          memories: [],
          activeToken: null,
          isPublicSampleDemo: false,
          guestPreviewOrigin: null,
          experienceState: 'error',
          errorMessage:
            'This Keepsake link is invalid or incomplete. Please check the link or ask your host for a fresh invitation.',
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
          if (myGen !== activeRouteGeneration) return;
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
          if (myGen !== activeRouteGeneration) return;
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
          if (myGen !== activeRouteGeneration) return;
          const hostBundle = getHostBundle(def.eventPublicId);
          set({
            event: evt,
            memories: mems,
            activeToken: def.token,
            isPublicSampleDemo: false,
            guestPreviewOrigin: null,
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
          preloadFirstSampleThumbnail();
          if (myGen !== activeRouteGeneration) return;
          set({
            event: null,
            memories: [...PUBLIC_SAMPLE_MEMORIES],
            activeToken: SAMPLE_DEMO_TOKEN,
            isPublicSampleDemo: true,
            guestPreviewOrigin: null,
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
        if (myGen !== activeRouteGeneration) return;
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
        if (myGen !== activeRouteGeneration) return;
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
      if (myGen !== activeRouteGeneration) return;

      // Never allow saved owner bundle to elevate a guest link or guest preview!
      const isActualAdmin = evt.role === 'admin' && !get().guestPreviewOrigin;
      const storedHost = isActualAdmin ? getHostBundle(evt.publicId) : null;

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
        liveAnnouncement: `${evt.title} loaded with ${mems.length} ${mems.length === 1 ? 'photo' : 'photos'}.`,
      });
    } catch (err) {
      if (myGen !== activeRouteGeneration) return;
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
    const state = get();
    const { event, activeToken, isPublicSampleDemo } = state;
    if (isPublicSampleDemo || !event || !activeToken) return;
    const myGen = activeRouteGeneration;
    try {
      const client = getDataClient();
      const [freshEvent, freshMemories] = await Promise.all([
        client.getEvent(event.publicId, activeToken),
        client.listMemories(event.publicId, activeToken),
      ]);
      if (myGen !== activeRouteGeneration) return;

      const latest = get();
      const prevVisible = latest.memories.filter((m) => !m.hidden);
      const prevIds = new Set(prevVisible.map((m) => m.id));
      const freshVisible = freshMemories.filter((m) => !m.hidden);
      const freshIdSet = new Set(freshMemories.map((m) => m.id));
      const addedCount = freshVisible.filter((m) => !prevIds.has(m.id)).length;

      const prevBulbs = computeLitEaveBulbCount(prevVisible.length, event.memoryCap);
      const nextBulbs = computeLitEaveBulbCount(freshVisible.length, freshEvent.memoryCap);
      const shouldPulseBulbs = nextBulbs > prevBulbs;

      // If currently viewing a revoked/deleted photo, resolve immediately (Section 16.2)
      let nextSelected = latest.selectedMemoryId;
      let nextState = latest.experienceState;
      if (
        nextSelected &&
        !freshIdSet.has(nextSelected) &&
        latest.experienceState === 'memory-reveal'
      ) {
        const replacement = freshVisible[0] ?? null;
        nextSelected = replacement?.id ?? null;
        if (!replacement) {
          nextState = latest.returnStateAfterReveal;
        }
      }

      set((s) => ({
        event: freshEvent,
        memories: freshMemories,
        selectedMemoryId: nextSelected,
        experienceState: nextState,
        arrivalPulse: shouldPulseBulbs ? s.arrivalPulse + 1 : s.arrivalPulse,
      }));

      // If resting on globe-idle and new photos arrived, show brief stationary notice for ~4s
      if (addedCount > 0 && latest.experienceState === 'globe-idle') {
        const label =
          addedCount === 1
            ? '1 new photo added'
            : `${addedCount} new photos added`;
        if (arrivalNoticeTimer !== null) {
          window.clearTimeout(arrivalNoticeTimer);
        }
        set({
          newArrivalsNotice: label,
          liveAnnouncement: label,
        });
        arrivalNoticeTimer = window.setTimeout(() => {
          set({ newArrivalsNotice: null });
          arrivalNoticeTimer = null;
        }, 4000);
      }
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
          ? 'This link can look at photos but cannot add new ones.'
          : 'Uploads are currently closed for this globe.'
      );
      return;
    }
    set({ experienceState: 'upload-select', selectedMemoryId: null });
  },

  cancelUpload() {
    const current = get().experienceState;
    if (
      current === 'upload-select' ||
      current === 'upload-processing' ||
      current === 'uploading'
    ) {
      set({ experienceState: 'globe-idle' });
    }
  },

  confirmUploadedMemory(result) {
    if (result.deleteToken) {
      saveMemoryDeleteToken(result.memory.id, result.deleteToken);
    }
    set((s) => {
      // Merge strictly by server-issued memory ID (count once, never duplicate!)
      const exists = s.memories.some((m) => m.id === result.memory.id);
      const nextMemories = exists
        ? s.memories.map((m) => (m.id === result.memory.id ? result.memory : m))
        : [result.memory, ...s.memories];
      const prevVisible = s.memories.filter((m) => !m.hidden).length;
      const nextVisible = nextMemories.filter((m) => !m.hidden).length;
      const prevBulbs = computeLitEaveBulbCount(prevVisible, s.event?.memoryCap);
      const nextBulbs = computeLitEaveBulbCount(nextVisible, s.event?.memoryCap);
      return {
        memories: nextMemories,
        latestAddedMemoryId: result.memory.id,
        arrivalPulse: nextBulbs > prevBulbs ? s.arrivalPulse + 1 : s.arrivalPulse,
        event: s.event
          ? {
              ...s.event,
              memoryCount: Math.max(s.event.memoryCount, nextMemories.length),
            }
          : null,
      };
    });
  },

  async submitUpload(payload, reducedMotion) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken) return;

    const client = getDataClient();
    const result = await client.uploadMemory(event.publicId, activeToken, payload);
    get().confirmUploadedMemory(result);
    if (!reducedMotion) {
      soundscape.playMemoryArrival();
      triggerSubtleHaptic();
    }
  },

  cancelActiveShake() {
    const state = get();
    if (state.experienceState !== 'shuffling' && !state.emergingPrintSpec) return;
    clearAllActionTimers();
    set({
      experienceState: 'globe-idle',
      shufflingMemoryId: null,
      shakeStartTime: null,
      activeCueProp: null,
      emergingPrintSpec: null,
      liveAnnouncement: 'Shake canceled.',
    });
  },

  triggerDirectPropReveal({ memoryId, anchorId, originX, originY, reducedMotion }) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    const mem = state.memories.find((m) => m.id === memoryId && !m.hidden);
    if (!mem) return;

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    soundscape.unlockIfPreferred();
    soundscape.playReveal();

    if (effectiveReduced) {
      set({
        selectedMemoryId: mem.id,
        lastShuffledMemoryId: mem.id,
        activeCueProp: null,
        emergingPrintSpec: null,
        returnStateAfterReveal: 'globe-idle',
        experienceState: 'memory-reveal',
        liveAnnouncement: mem.caption
          ? `Opened ${mem.caption}.`
          : 'Opened photo.',
      });
      return;
    }

    // 120ms prop cue followed by 320ms print lift straight into the viewer (skipping shake rock!)
    clearAllActionTimers();
    set({
      activeCueProp: anchorId,
      shufflingMemoryId: mem.id,
      emergingPrintSpec: {
        memory: mem,
        originX,
        originY,
        liftDelayMs: 120,
        travelDurationMs: 320,
      },
      experienceState: 'shuffling',
      liveAnnouncement: mem.caption ? `Opening ${mem.caption}.` : 'Opening photo.',
    });

    const myGen = activeRouteGeneration;
    transitionTimer = window.setTimeout(() => {
      if (myGen !== activeRouteGeneration) return;
      const latest = get();
      if (latest.experienceState !== 'shuffling') return;
      set({
        selectedMemoryId: mem.id,
        lastShuffledMemoryId: mem.id,
        shufflingMemoryId: null,
        activeCueProp: null,
        emergingPrintSpec: null,
        returnStateAfterReveal: 'globe-idle',
        experienceState: 'memory-reveal',
        liveAnnouncement: mem.caption
          ? `${mem.caption}`
          : 'Photo opened.',
      });
    }, 450);
  },

  triggerShake(reducedMotion, options) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (
      state.experienceState === 'gallery' ||
      state.experienceState === 'slideshow' ||
      state.experienceState === 'share' ||
      state.experienceState === 'archive' ||
      state.experienceState === 'upload-select' ||
      state.createModalOpen ||
      state.infoModalOpen ||
      state.hostPanelOpen ||
      state.giftNoteOpen
    ) {
      return;
    }

    const effectiveReduced = reducedMotion || state.userReducedMotion;
    const directReveal = effectiveReduced || Boolean(options?.directFallback);

    soundscape.unlockIfPreferred();
    soundscape.playShakeSwirl();
    triggerSubtleHaptic();

    // First photo action in fresh demo reveals the gift parcel photo; if user already opened a photo directly, avoid immediate repeat!
    const deterministicFirstId =
      state.isPublicSampleDemo &&
      state.demoShakeCount === 0 &&
      !state.lastShuffledMemoryId
        ? PUBLIC_SAMPLE_MEMORIES[0]?.id ?? null
        : null;

    const { chosen, nextBag } = drawFromShuffleBag(state.memories, state.shuffleBagIds, {
      lastId: state.lastShuffledMemoryId,
      deterministicFirstId,
    });

    const theme = resolveTheme(state.event?.themeId);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const myGen = activeRouteGeneration;

    if (!chosen) {
      set((s) => ({
        shakePulse: s.shakePulse + 1,
        selectedMemoryId: null,
        shufflingMemoryId: null,
        shakeStartTime: now,
        activeCueProp: null,
        emergingPrintSpec: null,
        experienceState: 'shuffling',
        liveAnnouncement: 'Shaking the snow globe.',
      }));
      clearAllActionTimers();
      transitionTimer = window.setTimeout(() => {
        if (myGen !== activeRouteGeneration) return;
        set({
          experienceState: 'globe-idle',
          shufflingMemoryId: null,
          shakeStartTime: null,
        });
        get().showToast(
          state.event?.role === 'view'
            ? 'Photos will appear here as they’re added.'
            : 'Add a photo to reveal memories when you shake'
        );
      }, directReveal ? 120 : 620);
      return;
    }

    // Immediate direct open for reduced motion or static fallback
    if (directReveal) {
      soundscape.playReveal();
      const visibleList = state.memories.filter((m) => !m.hidden);
      const pos = Math.max(1, visibleList.findIndex((m) => m.id === chosen.id) + 1);
      set((s) => ({
        selectedMemoryId: chosen.id,
        lastShuffledMemoryId: chosen.id,
        shufflingMemoryId: null,
        shakeStartTime: null,
        activeCueProp: null,
        emergingPrintSpec: null,
        shuffleBagIds: nextBag,
        demoShakeCount: s.isPublicSampleDemo ? s.demoShakeCount + 1 : s.demoShakeCount,
        returnStateAfterReveal: 'globe-idle',
        experienceState: 'memory-reveal',
        liveAnnouncement: chosen.caption
          ? `Revealed ${chosen.caption}`
          : `Revealed photo ${pos} of ${visibleList.length}.`,
      }));
      return;
    }

    set((s) => ({
      shakePulse: s.shakePulse + 1,
      selectedMemoryId: null,
      shufflingMemoryId: chosen.id,
      shakeStartTime: now,
      activeCueProp: null,
      emergingPrintSpec: null,
      shuffleBagIds: nextBag,
      demoShakeCount: s.isPublicSampleDemo ? s.demoShakeCount + 1 : s.demoShakeCount,
      experienceState: 'shuffling',
      liveAnnouncement: 'Shaking the snow globe.',
    }));

    clearAllActionTimers();

    // 380ms: trigger single prop cue & project visible anchor (or frontSnow fallback) -> lift print at 580ms!
    cueTimer = window.setTimeout(() => {
      if (myGen !== activeRouteGeneration) return;
      const latest = get();
      if (latest.experienceState !== 'shuffling') return;

      const demoAnchor = latest.isPublicSampleDemo
        ? getPropAnchorForMemory(chosen.id)
        : null;
      const projector = options?.originProjector;

      let originX = window.innerWidth * (window.innerWidth >= 960 ? 0.7 : 0.5);
      let originY = window.innerHeight * 0.45;
      let resolvedCue: DemoPropAnchorId | null = null;

      if (projector) {
        if (demoAnchor) {
          const propProj = projector(demoAnchor);
          if (propProj && propProj.visible) {
            originX = propProj.x;
            originY = propProj.y;
            resolvedCue = demoAnchor;
          } else {
            const snowProj = projector('frontSnow');
            if (snowProj) {
              originX = snowProj.x;
              originY = snowProj.y;
            }
          }
        } else {
          const snowProj = projector('frontSnow');
          if (snowProj) {
            originX = snowProj.x;
            originY = snowProj.y;
          }
        }
      }

      set({
        activeCueProp: resolvedCue,
        emergingPrintSpec: {
          memory: chosen,
          originX,
          originY,
          liftDelayMs: 200, // 380 + 200 = 580ms lift!
          travelDurationMs: 660, // 580 + 660 = 1240ms handoff!
        },
      });
    }, 380);

    // 1240ms: hand off seamlessly to the opened fit-to-photo paper print viewer!
    transitionTimer = window.setTimeout(() => {
      if (myGen !== activeRouteGeneration) return;
      const latest = get();
      if (latest.experienceState !== 'shuffling') return;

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
        const pos = Math.max(
          1,
          visibleList.findIndex((m) => m.id === finalChoice!.id) + 1
        );
        set({
          selectedMemoryId: finalChoice.id,
          lastShuffledMemoryId: finalChoice.id,
          shufflingMemoryId: null,
          shakeStartTime: null,
          activeCueProp: null,
          emergingPrintSpec: null,
          shuffleBagIds: updatedBag,
          returnStateAfterReveal: 'globe-idle',
          experienceState: 'memory-reveal',
          liveAnnouncement: finalChoice.caption
            ? `Revealed ${finalChoice.caption}`
            : `Revealed photo ${pos} of ${visibleList.length}.`,
        });
      } else {
        set({
          experienceState: 'globe-idle',
          shufflingMemoryId: null,
          shakeStartTime: null,
          activeCueProp: null,
          emergingPrintSpec: null,
          shuffleBagIds: [],
        });
      }
    }, theme.transitions.shuffleMs);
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
      lastAlbumFocusId: memoryId,
      lastShuffledMemoryId: memoryId,
      activeCueProp: null,
      emergingPrintSpec: null,
      returnStateAfterReveal:
        state.experienceState === 'gallery' ? 'gallery' : 'globe-idle',
      experienceState: 'memory-reveal',
      liveAnnouncement: mem.caption ? `Opened ${mem.caption}` : 'Opened photo.',
    });
  },

  stepSelectedMemory(delta) {
    const state = get();
    if (state.experienceState !== 'memory-reveal' || !state.selectedMemoryId) return;
    const isHost = !state.isPublicSampleDemo && state.event?.role === 'admin';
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
      lastAlbumFocusId: nextMem.id,
      lastShuffledMemoryId: nextMem.id,
      liveAnnouncement: nextMem.caption
        ? `${nextMem.caption} (${nextIdx + 1} of ${navigable.length})`
        : `Photo ${nextIdx + 1} of ${navigable.length}`,
    });
  },

  closeReveal() {
    const { experienceState, returnStateAfterReveal, selectedMemoryId } = get();
    if (experienceState !== 'memory-reveal') return;
    set({
      lastAlbumFocusId: selectedMemoryId ?? get().lastAlbumFocusId,
      selectedMemoryId: null,
      experienceState: returnStateAfterReveal,
    });
  },

  openGallery(_reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (state.experienceState === 'gallery') return;

    clearAllActionTimers();
    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);

    set({
      selectedMemoryId: null,
      activeCueProp: null,
      emergingPrintSpec: null,
      experienceState: 'gallery',
      liveAnnouncement: state.isPublicSampleDemo
        ? 'Opened sample photos.'
        : 'Opened photo album.',
    });
  },

  closeGallery(_reducedMotion) {
    const state = get();
    if (state.experienceState !== 'gallery') return;
    soundscape.playTransition(false);
    set({
      experienceState: 'globe-idle',
      liveAnnouncement: 'Returned to snow globe.',
    });
  },

  openSlideshow(startMemoryId) {
    const state = get();
    const visible = state.memories.filter((m) => !m.hidden);
    if (visible.length < 2) return;
    const initial =
      (startMemoryId && visible.find((m) => m.id === startMemoryId)?.id) ||
      visible[0]!.id;
    set({
      selectedMemoryId: initial,
      experienceState: 'slideshow',
      liveAnnouncement: 'Started gathering slideshow.',
    });
  },

  closeSlideshow(lastShownMemoryId) {
    const state = get();
    if (state.experienceState !== 'slideshow') return;
    set({
      lastAlbumFocusId: lastShownMemoryId ?? state.selectedMemoryId ?? state.lastAlbumFocusId,
      selectedMemoryId: null,
      experienceState: 'gallery',
      liveAnnouncement: 'Ended slideshow and returned to album.',
    });
  },

  openShare(_reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (state.isPublicSampleDemo || !state.event) {
      set({ createModalOpen: true });
      return;
    }

    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);

    set({
      selectedMemoryId: null,
      experienceState: 'share',
      liveAnnouncement: 'Opened share options.',
    });
  },

  closeShare(_reducedMotion) {
    const state = get();
    if (state.experienceState !== 'share') return;
    soundscape.playTransition(false);
    set({
      experienceState: 'globe-idle',
      liveAnnouncement: 'Returned to snow globe.',
    });
  },

  enterGuestPreview(guestHash, roleLabel) {
    const ownerHash = window.location.hash;
    set({
      guestPreviewOrigin: { ownerHash, roleLabel },
    });
    window.location.hash = guestHash;
  },

  exitGuestPreview() {
    const origin = get().guestPreviewOrigin;
    if (!origin) return;
    set({ guestPreviewOrigin: null });
    window.location.hash = origin.ownerHash;
  },

  async openArchive(_reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    const ctx = state.archiveContext;
    if (!ctx) {
      state.showToast('Create or open a Keepsake archive link to browse past years.');
      return;
    }

    try {
      const client = getDataClient();
      const archive = await client.getArchive(ctx.familyPublicId, ctx.token);
      soundscape.playTransition(true);
      set({
        archive,
        selectedMemoryId: null,
        experienceState: 'archive',
        liveAnnouncement: `Opened ${archive.displayName ?? 'Keepsake'} archive.`,
      });
    } catch (err) {
      state.showToast(
        err instanceof Error ? err.message : 'Unable to open archive.'
      );
    }
  },

  closeArchive(_reducedMotion) {
    const state = get();
    if (state.experienceState !== 'archive') return;
    if (!state.event) return;
    soundscape.playTransition(false);
    set({ experienceState: 'globe-idle' });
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
    set((s) => ({
      event: created.event,
      memories: [],
      activeToken: created.tokens.adminToken,
      isPublicSampleDemo: false,
      guestPreviewOrigin: null,
      shuffleBagIds: [],
      lastShuffledMemoryId: null,
      activeCueProp: null,
      emergingPrintSpec: null,
      plaqueGlintPulse: s.plaqueGlintPulse + 1,
      hostBundle: stored,
      archiveContext: stored?.archiveToken
        ? {
            familyPublicId: created.familyPublicId,
            token: stored.archiveToken,
          }
        : null,
      experienceState: 'globe-idle',
      liveAnnouncement: `Created ${created.event.title}.`,
    }));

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
    get().showToast('Settings saved');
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
    get().showToast(hidden ? 'Photo hidden from guests' : 'Photo restored to guests');
  },

  async updateMemoryNote(memoryId, note, expectedNote) {
    const { event, activeToken, isPublicSampleDemo } = get();
    if (isPublicSampleDemo || !event || !activeToken || event.role !== 'admin') {
      throw new Error('Only the host can edit notes on this globe.');
    }
    const client = getDataClient();
    const updated = await client.patchMemory(
      event.publicId,
      memoryId,
      activeToken,
      { note, expectedNote }
    );
    set((s) => ({
      memories: s.memories.map((m) => (m.id === memoryId ? updated : m)),
    }));
    return updated;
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
      throw new Error('You do not have permission to delete this photo.');
    }

    removeMemoryDeleteToken(memoryId);

    set((s) => {
      const remaining = s.memories.filter((m) => m.id !== memoryId);
      const removedIndex = s.memories.findIndex((m) => m.id === memoryId);
      const nextFocusItem =
        remaining[removedIndex] ?? remaining[removedIndex - 1] ?? null;

      return {
        memories: remaining,
        shuffleBagIds: s.shuffleBagIds.filter((id) => id !== memoryId),
        lastAlbumFocusId: nextFocusItem?.id ?? null,
        selectedMemoryId: s.selectedMemoryId === memoryId ? null : s.selectedMemoryId,
        experienceState:
          s.selectedMemoryId === memoryId && s.experienceState === 'memory-reveal'
            ? s.returnStateAfterReveal
            : s.experienceState,
        event: s.event
          ? { ...s.event, memoryCount: Math.max(0, s.event.memoryCount - 1) }
          : null,
      };
    });

    get().showToast('Photo removed permanently');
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
      giftNoteOpen: false,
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
    get().showToast('Keepsake globe deleted');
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
        ? 'Ambient motion off.'
        : 'Ambient motion on.',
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
      get().showToast('Phone shake enabled — give it a gentle shake.');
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
    if (open) get().cancelActiveShake();
    set({ hostPanelOpen: open });
  },

  setCreateModalOpen(open) {
    if (open) get().cancelActiveShake();
    set({ createModalOpen: open });
  },

  setInfoModalOpen(open) {
    if (open) get().cancelActiveShake();
    set({ infoModalOpen: open });
  },

  setGiftNoteOpen(open) {
    if (open) get().cancelActiveShake();
    set({ giftNoteOpen: open });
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
    if (s.giftNoteOpen) {
      set({ giftNoteOpen: false });
      return;
    }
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
    if (s.experienceState === 'slideshow') {
      s.closeSlideshow();
      return;
    }
    if (s.experienceState === 'memory-reveal') {
      s.closeReveal();
      return;
    }
    if (s.experienceState === 'upload-select') {
      // UploadSheet handles its own unsaved-changes discard prompt via Escape!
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
