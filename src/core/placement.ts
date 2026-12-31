// Never-cover-the-subject spotlight card placement solver.

/** Smallest supported window width in CSS pixels. */
export const MIN_SHELL_WIDTH = 840;
/** Smallest supported window height in CSS pixels. */
export const MIN_SHELL_HEIGHT = 540;
/** Default preferred spotlight card width. */
export const DEFAULT_CARD_WIDTH = 340;
/** Default preferred spotlight card height. */
export const DEFAULT_CARD_HEIGHT = 220;
/** Default safe window margin. */
export const DEFAULT_MARGIN = 16;
/** Default gap between the target and the spotlight card. */
export const DEFAULT_GAP = 12;

const MIN_CARD_WIDTH = 180;
const MIN_CARD_HEIGHT = 100;
const EMERGENCY_MIN_WIDTH = 96;
const EMERGENCY_MIN_HEIGHT = 64;

/** Side of the target where the spotlight card was placed. */
export type CardSide = 'right' | 'left' | 'bottom' | 'top' | 'center';

/** Axis-aligned rectangle in window (viewport) coordinates. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Computed spotlight card placement. */
export interface CardPlacement extends Rect {
  side: CardSide;
  overlapsTarget: boolean;
}

/** Whether two rectangles share interior area. Touching edges do not count. */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.w > 0 &&
    a.h > 0 &&
    b.w > 0 &&
    b.h > 0 &&
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Centers a card inside the window (used when a step has no visible target). */
export function centerCard(
  windowW: number,
  windowH: number,
  cardSize: readonly [number, number] = [DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT],
  margin: number = DEFAULT_MARGIN,
): CardPlacement {
  const winW = Math.max(windowW, 0);
  const winH = Math.max(windowH, 0);
  const effM = Math.min(Math.max(margin, 0), winW * 0.25, winH * 0.25);
  const maxW = Math.max(winW - 2 * effM, 0);
  const maxH = Math.max(winH - 2 * effM, 0);
  const w = Math.min(Math.max(cardSize[0], 0), maxW);
  const h = Math.min(Math.max(cardSize[1], 0), maxH);
  const x = clamp((winW - w) * 0.5, effM, Math.max(winW - effM - w, effM));
  const y = clamp((winH - h) * 0.5, effM, Math.max(winH - effM - h, effM));
  return { x, y, w, h, side: 'center', overlapsTarget: false };
}

/**
 * Places the spotlight card inside the window without covering `target`
 * whenever that is geometrically possible.
 *
 * Sides are tried in the order right, left, bottom, top. If the card does not
 * fit at full size it shrinks into the largest strip beside the target, then
 * gives up the gap, before it ever overlaps the target.
 */
export function placeCard(
  windowW: number,
  windowH: number,
  target: Rect,
  cardSize: readonly [number, number] = [DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT],
  margin: number = DEFAULT_MARGIN,
  gap: number = DEFAULT_GAP,
): CardPlacement {
  const winW = Math.max(windowW, 0);
  const winH = Math.max(windowH, 0);
  const effMargin = Math.min(Math.max(margin, 0), winW * 0.25, winH * 0.25);
  const innerLeft = effMargin;
  const innerTop = effMargin;
  const innerRight = Math.max(winW - effMargin, innerLeft);
  const innerBottom = Math.max(winH - effMargin, innerTop);
  const availW = Math.max(innerRight - innerLeft, 0);
  const availH = Math.max(innerBottom - innerTop, 0);

  const desiredW = Math.min(Math.max(cardSize[0], 0), availW);
  const desiredH = Math.min(Math.max(cardSize[1], 0), availH);
  const effGap = Math.max(gap, 0);

  // Phase 1: full size, preferred side order, requested gap.
  for (const side of SIDES) {
    const placed = trySideExact(
      side,
      target,
      desiredW,
      desiredH,
      innerLeft,
      innerTop,
      innerRight,
      innerBottom,
      effGap,
    );
    if (placed) return placed;
  }

  // Phase 2: shrink into the largest strip, down to a legible floor.
  const minW = Math.min(MIN_CARD_WIDTH, desiredW);
  const minH = Math.min(MIN_CARD_HEIGHT, desiredH);
  const shrunk = bestShrunkSide(
    target,
    desiredW,
    desiredH,
    minW,
    minH,
    innerLeft,
    innerTop,
    innerRight,
    innerBottom,
    effGap,
  );
  if (shrunk) return shrunk;

  // Phase 3: give up the gap, then the window margin (with an emergency floor).
  const relaxed: [number, number, number, number, number, number][] = [
    [innerLeft, innerTop, innerRight, innerBottom, minW, minH],
    [
      0,
      0,
      winW,
      winH,
      Math.min(EMERGENCY_MIN_WIDTH, desiredW),
      Math.min(EMERGENCY_MIN_HEIGHT, desiredH),
    ],
  ];
  for (const [left, top, right, bottom, floorW, floorH] of relaxed) {
    const placed = bestShrunkSide(
      target,
      desiredW,
      desiredH,
      floorW,
      floorH,
      left,
      top,
      right,
      bottom,
      0,
    );
    if (placed) return placed;
  }

  // Phase 4: the target fills the window. Center, and say that it overlaps.
  const fallback = centerCard(winW, winH, [desiredW, desiredH], effMargin);
  fallback.overlapsTarget = rectsIntersect(fallback, target);
  return fallback;
}

const SIDES: readonly Exclude<CardSide, 'center'>[] = ['right', 'left', 'bottom', 'top'];

function trySideExact(
  side: Exclude<CardSide, 'center'>,
  target: Rect,
  w: number,
  h: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
  gap: number,
): CardPlacement | null {
  let x: number;
  let y: number;
  if (side === 'right') {
    x = target.x + target.w + gap;
    if (x + w > right) return null;
    y = clampSpan(target.y, h, top, bottom);
  } else if (side === 'left') {
    x = target.x - gap - w;
    if (x < left) return null;
    y = clampSpan(target.y, h, top, bottom);
  } else if (side === 'bottom') {
    y = target.y + target.h + gap;
    if (y + h > bottom) return null;
    x = clampSpan(target.x, w, left, right);
  } else {
    y = target.y - gap - h;
    if (y < top) return null;
    x = clampSpan(target.x, w, left, right);
  }
  const placement: CardPlacement = { x, y, w, h, side, overlapsTarget: false };
  return rectsIntersect(placement, target) ? null : placement;
}

function bestShrunkSide(
  target: Rect,
  desiredW: number,
  desiredH: number,
  minW: number,
  minH: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
  gap: number,
): CardPlacement | null {
  const maxH = Math.max(bottom - top, 0);
  const maxW = Math.max(right - left, 0);
  const candidates: [Exclude<CardSide, 'center'>, number, number][] = [
    ['right', right - (target.x + target.w + gap), maxH],
    ['left', target.x - gap - left, maxH],
    ['bottom', maxW, bottom - (target.y + target.h + gap)],
    ['top', maxW, target.y - gap - top],
  ];

  let best: CardPlacement | null = null;
  let bestArea = 0;
  for (const [side, availW, availH] of candidates) {
    const w = Math.min(availW, desiredW);
    const h = Math.min(availH, desiredH);
    if (w < minW || h < minH || w <= 0 || h <= 0) continue;
    const placed = trySideExact(side, target, w, h, left, top, right, bottom, gap);
    if (!placed) continue;
    const area = w * h;
    if (!best || area > bestArea + 1) {
      best = placed;
      bestArea = area;
    }
  }
  return best;
}

function clampSpan(preferredStart: number, size: number, minEdge: number, maxEdge: number): number {
  return clamp(preferredStart, minEdge, Math.max(maxEdge - size, minEdge));
}
