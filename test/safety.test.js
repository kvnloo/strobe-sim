import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StrobeController,
  StrobeSafetyError,
  FLASHING_PATTERNS,
  classifyFrequencyHazard,
  createHardwareGlassesTag,
  createStrobeState,
  PRESETS,
} from '../src/index.js';

test('controller starts disabled and un-acknowledged', () => {
  const c = new StrobeController();
  assert.equal(c.enabled, false);
  assert.equal(c.safetyAcknowledged, false);
  assert.equal(c.mode, 'off');
});

test('enabled / safetyAcknowledged cannot be assigned or injected via config', () => {
  const c = new StrobeController({ enabled: true, safetyAcknowledged: true });
  assert.equal(c.enabled, false);
  assert.equal(c.safetyAcknowledged, false);
  assert.throws(() => { c.enabled = true; }, TypeError);
  assert.throws(() => { c.safetyAcknowledged = true; }, TypeError);
});

for (const mode of FLASHING_PATTERNS) {
  test(`flashing mode '${mode}' refuses to enable without acknowledgeSafety()`, () => {
    const c = new StrobeController({ mode });
    assert.throws(() => c.enable(), StrobeSafetyError);
    assert.equal(c.enabled, false);
    assert.equal(c.effectiveMode, 'off');
    const out = createStrobeState();
    c.evaluateInto(out, 0);
    assert.equal(out.rectCount, 0);
    assert.equal(out.isOpen, true);
    c.acknowledgeSafety();
    assert.equal(c.enable(), true);
    assert.equal(c.effectiveMode, mode);
  });

  test(`switching to '${mode}' while running un-acknowledged throws and keeps old mode`, () => {
    const c = new StrobeController({ mode: 'center-block' });
    assert.equal(c.enable(), true);
    assert.throws(() => c.setMode(mode), StrobeSafetyError);
    assert.equal(c.mode, 'center-block');
  });
}

test("'fallback-off' policy refuses quietly and drops to off", () => {
  const c = new StrobeController({ mode: 'full', safetyPolicy: 'fallback-off' });
  assert.equal(c.mode, 'off');
  assert.equal(c.setMode('full'), false);
  assert.equal(c.mode, 'off');
  const d = new StrobeController({ safetyPolicy: 'fallback-off' });
  d.configure({ mode: 'full' });
  assert.equal(d.mode, 'off');
  assert.equal(d.enabled, false);
  assert.equal(d.effectiveMode, 'off');
});

test('center-block runs without acknowledgement and is safe-static', () => {
  const c = new StrobeController(PRESETS.SAFE_CENTER_BLOCK);
  assert.equal(c.enable(), true);
  const out = createStrobeState();
  c.evaluateInto(out, 12345);
  assert.equal(out.hazardLevel, 'safe-static');
  assert.equal(out.effectiveHz, 0);
  assert.equal(out.rectCount, 1);
  assert.equal(c.safetyAcknowledged, false);
});

test('center-block with peripheralStrobe is flashing and needs acknowledgement', () => {
  const c = new StrobeController({ mode: 'center-block', peripheralStrobe: true });
  assert.throws(() => c.enable(), StrobeSafetyError);
  c.acknowledgeSafety();
  assert.equal(c.enable(), true);
  assert.notEqual(c.hazardLevel, 'safe-static');
});

test('revokeSafety disables a running flashing mode', () => {
  const c = new StrobeController(PRESETS.SENAPTEC_L1_100_100);
  c.acknowledgeSafety();
  c.enable();
  c.revokeSafety();
  assert.equal(c.enabled, false);
  assert.equal(c.safetyAcknowledged, false);
});

test('classifyFrequencyHazard bands', () => {
  assert.equal(classifyFrequencyHazard(10, 'center-block'), 'safe-static');
  assert.equal(classifyFrequencyHazard(10, 'horizon-mask'), 'safe-static');
  assert.equal(classifyFrequencyHazard(0, 'off'), 'safe-static');
  assert.equal(classifyFrequencyHazard(2.9, 'full'), 'low-hz');
  assert.equal(classifyFrequencyHazard(3, 'full'), 'caution-band');
  assert.equal(classifyFrequencyHazard(10, 'alt-hemi'), 'caution-band');
  assert.equal(classifyFrequencyHazard(30, 'full'), 'caution-band');
  assert.equal(classifyFrequencyHazard(30.01, 'full'), 'high-hz');
  assert.equal(classifyFrequencyHazard(60, 'quadrant-4cycle'), 'high-hz');
  assert.throws(() => classifyFrequencyHazard(-1, 'full'), RangeError);
  assert.throws(() => classifyFrequencyHazard(NaN, 'full'), RangeError);
});

test('controller reports hazard from the quantized cycle', () => {
  const c = new StrobeController({ mode: 'full', openMs: 25, closedMs: 25, refreshHz: 240 });
  c.acknowledgeSafety();
  c.enable();
  assert.equal(c.hazardLevel, 'caution-band'); // 6+6 frames @240 -> 20 Hz
  assert.equal(c.effectiveHz, 20);
});

test('createHardwareGlassesTag', () => {
  const t = createHardwareGlassesTag('c', 50, 150, 'full');
  assert.equal(t.type, 'hardware-glasses');
  assert.equal(t.slot, 'c');
  assert.equal(t.screenStrobe, 'off');
  assert.equal(t.openMs, 50);
  assert.equal(t.closedMs, 150);
  assert.equal(t.hz, 5);
  assert.equal(t.dutyCycle, 0.25);
  assert.equal(t.hazardLevel, 'caution-band');
  assert.ok(Object.isFrozen(t));
  assert.equal(createHardwareGlassesTag('K', 100, 100, 'quadrant-4cycle').slot, 'k');
  assert.throws(() => createHardwareGlassesTag('l', 100, 100, 'full'), RangeError);
  assert.throws(() => createHardwareGlassesTag('a', 0, 100, 'full'), RangeError);
  assert.throws(() => createHardwareGlassesTag('a', 100, 100, 'bogus'), RangeError);
});

test('config validation', () => {
  assert.throws(() => new StrobeController({ mode: 'nope' }), RangeError);
  assert.throws(() => new StrobeController({ centerFraction: 0.1 }), RangeError);
  assert.throws(() => new StrobeController({ centerFraction: 0.6 }), RangeError);
  assert.throws(() => new StrobeController({ openMs: 0 }), RangeError);
  assert.throws(() => new StrobeController({ closedMs: 10001 }), RangeError);
  assert.throws(() => new StrobeController({ cycles: [] }), RangeError);
  assert.throws(() => new StrobeController({ cycles: [{ durationMs: 10, mask8: 256 }, ...Array(3).fill({ durationMs: 10, mask8: 0 })] }), RangeError);
});
