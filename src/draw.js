import { RECT_STRIDE } from './constants.js';

/**
 * Lightweight Canvas2D overlay. Reads straight from `state.rects`; with
 * `showLabel === false` it performs no allocations. Rect edges are rounded to
 * whole pixels so adjacent quadrants never leave seams.
 *
 * @param ctx        CanvasRenderingContext2D (or anything with fillRect/fillStyle/globalAlpha)
 * @param state      object filled by `controller.evaluateInto`
 * @param width      target width in px
 * @param height     target height in px
 * @param fillColor  occluder colour (default black)
 * @param showLabel  draw a small mode/hazard label (allocates a string)
 */
export function drawStrobeOverlay(ctx, state, width, height, fillColor = '#000', showLabel = false) {
  const n = state.rectCount;
  if (n > 0) {
    const rects = state.rects;
    const prevStyle = ctx.fillStyle;
    const prevAlpha = ctx.globalAlpha;
    ctx.fillStyle = fillColor;
    for (let i = 0, o = 0; i < n; i++, o += RECT_STRIDE) {
      const x0 = Math.round(rects[o] * width);
      const y0 = Math.round(rects[o + 1] * height);
      const x1 = Math.round((rects[o] + rects[o + 2]) * width);
      const y1 = Math.round((rects[o + 1] + rects[o + 3]) * height);
      ctx.globalAlpha = rects[o + 4];
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    ctx.globalAlpha = prevAlpha;
    ctx.fillStyle = prevStyle;
  }
  if (showLabel) {
    const prevStyle = ctx.fillStyle;
    ctx.fillStyle = '#fff';
    ctx.fillText(`${state.mode} ${state.effectiveHz.toFixed(1)}Hz ${state.hazardLevel}`, 8, 16);
    ctx.fillStyle = prevStyle;
  }
}
