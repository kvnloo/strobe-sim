import {
  FLASHING_PATTERNS,
  HAZARD_BAND_MAX_HZ,
  HAZARD_BAND_MIN_HZ,
  HARDWARE_SLOTS,
  MAX_DURATION_MS,
  MIN_DURATION_MS,
  PATTERNS,
} from './constants.js';

/** Thrown when a flashing mode is requested without explicit safety acknowledgement. */
export class StrobeSafetyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StrobeSafetyError';
    this.code = 'SAFETY_NOT_ACKNOWLEDGED';
  }
}

const STATIC_MODES = new Set(['off', 'center-block', 'horizon-mask']);

/** True when the mode changes luminance over time. `center-block` flashes only with `peripheralStrobe`. */
export function isFlashingMode(mode, peripheralStrobe = false) {
  if (mode === 'center-block') return peripheralStrobe === true;
  return FLASHING_PATTERNS.includes(mode);
}

/**
 * Classify the photosensitive hazard of a mode at a given flicker frequency.
 *  - `safe-static`  : non-flashing (`off`, `center-block`, `horizon-mask`), any hz
 *  - `low-hz`       : flashing, below the 3 Hz band
 *  - `caution-band` : flashing, 3-30 Hz inclusive (photosensitive risk band)
 *  - `high-hz`      : flashing, above 30 Hz
 * All flashing levels still require explicit acknowledgement.
 */
export function classifyFrequencyHazard(hz, mode) {
  if (STATIC_MODES.has(mode)) return 'safe-static';
  if (typeof hz !== 'number' || Number.isNaN(hz) || hz < 0) {
    throw new RangeError(`hz must be a non-negative number, got ${hz}`);
  }
  if (hz < HAZARD_BAND_MIN_HZ) return 'low-hz';
  if (hz <= HAZARD_BAND_MAX_HZ) return 'caution-band';
  return 'high-hz';
}

/**
 * Telemetry tag for REAL Senaptec glasses driven from a hardware slot (a..k).
 * The screen strobe is always off: the glasses do the occlusion, the app only records it.
 */
export function createHardwareGlassesTag(slot, openMs, closedMs, pattern = 'full') {
  const s = typeof slot === 'string' ? slot.toLowerCase() : slot;
  if (!HARDWARE_SLOTS.includes(s)) {
    throw new RangeError(`slot must be one of a..k, got ${slot}`);
  }
  for (const [name, v] of [['openMs', openMs], ['closedMs', closedMs]]) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < MIN_DURATION_MS || v > MAX_DURATION_MS) {
      throw new RangeError(`${name} must be a number in [${MIN_DURATION_MS}, ${MAX_DURATION_MS}] ms, got ${v}`);
    }
  }
  if (!PATTERNS.includes(pattern)) {
    throw new RangeError(`unknown pattern ${pattern}`);
  }
  const periodMs = openMs + closedMs;
  const hz = 1000 / periodMs;
  return Object.freeze({
    type: 'hardware-glasses',
    slot: s,
    openMs,
    closedMs,
    pattern,
    screenStrobe: 'off',
    hz,
    dutyCycle: openMs / periodMs,
    hazardLevel: pattern === 'off' ? 'safe-static' : classifyFrequencyHazard(hz, pattern),
    label: `senaptec:${s} ${openMs}/${closedMs}ms ${pattern}`,
  });
}
