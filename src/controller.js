import {
  CENTER_FRACTION_MAX,
  CENTER_FRACTION_MIN,
  MAX_DURATION_MS,
  MAX_RECTS,
  MIN_DURATION_MS,
  PATTERNS,
  RECTS_LENGTH,
  RECT_STRIDE,
} from './constants.js';
import { FRAME_EPSILON, desaturationForOpenMs, msToFrames, quantizeCycle } from './quantize.js';
import { StrobeSafetyError, classifyFrequencyHazard, isFlashingMode } from './safety.js';
import { DEFAULT_QUADRANT_CYCLES, PRESETS } from './presets.js';

const M_OFF = 0;
const M_CENTER = 1;
const M_ALT = 2;
const M_UNI = 3;
const M_FULL = 4;
const M_QUAD = 5;
const M_RHYTHM = 6;

const MODE_ID = Object.freeze({
  off: M_OFF,
  'center-block': M_CENTER,
  'alt-hemi': M_ALT,
  unilateral: M_UNI,
  full: M_FULL,
  'quadrant-4cycle': M_QUAD,
  'rhythm-sync': M_RHYTHM,
});

const DEFAULTS = Object.freeze({
  mode: 'off',
  refreshHz: 60,
  openMs: 100,
  closedMs: 100,
  opacity: 1,
  centerFraction: 0.4,
  peripheralStrobe: false,
  side: 'left',
  cycles: DEFAULT_QUADRANT_CYCLES,
  timeModeMultiplier: 1,
  bpm: 120,
  closedStart: 0,
  closedFraction: 0.5,
  chromaticDesaturation: 1,
  safetyPolicy: 'throw',
});

/** Create a pre-allocated state object for `evaluateInto`. Do this once, outside the frame loop. */
export function createStrobeState() {
  return {
    rects: new Float32Array(RECTS_LENGTH),
    rectCount: 0,
    isOpen: true,
    cycleIndex: 0,
    desaturation: 0,
    effectiveHz: 0,
    hazardLevel: 'safe-static',
    mode: 'off',
  };
}

function num(name, v, lo, hi) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) {
    throw new RangeError(`${name} must be a number in [${lo}, ${hi}], got ${v}`);
  }
  return v;
}

function normalize(base, patch) {
  const c = { ...base, ...patch };
  if (!PATTERNS.includes(c.mode)) throw new RangeError(`unknown mode ${c.mode}`);
  num('refreshHz', c.refreshHz, 1, 100000);
  num('openMs', c.openMs, MIN_DURATION_MS, MAX_DURATION_MS);
  num('closedMs', c.closedMs, MIN_DURATION_MS, MAX_DURATION_MS);
  num('opacity', c.opacity, 0, 1);
  num('centerFraction', c.centerFraction, CENTER_FRACTION_MIN, CENTER_FRACTION_MAX);
  if (typeof c.peripheralStrobe !== 'boolean') throw new TypeError('peripheralStrobe must be boolean');
  if (c.side !== 'left' && c.side !== 'right') throw new RangeError(`side must be 'left' or 'right'`);
  num('timeModeMultiplier', c.timeModeMultiplier, 0.01, 100);
  num('bpm', c.bpm, 20, 300);
  num('closedStart', c.closedStart, 0, 0.999999);
  num('closedFraction', c.closedFraction, 0.01, 0.99);
  num('chromaticDesaturation', c.chromaticDesaturation, 0, 1);
  if (c.safetyPolicy !== 'throw' && c.safetyPolicy !== 'fallback-off') {
    throw new RangeError(`safetyPolicy must be 'throw' or 'fallback-off'`);
  }
  if (!Array.isArray(c.cycles) || c.cycles.length !== 4) {
    throw new RangeError('cycles must be an array of exactly 4 { durationMs, mask8 }');
  }
  c.cycles = Object.freeze(
    c.cycles.map((cy, i) => {
      if (!cy || typeof cy !== 'object') throw new TypeError(`cycles[${i}] must be an object`);
      num(`cycles[${i}].durationMs`, cy.durationMs, MIN_DURATION_MS, MAX_DURATION_MS);
      if (!Number.isInteger(cy.mask8) || cy.mask8 < 0 || cy.mask8 > 255) {
        throw new RangeError(`cycles[${i}].mask8 must be an integer 0..255, got ${cy.mask8}`);
      }
      return Object.freeze({ durationMs: cy.durationMs, mask8: cy.mask8 });
    }),
  );
  return Object.freeze(c);
}

/** Precompute everything evaluateInto needs so the hot path is pure arithmetic. */
function compile(cfg) {
  const modeId = MODE_ID[cfg.mode];
  const c = {
    modeId,
    mode: cfg.mode,
    flashing: isFlashingMode(cfg.mode, cfg.peripheralStrobe),
    refreshHz: cfg.refreshHz,
    frameMs: 1000 / cfg.refreshHz,
    opacity: cfg.opacity,
    openF: 0,
    closedF: 0,
    periodF: 1,
    cycleEnd: new Int32Array(4),
    cycleMask: new Uint8Array(4),
    cycleFrames: new Int32Array(4),
    totalF: 1,
    cx0: 0,
    cw: 0,
    periph: cfg.peripheralStrobe,
    sideRight: cfg.side === 'right',
    closedStart: cfg.closedStart,
    closedFraction: cfg.closedFraction,
    effHz: 0,
    hazard: 'safe-static',
    desat: 0,
    openMs: 0,
    closedMs: 0,
    cycleMs: null,
  };

  if (modeId === M_CENTER) {
    c.cw = cfg.centerFraction;
    c.cx0 = 0.5 - cfg.centerFraction / 2;
  }

  const timed = modeId === M_ALT || modeId === M_UNI || modeId === M_FULL || (modeId === M_CENTER && cfg.peripheralStrobe);
  if (timed) {
    const q = quantizeCycle(cfg.openMs, cfg.closedMs, cfg.refreshHz, cfg.chromaticDesaturation);
    c.openF = q.openFrames;
    c.closedF = q.closedFrames;
    c.periodF = q.periodFrames;
    c.openMs = q.openMs;
    c.closedMs = q.closedMs;
    c.effHz = q.hz;
    c.hazard = classifyFrequencyHazard(q.hz, 'full');
    c.desat = q.chromaticDesaturation;
  } else if (modeId === M_QUAD) {
    let total = 0;
    let minMs = Infinity;
    c.cycleMs = [];
    for (let i = 0; i < 4; i++) {
      const mult = i === 1 || i === 3 ? cfg.timeModeMultiplier : 1;
      const ms = cfg.cycles[i].durationMs * mult;
      num(`cycles[${i}] effective duration`, ms, MIN_DURATION_MS, MAX_DURATION_MS);
      const f = msToFrames(ms, cfg.refreshHz);
      total += f;
      c.cycleFrames[i] = f;
      c.cycleEnd[i] = total;
      c.cycleMask[i] = cfg.cycles[i].mask8;
      const qMs = (f * 1000) / cfg.refreshHz;
      c.cycleMs.push(qMs);
      if (qMs < minMs) minMs = qMs;
    }
    c.totalF = total;
    c.openMs = minMs;
    // Conservative: fastest possible on/off alternation between consecutive cycles.
    c.effHz = 1000 / (2 * minMs);
    c.hazard = classifyFrequencyHazard(c.effHz, 'quadrant-4cycle');
    c.desat = cfg.chromaticDesaturation * desaturationForOpenMs(minMs);
  } else if (modeId === M_RHYTHM) {
    c.effHz = cfg.bpm / 60;
    c.hazard = classifyFrequencyHazard(c.effHz, 'rhythm-sync');
    c.openMs = (1 - cfg.closedFraction) * (60000 / cfg.bpm);
    c.desat = cfg.chromaticDesaturation * desaturationForOpenMs(c.openMs);
  }
  return c;
}

function writeIdle(out) {
  out.rectCount = 0;
  out.isOpen = true;
  out.cycleIndex = 0;
  out.desaturation = 0;
  out.effectiveHz = 0;
  out.hazardLevel = 'safe-static';
  out.mode = 'off';
}

function setRect(r, i, x, y, w, h, a) {
  const o = i * RECT_STRIDE;
  r[o] = x;
  r[o + 1] = y;
  r[o + 2] = w;
  r[o + 3] = h;
  r[o + 4] = a;
}

/**
 * Stateful strobe/occlusion simulator. Starts disabled and un-acknowledged.
 * Flashing modes can only run after `acknowledgeSafety()`; non-flashing
 * `center-block` / `off` never require it.
 */
export class StrobeController {
  #enabled = false;
  #ack = false;
  #cfg;
  #c;

  constructor(config = {}) {
    // `enabled` / `safetyAcknowledged` are deliberately NOT configurable.
    const cfg = normalize(DEFAULTS, config);
    this.#cfg = cfg;
    this.#c = compile(cfg);
    // A flashing mode may be configured up front, but stays inert (disabled) until
    // acknowledgeSafety() + enable(). Under 'fallback-off' it is dropped to 'off' immediately.
    if (this.#c.flashing && cfg.safetyPolicy === 'fallback-off') this.#fallbackOff();
  }

  get enabled() {
    return this.#enabled;
  }

  get safetyAcknowledged() {
    return this.#ack;
  }

  /** Requested mode (may be flashing even while disabled). */
  get mode() {
    return this.#cfg.mode;
  }

  /** Mode actually rendered: 'off' unless enabled and (non-flashing or acknowledged). */
  get effectiveMode() {
    return this.#runnable() ? this.#cfg.mode : 'off';
  }

  get config() {
    return this.#cfg;
  }

  get effectiveHz() {
    return this.#runnable() ? this.#c.effHz : 0;
  }

  get hazardLevel() {
    return this.#runnable() ? this.#c.hazard : 'safe-static';
  }

  /** Snapshot of quantized timing for the current config (allocates; not for the frame loop). */
  describe() {
    const c = this.#c;
    return {
      mode: c.mode,
      refreshHz: c.refreshHz,
      frameDurationMs: c.frameMs,
      openFrames: c.openF,
      closedFrames: c.closedF,
      periodFrames: c.modeId === M_QUAD ? c.totalF : c.periodF,
      openMs: c.openMs,
      closedMs: c.closedMs,
      effectiveHz: c.effHz,
      hazardLevel: c.hazard,
      desaturation: c.desat,
      flashing: c.flashing,
      cycles: c.cycleMs
        ? c.cycleMs.map((ms, i) => ({ durationMs: ms, frames: c.cycleFrames[i], mask8: c.cycleMask[i] }))
        : null,
    };
  }

  createState() {
    return createStrobeState();
  }

  /** The user has read and accepted the photosensitivity warning. Required before any flashing mode. */
  acknowledgeSafety() {
    this.#ack = true;
  }

  /** Withdraw acknowledgement; immediately disables if the current mode flashes. */
  revokeSafety() {
    this.#ack = false;
    if (this.#c.flashing) this.#enabled = false;
  }

  /** @returns {boolean} true if enabled; false if refused under the 'fallback-off' policy. */
  enable() {
    if (this.#c.flashing && !this.#ack) {
      if (this.#cfg.safetyPolicy === 'throw') {
        throw new StrobeSafetyError(`cannot enable flashing mode '${this.#cfg.mode}' without acknowledgeSafety()`);
      }
      this.#fallbackOff();
      return false;
    }
    this.#enabled = true;
    return true;
  }

  disable() {
    this.#enabled = false;
  }

  /** Merge a partial config. @returns {boolean} false if a flashing mode was refused and replaced by 'off'. */
  configure(patch) {
    const next = normalize(this.#cfg, patch);
    const compiled = compile(next);
    if (compiled.flashing && !this.#ack) {
      const msg = `cannot switch to flashing mode '${next.mode}' without acknowledgeSafety()`;
      if (next.safetyPolicy === 'throw') throw new StrobeSafetyError(msg);
      this.#cfg = next;
      this.#fallbackOff();
      return false;
    }
    this.#cfg = next;
    this.#c = compiled;
    return true;
  }

  setMode(mode) {
    return this.configure({ mode });
  }

  applyPreset(name) {
    const p = PRESETS[name];
    if (!p) throw new RangeError(`unknown preset ${name}`);
    return this.configure(p);
  }

  /**
   * Evaluate the occlusion at time `tMs` (and musical `beatPhase` 0..1 for rhythm-sync),
   * writing into `out`. Allocation-free. Returns `out`.
   */
  evaluateInto(out, tMs, beatPhase = 0) {
    const c = this.#c;
    if (!this.#enabled || c.modeId === M_OFF || (c.flashing && !this.#ack)) {
      writeIdle(out);
      return out;
    }
    const r = out.rects;
    const a = c.opacity;
    out.mode = c.mode;
    out.effectiveHz = c.effHz;
    out.hazardLevel = c.hazard;
    out.desaturation = c.desat;
    out.cycleIndex = 0;

    if (c.modeId === M_RHYTHM) {
      let p = beatPhase - Math.floor(beatPhase);
      if (p !== p) p = 0;
      let rel = p - c.closedStart;
      if (rel < 0) rel += 1;
      if (rel < c.closedFraction) {
        setRect(r, 0, 0, 0, 1, 1, a);
        out.rectCount = 1;
        out.isOpen = false;
        out.cycleIndex = 1;
      } else {
        out.rectCount = 0;
        out.isOpen = true;
      }
      return out;
    }

    if (c.modeId === M_CENTER && !c.periph) {
      setRect(r, 0, c.cx0, 0, c.cw, 1, a);
      out.rectCount = 1;
      out.isOpen = false;
      return out;
    }

    if (!Number.isFinite(tMs)) tMs = 0;
    const frame = Math.floor((tMs * c.refreshHz) / 1000 + FRAME_EPSILON);

    if (c.modeId === M_QUAD) {
      let pos = frame % c.totalF;
      if (pos < 0) pos += c.totalF;
      let idx = 0;
      while (pos >= c.cycleEnd[idx]) idx++;
      const mask = c.cycleMask[idx];
      let n = 0;
      for (let q = 0; q < MAX_RECTS; q++) {
        if (mask & (1 << q)) {
          setRect(r, n++, (q & 3) * 0.25, (q >> 2) * 0.5, 0.25, 0.5, a);
        }
      }
      out.rectCount = n;
      out.isOpen = n === 0;
      out.cycleIndex = idx;
      return out;
    }

    let pos = frame % c.periodF;
    if (pos < 0) pos += c.periodF;
    const open = pos < c.openF;
    out.cycleIndex = open ? 0 : 1;

    switch (c.modeId) {
      case M_FULL:
        if (open) {
          out.rectCount = 0;
        } else {
          setRect(r, 0, 0, 0, 1, 1, a);
          out.rectCount = 1;
        }
        out.isOpen = open;
        break;
      case M_UNI:
        if (open) {
          out.rectCount = 0;
        } else {
          setRect(r, 0, c.sideRight ? 0.5 : 0, 0, 0.5, 1, a);
          out.rectCount = 1;
        }
        out.isOpen = open;
        break;
      case M_ALT:
        // Phase A (openMs): left hemifield hidden. Phase B (closedMs): right hemifield hidden.
        setRect(r, 0, open ? 0 : 0.5, 0, 0.5, 1, a);
        out.rectCount = 1;
        out.isOpen = false;
        break;
      default: {
        // center-block with peripheralStrobe: centre always hidden, periphery hidden in the closed phase.
        setRect(r, 0, c.cx0, 0, c.cw, 1, a);
        if (open) {
          out.rectCount = 1;
        } else {
          setRect(r, 1, 0, 0, c.cx0, 1, a);
          setRect(r, 2, c.cx0 + c.cw, 0, 1 - (c.cx0 + c.cw), 1, a);
          out.rectCount = 3;
        }
        out.isOpen = false;
      }
    }
    return out;
  }

  #runnable() {
    return this.#enabled && this.#c.modeId !== M_OFF && !(this.#c.flashing && !this.#ack);
  }

  /** Drop to mode 'off' and stay disabled (the 'fallback-off' refusal path). */
  #fallbackOff() {
    const off = normalize(this.#cfg, { mode: 'off' });
    this.#cfg = off;
    this.#c = compile(off);
    this.#enabled = false;
  }
}

/** Factory alias for `new StrobeController(config)`. */
export function createStrobeController(config) {
  return new StrobeController(config);
}
