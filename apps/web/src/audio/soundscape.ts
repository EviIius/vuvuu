/**
 * Delicate procedural Web Audio soundscape for Keepsake.
 *
 * - Strictly optional; off by default to honor browser autoplay policies.
 * - Preference persisted in localStorage.
 * - Zero external audio file fetches; never blocks UI or interactions.
 */

const AUDIO_PREF_KEY = 'keepsake:audio-enabled';

class WinterSoundscape {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private ambienceGain: GainNode | null = null;
  private ambienceOscillators: OscillatorNode[] = [];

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

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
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
      this.startAmbience();
      this.playChime(659.25, 0.08, 0.5);
    } else {
      this.stopAmbience();
    }
    return this.enabled;
  }

  /** Called after first user interaction if user already enabled audio in a prior visit. */
  unlockIfPreferred(): void {
    if (this.enabled && !this.ambienceGain) {
      this.startAmbience();
    }
  }

  private startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.ambienceGain) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.018, ctx.currentTime + 1.4);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    master.connect(filter);
    filter.connect(ctx.destination);

    // Warm soft winter fifth drone (C4 + G4)
    const freqs = [261.63, 392.0];
    const oscs: OscillatorNode[] = [];
    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(master);
      osc.start();
      oscs.push(osc);
    }

    this.ambienceGain = master;
    this.ambienceOscillators = oscs;
  }

  private stopAmbience(): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    try {
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    } catch {
      // ignore
    }
    const oscs = this.ambienceOscillators;
    this.ambienceOscillators = [];
    this.ambienceGain = null;
    window.setTimeout(() => {
      for (const osc of oscs) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
    }, 400);
  }

  private playChime(freq: number, peakGain = 0.06, duration = 0.85, delay = 0): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  playShakeSwirl(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Gentle snow whoosh via bandpassed noise
    const bufferSize = Math.floor(ctx.sampleRate * 0.9);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.85);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.88);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();

    // Two sparkling bell notes
    this.playChime(783.99, 0.045, 0.7, 0.06);
    this.playChime(1046.5, 0.04, 0.9, 0.22);
  }

  playMemoryArrival(): void {
    this.playChime(523.25, 0.05, 0.7, 0);
    this.playChime(659.25, 0.05, 0.8, 0.14);
    this.playChime(783.99, 0.06, 1.0, 0.28);
  }

  playReveal(): void {
    this.playChime(880.0, 0.045, 0.75, 0);
  }

  playTransition(entering: boolean): void {
    if (entering) {
      this.playChime(587.33, 0.035, 0.65, 0);
      this.playChime(880.0, 0.035, 0.75, 0.1);
    } else {
      this.playChime(783.99, 0.035, 0.65, 0);
      this.playChime(523.25, 0.035, 0.75, 0.1);
    }
  }
}

export const soundscape = new WinterSoundscape();
