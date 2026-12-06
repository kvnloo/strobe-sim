import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StrobeController,
  PRESETS,
  createStrobeState,
  drawStrobeOverlay,
  PATTERNS,
  DEFAULT_QUADRANT_CYCLES,
} from '../src/index.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

/** Evaluate at the middle of display frame `f`. */
function atFrame(ctl, out, f, beat = 0) {
  return ctl.evaluateInto(out, (f + 0.5) * (1000 / ctl.config.refreshHz), beat);
}

function rect(out, i) {
  const o = i * 5;
  return Array.from(out.rects.subarray(o, o + 5));
}
function expectRect(out, i, [x, y, w, h, a]) {
  const r = rect(out, i);
  [x, y, w, h, a].forEach((v, k) => close(r[k], v));
}

function run(config) {
  const c = new StrobeController(config);
  c.acknowledgeSafety();
  c.enable();
  return [c, createStrobeState()];
}

test('state shape: rects Float32Array(40)', () => {
  const s = createStrobeState();
  assert.ok(s.rects instanceof Float32Array);
  assert.equal(s.rects.length, 40);
  assert.equal(s.rectCount, 0);
});

test('off / disabled evaluates to a fully open field', () => {
  const c = new StrobeController({ mode: 'off' });
  c.enable();
  const out = createStrobeState();
  c.evaluateInto(out, 100);
  assert.equal(out.rectCount, 0);
  assert.equal(out.isOpen, true);
  assert.equal(out.mode, 'off');
  const d = new StrobeController({ mode: 'center-block' });
  d.evaluateInto(out, 100); // never enabled
  assert.equal(out.rectCount, 0);
});

test('center-block: static band, centred, never flickers', () => {
  const [c, out] = run({ mode: 'center-block', centerFraction: 0.4 });
  const snapshots = new Set();
  for (let f = 0; f < 120; f++) {
    atFrame(c, out, f);
    assert.equal(out.rectCount, 1);
    assert.equal(out.isOpen, false);
    assert.equal(out.effectiveHz, 0);
    assert.equal(out.hazardLevel, 'safe-static');
    snapshots.add(rect(out, 0).join(','));
  }
  assert.equal(snapshots.size, 1);
  expectRect(out, 0, [0.3, 0, 0.4, 1, 1]);
});

test('center-block fraction bounds 0.25..0.55', () => {
  for (const f of [0.25, 0.55]) {
    const [c, out] = run({ mode: 'center-block', centerFraction: f });
    atFrame(c, out, 0);
    expectRect(out, 0, [0.5 - f / 2, 0, f, 1, 1]);
  }
});

test('center-block + peripheralStrobe: centre fixed, periphery shutters on closed phase', () => {
  const [c, out] = run({ mode: 'center-block', centerFraction: 0.4, peripheralStrobe: true, openMs: 100, closedMs: 100, refreshHz: 60 });
  atFrame(c, out, 0); // open phase
  assert.equal(out.rectCount, 1);
  atFrame(c, out, 6); // closed phase
  assert.equal(out.rectCount, 3);
  expectRect(out, 0, [0.3, 0, 0.4, 1, 1]);
  expectRect(out, 1, [0, 0, 0.3, 1, 1]);
  expectRect(out, 2, [0.7, 0, 0.3, 1, 1]);
  assert.equal(out.hazardLevel, 'caution-band');
});

test('full: open frames then closed frames, exactly quantized', () => {
  const [c, out] = run({ ...PRESETS.SENAPTEC_L1_100_100, refreshHz: 60 }); // 6 open / 6 closed
  for (let f = 0; f < 24; f++) {
    atFrame(c, out, f);
    const open = f % 12 < 6;
    assert.equal(out.isOpen, open, `frame ${f}`);
    assert.equal(out.rectCount, open ? 0 : 1);
    assert.equal(out.cycleIndex, open ? 0 : 1);
    if (!open) expectRect(out, 0, [0, 0, 1, 1, 1]);
  }
  assert.equal(out.effectiveHz, 5);
});

test('full: boundary at exact multiples of the frame duration', () => {
  const [c, out] = run({ mode: 'full', openMs: 100, closedMs: 100, refreshHz: 60 });
  const fm = 1000 / 60;
  for (let k = 0; k < 40; k++) {
    c.evaluateInto(out, k * fm);
    assert.equal(out.isOpen, k % 12 < 6, `k=${k}`);
  }
});

test('full @540Hz uses 14/95 frames for 25/175ms and desaturates', () => {
  const [c, out] = run({ ...PRESETS.SENAPTEC_PRO_25_175, refreshHz: 540 });
  const d = c.describe();
  assert.equal(d.openFrames, 14);
  assert.equal(d.closedFrames, 95);
  atFrame(c, out, 13);
  assert.equal(out.isOpen, true);
  atFrame(c, out, 14);
  assert.equal(out.isOpen, false);
  atFrame(c, out, 108);
  assert.equal(out.isOpen, false);
  atFrame(c, out, 109);
  assert.equal(out.isOpen, true);
  assert.ok(out.desaturation > 0.7);
  const longOpen = run({ ...PRESETS.SENAPTEC_L1_100_100, refreshHz: 540 })[0].describe();
  assert.equal(longOpen.desaturation, 0);
});

test('chromaticDesaturation: 0 disables the effect', () => {
  const [c, out] = run({ ...PRESETS.SENAPTEC_PRO_25_175, chromaticDesaturation: 0 });
  atFrame(c, out, 0);
  assert.equal(out.desaturation, 0);
});

test('unilateral left / right', () => {
  for (const [side, x] of [['left', 0], ['right', 0.5]]) {
    const [c, out] = run({ mode: 'unilateral', side, openMs: 100, closedMs: 100, refreshHz: 60 });
    atFrame(c, out, 2);
    assert.equal(out.rectCount, 0);
    assert.equal(out.isOpen, true);
    atFrame(c, out, 8);
    assert.equal(out.rectCount, 1);
    assert.equal(out.isOpen, false);
    expectRect(out, 0, [x, 0, 0.5, 1, 1]);
  }
});

test('alt-hemi: left hidden in phase A, right hidden in phase B, never fully open', () => {
  const [c, out] = run({ ...PRESETS.ALT_HEMI_PREDICT, refreshHz: 120 }); // 150ms = 18 frames each
  atFrame(c, out, 0);
  expectRect(out, 0, [0, 0, 0.5, 1, 1]);
  assert.equal(out.cycleIndex, 0);
  atFrame(c, out, 17);
  expectRect(out, 0, [0, 0, 0.5, 1, 1]);
  atFrame(c, out, 18);
  expectRect(out, 0, [0.5, 0, 0.5, 1, 1]);
  assert.equal(out.cycleIndex, 1);
  atFrame(c, out, 35);
  expectRect(out, 0, [0.5, 0, 0.5, 1, 1]);
  atFrame(c, out, 36);
  expectRect(out, 0, [0, 0, 0.5, 1, 1]);
  for (let f = 0; f < 100; f++) {
    atFrame(c, out, f);
    assert.equal(out.rectCount, 1);
    assert.equal(out.isOpen, false);
  }
});

test('quadrant-4cycle: 8-quadrant bitmask geometry', () => {
  const cycles = [
    { durationMs: 100, mask8: 0b00000001 }, // quadrant 0: top-left
    { durationMs: 100, mask8: 0b10000000 }, // quadrant 7: bottom-right
    { durationMs: 100, mask8: 0b11111111 }, // everything
    { durationMs: 100, mask8: 0 }, // open
  ];
  const [c, out] = run({ mode: 'quadrant-4cycle', cycles, refreshHz: 60 });
  atFrame(c, out, 0);
  assert.equal(out.cycleIndex, 0);
  assert.equal(out.rectCount, 1);
  expectRect(out, 0, [0, 0, 0.25, 0.5, 1]);
  atFrame(c, out, 6);
  assert.equal(out.cycleIndex, 1);
  expectRect(out, 0, [0.75, 0.5, 0.25, 0.5, 1]);
  atFrame(c, out, 12);
  assert.equal(out.cycleIndex, 2);
  assert.equal(out.rectCount, 8);
  for (let q = 0; q < 8; q++) expectRect(out, q, [(q & 3) * 0.25, (q >> 2) * 0.5, 0.25, 0.5, 1]);
  atFrame(c, out, 18);
  assert.equal(out.cycleIndex, 3);
  assert.equal(out.rectCount, 0);
  assert.equal(out.isOpen, true);
  atFrame(c, out, 24); // wraps
  assert.equal(out.cycleIndex, 0);
});

test('quadrant-4cycle: timeModeMultiplier applies to cycles 2 and 4 only', () => {
  const [c, out] = run({ mode: 'quadrant-4cycle', cycles: DEFAULT_QUADRANT_CYCLES, timeModeMultiplier: 2, refreshHz: 60 });
  const d = c.describe();
  assert.deepEqual(d.cycles.map((x) => x.frames), [6, 12, 6, 12]);
  assert.equal(d.periodFrames, 36);
  const expected = [];
  for (let i = 0; i < 4; i++) for (let f = 0; f < d.cycles[i].frames; f++) expected.push(i);
  for (let f = 0; f < 72; f++) {
    atFrame(c, out, f);
    assert.equal(out.cycleIndex, expected[f % 36], `frame ${f}`);
  }
});

test('quadrant-4cycle: multiplier 0.5 and quantization @240Hz', () => {
  const [c] = run({ mode: 'quadrant-4cycle', timeModeMultiplier: 0.5, refreshHz: 240 });
  assert.deepEqual(c.describe().cycles.map((x) => x.frames), [24, 12, 24, 12]);
  assert.deepEqual(c.describe().cycles.map((x) => x.durationMs), [100, 50, 100, 50]);
});

test('quadrant-4cycle: hazard is conservative from the shortest cycle', () => {
  const [c] = run({ mode: 'quadrant-4cycle', refreshHz: 60 }); // 100ms cycles -> 5 Hz
  assert.equal(c.effectiveHz, 5);
  assert.equal(c.hazardLevel, 'caution-band');
});

test('rhythm-sync: shutter driven by beatPhase', () => {
  const [c, out] = run(PRESETS.RHYTHM_OFFBEAT); // closed on phase [0, 0.5)
  c.evaluateInto(out, 0, 0);
  assert.equal(out.isOpen, false);
  expectRect(out, 0, [0, 0, 1, 1, 1]);
  c.evaluateInto(out, 0, 0.49);
  assert.equal(out.isOpen, false);
  c.evaluateInto(out, 0, 0.5);
  assert.equal(out.isOpen, true);
  assert.equal(out.rectCount, 0);
  c.evaluateInto(out, 0, 0.99);
  assert.equal(out.isOpen, true);
  c.evaluateInto(out, 0, 1.25); // wraps
  assert.equal(out.isOpen, false);
  c.evaluateInto(out, 0, -0.25); // 0.75
  assert.equal(out.isOpen, true);
  c.evaluateInto(out, 0, NaN);
  assert.equal(out.isOpen, false);
  assert.equal(out.effectiveHz, 2); // 120 bpm
  assert.equal(out.hazardLevel, 'low-hz');
});

test('rhythm-sync: closedStart offset', () => {
  const [c, out] = run({ mode: 'rhythm-sync', closedStart: 0.5, closedFraction: 0.25 });
  c.evaluateInto(out, 0, 0.4);
  assert.equal(out.isOpen, true);
  c.evaluateInto(out, 0, 0.6);
  assert.equal(out.isOpen, false);
  c.evaluateInto(out, 0, 0.8);
  assert.equal(out.isOpen, true);
});

test('opacity is written to the alpha channel', () => {
  const [c, out] = run({ mode: 'center-block', opacity: 0.5 });
  atFrame(c, out, 0);
  close(rect(out, 0)[4], 0.5);
});

test('every preset is valid and evaluates', () => {
  for (const name of Object.keys(PRESETS)) {
    const c = new StrobeController();
    c.acknowledgeSafety();
    assert.equal(c.applyPreset(name), true, name);
    c.enable();
    const out = createStrobeState();
    c.evaluateInto(out, 10, 0.1);
    assert.ok(PATTERNS.includes(out.mode));
  }
  assert.throws(() => new StrobeController().applyPreset('NOPE'), RangeError);
  assert.ok(Object.isFrozen(PRESETS) && Object.isFrozen(PRESETS.SENAPTEC_L1_100_100));
});

test('drawStrobeOverlay draws pixel-rounded rects from state', () => {
  const [c, out] = run({ mode: 'quadrant-4cycle', cycles: [
    { durationMs: 100, mask8: 0b00000011 }, ...Array(3).fill({ durationMs: 100, mask8: 0 }) ] });
  atFrame(c, out, 0);
  const calls = [];
  const ctx = {
    fillStyle: '#123456', globalAlpha: 1,
    fillRect: (...a) => calls.push(['rect', ...a, ctx.fillStyle, ctx.globalAlpha]),
    fillText: (...a) => calls.push(['text', ...a]),
  };
  drawStrobeOverlay(ctx, out, 1000, 500, '#000');
  assert.deepEqual(calls, [
    ['rect', 0, 0, 250, 250, '#000', 1],
    ['rect', 250, 0, 250, 250, '#000', 1],
  ]);
  assert.equal(ctx.fillStyle, '#123456');
  assert.equal(ctx.globalAlpha, 1);
  calls.length = 0;
  drawStrobeOverlay(ctx, out, 1000, 500, '#000', true);
  assert.equal(calls.filter((x) => x[0] === 'text').length, 1);
  // open field draws nothing
  atFrame(c, out, 7);
  calls.length = 0;
  drawStrobeOverlay(ctx, out, 1000, 500);
  assert.equal(calls.length, 0);
});
