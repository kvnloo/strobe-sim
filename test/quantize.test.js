import test from 'node:test';
import assert from 'node:assert/strict';
import { quantizeCycle, frameDurationMs, SUPPORTED_REFRESH_RATES, desaturationForOpenMs } from '../src/index.js';

test('exact whole-frame quantization @60Hz', () => {
  const q = quantizeCycle(100, 100, 60);
  assert.equal(q.frameDurationMs, 1000 / 60);
  assert.equal(q.openFrames, 6);
  assert.equal(q.closedFrames, 6);
  assert.equal(q.periodFrames, 12);
  assert.equal(q.openMs, 100);
  assert.equal(q.hz, 5);
  assert.equal(q.dutyCycle, 0.5);
  // 25ms = 1.5 frames -> rounds up to 2 (33.33ms), 175ms = 10.5 -> 11
  const p = quantizeCycle(25, 175, 60);
  assert.equal(p.openFrames, 2);
  assert.equal(p.closedFrames, 11);
  assert.ok(Math.abs(p.openMs - 2000 / 60) < 1e-9);
});

test('exact whole-frame quantization @120Hz', () => {
  const q = quantizeCycle(50, 150, 120);
  assert.equal(q.openFrames, 6);
  assert.equal(q.closedFrames, 18);
  assert.equal(q.openMs, 50);
  assert.equal(q.closedMs, 150);
  assert.equal(q.hz, 5);
  assert.equal(q.dutyCycle, 0.25);
});

test('exact whole-frame quantization @240Hz', () => {
  const q = quantizeCycle(25, 175, 240);
  assert.equal(q.openFrames, 6);
  assert.equal(q.closedFrames, 42);
  assert.equal(q.openMs, 25);
  assert.equal(q.closedMs, 175);
  assert.equal(q.hz, 5);
});

test('exact whole-frame quantization @540Hz', () => {
  const q = quantizeCycle(25, 175, 540);
  assert.equal(q.openFrames, 14); // 13.5 -> 14
  assert.equal(q.closedFrames, 95); // 94.5 -> 95
  assert.ok(Math.abs(q.openMs - (14 * 1000) / 540) < 1e-9);
  assert.equal(q.periodFrames, 109);
  const q2 = quantizeCycle(100, 100, 540);
  assert.equal(q2.openFrames, 54);
  assert.equal(q2.openMs, 100);
});

test('all supported refresh rates produce integer-frame durations', () => {
  for (const hz of SUPPORTED_REFRESH_RATES) {
    for (const [o, c] of [[1, 1], [33, 77], [100, 100], [25, 175], [10000, 10000]]) {
      const q = quantizeCycle(o, c, hz);
      assert.ok(Number.isInteger(q.openFrames) && q.openFrames >= 1);
      assert.ok(Number.isInteger(q.closedFrames) && q.closedFrames >= 1);
      assert.ok(Math.abs(q.openMs - q.openFrames * frameDurationMs(hz)) < 1e-9);
      assert.ok(Math.abs(q.closedMs - q.closedFrames * frameDurationMs(hz)) < 1e-9);
      assert.ok(Math.abs(q.hz - 1000 / q.periodMs) < 1e-9);
    }
  }
});

test('minimum of one frame and 1ms..10000ms bounds', () => {
  assert.equal(quantizeCycle(1, 1, 60).openFrames, 1);
  assert.equal(quantizeCycle(10000, 10000, 60).openFrames, 600);
  assert.throws(() => quantizeCycle(0.5, 100, 60), RangeError);
  assert.throws(() => quantizeCycle(100, 10001, 60), RangeError);
  assert.throws(() => quantizeCycle(NaN, 100, 60), RangeError);
  assert.throws(() => quantizeCycle(100, 100, 0), RangeError);
});

test('chromatic desaturation grows as the open window shrinks', () => {
  assert.equal(desaturationForOpenMs(100), 0);
  assert.equal(desaturationForOpenMs(250), 0);
  assert.equal(desaturationForOpenMs(25), 0.75);
  const short = quantizeCycle(25, 175, 240).chromaticDesaturation;
  const long = quantizeCycle(100, 100, 240).chromaticDesaturation;
  assert.equal(short, 0.75);
  assert.equal(long, 0);
  assert.equal(quantizeCycle(25, 175, 240, 0.5).chromaticDesaturation, 0.375);
  assert.equal(quantizeCycle(25, 175, 240, 0).chromaticDesaturation, 0);
  assert.throws(() => quantizeCycle(25, 175, 240, 1.5), RangeError);
});
