import { CM_PER_PT, formatNumber } from "tikz-editor/edit/format";
import { pt, worldPoint } from "tikz-editor/coords/index";
import { buildDrawOptions } from "tikz-editor/edit/element-templates";
import type { WorldPoint } from "../coords/types";
import type { ScenePath } from "tikz-editor/semantic/types";
import { svgToTikz } from "svg2tikz";
import { tikzColorValue } from "tikz-editor/edit/color-value";
import { smoothPolyline, type OriginalStroke } from "../../original-ink";
import { applyMatrix } from "tikz-editor/semantic/transform";
import type { WorldTransform } from "tikz-editor/coords/transforms";
import { geometryScope } from "./paper-scope";

const MIN_WORLD_DISTANCE_PT = 1e-3;

export const FREEHAND_LIVE_POINT_SPACING_PX = 12;
export const FREEHAND_MIN_POINTS = 3;

export type FreehandPointerSample = { event: PointerEvent; world: WorldPoint };

export type FreehandToolDraft = {
  points: WorldPoint[];
  minSampleDistanceWorld: number;
  samples?: OriginalStroke['samples'];
};

export type FreehandBezierSegment = {
  control1: WorldPoint;
  control2: WorldPoint;
  to: WorldPoint;
};

export type FreehandInterpretation = {
  source: string;
  rawSource: string;
  kind: "line" | "rectangle" | "circle" | "ellipse" | "curve" | "raw";
};

export function createFreehandToolDraft(startWorld: WorldPoint, zoom: number, sensor?: FreehandPointerSample): FreehandToolDraft {
  return {
    points: [startWorld],
    samples: sensor ? [originalSample(sensor.world, sensor.event)] : undefined,
    minSampleDistanceWorld: FREEHAND_LIVE_POINT_SPACING_PX / Math.max(zoom, 1e-3)
  };
}

const hundredthOfPoint = (points: number): number => Math.round(points * 100) / 100;

function originalSample(point: WorldPoint, event: PointerEvent): OriginalStroke['samples'][number] {
  return { x: hundredthOfPoint(point.x), y: hundredthOfPoint(point.y), time: event.timeStamp, pressure: event.pressure,
    altitude: event.altitudeAngle, azimuth: event.azimuthAngle, roll: event.twist * Math.PI / 180,
    tiltX: event.tiltX, tiltY: event.tiltY, buttons: event.buttons };
}

export function appendFreehandToolPoint(draft: FreehandToolDraft, point: WorldPoint, sensor?: FreehandPointerSample): FreehandToolDraft {
  const sampled = sensor ? { ...draft, samples: [...(draft.samples ?? []), originalSample(sensor.world, sensor.event)] } : draft;
  const last = draft.points[draft.points.length - 1];
  if (last && (distanceSquared(last, point) === 0 || (sensor?.event.type !== "pointerup" && distanceSquared(last, point) < draft.minSampleDistanceWorld * draft.minSampleDistanceWorld))) {
    return sampled;
  }
  return {
    ...sampled,
    points: [...draft.points, point]
  };
}

export function simplifyFreehandPoints<Point extends { x: number; y: number }>(points: readonly Point[], toleranceWorld: number): Point[] {
  if (points.length <= 2) {
    return [...points];
  }

  const toleranceSq = toleranceWorld * toleranceWorld;
  const separation = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const simplified: Point[] = [points[0]];
  let lastKept = points[0];

  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i];
    if (separation(lastKept, point) >= toleranceSq) {
      simplified.push(point);
      lastKept = point;
    }
  }

  const lastPoint = points[points.length - 1];
  const currentLast = simplified[simplified.length - 1];
  if (separation(currentLast, lastPoint) > 0) {
    simplified.push(lastPoint);
  }

  return simplified;
}

export function catmullRomToBezierSegments(points: readonly WorldPoint[]): FreehandBezierSegment[] {
  if (points.length < 2) {
    return [];
  }

  const segments: FreehandBezierSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = i === 0 ? points[i] : points[i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i + 2 < points.length ? points[i + 2] : p2;

    segments.push({
      control1: worldPoint(
        pt(p1.x + (p2.x - p0.x) / 6),
        pt(p1.y + (p2.y - p0.y) / 6)
      ),
      control2: worldPoint(
        pt(p2.x - (p3.x - p1.x) / 6),
        pt(p2.y - (p3.y - p1.y) / 6)
      ),
      to: p2
    });
  }

  return segments;
}

export function resolveFreehandPreviewSegments(
  draft: FreehandToolDraft
): Array<
  | { kind: "line"; from: WorldPoint; to: WorldPoint }
  | { kind: "bezier"; from: WorldPoint; control1: WorldPoint; control2: WorldPoint; to: WorldPoint }
> {
  const previewPoints = draft.points;

  if (previewPoints.length < FREEHAND_MIN_POINTS) {
    const previewSegments: Array<{ kind: "line"; from: WorldPoint; to: WorldPoint }> = [];
    for (let i = 1; i < previewPoints.length; i += 1) {
      previewSegments.push({
        kind: "line",
        from: previewPoints[i - 1],
        to: previewPoints[i]
      });
    }
    return previewSegments;
  }

  const curves = catmullRomToBezierSegments(previewPoints);
  const previewSegments: Array<{ kind: "bezier"; from: WorldPoint; control1: WorldPoint; control2: WorldPoint; to: WorldPoint }> = [];
  let current = previewPoints[0];
  for (const segment of curves) {
    previewSegments.push({
      kind: "bezier",
      from: current,
      control1: segment.control1,
      control2: segment.control2,
      to: segment.to
    });
    current = segment.to;
  }
  return previewSegments;
}

export type StrokeEnds = { start?: string; end?: string };

export function generateFreehandToolSource(
  draft: FreehandToolDraft,
  options: { strokeColor?: string; lineWidth?: number; ends?: StrokeEnds } = {}
): string | null {
  if (draft.points.length < FREEHAND_MIN_POINTS) {
    return null;
  }

  if (polylineLength(draft.points) <= MIN_WORLD_DISTANCE_PT) {
    return null;
  }

  const segments = catmullRomToBezierSegments(draft.points);
  if (segments.length === 0) {
    return null;
  }

  const parts: string[] = [formatEnd(draft.points[0], options.ends?.start)];
  for (const [index, segment] of segments.entries()) {
    const to = index === segments.length - 1 ? formatEnd(segment.to, options.ends?.end) : formatPointCm(segment.to);
    parts.push(`.. controls ${formatPointCm(segment.control1)} and ${formatPointCm(segment.control2)} .. ${to}`);
  }
  const drawOptions = buildDrawOptions(options.strokeColor, undefined, false, options.lineWidth);
  return `\\draw${drawOptions} ${parts.join(" ")};`;
}

export function interpretFreehandToolSource(
  draft: FreehandToolDraft,
  zoom: number,
  options: { strokeColor?: string; lineWidth?: number; preserveCurve?: boolean; toleranceWorld: number; ends?: StrokeEnds; minAnchorSpacingWorld?: number }
): FreehandInterpretation | null {
  const rawSource = generateFreehandToolSource(draft, options) ??
    (options.preserveCurve ? "" : null);
  if (rawSource === null) return null;
  const points = draft.points;
  const toleranceWorld = options.toleranceWorld;
  if (!options.preserveCurve && simplifyFreehandPoints(draft.points, toleranceWorld).length < FREEHAND_MIN_POINTS) {
    return { source: rawSource, rawSource, kind: "raw" };
  }
  const drawOptions = buildDrawOptions(options.strokeColor, undefined, false, options.lineWidth);
  const first = points[0];
  const last = points[points.length - 1];
  const span = Math.sqrt(distanceSquared(first, last));
  const length = polylineLength(points);

  if (!options.preserveCurve && span > 20 / zoom && length < span * 1.2) {
    let maxLineError = 0;
    for (const point of points) {
      maxLineError = Math.max(maxLineError,
        Math.abs((last.x - first.x) * (first.y - point.y) - (first.x - point.x) * (last.y - first.y)) / span);
    }
    if (maxLineError <= Math.min(5, toleranceWorld / 2) / zoom) {
      return {
        source: `\\draw${drawOptions} ${formatEnd(first, options.ends?.start)} -- ${formatEnd(last, options.ends?.end)};`,
        rawSource,
        kind: "line"
      };
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;
  const closurePx = span * zoom;
  if (!options.preserveCurve && rx * zoom > 18 && ry * zoom > 18 && closurePx <= Math.min(48, Math.max(24, length * zoom * 0.1))) {
    let maxEdgeErrorPx = 0;
    const corners = [
      worldPoint(pt(minX), pt(minY)), worldPoint(pt(maxX), pt(minY)),
      worldPoint(pt(maxX), pt(maxY)), worldPoint(pt(minX), pt(maxY))
    ];
    const cornerErrorsPx = [Infinity, Infinity, Infinity, Infinity];
    for (const point of points) {
      maxEdgeErrorPx = Math.max(maxEdgeErrorPx, Math.min(
        Math.abs(point.x - minX), Math.abs(point.x - maxX),
        Math.abs(point.y - minY), Math.abs(point.y - maxY)
      ) * zoom);
      corners.forEach((corner, index) => {
        cornerErrorsPx[index] = Math.min(cornerErrorsPx[index], Math.sqrt(distanceSquared(point, corner)) * zoom);
      });
    }
    const perimeterPx = 4 * (rx + ry) * zoom;
    const tracedPx = (length + span) * zoom;
    if (maxEdgeErrorPx <= Math.min(8, Math.max(3, toleranceWorld * 0.65)) &&
        cornerErrorsPx.every((error) => error <= Math.max(18, toleranceWorld * 1.5)) &&
        tracedPx >= perimeterPx * 0.8 && tracedPx <= perimeterPx * 1.2) {
      return {
        source: `\\draw${drawOptions} ${formatPointCm(corners[0])} rectangle ${formatPointCm(corners[2])};`,
        rawSource,
        kind: "rectangle"
      };
    }
  }
  if (!options.preserveCurve && rx * zoom > 18 && ry * zoom > 18 && closurePx <= Math.min(48, Math.max(24, length * zoom * 0.1))) {
    let sweep = 0;
    let maxErrorPx = 0;
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const nx = (point.x - cx) / rx;
      const ny = (point.y - cy) / ry;
      maxErrorPx = Math.max(maxErrorPx, Math.abs(Math.hypot(nx, ny) - 1) * Math.min(rx, ry) * zoom);
      if (i > 0) {
        const before = Math.atan2((points[i - 1].y - cy) / ry, (points[i - 1].x - cx) / rx);
        const after = Math.atan2(ny, nx);
        sweep += Math.atan2(Math.sin(after - before), Math.cos(after - before));
      }
    }
    if (Math.abs(sweep) >= 5.2 && Math.abs(sweep) <= 7.2 && maxErrorPx <= Math.min(8, Math.max(3, toleranceWorld * 0.65))) {
      const center = worldPoint(pt(cx), pt(cy));
      const circleRadius = (rx + ry) / 2;
      let circleErrorPx = 0;
      for (const point of points) {
        circleErrorPx = Math.max(circleErrorPx,
          Math.abs(Math.hypot(point.x - cx, point.y - cy) - circleRadius) * zoom);
      }
      if (circleErrorPx <= Math.min(8, Math.max(3, toleranceWorld * 0.65))) {
        return {
          source: `\\draw${drawOptions} ${formatPointCm(center)} circle (${formatNumber(circleRadius * CM_PER_PT)});`,
          rawSource,
          kind: "circle"
        };
      }
      return {
        source: `\\draw${drawOptions} ${formatPointCm(center)} ellipse (${formatNumber(rx * CM_PER_PT)} and ${formatNumber(ry * CM_PER_PT)});`,
        rawSource,
        kind: "ellipse"
      };
    }
  }

  const spaced = simplifyFreehandPoints(points, toleranceWorld);
  if (spaced.length > 2 && distanceSquared(spaced[spaced.length - 2], last) < toleranceWorld * toleranceWorld) spaced.splice(spaced.length - 2, 1);
  const scope = geometryScope();
  const path = new scope.Path({
    segments: spaced.map((point) => new scope.Point(point.x, point.y)),
    insert: false
  });
  const fitted = path.simplify(toleranceWorld);
  if (!fitted || path.curves.length === 0 || (!options.preserveCurve && path.curves.length >= draft.points.length - 1)) {
    path.remove();
    return { source: rawSource, rawSource, kind: "raw" };
  }
  const minimumGapSquared = (options.minAnchorSpacingWorld ?? 0) ** 2;
  for (let index = path.segments.length - 1; index > 0 && path.segments.length > 2;) {
    const before = path.segments[index - 1].point;
    const after = path.segments[index].point;
    if ((before.x - after.x) ** 2 + (before.y - after.y) ** 2 < minimumGapSquared) {
      path.removeSegment(index === path.segments.length - 1 ? index - 1 : index);
      index = Math.min(index, path.segments.length - 1);
    } else {
      index -= 1;
    }
  }
  const parts: string[] = [formatEnd(worldPoint(pt(path.curves[0].point1.x), pt(path.curves[0].point1.y)), options.ends?.start)];
  for (const [index, curve] of path.curves.entries()) {
    const control1 = curve.point1.add(curve.handle1);
    const control2 = curve.point2.add(curve.handle2);
    const point2 = worldPoint(pt(curve.point2.x), pt(curve.point2.y));
    const to = index === path.curves.length - 1 ? formatEnd(point2, options.ends?.end) : formatPointCm(point2);
    parts.push(`.. controls ${formatPointCm(worldPoint(pt(control1.x), pt(control1.y)))} and ${formatPointCm(worldPoint(pt(control2.x), pt(control2.y)))} .. ${to}`);
  }
  path.remove();
  const source = `\\draw${drawOptions} ${parts.join(" ")};`;
  return { source, rawSource, kind: "curve" };
}

export type CurveRun = { end: number; straight: boolean };

export type SampledCurve = { draft: FreehandToolDraft; runs: CurveRun[] };

const CORNER_COSINE = Math.cos((10 * Math.PI) / 180);

type SampledCommand = ScenePath["commands"][number];

function firstDirection(from: WorldPoint, candidates: readonly WorldPoint[]): { x: number; y: number } | null {
  for (const to of candidates) {
    const length = Math.sqrt(distanceSquared(from, to));
    if (length > 1e-9) return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  }
  return null;
}

function segmentDirections(command: SampledCommand, from: WorldPoint): { start: { x: number; y: number } | null; end: { x: number; y: number } | null } {
  if (command.kind === "C") {
    const end = firstDirection(command.to, [command.c2, command.c1, from]);
    return { start: firstDirection(from, [command.c1, command.c2, command.to]), end: end && { x: -end.x, y: -end.y } };
  }
  const direction = command.kind === "L" ? firstDirection(from, [command.to]) : null;
  return { start: direction, end: direction };
}

export function sampleSelectedCurvePath(path: ScenePath, zoom: number): SampledCurve | null {
  if (path.transform) return null;
  const points: WorldPoint[] = [];
  const runs: CurveRun[] = [];
  let straight = true;
  let arriving: { x: number; y: number } | null = null;
  let current: WorldPoint | null = null;
  for (const command of path.commands) {
    if (command.kind !== "M" && current) {
      const directions = segmentDirections(command, current);
      if (arriving && directions.start && arriving.x * directions.start.x + arriving.y * directions.start.y < CORNER_COSINE) {
        runs.push({ end: points.length - 1, straight });
        straight = true;
      }
      arriving = directions.end;
      straight &&= command.kind === "L";
    }
    if (command.kind === "M") {
      if (points.length > 0) return null;
      current = command.to;
      points.push(command.to);
    } else if (command.kind === "L" && current) {
      const count = Math.min(64, Math.max(2, Math.ceil(Math.sqrt(distanceSquared(current, command.to)) * zoom / 8)));
      for (let i = 1; i <= count; i += 1) {
        const t = i / count;
        points.push(worldPoint(pt(current.x + (command.to.x - current.x) * t), pt(current.y + (command.to.y - current.y) * t)));
      }
      current = command.to;
    } else if (command.kind === "C" && current) {
      const netLength = Math.sqrt(distanceSquared(current, command.c1)) +
        Math.sqrt(distanceSquared(command.c1, command.c2)) +
        Math.sqrt(distanceSquared(command.c2, command.to));
      const count = Math.min(64, Math.max(4, Math.ceil(netLength * zoom / 8)));
      for (let i = 1; i <= count; i += 1) {
        const t = i / count;
        const u = 1 - t;
        points.push(worldPoint(
          pt(u * u * u * current.x + 3 * u * u * t * command.c1.x + 3 * u * t * t * command.c2.x + t * t * t * command.to.x),
          pt(u * u * u * current.y + 3 * u * u * t * command.c1.y + 3 * u * t * t * command.c2.y + t * t * t * command.to.y)
        ));
      }
      current = command.to;
    } else {
      return null;
    }
  }
  if (points.length < FREEHAND_MIN_POINTS) return null;
  runs.push({ end: points.length - 1, straight });
  return { draft: { points, minSampleDistanceWorld: 0 }, runs };
}

export function refitCurveRuns(
  runs: readonly { points: WorldPoint[]; straight: boolean }[],
  options: { toleranceWorld: number; ends: StrokeEnds; minAnchorSpacingWorld: number; smoothJoints: boolean }
): string | null {
  const parts: string[] = [];
  for (const [index, run] of runs.entries()) {
    const ends: StrokeEnds = {
      ...(index === 0 && options.ends.start !== undefined ? { start: options.ends.start } : {}),
      ...(index === runs.length - 1 && options.ends.end !== undefined ? { end: options.ends.end } : {})
    };
    let body: string;
    if (run.straight) {
      body = `${formatEnd(run.points[0], ends.start)} -- ${formatEnd(run.points[run.points.length - 1], ends.end)}`;
    } else {
      const fit = interpretFreehandToolSource({ points: run.points, minSampleDistanceWorld: 0 }, 1,
        { preserveCurve: true, toleranceWorld: options.toleranceWorld, ends, minAnchorSpacingWorld: options.minAnchorSpacingWorld });
      if (fit?.kind !== "curve") return null;
      const source = options.smoothJoints ? smoothAuthoredCurveJoints(fit.source) : fit.source;
      body = source.replace(/^\\draw\s*/u, "").replace(/;\s*$/u, "");
    }
    parts.push(index === 0 ? body : body.replace(/^\([^()]*\)\s*/u, ""));
  }
  return `\\draw ${parts.join(" ")};`;
}

/** A refit this close to the samples stays within TikZ's default line width, so it looks like the drawn stroke. */
const UNSEEN_ERROR_PT = 0.4;
const STROKE_CORNER_COSINE = Math.cos(Math.PI / 4);
const REFIT_COORDINATE = /\(([^(),]+),([^(),]+)\)/gu;

/** The runs of a recorded stroke between its corners, each at least `reach` from the ends and from the next. */
export function strokeRuns(points: readonly WorldPoint[], reach: number): CurveRun[] {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) at.push(at[i - 1] + Math.sqrt(distanceSquared(points[i - 1], points[i])));
  const end = points.length - 1;
  const turn = (i: number): number => {
    let before = i, after = i;
    while (before > 0 && at[i] - at[before] < reach) before -= 1;
    while (after < end && at[after] - at[i] < reach) after += 1;
    if (at[i] - at[before] < reach || at[after] - at[i] < reach) return 1;
    const a = points[before], b = points[i], c = points[after];
    return ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / Math.sqrt(distanceSquared(a, b) * distanceSquared(b, c));
  };
  const corners: { index: number; cosine: number }[] = [];
  for (let index = 1; index < end; index += 1) {
    const cosine = turn(index);
    if (!(cosine < STROKE_CORNER_COSINE)) continue;
    const last = corners[corners.length - 1];
    if (!last || at[index] - at[last.index] >= reach) corners.push({ index, cosine });
    else if (cosine < last.cosine) corners[corners.length - 1] = { index, cosine };
  }
  return [...corners.map(({ index }) => ({ end: index, straight: false })), { end, straight: false }];
}

function distanceToPolyline(point: { x: number; y: number }, line: readonly { x: number; y: number }[]): number {
  let nearest = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const a = line[i - 1], dx = line[i].x - a.x, dy = line[i].y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return nearest;
}

/** The largest distance between a stroke's samples and its refit, from the samples to the curve and back. */
export function refitError(points: readonly WorldPoint[], refit: string): number {
  const anchors = [...refit.matchAll(REFIT_COORDINATE)].map((match) => ({ x: Number(match[1]) / CM_PER_PT, y: Number(match[2]) / CM_PER_PT }));
  const curve: { x: number; y: number }[] = [];
  for (let i = 0; i + 3 < anchors.length; i += 3) {
    const [a, b, c, d] = anchors.slice(i, i + 4);
    for (let step = 0; step <= 64; step += 1) {
      const t = step / 64, u = 1 - t;
      curve.push({ x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
        y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y });
    }
  }
  return Math.max(...points.map((point) => distanceToPolyline(point, curve)), ...curve.map((point) => distanceToPolyline(point, points)));
}

/**
 * The first refit of a recorded stroke, or null when the stroke keeps its samples. It has fewer segments than the
 * drawing, and its measured error is not visible, or, for a stroke too rough for that, is within the set tolerance.
 * Three samples do not say how the pen moved between them, so they are never refitted.
 */
export function firstStrokeRefit(
  points: readonly WorldPoint[],
  options: { toleranceWorld: number; leastToleranceWorld: number; segments: number; minAnchorSpacingWorld: number; smoothJoints: boolean }
): { toleranceWorld: number } | null {
  if (points.length <= 3) return null;
  let start = 0;
  const runs = strokeRuns(points, options.minAnchorSpacingWorld).map(({ end, straight }) => {
    const run = { points: points.slice(start, end + 1), straight };
    start = end;
    return run;
  });
  let within: { toleranceWorld: number } | null = null;
  for (let toleranceWorld = Math.max(options.toleranceWorld, options.leastToleranceWorld); ; toleranceWorld /= 2) {
    const tolerance = Math.max(toleranceWorld, options.leastToleranceWorld);
    const refit = refitCurveRuns(runs, { toleranceWorld: tolerance, ends: {},
      minAnchorSpacingWorld: options.minAnchorSpacingWorld, smoothJoints: options.smoothJoints });
    if (refit && [...refit.matchAll(/\.\. controls/gu)].length < options.segments) {
      const error = refitError(points, refit);
      if (error <= UNSEEN_ERROR_PT) return { toleranceWorld: tolerance };
      if (!within && error <= Math.max(options.toleranceWorld, options.leastToleranceWorld)) within = { toleranceWorld: tolerance };
    }
    if (tolerance === options.leastToleranceWorld) return within;
  }
}

export function simplifyCurveRange(
  source: string,
  path: ScenePath,
  startAnchor: number,
  endAnchor: number,
  zoom: number,
  toleranceWorld: number
): string | null {
  const segmentPattern = /\s+\.\.\s+controls\s+\([^)]+\)\s+and\s+\([^)]+\)\s+\.\.\s+(\([^)]+\))/gu;
  const sourceSegments = [...source.matchAll(segmentPattern)];
  const commands = path.commands;
  if (path.transform || commands[0]?.kind !== "M" ||
    commands.length !== sourceSegments.length + 1 ||
    commands.slice(1).some((command) => command.kind !== "C") ||
    startAnchor < 0 || endAnchor > sourceSegments.length || endAnchor - startAnchor < 2) return null;

  const start = commands[startAnchor];
  if (start.kind !== "M" && start.kind !== "C") return null;
  const selectedPath: ScenePath = {
    ...path,
    commands: [{ kind: "M", to: start.to }, ...commands.slice(startAnchor + 1, endAnchor + 1)]
  };
  const sampled = sampleSelectedCurvePath(selectedPath, zoom);
  if (!sampled) return null;
  const fitted = interpretFreehandToolSource(sampled.draft, zoom, { preserveCurve: true, toleranceWorld });
  if (fitted?.kind !== "curve") return null;
  const fittedSegments = [...fitted.source.matchAll(segmentPattern)];
  if (fittedSegments.length >= endAnchor - startAnchor || fittedSegments.length === 0) return null;

  const originalLast = sourceSegments[endAnchor - 1];
  const fittedLast = fittedSegments[fittedSegments.length - 1];
  const replacement = fittedSegments.map((segment, index) =>
    index === fittedSegments.length - 1
      ? segment[0].slice(0, -fittedLast[1].length) + originalLast[1]
      : segment[0]
  ).join("");
  const from = sourceSegments[startAnchor].index;
  const to = originalLast.index + originalLast[0].length;
  return source.slice(0, from) + replacement + source.slice(to);
}

function polylineLength(points: readonly WorldPoint[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    length += Math.sqrt(distanceSquared(points[i - 1], points[i]));
  }
  return length;
}

function formatPointCm(point: WorldPoint): string {
  return `(${formatNumber(point.x * CM_PER_PT)},${formatNumber(point.y * CM_PER_PT)})`;
}

function formatEnd(point: WorldPoint, name: string | undefined): string {
  return name === undefined ? formatPointCm(point) : `(${name})`;
}

function distanceSquared(a: WorldPoint, b: WorldPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function authoredCurveEnds(source: string): StrokeEnds {
  const body = source.replace(/^\s*\\draw(?:\[[^\]]*\])?\s*/u, "");
  const start = /^\(([^()]*)\)/u.exec(body)?.[1];
  const end = /(?<!\+)\(([^()]*)\)\s*;\s*$/u.exec(body)?.[1];
  return { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
}

export function authoredCurvePath(path: ScenePath, source: string): ScenePath | null {
  const prefix = /^\s*\\draw(?:\[[^\]]*\])?\s*/.exec(source);
  if (!prefix) return null;
  const numbers = /\(([+-]?(?:\d+(?:\.\d*)?|\.\d+)),([+-]?(?:\d+(?:\.\d*)?|\.\d+))\)/gu;
  const coordinates = [...source.slice(prefix[0].length).matchAll(numbers)].map((match) =>
    worldPoint(pt(Number(match[1]) / CM_PER_PT), pt(Number(match[2]) / CM_PER_PT)));
  if (coordinates.length < 4 || (coordinates.length - 1) % 3 !== 0) return null;
  const commands: ScenePath["commands"] = [{ kind: "M", to: coordinates[0] }];
  for (let index = 1; index < coordinates.length; index += 3) {
    commands.push({ kind: "C", c1: coordinates[index], c2: coordinates[index + 1], to: coordinates[index + 2] });
  }
  return { ...path, commands, transform: undefined };
}

const authoredCubicSegmentPattern = /\s+\.\.\s+controls\s+(\([^)]+\))\s+and\s+(\([^)]+\))\s+\.\.\s+(\([^)]+\))/gu;

type CmPoint = { x: number; y: number };

function parseCmPoint(text: string): CmPoint | null {
  const match = /^\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*\)$/u.exec(text.trim());
  return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
}

function formatCmPoint(point: CmPoint): string {
  return `(${formatNumber(point.x)},${formatNumber(point.y)})`;
}

function handleOfLength(node: CmPoint, handle: CmPoint, fallback: CmPoint, length: number): CmPoint {
  const dx = handle.x - node.x, dy = handle.y - node.y;
  const size = Math.hypot(dx, dy);
  const [ux, uy] = size > 1e-9 ? [dx / size, dy / size] : (() => {
    const fx = fallback.x - node.x, fy = fallback.y - node.y, fs = Math.hypot(fx, fy) || 1;
    return [fx / fs, fy / fs];
  })();
  return { x: node.x + ux * length, y: node.y + uy * length };
}

export function editAuthoredCurveNodes(
  path: ScenePath,
  source: string,
  selected: ReadonlySet<number>,
  operation: "delete" | "smooth",
  autoSmooth: boolean
): string | null {
  const anchors = path.commands.flatMap((command) => command.kind === "M" || command.kind === "C" ? [command.to] : []);
  const segments = [...source.matchAll(authoredCubicSegmentPattern)];
  if (anchors.length !== segments.length + 1 || segments.length === 0) return null;
  const survivors = anchors.map((_, index) => index).filter((index) => operation !== "delete" || !selected.has(index));
  if (survivors.length < 2) return null;
  const smooth = catmullRomToBezierSegments(survivors.map((index) => anchors[index]));
  let prefix = source.slice(0, segments[0].index);
  if (survivors[0] > 0) {
    const drawPrefix = /^\s*\\draw(?:\[[^\]]*\])?/.exec(prefix);
    if (!drawPrefix) return null;
    prefix = drawPrefix[0] + " " + segments[survivors[0] - 1][3];
  }
  const output = [prefix];
  for (let index = 0; index < survivors.length - 1; index++) {
    const left = survivors[index], right = survivors[index + 1];
    const incoming = segments[right - 1];
    const outgoing = segments[left];
    if (operation === "delete") {
      if (right === left + 1) { output.push(incoming[0]); continue; }
      let c1 = outgoing[1], c2 = incoming[2];
      if (autoSmooth) {
        const from = left === 0 ? parseCmPoint(/\([^)]*\)\s*$/.exec(source.slice(0, segments[0].index))?.[0] ?? "") : parseCmPoint(segments[left - 1][3]);
        const to = parseCmPoint(incoming[3]), h1 = parseCmPoint(outgoing[1]), h2 = parseCmPoint(incoming[2]);
        if (!from || !to || !h1 || !h2) return null;
        const third = Math.hypot(to.x - from.x, to.y - from.y) / 3;
        c1 = formatCmPoint(handleOfLength(from, h1, to, third));
        c2 = formatCmPoint(handleOfLength(to, h2, from, third));
      }
      output.push(` .. controls ${c1} and ${c2} .. ${incoming[3]}`);
      continue;
    }
    const c1 = selected.has(left) ? formatPointCm(smooth[index].control1) : outgoing[1];
    const c2 = selected.has(right) ? formatPointCm(smooth[index].control2) : incoming[2];
    output.push(incoming[0].replace(/(\.\.\s+controls\s+)\([^)]+\)(\s+and\s+)\([^)]+\)/u, (_, first: string, second: string) => first + c1 + second + c2));
  }
  const last = segments[segments.length - 1];
  output.push(source.slice(last.index + last[0].length));
  return output.join("");
}

export function smoothAuthoredCurveJoints(source: string, fromSegment = 0, toSegment?: number): string {
  const segments = [...source.matchAll(authoredCubicSegmentPattern)];
  const last = Math.min(toSegment ?? segments.length, segments.length);
  const handles = segments.map((segment) => [parseCmPoint(segment[1]), parseCmPoint(segment[2])]);
  for (let joint = Math.max(fromSegment, 1); joint < last; joint++) {
    const node = parseCmPoint(segments[joint - 1][3]);
    const incoming = handles[joint - 1][1], outgoing = handles[joint][0];
    if (!node || !incoming || !outgoing) continue;
    const inLength = Math.hypot(node.x - incoming.x, node.y - incoming.y);
    const outLength = Math.hypot(outgoing.x - node.x, outgoing.y - node.y);
    if (inLength < 1e-9 || outLength < 1e-9) continue;
    const ux = (node.x - incoming.x) / inLength + (outgoing.x - node.x) / outLength;
    const uy = (node.y - incoming.y) / inLength + (outgoing.y - node.y) / outLength;
    const size = Math.hypot(ux, uy);
    if (size < 1e-9) continue;
    handles[joint - 1][1] = { x: node.x - ux / size * inLength, y: node.y - uy / size * inLength };
    handles[joint][0] = { x: node.x + ux / size * outLength, y: node.y + uy / size * outLength };
  }
  let index = 0;
  return source.replace(authoredCubicSegmentPattern, (segment: string) => {
    const current = index++;
    const [c1, c2] = handles[current];
    if (!c1 || !c2) return segment;
    return segment.replace(/(\.\.\s+controls\s+)\([^)]+\)(\s+and\s+)\([^)]+\)/u,
      (_, first: string, second: string) => first + formatCmPoint(c1) + second + formatCmPoint(c2));
  });
}

function strokeColorComponents(color: string): { rgb: number[]; alpha: number } | null {
  if (/^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/u.test(color)) {
    return {
      rgb: [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16)),
      alpha: color.length === 9 ? Number.parseInt(color.slice(7, 9), 16) / 255 : 1,
    };
  }
  const match = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*((?:0|1)(?:\.\d+)?|\.\d+)\s*\)$/u.exec(color);
  if (match === null) return null;
  const rgb = match.slice(1, 4).map(Number);
  const alpha = Number(match[4]);
  return rgb.every((value) => value <= 255) && alpha >= 0 && alpha <= 1 ? { rgb, alpha } : null;
}

function inkDrawOptions(stroke: OriginalStroke): string[] {
  const { color, opacity: colourOpacity } = tikzColorValue(stroke.color);
  const opacity = Math.round((colourOpacity ?? 1) * (stroke.opacity ?? 1) * 10_000) / 10_000;
  return [
    ...(stroke.color === "black" ? [] : [`draw=${color}`]),
    ...(opacity === 1 ? [] : [`draw opacity=${opacity}`]),
    ...(stroke.lineWidth === undefined ? [] : [`line width=${stroke.lineWidth}pt`]),
    ...(stroke.lineStyle === undefined ? [] : [stroke.lineStyle]),
  ];
}

export function originalDrawingSource(stroke: OriginalStroke): string {
  if (stroke.outline !== undefined) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 -1 1 1");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", stroke.outline.path);
    const fill = strokeColorComponents(stroke.outline.fill);
    path.setAttribute("fill", fill === null ? stroke.outline.fill : `rgb(${fill.rgb.join(",")})`);
    if (fill !== null && fill.alpha < 1) path.setAttribute("fill-opacity", String(fill.alpha));
    svg.append(path);
    return svgToTikz(svg, { scale: 1 / 28.4528, precision: 8 })
      .replace("\\begin{tikzpicture}", "\\begin{scope}[yscale=-1]")
      .replace("\\end{tikzpicture}", "\\end{scope}");
  }
  const samples = stroke.smoothing === undefined ? stroke.samples : smoothPolyline(stroke.samples, stroke.smoothing);
  const last = samples.length - 1;
  const point = (index: number) => {
    const name = index === 0 ? stroke.ends?.start : index === last ? stroke.ends?.end : undefined;
    return name === undefined ? `(${hundredthOfPoint(samples[index].x)}pt,${hundredthOfPoint(samples[index].y)}pt)` : `(${name})`;
  };
  const options = inkDrawOptions(stroke);
  return `\\draw${options.length === 0 ? "" : `[${options.join(",")}]`} ${samples.map((_sample, index) => point(index)).join(" -- ")};`;
}

function localInkPoints(stroke: OriginalStroke, inverse: WorldTransform): WorldPoint[] {
  return stroke.samples.map((sample) => applyMatrix(inverse, worldPoint(pt(sample.x), pt(sample.y))));
}

export function originalInkDrawing(stroke: OriginalStroke, inverse: WorldTransform): string {
  if (stroke.outline !== undefined) {
    return `\\begin{scope}[cm={${inverse.a},${inverse.b},${inverse.c},${inverse.d},(${inverse.e}pt,${inverse.f}pt)}]\n${originalDrawingSource(stroke)}\n\\end{scope}`;
  }
  const points = localInkPoints(stroke, inverse);
  return originalDrawingSource({ ...stroke, samples: stroke.samples.map((sample, index) => ({ ...sample, x: points[index].x, y: points[index].y })) });
}


