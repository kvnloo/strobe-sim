import { MIN_DURATION_MS, MAX_DURATION_MS } from './constants.js';

/** Nudge so that t = k * frameMs (with float error) still lands on frame k. */
export const FRAME_EPSILON = 1e-6;

function assertRefresh(refreshHz) {
  if (typeof refreshHz !== 'number' || !Number.isFinite(refreshHz) || refreshHz <= 0) {
    throw new RangeError(`refreshHz must be a positive finite number, got ${refreshHz}`);
  }
}

function assertDuration(name, ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < MIN_DURATION_MS || ms > MAX_DURATION_MS) {
    throw new RangeError(`${name} must be a number in [${MIN_DURATION_MS}, ${MAX_DURATION_MS}] ms, got ${ms}`);
  }
}

/** Duration of one display frame in ms. */
export function frameDurationMs(refreshHz) {
  assertRefresh(refreshHz);
  return 1000 / refreshHz;
}

/** Round a duration to a whole number of display frames (minimum 1). Half rounds up. */
export function msToFrames(ms, refreshHz) {
  const f = Math.round((ms * refreshHz) / 1000);
  return f < 1 ? 1 : f;
}

/**
 * Heuristic for the chromatic desaturation reported with very short open windows
 * (empirical note: ~25 ms open visibly desaturates colour).
 * 0 at >= 100 ms open, rising linearly to 1 as the open window approaches 0 ms.
 * 25 ms -> 0.75.
 */
export function desaturationForOpenMs(openMs) {
  const d = (100 - openMs) / 100;
  return d < 0 ? 0 : d > 1 ? 1 : d;
}

/**
 * Quantize an open/closed strobe cycle to whole display frames so the duty cycle
 * never drifts or beats against the display refresh.
 *
 * @param {number} openMs   1..10000
 * @param {number} closedMs 1..10000
 * @param {number} refreshHz display refresh (60/120/240/360/540 typical)
 * @param {number} [desaturationStrength=1] 0..1 scale on the derived desaturation
 */
export function quantizeCycle(openMs, closedMs, refreshHz, desaturationStrength = 1) {
  assertRefresh(refreshHz);
  assertDuration('openMs', openMs);
  assertDuration('closedMs', closedMs);
  if (typeof desaturationStrength !== 'number' || !(desaturationStrength >= 0 && desaturationStrength <= 1)) {
    throw new RangeError(`desaturationStrength must be in [0, 1], got ${desaturationStrength}`);
  }
  const openFrames = msToFrames(openMs, refreshHz);
  const closedFrames = msToFrames(closedMs, refreshHz);
  const periodFrames = openFrames + closedFrames;
  // Multiply before dividing so whole-frame results are exact (e.g. 6 * 1000 / 60 === 100).
  const qOpenMs = (openFrames * 1000) / refreshHz;
  const qClosedMs = (closedFrames * 1000) / refreshHz;
  const periodMs = (periodFrames * 1000) / refreshHz;
  return {
    refreshHz,
    frameDurationMs: 1000 / refreshHz,
    openFrames,
    closedFrames,
    periodFrames,
    openMs: qOpenMs,
    closedMs: qClosedMs,
    periodMs,
    /** Flicker frequency of the quantized cycle. */
    hz: refreshHz / periodFrames,
    /** Fraction of the period the view is open. */
    dutyCycle: openFrames / periodFrames,
    chromaticDesaturation: desaturationStrength * desaturationForOpenMs(qOpenMs),
  };
}
