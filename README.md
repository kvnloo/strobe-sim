# @kvnloo/strobe-sim

Framework-free visual strobe & occlusion simulator. Emulates Senaptec-style 8-quadrant / 4-cycle strobe glasses and screen-safe occlusion training, so SHUTTER, aim trainers and mobile/desktop apps can share one implementation.

- Pure ESM, **zero runtime dependencies**, full strict `.d.ts`
- **Zero-allocation hot path**: `evaluateInto` writes into a state object you own
- **Whole-frame quantization**: durations snap to exact display frames (60/120/240/360/540 Hz), so duty cycles never beat against refresh
- Renderer-agnostic output (normalized rects); a Canvas2D helper is included
- **Photosensitive safety guard** that cannot be bypassed by config

## Install

```sh
npm i @kvnloo/strobe-sim
```

## Quick start

```js
import { StrobeController, createStrobeState, PRESETS, drawStrobeOverlay } from '@kvnloo/strobe-sim';

const strobe = new StrobeController({ refreshHz: 120 });
strobe.applyPreset('SAFE_CENTER_BLOCK'); // non-flashing: no acknowledgement needed
strobe.enable();

const state = createStrobeState(); // allocate once, reuse every frame
function frame(tMs, beatPhase = 0) {
  strobe.evaluateInto(state, tMs, beatPhase);
  drawStrobeOverlay(ctx, state, canvas.width, canvas.height, '#000');
}
```

Flashing modes need an explicit opt-in, ideally after showing the user a photosensitivity warning:

```js
strobe.acknowledgeSafety();
strobe.applyPreset('SENAPTEC_L3_50_150');
strobe.enable();
```

## Safety guard

- `StrobeController` starts `enabled: false`, `safetyAcknowledged: false`. Both are read-only getters and cannot be set through config.
- `full`, `alt-hemi`, `unilateral`, `quadrant-4cycle`, `rhythm-sync` (and `center-block` with `peripheralStrobe: true`) refuse to `enable()` / `configure()` until `acknowledgeSafety()` is called.
  - Default policy `'throw'`: raises `StrobeSafetyError` (`code: 'SAFETY_NOT_ACKNOWLEDGED'`), state unchanged.
  - `safetyPolicy: 'fallback-off'`: returns `false` and drops to mode `'off'`.
- `evaluateInto` re-checks and renders an open field if a flashing mode is ever un-acknowledged.
- `revokeSafety()` withdraws acknowledgement and disables a running flashing mode.
- `classifyFrequencyHazard(hz, mode)` returns `safe-static` (non-flashing: `off`, `center-block`, `horizon-mask`), `low-hz` (< 3 Hz), `caution-band` (3-30 Hz, photosensitive risk band), `high-hz` (> 30 Hz). The controller reports this per frame as `state.hazardLevel`. For `quadrant-4cycle` the frequency is a conservative estimate from the shortest cycle.
- This is a simulation aid, not a medical device. Do not use with people who have photosensitive epilepsy or a history of seizures.

## Patterns

| mode | behaviour |
|---|---|
| `off` | nothing occluded |
| `center-block` | static central foveal band, `centerFraction` 0.25..0.55, zero flicker. `peripheralStrobe: true` also shutters the periphery (flashing) |
| `alt-hemi` | left hemifield hidden for `openMs`, then right hemifield hidden for `closedMs`; forces extrapolation across the hidden half |
| `unilateral` | `side: 'left' \| 'right'` hemifield shuttered with `openMs`/`closedMs` |
| `full` | full-field shutter, `openMs` / `closedMs` 1..10000 ms |
| `quadrant-4cycle` | 4 cycles x 8 quadrants: `cycles: [{ durationMs, mask8 }]`; bit *i* of `mask8` hides quadrant *i* (4 columns x 2 rows, row-major). `timeModeMultiplier` scales cycles 2 and 4 |
| `rhythm-sync` | shutter closed for `closedFraction` of each beat starting at `closedStart`, driven by the `beatPhase` (0..1) you pass in; `bpm` is used for hazard classification |

## Whole-frame quantization

```js
import { quantizeCycle } from '@kvnloo/strobe-sim';
quantizeCycle(100, 100, 60);  // { openFrames: 6,  closedFrames: 6,  openMs: 100, hz: 5, ... }
quantizeCycle(25, 175, 540);  // { openFrames: 14, closedFrames: 95, ... }
```

Each phase is `max(1, round(ms * refreshHz / 1000))` frames. The result also carries `chromaticDesaturation` (0..1), a heuristic for the colour desaturation observed with very short open windows (0 at >= 100 ms, 0.75 at 25 ms). Scale or disable it with the `chromaticDesaturation` config value (0 disables).

## State layout

```ts
interface StrobeState {
  rects: Float32Array;   // 40 floats = up to 8 x [x, y, w, h, alpha], normalized 0..1
  rectCount: number;     // rects[0 .. rectCount*5) are valid
  isOpen: boolean;       // whole field unoccluded
  cycleIndex: number;    // 0..3 for quadrant-4cycle; 0 open / 1 closed otherwise
  desaturation: number;
  effectiveHz: number;
  hazardLevel: 'safe-static' | 'low-hz' | 'caution-band' | 'high-hz';
  mode: OcclusionMode;
}
```

`drawStrobeOverlay(ctx, state, width, height, fillColor?, showLabel?)` reads straight from `rects` and allocates nothing unless `showLabel` is true. Use your own renderer (WebGL, native) by reading the same buffer.

## Hardware companion

For real Senaptec glasses, keep the screen strobe off and just record what the glasses were doing:

```js
createHardwareGlassesTag('c', 50, 150, 'full');
// { type: 'hardware-glasses', slot: 'c', screenStrobe: 'off', hz: 5, hazardLevel: 'caution-band', ... }
```

## Presets

`PRESETS`: `SAFE_CENTER_BLOCK`, `ALT_HEMI_PREDICT`, `SENAPTEC_L1_100_100`, `SENAPTEC_L3_50_150`, `SENAPTEC_PRO_25_175`, `RHYTHM_OFFBEAT`. Frozen config objects: `controller.configure(PRESETS.X)` or `controller.applyPreset('X')`.

## API

`StrobeController`, `createStrobeController`, `createStrobeState`, `drawStrobeOverlay`, `quantizeCycle`, `frameDurationMs`, `msToFrames`, `desaturationForOpenMs`, `classifyFrequencyHazard`, `isFlashingMode`, `createHardwareGlassesTag`, `StrobeSafetyError`, `PRESETS`, `DEFAULT_QUADRANT_CYCLES`, plus constants (`PATTERNS`, `FLASHING_PATTERNS`, `SUPPORTED_REFRESH_RATES`, `MAX_RECTS`, ...). See `src/index.d.ts`.

## Development

```sh
npm test                          # node --test test/*.test.js
node --expose-gc --test test/perf.test.js   # also runs the heap no-allocation check
```

## License

MIT (c) Kevin Rajan
