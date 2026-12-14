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
  detectMotionSupport,
  requestMotionPermission,
  triggerSubtleHaptic,
  type MotionSupportStatus,
} from '../motion/shakeDetector';
import { resolveTheme, type VisualQuality } from '../themes/registry';
import {
  canTransition,
  isTransitionLocked,
  selectRandomMemory,
  type ExperienceState,
} from './machine';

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
  lastShuffledMemoryId: string | null;

  shakePulse: number;
  arrivalPulse: number;
  quality: VisualQuality;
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

  triggerShake: (reducedMotion: boolean) => void;
  selectMemory: (memoryId: string) => void;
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
  lastShuffledMemoryId: null,

  shakePulse: 0,
  arrivalPulse: 0,
  quality: detectInitialQuality(),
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
      errorMessage: null,
      selectedMemoryId: null,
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
            hostBundle: getHostBundle(def.eventPublicId),
            createModalOpen: true,
            experienceState: 'globe-idle',
          });
        } else {
          set({
            event: null,
            memories: [],
            activeToken: null,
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
          // Shared production mode without an event link: still show the welcoming centerpiece snow globe
          // with a quiet Create Keepsake prompt rather than a dashboard.
          set({
            event: null,
            memories: [],
            activeToken: null,
            hostBundle: null,
            archiveContext: null,
            experienceState: 'globe-idle',
            liveAnnouncement: 'Welcome to Keepsake.',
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

      // Only expose stored host bundle if the active link actually has admin role!
      const storedHost =
        evt.role === 'admin' ? getHostBundle(evt.publicId) : null;

      set({
        event: evt,
        memories: mems,
        activeToken: parsed.token,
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
        experienceState: 'error',
        errorMessage: msg,
      });
    }
  },

  async refreshMemories() {
    const { event, activeToken } = get();
    if (!event || !activeToken) return;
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
    if (!state.event) {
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
          ? 'This is a view-only link. Ask your host for the contributor QR to add photos.'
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
    const { event, activeToken } = get();
    if (!event || !activeToken) return;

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
      const duration = reducedMotion ? 360 : theme.transitions.arrivalMs;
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
        get().showToast('Your memory is glowing inside the globe', result.memory.id);
      }, duration);
    } catch (err) {
      set({ experienceState: 'upload-select' });
      throw err;
    }
  },

  triggerShake(reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (
      state.experienceState === 'gallery' ||
      state.experienceState === 'share' ||
      state.experienceState === 'archive' ||
      state.experienceState === 'upload-select'
    ) {
      return;
    }

    soundscape.unlockIfPreferred();
    soundscape.playShakeSwirl();
    triggerSubtleHaptic();

    const chosen = selectRandomMemory(state.memories, state.lastShuffledMemoryId);
    const theme = resolveTheme(state.event?.themeId);

    set((s) => ({
      shakePulse: s.shakePulse + 1,
      selectedMemoryId: null,
      experienceState: 'shuffling',
      liveAnnouncement: chosen
        ? 'Shaking the snow globe to reveal a memory.'
        : 'Shaking the snow globe.',
    }));

    clearTransitionTimer();
    const waitMs = reducedMotion ? 260 : chosen ? theme.transitions.shuffleMs : 1100;

    transitionTimer = window.setTimeout(() => {
      if (chosen) {
        soundscape.playReveal();
        set({
          selectedMemoryId: chosen.id,
          lastShuffledMemoryId: chosen.id,
          returnStateAfterReveal: 'globe-idle',
          experienceState: 'memory-reveal',
          liveAnnouncement: chosen.caption
            ? `Revealed memory: ${chosen.caption}`
            : 'Revealed a random memory from the snow globe.',
        });
      } else {
        set({ experienceState: 'globe-idle' });
        get().showToast('Add a photo to reveal memories when you shake');
      }
    }, waitMs);
  },

  selectMemory(memoryId) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    const exists = state.memories.some((m) => m.id === memoryId);
    if (!exists) return;

    soundscape.unlockIfPreferred();
    soundscape.playReveal();

    set({
      selectedMemoryId: memoryId,
      returnStateAfterReveal:
        state.experienceState === 'gallery' ? 'gallery' : 'globe-idle',
      experienceState: 'memory-reveal',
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

    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);

    const theme = resolveTheme(state.event?.themeId);
    set({
      selectedMemoryId: null,
      experienceState: reducedMotion ? 'gallery' : 'gallery-transition',
      liveAnnouncement: 'Opening memory gallery.',
    });

    if (!reducedMotion) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'gallery' });
      }, theme.transitions.galleryMs);
    }
  },

  closeGallery(reducedMotion) {
    const state = get();
    if (state.experienceState !== 'gallery') return;

    soundscape.playTransition(false);
    const theme = resolveTheme(state.event?.themeId);
    set({
      experienceState: reducedMotion ? 'globe-idle' : 'gallery-transition',
      liveAnnouncement: 'Returning to snow globe.',
    });

    if (!reducedMotion) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'globe-idle' });
      }, Math.round(theme.transitions.galleryMs * 0.85));
    }
  },

  openShare(reducedMotion) {
    const state = get();
    if (isTransitionLocked(state.experienceState)) return;
    if (!state.event) {
      set({ createModalOpen: true });
      return;
    }

    soundscape.unlockIfPreferred();
    soundscape.playTransition(true);
    const theme = resolveTheme(state.event.themeId);

    set({
      selectedMemoryId: null,
      experienceState: reducedMotion ? 'share' : 'share-transition',
      liveAnnouncement: 'Opening Keepsake share QR card.',
    });

    if (!reducedMotion) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'share' });
      }, theme.transitions.shareMs);
    }
  },

  closeShare(reducedMotion) {
    const state = get();
    if (state.experienceState !== 'share') return;

    soundscape.playTransition(false);
    const theme = resolveTheme(state.event?.themeId);
    set({
      experienceState: reducedMotion ? 'globe-idle' : 'share-transition',
      liveAnnouncement: 'Returning to snow globe.',
    });

    if (!reducedMotion) {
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

    try {
      const client = getDataClient();
      const archive = await client.getArchive(ctx.familyPublicId, ctx.token);
      soundscape.playTransition(true);
      const theme = resolveTheme(state.event?.themeId);
      set({
        archive,
        selectedMemoryId: null,
        experienceState: reducedMotion ? 'archive' : 'archive-transition',
        liveAnnouncement: `Opened ${archive.displayName ?? 'Keepsake'} archive.`,
      });

      if (!reducedMotion) {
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

    soundscape.playTransition(false);
    const theme = resolveTheme(state.event.themeId);
    set({
      experienceState: reducedMotion ? 'globe-idle' : 'archive-transition',
    });
    if (!reducedMotion) {
      clearTransitionTimer();
      transitionTimer = window.setTimeout(() => {
        set({ experienceState: 'globe-idle' });
      }, Math.round(theme.transitions.archiveMs * 0.8));
    }
  },

  openArchiveYear(eventPublicId) {
    const { archiveContext } = get();
    if (!archiveContext) return;
    // Check if host owns this year locally so host controls remain accessible if in own browser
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
    const { event, activeToken } = get();
    if (!event || !activeToken || event.role !== 'admin') return;
    const client = getDataClient();
    const updated = await client.patchEvent(event.publicId, activeToken, patch);
    set({ event: updated });
    get().showToast('Keepsake settings updated');
  },

  async toggleMemoryHidden(memoryId, hidden) {
    const { event, activeToken } = get();
    if (!event || !activeToken || event.role !== 'admin') return;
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
    const { event, activeToken } = get();
    if (!event) return;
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
    const { event, activeToken, archiveContext } = get();
    if (!event || !activeToken || event.role !== 'admin') return;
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
