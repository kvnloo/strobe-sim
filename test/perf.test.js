import test from 'node:test';
import assert from 'node:assert/strict';
import { StrobeController, createStrobeState } from '../src/index.js';

const N = 50_000;

test(`hot path: ${N} evaluateInto calls in < 25ms (quadrant-4cycle)`, () => {
  const c = new StrobeController({ mode: 'quadrant-4cycle', refreshHz: 540, timeModeMultiplier: 2 });
  c.acknowledgeSafety();
  c.enable();
  const out = createStrobeState();
  for (let i = 0; i < 5000; i++) c.evaluateInto(out, i * 1.85, 0); // warm-up
  let best = Infinity;
  for (let trial = 0; trial < 3; trial++) {
    const t0 = performance.now();
    for (let i = 0; i < N; i++) c.evaluateInto(out, i * 1.85, (i % 100) / 100);
    best = Math.min(best, performance.now() - t0);
  }
  assert.ok(best < 25, `took ${best.toFixed(2)}ms`);
});

test('hot path does not allocate (heap growth bounded)', { skip: typeof globalThis.gc !== 'function' && 'run with --expose-gc' }, () => {
  const c = new StrobeController({ mode: 'full' });
  c.acknowledgeSafety();
  c.enable();
  const out = createStrobeState();
  for (let i = 0; i < 10000; i++) c.evaluateInto(out, i);
  globalThis.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 1_000_000; i++) c.evaluateInto(out, i);
  const after = process.memoryUsage().heapUsed;
  assert.ok(after - before < 256 * 1024, `heap grew ${after - before} bytes`);
});

test('evaluateInto returns the caller-supplied state', () => {
  const c = new StrobeController();
  const out = createStrobeState();
  assert.equal(c.evaluateInto(out, 0), out);
});
