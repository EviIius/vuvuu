/**
 * Antique Heirloom Christmas Music-Box Synthesizer for Keepsake.
 *
 * - Plays 4 beloved public-domain Christmas carols arranged for a Swiss wind-up music box
 *   (celesta tine pluck + warm harmony + subtle wooden-room echo delay).
 * - Strictly off by default (honoring autoplay policies), persisted in localStorage.
 * - Zero external MP3 downloads; works offline and never blocks interactions.
 */

const AUDIO_PREF_KEY = 'keepsake:audio-enabled';

const NOTE_FREQ: Record<string, number> = {
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  F6: 1396.91,
  G6: 1567.98,
  A6: 1760.0,
};

interface MusicBoxStep {
  /** Melody note(s) in crystalline music-box register, or null for rest. */
  melody: string | string[] | null;
  /** Optional warm lower accompaniment chord/bass note(s). */
  harmony?: string[];
  /** Step duration in beats. */
  beats: number;
}

interface CarolArrangement {
  title: string;
  beatSec: number;
  steps: MusicBoxStep[];
}

const CHRISTMAS_CAROLS: CarolArrangement[] = [
  {
    title: 'Silent Night',
    beatSec: 0.43,
    steps: [
      { melody: 'G5', harmony: ['C4', 'E4'], beats: 1.5 },
      { melody: 'A5', beats: 0.5 },
      { melody: 'G5', harmony: ['G4'], beats: 1.0 },
      { melody: 'E5', harmony: ['C4', 'G4'], beats: 3.0 },

      { melody: 'G5', harmony: ['C4', 'E4'], beats: 1.5 },
      { melody: 'A5', beats: 0.5 },
      { melody: 'G5', harmony: ['G4'], beats: 1.0 },
      { melody: 'E5', harmony: ['C4', 'G4'], beats: 3.0 },

      { melody: 'D6', harmony: ['G3', 'D4'], beats: 2.0 },
      { melody: 'D6', harmony: ['G4'], beats: 1.0 },
      { melody: 'B5', harmony: ['G3', 'D4'], beats: 3.0 },

      { melody: 'C6', harmony: ['C4', 'E4'], beats: 2.0 },
      { melody: 'C6', harmony: ['G4'], beats: 1.0 },
      { melody: 'G5', harmony: ['C4', 'E4'], beats: 3.0 },

      { melody: 'A5', harmony: ['F4', 'A4'], beats: 2.0 },
      { melody: 'A5', harmony: ['C5'], beats: 1.0 },
      { melody: 'C6', harmony: ['F4'], beats: 1.5 },
      { melody: 'B5', beats: 0.5 },
      { melody: 'A5', harmony: ['C5'], beats: 1.0 },

      { melody: 'G5', harmony: ['C4', 'E4'], beats: 1.5 },
      { melody: 'A5', beats: 0.5 },
      { melody: 'G5', harmony: ['G4'], beats: 1.0 },
      { melody: 'E5', harmony: ['C4', 'G4'], beats: 3.0 },

      { melody: 'D6', harmony: ['G3', 'D4'], beats: 2.0 },
      { melody: 'D6', harmony: ['G4'], beats: 1.0 },
      { melody: 'F6', harmony: ['G3', 'B3'], beats: 1.5 },
      { melody: 'D6', beats: 0.5 },
      { melody: 'B5', harmony: ['D4'], beats: 1.0 },

      { melody: 'C6', harmony: ['C4', 'E4', 'G4'], beats: 3.0 },
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 3.0 },

      { melody: 'C6', harmony: ['C4', 'E4'], beats: 1.0 },
      { melody: 'G5', beats: 1.0 },
      { melody: 'E5', harmony: ['C4'], beats: 1.0 },
      { melody: 'G5', harmony: ['G3', 'D4'], beats: 1.5 },
      { melody: 'F5', beats: 0.5 },
      { melody: 'D5', harmony: ['B3'], beats: 1.0 },

      { melody: ['C5', 'E5', 'C6'], harmony: ['C4', 'G4'], beats: 4.5 },
    ],
  },
  {
    title: 'We Wish You a Merry Christmas',
    beatSec: 0.36,
    steps: [
      { melody: 'G5', beats: 1.0 },
      { melody: 'C6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'C6', beats: 0.5 },
      { melody: 'D6', beats: 0.5 },
      { melody: 'C6', harmony: ['E4'], beats: 0.5 },
      { melody: 'B5', beats: 0.5 },
      { melody: 'A5', harmony: ['F4', 'C5'], beats: 1.0 },
      { melody: 'A5', beats: 1.0 },
      { melody: 'A5', harmony: ['F4'], beats: 1.0 },

      { melody: 'D6', harmony: ['D4', 'A4'], beats: 1.0 },
      { melody: 'D6', beats: 0.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'D6', harmony: ['G4'], beats: 0.5 },
      { melody: 'C6', beats: 0.5 },
      { melody: 'B5', harmony: ['G3', 'D4'], beats: 1.0 },
      { melody: 'G5', beats: 1.0 },
      { melody: 'G5', harmony: ['G3'], beats: 1.0 },

      { melody: 'E6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'E6', harmony: ['E4'], beats: 0.5 },
      { melody: 'D6', beats: 0.5 },
      { melody: 'C6', harmony: ['A3', 'E4'], beats: 1.0 },
      { melody: 'A5', beats: 1.0 },
      { melody: 'G5', harmony: ['F4'], beats: 0.5 },
      { melody: 'G5', beats: 0.5 },

      { melody: 'A5', harmony: ['F4', 'C5'], beats: 1.0 },
      { melody: 'D6', harmony: ['G3', 'D4'], beats: 1.0 },
      { melody: 'B5', harmony: ['G3', 'B3'], beats: 1.0 },
      { melody: ['C6', 'E5'], harmony: ['C4', 'G4'], beats: 3.0 },
    ],
  },
  {
    title: 'O Christmas Tree',
    beatSec: 0.4,
    steps: [
      { melody: 'G5', beats: 1.0 },
      { melody: 'C6', harmony: ['C4', 'E4'], beats: 0.75 },
      { melody: 'C6', beats: 0.25 },
      { melody: 'C6', harmony: ['G4'], beats: 1.0 },
      { melody: 'D6', beats: 1.0 },
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 0.75 },
      { melody: 'E6', beats: 0.25 },
      { melody: 'E6', harmony: ['E4'], beats: 1.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'D6', harmony: ['D4'], beats: 0.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'F6', harmony: ['F4', 'A4'], beats: 1.0 },
      { melody: 'B5', harmony: ['G3', 'D4'], beats: 1.0 },
      { melody: 'D6', harmony: ['G3'], beats: 1.0 },
      { melody: 'C6', harmony: ['C4', 'E4'], beats: 2.0 },

      { melody: 'G6', harmony: ['C4', 'G4'], beats: 0.5 },
      { melody: 'G6', beats: 0.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'A6', harmony: ['A3', 'E4'], beats: 1.5 },
      { melody: 'G6', beats: 0.5 },
      { melody: 'G6', beats: 0.5 },
      { melody: 'F6', harmony: ['D4', 'A4'], beats: 0.5 },
      { melody: 'F6', beats: 1.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'D6', harmony: ['G3', 'D4'], beats: 0.5 },
      { melody: 'G6', beats: 1.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 0.5 },
      { melody: 'E6', beats: 1.5 },

      { melody: 'G5', beats: 1.0 },
      { melody: 'C6', harmony: ['C4', 'E4'], beats: 0.75 },
      { melody: 'C6', beats: 0.25 },
      { melody: 'C6', harmony: ['G4'], beats: 1.0 },
      { melody: 'D6', beats: 1.0 },
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 0.75 },
      { melody: 'E6', beats: 0.25 },
      { melody: 'E6', beats: 1.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'D6', harmony: ['F4'], beats: 0.5 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'F6', harmony: ['F4', 'A4'], beats: 1.0 },
      { melody: 'B5', harmony: ['G3', 'D4'], beats: 1.0 },
      { melody: 'D6', harmony: ['G3'], beats: 1.0 },
      { melody: ['C6', 'E5'], harmony: ['C4', 'G4'], beats: 3.0 },
    ],
  },
  {
    title: 'Jingle Bells',
    beatSec: 0.32,
    steps: [
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'E6', beats: 1.0 },
      { melody: 'E6', harmony: ['E4'], beats: 2.0 },

      { melody: 'E6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'E6', beats: 1.0 },
      { melody: 'E6', harmony: ['E4'], beats: 2.0 },

      { melody: 'E6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'G6', beats: 1.0 },
      { melody: 'C6', harmony: ['E4'], beats: 1.5 },
      { melody: 'D6', beats: 0.5 },
      { melody: 'E6', harmony: ['C4', 'G4'], beats: 3.5 },
      { melody: null, beats: 0.5 },

      { melody: 'F6', harmony: ['F4', 'C5'], beats: 1.0 },
      { melody: 'F6', beats: 1.0 },
      { melody: 'F6', harmony: ['A4'], beats: 1.5 },
      { melody: 'F6', beats: 0.5 },
      { melody: 'F6', harmony: ['C4', 'G4'], beats: 1.0 },
      { melody: 'E6', beats: 1.0 },
      { melody: 'E6', harmony: ['E4'], beats: 1.0 },
      { melody: 'E6', beats: 0.5 },
      { melody: 'E6', beats: 0.5 },

      { melody: 'G6', harmony: ['G3', 'D4'], beats: 1.0 },
      { melody: 'G6', beats: 1.0 },
      { melody: 'F6', harmony: ['G3', 'B3'], beats: 1.0 },
      { melody: 'D6', beats: 1.0 },
      { melody: ['C6', 'E5'], harmony: ['C4', 'G4'], beats: 3.5 },
    ],
  },
];

class ChristmasMusicBox {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbInput: GainNode | null = null;
  private enabled = false;
  private playing = false;
  private songIndex = 0;
  private stepIndex = 0;
  private timerId: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.enabled = window.localStorage.getItem(AUDIO_PREF_KEY) === 'true';
      } catch {
        this.enabled = false;
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getCurrentSongTitle(): string {
    return CHRISTMAS_CAROLS[this.songIndex]?.title ?? 'Silent Night';
  }

  private ensureAudioGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const master = this.ctx.createGain();
      master.gain.value = 0.72;
      master.connect(this.ctx.destination);
      this.masterGain = master;

      // Warm subtle wooden-room echo delay for authentic antique music-box resonance
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.24;

      const damp = this.ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2400;

      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.24;

      const wet = this.ctx.createGain();
      wet.gain.value = 0.28;

      const bus = this.ctx.createGain();
      bus.connect(master); // dry path
      bus.connect(delay);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      damp.connect(wet);
      wet.connect(master);

      this.reverbInput = bus;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  setEnabled(next: boolean): boolean {
    this.enabled = next;
    try {
      window.localStorage.setItem(AUDIO_PREF_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }

    if (next) {
      this.startMusicBox();
    } else {
      this.stopMusicBox();
    }
    return this.enabled;
  }

  /** Switches to the next holiday carol while playing. */
  nextCarol(): string {
    this.songIndex = (this.songIndex + 1) % CHRISTMAS_CAROLS.length;
    this.stepIndex = 0;
    if (this.enabled) {
      this.stopMusicBox();
      this.startMusicBox();
    }
    return this.getCurrentSongTitle();
  }

  /** Called after first user interaction if audio was previously enabled. */
  unlockIfPreferred(): void {
    if (this.enabled && !this.playing) {
      this.startMusicBox();
    }
  }

  /** Plucks a single crystalline antique music-box steel tine. */
  private pluckTine(
    freq: number,
    volume: number,
    ringSec: number,
    delaySec = 0,
    isHarmony = false
  ): void {
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.reverbInput) return;

    const start = ctx.currentTime + delaySec;

    // Primary resonant tine
    const osc = ctx.createOscillator();
    osc.type = isHarmony ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.007);
    env.gain.exponentialRampToValueAtTime(volume * 0.28, start + ringSec * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, start + ringSec);

    osc.connect(env);
    env.connect(this.reverbInput);
    osc.start(start);
    osc.stop(start + ringSec + 0.06);

    // Metallic music-box bell shimmer overtone (fast decay)
    if (!isHarmony) {
      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2.0, start);

      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(freq * 3.004, start);

      const shimmerEnv = ctx.createGain();
      shimmerEnv.gain.setValueAtTime(0.0001, start);
      shimmerEnv.gain.linearRampToValueAtTime(volume * 0.24, start + 0.004);
      shimmerEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

      const pingEnv = ctx.createGain();
      pingEnv.gain.setValueAtTime(0.0001, start);
      pingEnv.gain.linearRampToValueAtTime(volume * 0.1, start + 0.003);
      pingEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

      shimmer.connect(shimmerEnv);
      shimmerEnv.connect(this.reverbInput);
      ping.connect(pingEnv);
      pingEnv.connect(this.reverbInput);

      shimmer.start(start);
      ping.start(start);
      shimmer.stop(start + 0.4);
      ping.stop(start + 0.18);
    }
  }

  private startMusicBox(): void {
    const ctx = this.ensureAudioGraph();
    if (!ctx || this.playing) return;
    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(
        Math.max(0.0001, this.masterGain.gain.value),
        now
      );
      // Smooth 400ms fade-in when switching music box on
      this.masterGain.gain.linearRampToValueAtTime(0.72, now + 0.4);
    }
    this.playing = true;
    this.scheduleNextStep();
  }

  private stopMusicBox(): void {
    this.playing = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(
        Math.max(0.0001, this.masterGain.gain.value),
        now
      );
      // Smooth 380ms fade-out when switching music box off
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.38);
    }
  }

  private scheduleNextStep(): void {
    if (!this.playing || !this.enabled) return;

    const carol = CHRISTMAS_CAROLS[this.songIndex]!;
    const step = carol.steps[this.stepIndex];

    if (!step) {
      // Gentle breath between Christmas carols before rotating to the next tune
      this.songIndex = (this.songIndex + 1) % CHRISTMAS_CAROLS.length;
      this.stepIndex = 0;
      this.timerId = window.setTimeout(() => this.scheduleNextStep(), 2200);
      return;
    }

    const ringDur = Math.max(0.95, Math.min(2.4, step.beats * carol.beatSec * 1.8));

    if (step.harmony) {
      step.harmony.forEach((n, idx) => {
        const f = NOTE_FREQ[n];
        if (f) {
          this.pluckTine(f, 0.036, ringDur * 1.1, idx * 0.025, true);
        }
      });
    }

    if (step.melody) {
      const notes = Array.isArray(step.melody) ? step.melody : [step.melody];
      notes.forEach((n, idx) => {
        const f = NOTE_FREQ[n];
        if (f) {
          // Subtle human music-box pin micro-offset
          this.pluckTine(f, 0.068, ringDur, idx * 0.032, false);
        }
      });
    }

    this.stepIndex += 1;
    const waitMs = Math.round(step.beats * carol.beatSec * 1000);
    this.timerId = window.setTimeout(() => this.scheduleNextStep(), waitMs);
  }

  /** Festive sleigh-bell shimmer + soft snow swirl when shaking the snow globe. */
  playShakeSwirl(): void {
    if (!this.enabled) return;
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.reverbInput) return;

    // Sparkling sleigh-bell jingle cluster
    const bellNotes = [1567.98, 2093.0, 2637.02, 2349.32, 3135.96];
    bellNotes.forEach((freq, idx) => {
      this.pluckTine(freq, 0.034, 0.55, idx * 0.048, false);
    });

    // Soft snow flurry whoosh
    const bufferSize = Math.floor(ctx.sampleRate * 0.75);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.4;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.7);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.038, ctx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.72);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.reverbInput);
    noise.start();
  }

  /** Ascending festive celesta glissando when a new photo sweeps into the globe. */
  playMemoryArrival(): void {
    if (!this.enabled) return;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((f, idx) => {
      this.pluckTine(f, 0.052, 1.0, idx * 0.085, false);
    });
  }

  /** Delicate music-box bell arpeggio when revealing a memory. */
  playReveal(): void {
    if (!this.enabled) return;
    this.pluckTine(783.99, 0.048, 0.9, 0, false);
    this.pluckTine(1046.5, 0.052, 1.1, 0.07, false);
  }

  playTransition(entering: boolean): void {
    if (!this.enabled) return;
    if (entering) {
      this.pluckTine(659.25, 0.04, 0.7, 0, false);
      this.pluckTine(987.77, 0.04, 0.85, 0.08, false);
    } else {
      this.pluckTine(987.77, 0.04, 0.7, 0, false);
      this.pluckTine(659.25, 0.04, 0.85, 0.08, false);
    }
  }
}

export const soundscape = new ChristmasMusicBox();
