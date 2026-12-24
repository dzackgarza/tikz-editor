import type paper from "paper";
import type { HitRegion } from "./hit-regions";
import { geometryScope } from "./paper-scope";

type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };

export type StripBlocker = { bounds: Box; stroke: readonly Point[] | null };
export type StripPlace = { left: number; top: number; width: number; maxHeight: number };

export const NARROW_STRIP_WIDTH = 160;
const MIN_STRIP_HEIGHT = 62;
const PICK_REACH_PX = 12;
const SAMPLE_STEP_PX = 6;

export function strokeSamples(region: HitRegion, scale: number): Point[] | null {
  if (region.pointerMode !== "stroke") return null;
  const step = SAMPLE_STEP_PX / Math.max(scale, 1e-3);
  if (region.shape === "circle" || region.shape === "ellipse") {
    const rx = region.shape === "circle" ? region.r : region.rx;
    const ry = region.shape === "circle" ? region.r : region.ry;
    const turn = region.shape === "ellipse" ? (-region.rotation * Math.PI) / 180 : 0;
    const count = Math.max(8, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / step));
    return Array.from({ length: count }, (_, index) => {
      const angle = (2 * Math.PI * index) / count;
      const x = rx * Math.cos(angle), y = ry * Math.sin(angle);
      return { x: region.cx + x * Math.cos(turn) - y * Math.sin(turn), y: region.cy + x * Math.sin(turn) + y * Math.cos(turn) };
    });
  }
  if (region.shape !== "path") return null;
  const scope = geometryScope();
  const item = new scope.CompoundPath({ pathData: region.d, insert: false });
  if (region.transform) {
    const { a, b, c, d, e, f } = region.transform;
    item.transform(new scope.Matrix(a, b, c, d, e, f));
  }
  const points: Point[] = [];
  for (const path of item.children as paper.Path[]) {
    for (const segment of path.segments) points.push({ x: segment.point.x, y: segment.point.y });
    const count = Math.ceil(path.length / step);
    for (let index = 1; index < count; index++) {
      const point = path.getPointAt((path.length * index) / count);
      points.push({ x: point.x, y: point.y });
    }
  }
  item.remove();
  return points;
}

function rowsIn(blocker: StripBlocker, left: number, right: number): [number, number] | null {
  if (blocker.bounds.right <= left || blocker.bounds.left >= right) return null;
  if (!blocker.stroke) return [blocker.bounds.top, blocker.bounds.bottom];
  const rows = blocker.stroke.filter((point) => point.x > left - PICK_REACH_PX && point.x < right + PICK_REACH_PX).map((point) => point.y);
  return rows.length === 0 ? null : [Math.min(...rows) - PICK_REACH_PX, Math.max(...rows) + PICK_REACH_PX];
}

export function placeSelectionStrip({ area, subject, blockers, width, heightAt }: {
  area: Box;
  subject: Box;
  blockers: readonly StripBlocker[];
  width: number;
  heightAt: (width: number) => number;
}): StripPlace | null {
  const places: Array<StripPlace & { needed: number }> = [];
  const taken = (left: number, columnWidth: number) => blockers.flatMap((blocker) => {
    const rows = rowsIn(blocker, left, left + columnWidth);
    return rows ? [rows] : [];
  });

  const subjectWidth = Math.min(width, Math.max(NARROW_STRIP_WIDTH, Math.floor(subject.right - subject.left)));
  for (const stackedWidth of new Set([width, subjectWidth])) {
    const stackedLeft = Math.min(Math.max(subject.left, area.left), Math.max(area.left, area.right - stackedWidth));
    const stackedRows = taken(stackedLeft, stackedWidth);
    const stackedHeight = heightAt(stackedWidth);
    const aboveEnd = Math.min(subject.top, area.bottom);
    const aboveStart = Math.max(area.top, ...stackedRows.filter(([top]) => top < aboveEnd).map(([, bottom]) => bottom));
    const aboveTop = Math.max(aboveStart, aboveEnd - stackedHeight);
    places.push({ left: stackedLeft, top: aboveTop, width: stackedWidth, maxHeight: aboveEnd - aboveTop, needed: stackedHeight });
    const belowTop = Math.max(subject.bottom, area.top);
    const belowEnd = Math.min(area.bottom, ...stackedRows.filter(([, bottom]) => bottom > belowTop).map(([top]) => top));
    places.push({ left: stackedLeft, top: belowTop, width: stackedWidth, maxHeight: belowEnd - belowTop, needed: stackedHeight });
  }

  for (const side of ["right", "left"] as const) {
    const room = side === "right" ? area.right - subject.right : subject.left - area.left;
    const sideWidth = room >= width ? width : NARROW_STRIP_WIDTH;
    if (room < sideWidth || width < sideWidth) continue;
    const left = side === "right" ? subject.right : subject.left - sideWidth;
    const needed = heightAt(sideWidth);
    const floor = area.bottom;
    const spans: Array<[number, number]> = [];
    let spanTop = area.top;
    for (const [top, bottom] of taken(left, sideWidth).sort((a, b) => a[0] - b[0])) {
      if (top > spanTop) spans.push([spanTop, Math.min(top, floor)]);
      spanTop = Math.max(spanTop, bottom);
    }
    if (floor > spanTop) spans.push([spanTop, floor]);
    const inSpan = spans.map(([top, bottom]) => {
      const placed = Math.min(Math.max(subject.top, top), Math.max(top, bottom - needed));
      return { left, top: placed, width: sideWidth, maxHeight: bottom - placed, needed };
    });
    const whole = inSpan.filter((place) => place.maxHeight >= needed)
      .sort((a, b) => Math.abs(a.top - subject.top) - Math.abs(b.top - subject.top))[0];
    const tallest = [...inSpan].sort((a, b) => b.maxHeight - a.maxHeight)[0];
    const best = whole ?? tallest;
    if (best) places.push(best);
  }

  const chosen = places.find((place) => place.maxHeight >= place.needed) ??
    places.filter((place) => place.maxHeight >= MIN_STRIP_HEIGHT).sort((a, b) => b.maxHeight - a.maxHeight)[0];
  return chosen ? { left: chosen.left, top: chosen.top, width: chosen.width, maxHeight: chosen.maxHeight } : null;
}
