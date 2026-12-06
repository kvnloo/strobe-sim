const freeze = (o) => Object.freeze(o);

/** Default Senaptec-style 4-cycle matrix. Bit i of mask8 = quadrant i occluded (4 cols x 2 rows). */
export const DEFAULT_QUADRANT_CYCLES = freeze([
  freeze({ durationMs: 100, mask8: 0x0f }),
  freeze({ durationMs: 100, mask8: 0xf0 }),
  freeze({ durationMs: 100, mask8: 0x33 }),
  freeze({ durationMs: 100, mask8: 0xcc }),
]);

/** Ready-made configs. Pass to `controller.configure(PRESETS.X)` or `applyPreset('X')`. */
export const PRESETS = freeze({
  /** Non-flashing foveal block. Safe: zero luminance flicker. */
  SAFE_CENTER_BLOCK: freeze({ mode: 'center-block', centerFraction: 0.4, peripheralStrobe: false }),
  /** Alternating hemifield occlusion; forces extrapolation across the hidden half. */
  ALT_HEMI_PREDICT: freeze({ mode: 'alt-hemi', openMs: 150, closedMs: 150 }),
  /** Senaptec level 1: 100 ms open / 100 ms closed. */
  SENAPTEC_L1_100_100: freeze({ mode: 'full', openMs: 100, closedMs: 100 }),
  /** Senaptec level 3: 50 ms open / 150 ms closed. */
  SENAPTEC_L3_50_150: freeze({ mode: 'full', openMs: 50, closedMs: 150 }),
  /** Senaptec pro: 25 ms open / 175 ms closed (visible colour desaturation). */
  SENAPTEC_PRO_25_175: freeze({ mode: 'full', openMs: 25, closedMs: 175 }),
  /** View is open only in the off-beat half of each beat. */
  RHYTHM_OFFBEAT: freeze({ mode: 'rhythm-sync', bpm: 120, closedStart: 0, closedFraction: 0.5 }),
});
