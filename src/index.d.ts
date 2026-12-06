/** @kvnloo/strobe-sim: framework-free strobe & occlusion simulator. */

export type OcclusionMode =
  | 'off'
  | 'center-block'
  | 'alt-hemi'
  | 'unilateral'
  | 'full'
  | 'quadrant-4cycle'
  | 'rhythm-sync';

export type FlashingMode = 'full' | 'alt-hemi' | 'unilateral' | 'quadrant-4cycle' | 'rhythm-sync';

/** Modes accepted by `classifyFrequencyHazard` (adds the static `horizon-mask`). */
export type HazardMode = OcclusionMode | 'horizon-mask';

/**
 * - `safe-static`: non-flashing
 * - `low-hz`: flashing below 3 Hz
 * - `caution-band`: flashing 3-30 Hz (photosensitive risk band)
 * - `high-hz`: flashing above 30 Hz
 */
export type HazardLevel = 'safe-static' | 'low-hz' | 'caution-band' | 'high-hz';

export type HardwareSlot = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k';
export type Side = 'left' | 'right';
export type SafetyPolicy = 'throw' | 'fallback-off';

export const PATTERNS: readonly OcclusionMode[];
export const FLASHING_PATTERNS: readonly FlashingMode[];
export const SUPPORTED_REFRESH_RATES: readonly number[];
export const MAX_RECTS: 8;
export const RECT_STRIDE: 5;
export const RECTS_LENGTH: 40;
export const MIN_DURATION_MS: 1;
export const MAX_DURATION_MS: 10000;
export const CENTER_FRACTION_MIN: 0.25;
export const CENTER_FRACTION_MAX: 0.55;
export const HAZARD_BAND_MIN_HZ: 3;
export const HAZARD_BAND_MAX_HZ: 30;
export const HAZARD_LEVELS: readonly HazardLevel[];
export const HARDWARE_SLOTS: readonly HardwareSlot[];

/** One step of the Senaptec 4-cycle matrix. Bit i of `mask8` = quadrant i occluded (4 cols x 2 rows, row-major). */
export interface QuadrantCycle {
  readonly durationMs: number;
  readonly mask8: number;
}

export interface QuantizedCycle {
  readonly refreshHz: number;
  readonly frameDurationMs: number;
  readonly openFrames: number;
  readonly closedFrames: number;
  readonly periodFrames: number;
  readonly openMs: number;
  readonly closedMs: number;
  readonly periodMs: number;
  /** Flicker frequency of the quantized cycle. */
  readonly hz: number;
  /** Open fraction of the period, 0..1. */
  readonly dutyCycle: number;
  /** 0..1, derived from the quantized open duration. */
  readonly chromaticDesaturation: number;
}

/** Round an open/closed cycle to whole display frames (min 1 frame each). Throws RangeError on bad input. */
export function quantizeCycle(
  openMs: number,
  closedMs: number,
  refreshHz: number,
  desaturationStrength?: number,
): QuantizedCycle;
export function frameDurationMs(refreshHz: number): number;
export function msToFrames(ms: number, refreshHz: number): number;
export function desaturationForOpenMs(openMs: number): number;

export class StrobeSafetyError extends Error {
  readonly name: 'StrobeSafetyError';
  readonly code: 'SAFETY_NOT_ACKNOWLEDGED';
  constructor(message: string);
}

export function isFlashingMode(mode: string, peripheralStrobe?: boolean): boolean;
export function classifyFrequencyHazard(hz: number, mode: HazardMode): HazardLevel;

export interface HardwareGlassesTag {
  readonly type: 'hardware-glasses';
  readonly slot: HardwareSlot;
  readonly openMs: number;
  readonly closedMs: number;
  readonly pattern: OcclusionMode;
  /** Always 'off': real glasses do the occlusion. */
  readonly screenStrobe: 'off';
  readonly hz: number;
  readonly dutyCycle: number;
  readonly hazardLevel: HazardLevel;
  readonly label: string;
}

export function createHardwareGlassesTag(
  slot: HardwareSlot | Uppercase<HardwareSlot>,
  openMs: number,
  closedMs: number,
  pattern?: OcclusionMode,
): HardwareGlassesTag;

export interface StrobeConfig {
  mode: OcclusionMode;
  /** Display refresh rate in Hz (60/120/240/360/540 typical). Default 60. */
  refreshHz: number;
  /** Open window, 1..10000 ms. Default 100. */
  openMs: number;
  /** Closed window, 1..10000 ms. Default 100. */
  closedMs: number;
  /** Occluder alpha 0..1. Default 1. */
  opacity: number;
  /** center-block band width as a fraction of the screen, 0.25..0.55. Default 0.4. */
  centerFraction: number;
  /** center-block only: also shutter the periphery (makes the mode flashing). Default false. */
  peripheralStrobe: boolean;
  /** unilateral only. Default 'left'. */
  side: Side;
  /** Exactly 4 cycles for quadrant-4cycle. */
  cycles: readonly QuadrantCycle[];
  /** Multiplier applied to the durations of cycles 2 and 4. Default 1. */
  timeModeMultiplier: number;
  /** rhythm-sync tempo, 20..300. Default 120. */
  bpm: number;
  /** rhythm-sync: beat phase (0..1) at which the shutter closes. Default 0. */
  closedStart: number;
  /** rhythm-sync: fraction of each beat the shutter is closed, 0.01..0.99. Default 0.5. */
  closedFraction: number;
  /** 0..1 strength of the open-duration-derived chromatic desaturation. 0 disables. Default 1. */
  chromaticDesaturation: number;
  /** 'throw' (default) raises StrobeSafetyError; 'fallback-off' refuses quietly and drops to mode 'off'. */
  safetyPolicy: SafetyPolicy;
}

export type StrobeConfigInput = Partial<StrobeConfig>;

/** Caller-owned state written by `evaluateInto`. Create once with `createStrobeState()`. */
export interface StrobeState {
  /** Up to 8 rects as [x, y, w, h, alpha] normalized 0..1; length 40. Valid up to `rectCount`. */
  readonly rects: Float32Array;
  rectCount: number;
  /** True when the whole visual field is unoccluded. */
  isOpen: boolean;
  /** Phase/cycle index: 0..3 for quadrant-4cycle, 0/1 (open/closed phase) for timed modes. */
  cycleIndex: number;
  /** 0..1 chromatic desaturation implied by the open window. */
  desaturation: number;
  effectiveHz: number;
  hazardLevel: HazardLevel;
  mode: OcclusionMode;
}

export function createStrobeState(): StrobeState;

export interface StrobeDescription {
  mode: OcclusionMode;
  refreshHz: number;
  frameDurationMs: number;
  openFrames: number;
  closedFrames: number;
  periodFrames: number;
  openMs: number;
  closedMs: number;
  effectiveHz: number;
  hazardLevel: HazardLevel;
  desaturation: number;
  flashing: boolean;
  cycles: { durationMs: number; frames: number; mask8: number }[] | null;
}

export class StrobeController {
  constructor(config?: StrobeConfigInput);
  /** Always false until `enable()` succeeds. Read-only. */
  readonly enabled: boolean;
  /** Always false until `acknowledgeSafety()`. Read-only. */
  readonly safetyAcknowledged: boolean;
  /** Requested mode. */
  readonly mode: OcclusionMode;
  /** Mode actually rendered ('off' if disabled or flashing without acknowledgement). */
  readonly effectiveMode: OcclusionMode;
  readonly config: Readonly<StrobeConfig>;
  readonly effectiveHz: number;
  readonly hazardLevel: HazardLevel;
  describe(): StrobeDescription;
  createState(): StrobeState;
  acknowledgeSafety(): void;
  revokeSafety(): void;
  /** Throws StrobeSafetyError for flashing modes without acknowledgement (or returns false under 'fallback-off'). */
  enable(): boolean;
  disable(): void;
  /** Merge a partial config. Same refusal rules as `enable()`. Returns false if refused under 'fallback-off'. */
  configure(patch: StrobeConfigInput): boolean;
  setMode(mode: OcclusionMode): boolean;
  applyPreset(name: PresetName): boolean;
  /** Zero-allocation. Writes the occluders for time `tMs` into `out` and returns it. */
  evaluateInto(out: StrobeState, tMs: number, beatPhase?: number): StrobeState;
}

export function createStrobeController(config?: StrobeConfigInput): StrobeController;

export type PresetName =
  | 'SAFE_CENTER_BLOCK'
  | 'ALT_HEMI_PREDICT'
  | 'SENAPTEC_L1_100_100'
  | 'SENAPTEC_L3_50_150'
  | 'SENAPTEC_PRO_25_175'
  | 'RHYTHM_OFFBEAT';

export const PRESETS: Readonly<Record<PresetName, Readonly<StrobeConfigInput>>>;
export const DEFAULT_QUADRANT_CYCLES: readonly QuadrantCycle[];

/** Minimal slice of CanvasRenderingContext2D used by `drawStrobeOverlay`. */
export interface StrobeCanvasContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

export function drawStrobeOverlay(
  ctx: StrobeCanvasContext,
  state: StrobeState,
  width: number,
  height: number,
  fillColor?: string,
  showLabel?: boolean,
): void;
