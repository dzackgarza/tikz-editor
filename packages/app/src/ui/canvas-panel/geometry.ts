import { PT_PER_CM } from "tikz-editor/edit/format";
import { pickGridStepPt } from "tikz-editor/edit/snapping";
import { GRID_MINOR_TARGET_PX } from "tikz-editor/edit/snapping/types";
import type { SvgViewBox } from "tikz-editor/svg/types";
import { svgPoint, viewportPoint, worldPoint, pt, px } from "tikz-editor/coords/index";
import type { CanvasTransform, CanvasView } from "../../store/types";
import {
  clientToSvg as typedClientToSvg,
  clientToWorld as typedClientToWorld,
  svgToWorld as typedSvgToWorld,
  svgToViewport,
  viewportToSvg as typedViewportToSvg,
  worldToSvg as typedWorldToSvg
} from "../coords/convert";
import type { ClientPoint, SvgPoint, TextRectLocalPoint, ViewportPoint, WorldPoint } from "../coords/types";
import type { WorldVector } from "tikz-editor/coords/index";

export type RulerTick = {
  worldValue: number;
  viewportPos: number;
  major: boolean;
  label?: string;
};

export type VisibleRanges = {
  worldMinX: number;
  worldMaxX: number;
  worldMinY: number;
  worldMaxY: number;
  svgMinY: number;
  svgMaxY: number;
};

export type OverlayGridSteps = {
  minorStep: number;
  majorStep: number;
};

const OVERLAY_MAJOR_STEP_MULTIPLE = 5;

export function computeVisibleRanges(
  viewBox: SvgViewBox,
  transform: CanvasTransform,
  viewportWidth: number,
  viewportHeight: number
): VisibleRanges {
  const worldTopLeft = viewportToWorldPoint(viewportPoint(px(0), px(0)), transform, viewBox);
  const worldBottomRight = viewportToWorldPoint(viewportPoint(px(viewportWidth), px(viewportHeight)), transform, viewBox);

  const svgTopLeft = viewportToSvgPoint(viewportPoint(px(0), px(0)), transform, viewBox);
  const svgBottomRight = viewportToSvgPoint(viewportPoint(px(viewportWidth), px(viewportHeight)), transform, viewBox);

  return {
    worldMinX: Math.min(worldTopLeft.x, worldBottomRight.x),
    worldMaxX: Math.max(worldTopLeft.x, worldBottomRight.x),
    worldMinY: Math.min(worldTopLeft.y, worldBottomRight.y),
    worldMaxY: Math.max(worldTopLeft.y, worldBottomRight.y),
    svgMinY: Math.min(svgTopLeft.y, svgBottomRight.y),
    svgMaxY: Math.max(svgTopLeft.y, svgBottomRight.y)
  };
}

export function buildTicks(
  worldMin: number,
  worldMax: number,
  minorStep: number,
  majorStep: number,
  mapWorldToViewport: (value: number) => number
): RulerTick[] {
  const values = buildValueSequence(worldMin, worldMax, minorStep, 1000);
  const ticks: RulerTick[] = [];

  for (const worldValue of values) {
    const major = isMultipleOfStep(worldValue, majorStep);
    ticks.push({
      worldValue,
      viewportPos: mapWorldToViewport(worldValue),
      major
    });
  }

  return ticks;
}

const RULER_SCALE = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
const RULER_SUBDIVIDE = [1, 5, 10, 50, 100];

export function buildRulerTicks(
  worldMinPt: number,
  worldMaxPt: number,
  scale: number,
  labelFontPx: number,
  mapWorldToViewport: (value: number) => number
): RulerTick[] {
  const spanCm = Math.abs(worldMaxPt - worldMinPt) / PT_PER_CM || 1;
  const digits = String(Math.ceil(spanCm)).length + 1;
  const minimum = digits * Math.trunc(labelFontPx * 0.75) * 2;
  const pxPerCm = scale * PT_PER_CM;

  let scaleIndex = 0;
  while (scaleIndex < RULER_SCALE.length - 1 && !(RULER_SCALE[scaleIndex] * pxPerCm > minimum)) scaleIndex++;
  const majorPx = RULER_SCALE[scaleIndex] * pxPerCm;
  let divideIndex = 0;
  while (divideIndex < RULER_SUBDIVIDE.length - 1 && !(majorPx < 5 * RULER_SUBDIVIDE[divideIndex + 1])) divideIndex++;

  const labelStepPt = RULER_SCALE[scaleIndex] * PT_PER_CM;
  const tickStepPt = labelStepPt / RULER_SUBDIVIDE[divideIndex];
  return buildTicks(worldMinPt, worldMaxPt, tickStepPt, labelStepPt, mapWorldToViewport).map((tick) =>
    tick.major ? { ...tick, label: String(Math.round(tick.worldValue / PT_PER_CM)) } : tick
  );
}

export function buildValueSequence(min: number, max: number, step: number, maxCount: number): number[] {
  if (!(step > 0) || !Number.isFinite(min) || !Number.isFinite(max)) return [];

  let startIndex = Math.floor(min / step) - 1;
  let endIndex = Math.ceil(max / step) + 1;

  if (endIndex < startIndex) {
    [startIndex, endIndex] = [endIndex, startIndex];
  }

  const total = endIndex - startIndex + 1;
  const stride = Math.max(1, Math.ceil(total / maxCount));

  const values: number[] = [];
  for (let i = startIndex; i <= endIndex; i += stride) {
    values.push(i * step);
  }
  return values;
}

export function clientToWorldPoint(
  point: ClientPoint,
  svgElement: SVGSVGElement | null,
  viewBox: SvgViewBox
): WorldPoint | null {
  return typedClientToWorld(
    point,
    svgElement,
    null,
    { translateX: 0, translateY: 0, scale: 1 },
    viewBox
  );
}

export function clientToSvgPoint(
  point: ClientPoint,
  svgElement: SVGSVGElement | null
): SvgPoint | null {
  return typedClientToSvg(
    point,
    svgElement,
    null,
    { translateX: 0, translateY: 0, scale: 1 },
    { x: 0, y: 0, width: 0, height: 0 }
  );
}

export function rotatePointAroundCenter(
  point: SvgPoint,
  cx: number,
  cy: number,
  degrees: number
): SvgPoint;
export function rotatePointAroundCenter(
  point: TextRectLocalPoint,
  cx: number,
  cy: number,
  degrees: number
): TextRectLocalPoint;
export function rotatePointAroundCenter(
  point: WorldPoint,
  cx: number,
  cy: number,
  degrees: number
): WorldPoint;
export function rotatePointAroundCenter(
  point: SvgPoint | TextRectLocalPoint | WorldPoint,
  cx: number,
  cy: number,
  degrees: number
): SvgPoint | TextRectLocalPoint | WorldPoint {
  return rotateTypedPointAroundCenter(point, cx, cy, degrees);
}

function rotateTypedPointAroundCenter<TPoint extends SvgPoint | TextRectLocalPoint | WorldPoint>(
  point: TPoint,
  cx: number,
  cy: number,
  degrees: number
): TPoint {
  if (Math.abs(degrees) <= 1e-6) {
    return point;
  }
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const dx = point.x - cx;
  const dy = point.y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos
  } as TPoint;
}

export function viewportToSvgPoint(
  point: ViewportPoint,
  transform: CanvasTransform,
  viewBox: SvgViewBox
): SvgPoint {
  return typedViewportToSvg(point, transform, viewBox);
}

export function viewportToWorldPoint(
  point: ViewportPoint,
  transform: CanvasTransform,
  viewBox: SvgViewBox
): WorldPoint {
  return typedSvgToWorld(viewportToSvgPoint(point, transform, viewBox), viewBox);
}

export function canvasViewOf(
  transform: CanvasTransform,
  viewBox: SvgViewBox,
  size: { width: number; height: number }
): CanvasView {
  const center = viewportToWorldPoint(viewportPoint(px(size.width / 2), px(size.height / 2)), transform, viewBox);
  return { scale: transform.scale, centerX: center.x, centerY: center.y };
}

export function transformShowing(
  view: CanvasView,
  viewBox: SvgViewBox,
  size: { width: number; height: number }
): CanvasTransform {
  const center = worldToSvgPoint(worldPoint(pt(view.centerX), pt(view.centerY)), viewBox);
  return {
    translateX: size.width / 2 - (center.x - viewBox.x) * view.scale,
    translateY: size.height / 2 - (center.y - viewBox.y) * view.scale,
    scale: view.scale
  };
}

export function toViewportXFromWorld(worldX: number, viewBox: SvgViewBox, transform: CanvasTransform): number {
  return svgToViewport(svgPoint(pt(worldX), pt(viewBox.y)), transform, viewBox).x;
}

export function toViewportYFromWorld(worldY: number, viewBox: SvgViewBox, transform: CanvasTransform): number {
  return svgToViewport(svgPoint(pt(viewBox.x), pt(worldToSvgY(worldY, viewBox))), transform, viewBox).y;
}

export function worldToSvgPoint(point: WorldPoint, viewBox: Pick<SvgViewBox, "y" | "height">): SvgPoint {
  return typedWorldToSvg(point, viewBox as SvgViewBox);
}

export function worldToSvgY(worldY: number, viewBox: Pick<SvgViewBox, "y" | "height">): number {
  return viewBox.y + viewBox.height - (worldY - viewBox.y);
}

export function svgToWorldPoint(point: SvgPoint, viewBox: Pick<SvgViewBox, "y" | "height">): WorldPoint {
  return typedSvgToWorld(point, viewBox as SvgViewBox);
}

export function resolveOverlayGridSteps(scale: number, minorTargetPx: number = GRID_MINOR_TARGET_PX): OverlayGridSteps {
  const minorStep = pickGridStepPt(scale, minorTargetPx);
  return {
    minorStep,
    majorStep: minorStep * OVERLAY_MAJOR_STEP_MULTIPLE
  };
}

export function isMultipleOfStep(value: number, step: number): boolean {
  if (!(step > 0)) return false;
  const q = value / step;
  return Math.abs(q - Math.round(q)) < 1e-4;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function fmt(value: number): string {
  return Number(value.toFixed(4)).toString();
}

export function resizeCursorForVector(vector: WorldVector): string {
  const screenVector = { x: Number(vector.x), y: -Number(vector.y) };
  const angle = ((Math.atan2(screenVector.y, screenVector.x) * 180) / Math.PI + 180) % 180;
  const candidates: Array<{ angle: number; cursor: string }> = [
    { angle: 0, cursor: "ew-resize" },
    { angle: 45, cursor: "nwse-resize" },
    { angle: 90, cursor: "ns-resize" },
    { angle: 135, cursor: "nesw-resize" }
  ];

  let best = candidates[0];
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const diff = Math.min(Math.abs(angle - candidate.angle), 180 - Math.abs(angle - candidate.angle));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }

  return best.cursor;
}

export function vectorLengthSquared(vector: Pick<WorldPoint, "x" | "y">): number {
  return vector.x * vector.x + vector.y * vector.y;
}

export function distanceSquared(a: WorldPoint, b: WorldPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

type PlanePoint = { x: number; y: number };

export function circleOnDiameter(a: PlanePoint, b: PlanePoint): { center: PlanePoint; radius: number } {
  return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, radius: Math.hypot(b.x - a.x, b.y - a.y) / 2 };
}

export function circleThroughThree(a: PlanePoint, b: PlanePoint, c: PlanePoint): { center: PlanePoint; radius: number } | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  const ex = c.x - a.x, ey = c.y - a.y;
  const determinant = 2 * (dx * ey - dy * ex);
  if (Math.abs(determinant) < 1e-10 * Math.max(1, dx * dx + dy * dy, ex * ex + ey * ey)) return null;
  const d2 = dx * dx + dy * dy, e2 = ex * ex + ey * ey;
  const center = { x: a.x + (ey * d2 - dy * e2) / determinant, y: a.y + (dx * e2 - ex * d2) / determinant };
  return { center, radius: Math.hypot(center.x - a.x, center.y - a.y) };
}

export function arcThroughThree(center: PlanePoint, start: PlanePoint, via: PlanePoint, end: PlanePoint): { startAngle: number; sweep: number } {
  const angleOf = (point: PlanePoint) => Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
  const turn = (degrees: number) => ((degrees % 360) + 360) % 360;
  const startAngle = angleOf(start);
  const counterclockwise = turn(angleOf(end) - startAngle);
  return { startAngle, sweep: turn(angleOf(via) - startAngle) < counterclockwise ? counterclockwise : counterclockwise - 360 };
}
