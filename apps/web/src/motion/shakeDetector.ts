/**
 * Progressive-enhancement physical shake detector for mobile devices.
 *
 * - Never required: the visible manual Shake button always works.
 * - Requires HTTPS and an explicit user gesture where `DeviceMotionEvent.requestPermission` exists (iOS Safari).
 * - Multi-peak window + cooldown avoids accidental triggers from walking.
 */

export interface ShakeConfig {
  /** Peak acceleration delta (m/s^2) above resting gravity (~9.81). Tunable constant. */
  peakThreshold: number;
  /** Minimum distinct peaks required inside windowMs. */
  requiredPeaks: number;
  /** Time window in ms to count peaks. */
  windowMs: number;
  /** Minimum spacing between distinct peaks in ms. */
  minPeakGapMs: number;
  /** Cooldown after a shake fires in ms. */
  cooldownMs: number;
}

export const DEFAULT_SHAKE_CONFIG: ShakeConfig = {
  peakThreshold: 14.2,
  requiredPeaks: 2,
  windowMs: 650,
  minPeakGapMs: 110,
  cooldownMs: 1500,
};

export type MotionSupportStatus =
  | 'unsupported'
  | 'needs-permission'
  | 'ready'
  | 'granted'
  | 'denied';

type DeviceMotionWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

export function detectMotionSupport(): MotionSupportStatus {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    return 'unsupported';
  }
  if (!window.isSecureContext && window.location.hostname !== 'localhost') {
    return 'unsupported';
  }
  const isTouchDevice =
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  if (!isTouchDevice) {
    return 'unsupported';
  }
  const dm = window.DeviceMotionEvent as DeviceMotionWithPermission;
  if (typeof dm.requestPermission === 'function') {
    return 'needs-permission';
  }
  return 'ready';
}

export async function requestMotionPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    return false;
  }
  const dm = window.DeviceMotionEvent as DeviceMotionWithPermission;
  if (typeof dm.requestPermission === 'function') {
    try {
      const result = await dm.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Stateful acceleration peak evaluator (pure & unit-testable).
 */
export class ShakeHeuristic {
  private readonly config: ShakeConfig;
  private peakTimestamps: number[] = [];
  private lastTriggerAt = -Infinity;

  constructor(config: Partial<ShakeConfig> = {}) {
    this.config = { ...DEFAULT_SHAKE_CONFIG, ...config };
  }

  /**
   * Feeds one accelerometer sample. Returns true when a deliberate shake is detected.
   */
  sample(
    ax: number | null | undefined,
    ay: number | null | undefined,
    az: number | null | undefined,
    includesGravity: boolean,
    timestampMs: number
  ): boolean {
    if (ax == null || ay == null || az == null) return false;
    if (timestampMs - this.lastTriggerAt < this.config.cooldownMs) {
      return false;
    }

    const rawMagnitude = Math.sqrt(ax * ax + ay * ay + az * az);
    const effectiveDelta = includesGravity
      ? Math.abs(rawMagnitude - 9.81)
      : rawMagnitude;

    if (effectiveDelta < this.config.peakThreshold) {
      return false;
    }

    // Prune stale peaks outside window
    this.peakTimestamps = this.peakTimestamps.filter(
      (t) => timestampMs - t <= this.config.windowMs
    );

    const lastPeak = this.peakTimestamps[this.peakTimestamps.length - 1];
    if (lastPeak !== undefined && timestampMs - lastPeak < this.config.minPeakGapMs) {
      return false;
    }

    this.peakTimestamps.push(timestampMs);

    if (this.peakTimestamps.length >= this.config.requiredPeaks) {
      this.peakTimestamps = [];
      this.lastTriggerAt = timestampMs;
      return true;
    }

    return false;
  }

  reset(): void {
    this.peakTimestamps = [];
    this.lastTriggerAt = -Infinity;
  }
}

export function subscribeToPhysicalShake(
  onShake: () => void,
  config?: Partial<ShakeConfig>
): () => void {
  const heuristic = new ShakeHeuristic(config);

  const listener = (event: DeviceMotionEvent) => {
    const linear = event.acceleration;
    const withGravity = event.accelerationIncludingGravity;
    const now = performance.now();

    const useLinear =
      linear != null &&
      (linear.x != null || linear.y != null || linear.z != null);

    const triggered = useLinear
      ? heuristic.sample(linear.x, linear.y, linear.z, false, now)
      : heuristic.sample(
          withGravity?.x,
          withGravity?.y,
          withGravity?.z,
          true,
          now
        );

    if (triggered) {
      onShake();
    }
  };

  window.addEventListener('devicemotion', listener);
  return () => {
    window.removeEventListener('devicemotion', listener);
  };
}

export function triggerSubtleHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([18, 28, 22]);
    }
  } catch {
    // Haptics are strictly optional
  }
}
