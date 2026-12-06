export {
  PATTERNS,
  FLASHING_PATTERNS,
  SUPPORTED_REFRESH_RATES,
  MAX_RECTS,
  RECT_STRIDE,
  RECTS_LENGTH,
  MIN_DURATION_MS,
  MAX_DURATION_MS,
  CENTER_FRACTION_MIN,
  CENTER_FRACTION_MAX,
  HAZARD_BAND_MIN_HZ,
  HAZARD_BAND_MAX_HZ,
  HAZARD_LEVELS,
  HARDWARE_SLOTS,
} from './constants.js';
export {
  quantizeCycle,
  frameDurationMs,
  msToFrames,
  desaturationForOpenMs,
} from './quantize.js';
export {
  StrobeSafetyError,
  classifyFrequencyHazard,
  isFlashingMode,
  createHardwareGlassesTag,
} from './safety.js';
export { PRESETS, DEFAULT_QUADRANT_CYCLES } from './presets.js';
export { StrobeController, createStrobeController, createStrobeState } from './controller.js';
export { drawStrobeOverlay } from './draw.js';
