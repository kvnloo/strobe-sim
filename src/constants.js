/** Shared constants. No logic, no allocation after module load. */

export const PATTERNS = Object.freeze([
  'off',
  'center-block',
  'alt-hemi',
  'unilateral',
  'full',
  'quadrant-4cycle',
  'rhythm-sync',
]);

/** Patterns that flash (change luminance over time) and therefore require safety acknowledgement. */
export const FLASHING_PATTERNS = Object.freeze([
  'full',
  'alt-hemi',
  'unilateral',
  'quadrant-4cycle',
  'rhythm-sync',
]);

export const SUPPORTED_REFRESH_RATES = Object.freeze([60, 120, 240, 360, 540]);

/** Rect buffer layout: up to 8 rects of [x, y, w, h, alpha], all normalized 0..1. */
export const MAX_RECTS = 8;
export const RECT_STRIDE = 5;
export const RECTS_LENGTH = MAX_RECTS * RECT_STRIDE;

export const MIN_DURATION_MS = 1;
export const MAX_DURATION_MS = 10000;

export const CENTER_FRACTION_MIN = 0.25;
export const CENTER_FRACTION_MAX = 0.55;

/** Photosensitive-risk band (Hz), inclusive. */
export const HAZARD_BAND_MIN_HZ = 3;
export const HAZARD_BAND_MAX_HZ = 30;

export const HAZARD_LEVELS = Object.freeze(['safe-static', 'low-hz', 'caution-band', 'high-hz']);

export const HARDWARE_SLOTS = Object.freeze(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']);
